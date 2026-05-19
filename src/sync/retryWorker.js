/**
 * Retry Worker
 * ═══════════
 * Background worker that processes "FBR_Pending_Retry" invoices.
 * Runs on a configurable cron schedule (default: every 5 minutes).
 *
 * Features:
 *   - Exponential backoff between retries
 *   - Respects max retry limits
 *   - Prevents concurrent processing of same invoice
 *   - Automatically marks exhausted retries as FBR_Failed
 *
 * Usage:
 *   node src/sync/retryWorker.js          (standalone)
 *   or imported and started via startRetryWorker()
 */

import cron from 'node-cron';
import db from '../utils/db.js';
import config from '../config/index.js';
import logger from '../utils/logger.js';
import { submitInvoice } from '../api/fbrClient.js';
import { parseFBRResponse, isRetryableError } from '../response/parser.js';
import { generateQRCode, buildVerificationUrl } from '../response/qrGenerator.js';

let isProcessing = false;

/**
 * Process all pending retry invoices.
 */
async function processRetryQueue() {
  if (isProcessing) {
    logger.debug('Retry worker: already processing, skipping this cycle');
    return;
  }

  isProcessing = true;

  try {
    // Fetch pending retries that are due
    const pendingInvoices = await db('fbr_invoice_sync_log')
      .where('sync_status', 'FBR_Pending_Retry')
      .where('retry_count', '<', db.raw('max_retries'))
      .where('next_retry_at', '<=', new Date())
      .orderBy('next_retry_at', 'asc')
      .limit(10); // Process max 10 per cycle

    if (pendingInvoices.length === 0) {
      logger.debug('Retry worker: no pending invoices');
      return;
    }

    logger.info(`Retry worker: processing ${pendingInvoices.length} pending invoices`);

    for (const invoice of pendingInvoices) {
      await retryInvoice(invoice);
    }

  } catch (error) {
    logger.error('Retry worker error', { error: error.message });
  } finally {
    isProcessing = false;
  }
}

/**
 * Retry a single invoice submission.
 *
 * @param {Object} syncRecord - The sync log record
 */
async function retryInvoice(syncRecord) {
  const { id, invoice_number, request_payload, retry_count, max_retries } = syncRecord;

  logger.info(`Retrying invoice: ${invoice_number} (attempt ${retry_count + 1}/${max_retries})`, {
    syncLogId: id,
  });

  // Mark as submitted
  await db('fbr_invoice_sync_log')
    .where('id', id)
    .update({
      sync_status: 'FBR_Submitted',
      last_attempted_at: new Date(),
    });

  try {
    // Parse the stored request payload
    const payload = typeof request_payload === 'string'
      ? JSON.parse(request_payload)
      : request_payload;

    // Submit to FBR
    const apiResult = await submitInvoice(payload, id);
    const parsed = parseFBRResponse(apiResult);

    if (parsed.isValid) {
      // ── Success ──────────────────────────────────
      let qrResult = null;
      const qrData = parsed.qrCodeData || buildVerificationUrl({
        irn: parsed.irn,
        usin: parsed.usin,
        sellerNtn: config.company.ntn,
      });

      try {
        qrResult = await generateQRCode(qrData, {
          filename: `invoice-${invoice_number}-retry-${Date.now()}`,
        });
      } catch (qrError) {
        logger.warn('QR code generation failed on retry', { error: qrError.message });
      }

      await db('fbr_invoice_sync_log')
        .where('id', id)
        .update({
          sync_status: 'FBR_Accepted',
          irn: parsed.irn,
          usin: parsed.usin,
          qr_code_data: qrData,
          qr_code_image_path: qrResult?.filePath || null,
          response_payload: JSON.stringify(apiResult.data),
          http_status_code: apiResult.httpStatus,
          retry_count: retry_count + 1,
          updated_at: new Date(),
        });

      logger.info(`Invoice ${invoice_number} accepted on retry #${retry_count + 1}`, {
        irn: parsed.irn,
        usin: parsed.usin,
      });

    } else {
      // ── Failure ──────────────────────────────────
      const newRetryCount = retry_count + 1;
      const retryable = isRetryableError(apiResult);
      const exhausted = newRetryCount >= max_retries;

      let newStatus;
      if (!retryable) {
        newStatus = 'FBR_Rejected'; // Validation error, won't help to retry
      } else if (exhausted) {
        newStatus = 'FBR_Failed';   // Max retries reached
      } else {
        newStatus = 'FBR_Pending_Retry';
      }

      // Exponential backoff: 30s, 60s, 120s, 240s, 480s...
      const backoffMs = config.retry.intervalMs * Math.pow(2, newRetryCount - 1);
      const nextRetryAt = new Date(Date.now() + backoffMs);

      await db('fbr_invoice_sync_log')
        .where('id', id)
        .update({
          sync_status: newStatus,
          response_payload: apiResult.data ? JSON.stringify(apiResult.data) : null,
          http_status_code: apiResult.httpStatus,
          error_message: parsed.errors.join('; ') || apiResult.error,
          retry_count: newRetryCount,
          next_retry_at: newStatus === 'FBR_Pending_Retry' ? nextRetryAt : null,
          updated_at: new Date(),
        });

      logger.warn(`Invoice ${invoice_number} retry #${newRetryCount}: ${newStatus}`, {
        errors: parsed.errors,
        nextRetryAt: newStatus === 'FBR_Pending_Retry' ? nextRetryAt : 'N/A',
      });
    }
  } catch (error) {
    // Unexpected error — mark for retry if possible
    const newRetryCount = retry_count + 1;
    const exhausted = newRetryCount >= max_retries;

    await db('fbr_invoice_sync_log')
      .where('id', id)
      .update({
        sync_status: exhausted ? 'FBR_Failed' : 'FBR_Pending_Retry',
        error_message: error.message,
        retry_count: newRetryCount,
        next_retry_at: exhausted ? null : new Date(Date.now() + config.retry.intervalMs * Math.pow(2, newRetryCount - 1)),
        updated_at: new Date(),
      });

    logger.error(`Invoice ${invoice_number} retry error`, {
      error: error.message,
      retryCount: newRetryCount,
    });
  }
}

/**
 * Start the retry worker on a cron schedule.
 *
 * @param {string} [schedule] - Cron expression (default from config)
 * @returns {Object} Cron task (can be stopped with .stop())
 */
export function startRetryWorker(schedule = null) {
  const cronSchedule = schedule || config.retry.cronSchedule;

  logger.info(`Starting FBR retry worker on schedule: ${cronSchedule}`);

  const task = cron.schedule(cronSchedule, processRetryQueue, {
    scheduled: true,
    timezone: 'Asia/Karachi',
  });

  return task;
}

/**
 * Run the retry worker once (for manual triggering).
 */
export async function runRetryOnce() {
  await processRetryQueue();
}

// ─── Standalone Execution ───────────────────────────
if (process.argv[1]?.includes('retryWorker')) {
  logger.info('FBR Retry Worker — standalone mode');
  startRetryWorker();
}

export default { startRetryWorker, runRetryOnce };
