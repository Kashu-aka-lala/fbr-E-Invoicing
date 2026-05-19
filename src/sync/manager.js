/**
 * Sync Status Queue Manager
 * ═════════════════════════
 * Manages the lifecycle of invoice submissions through the
 * FBR DI API. Handles:
 *   - Creating sync log entries before submission
 *   - Updating status after API response
 *   - Caching failed documents as "FBR_Pending_Retry"
 *   - Storing line item details for audit
 *   - QR code generation and storage on success
 *
 * This is the main orchestration layer between your invoicing
 * pipeline and the FBR API client.
 */

import db from '../utils/db.js';
import logger from '../utils/logger.js';
import config from '../config/index.js';
import { submitInvoice } from '../api/fbrClient.js';
import { parseFBRResponse, isRetryableError } from '../response/parser.js';
import { generateQRCode, buildVerificationUrl } from '../response/qrGenerator.js';
import { generateIdempotencyKey, canSubmit } from './idempotency.js';
import { buildInvoicePayload } from '../payloads/schema.js';

/**
 * Submit an invoice through the full sync pipeline.
 *
 * Pipeline:
 * 1. Build FBR payload from internal invoice data
 * 2. Generate idempotency key & check for duplicates
 * 3. Create sync log entry (status: FBR_Queued)
 * 4. Submit to FBR API
 * 5. Parse response → extract IRN, USIN, QR data
 * 6. Generate QR code image
 * 7. Update sync log with results
 *
 * @param {Object} invoiceData - Internal invoice data (see schema.js for format)
 * @param {Object} [options] - Additional options
 * @param {string} [options.scenarioNumber] - For scenario testing
 * @returns {Object} Complete submission result
 */
export async function processInvoice(invoiceData, options = {}) {
  const startTime = Date.now();

  // ─── Step 1: Build Payload ────────────────────────
  const { payload, totals, processedItems, meta } = buildInvoicePayload(invoiceData, options);

  // ─── Step 2: Idempotency Check ────────────────────
  const idempotencyKey = generateIdempotencyKey({
    invoiceNumber: payload.InvoiceNumber,
    invoiceType: invoiceData.invoiceType || 'SI',
    sellerNtn: config.company.ntn,
    buyerNtn: invoiceData.buyer?.ntn || '',
  });

  const { canSubmit: allowed, reason, existingRecord } = await canSubmit(idempotencyKey);

  if (!allowed) {
    logger.warn('Invoice submission blocked by idempotency check', {
      invoiceNumber: payload.InvoiceNumber,
      reason,
      existingId: existingRecord?.id,
    });

    return {
      success: false,
      blocked: true,
      reason,
      existingRecord,
      syncLogId: existingRecord?.id,
    };
  }

  // ─── Step 3: Create Sync Log Entry ────────────────
  let syncLogId;
  try {
    const [record] = await db('fbr_invoice_sync_log')
      .insert({
        idempotency_key: idempotencyKey,
        internal_invoice_id: invoiceData.invoiceNumber || payload.InvoiceNumber,
        invoice_number: payload.InvoiceNumber,
        invoice_type: invoiceData.invoiceType || 'SI',
        sync_status: 'FBR_Queued',
        request_payload: JSON.stringify(payload),
        environment: config.fbr.env,
        scenario_number: options.scenarioNumber || null,
        buyer_ntn: invoiceData.buyer?.ntn || null,
        buyer_strn: invoiceData.buyer?.strn || null,
        buyer_name: invoiceData.buyer?.name || null,
        total_exclusive_amount: totals.totalExclusiveAmount,
        total_tax_amount: totals.totalTaxAmount,
        total_inclusive_amount: totals.totalInclusiveAmount,
        max_retries: config.retry.maxAttempts,
      })
      .returning('id');

    syncLogId = record.id || record;
    logger.info(`Sync log created: ${syncLogId}`, { invoiceNumber: payload.InvoiceNumber });
  } catch (dbError) {
    logger.error('Failed to create sync log entry', { error: dbError.message });
    throw new Error(`Database error: ${dbError.message}`);
  }

  // ─── Step 3b: Store Line Items ────────────────────
  try {
    const lineItemRecords = processedItems.map((item, index) => ({
      sync_log_id: syncLogId,
      line_number: index + 1,
      item_code: item.ItemCode,
      item_description: item.ItemName,
      hs_code: item.PCTCode,
      original_uom: item._meta.originalUom,
      fbr_uom: item.UOM,
      original_quantity: item._meta.originalQty,
      converted_quantity: item._meta.convertedQty,
      unit_price: item.Rate,
      discount: item.Discount,
      exclusive_amount: item.TaxableAmount + item.Discount,
      gst_rate: item.SalesTaxRate,
      gst_amount: item.SalesTaxAmount,
      further_tax_rate: item.FurtherTaxRate,
      further_tax_amount: item.FurtherTaxAmount,
      extra_tax_amount: item.ExtraTaxAmount,
      fed_amount: item.FEDAmount,
      provincial_tax_amount: item.PSTAmount,
      inclusive_amount: item.TotalAmount,
    }));

    await db('fbr_invoice_line_items').insert(lineItemRecords);
  } catch (dbError) {
    logger.warn('Failed to store line items (non-critical)', { error: dbError.message });
  }

  // ─── Step 4: Submit to FBR API ────────────────────
  await db('fbr_invoice_sync_log')
    .where('id', syncLogId)
    .update({ sync_status: 'FBR_Submitted', last_attempted_at: new Date() });

  const apiResult = await submitInvoice(payload, syncLogId);

  // ─── Step 5: Parse Response ───────────────────────
  const parsed = parseFBRResponse(apiResult);

  // ─── Step 6: Handle Result ────────────────────────
  if (parsed.isValid) {
    // ── Success: Generate QR Code ──────────────────
    let qrResult = null;
    const qrData = parsed.qrCodeData || buildVerificationUrl({
      irn: parsed.irn,
      usin: parsed.usin,
      sellerNtn: config.company.ntn,
    });

    try {
      qrResult = await generateQRCode(qrData, {
        filename: `invoice-${payload.InvoiceNumber}-${Date.now()}`,
      });
    } catch (qrError) {
      logger.warn('QR code generation failed (non-critical)', { error: qrError.message });
    }

    // ── Update sync log: Accepted ──────────────────
    await db('fbr_invoice_sync_log')
      .where('id', syncLogId)
      .update({
        sync_status: 'FBR_Accepted',
        irn: parsed.irn,
        usin: parsed.usin,
        qr_code_data: qrData,
        qr_code_image_path: qrResult?.filePath || null,
        response_payload: JSON.stringify(apiResult.data),
        http_status_code: apiResult.httpStatus,
        updated_at: new Date(),
      });

    logger.info('Invoice accepted by FBR', {
      syncLogId,
      irn: parsed.irn,
      usin: parsed.usin,
      processingTimeMs: Date.now() - startTime,
    });

    return {
      success: true,
      syncLogId,
      irn: parsed.irn,
      usin: parsed.usin,
      qrCode: qrResult,
      qrData,
      payload,
      totals,
      processingTimeMs: Date.now() - startTime,
    };

  } else {
    // ── Failure: Determine if retryable ────────────
    const retryable = isRetryableError(apiResult);
    const newStatus = retryable ? 'FBR_Pending_Retry' : 'FBR_Rejected';

    const updateData = {
      sync_status: newStatus,
      response_payload: apiResult.data ? JSON.stringify(apiResult.data) : null,
      http_status_code: apiResult.httpStatus,
      error_message: parsed.errors.join('; ') || apiResult.error,
      retry_count: 1,
      updated_at: new Date(),
    };

    if (retryable) {
      updateData.next_retry_at = new Date(Date.now() + config.retry.intervalMs);
    }

    await db('fbr_invoice_sync_log')
      .where('id', syncLogId)
      .update(updateData);

    logger.warn(`Invoice ${retryable ? 'queued for retry' : 'rejected'} by FBR`, {
      syncLogId,
      status: newStatus,
      errors: parsed.errors,
      processingTimeMs: Date.now() - startTime,
    });

    return {
      success: false,
      syncLogId,
      status: newStatus,
      errors: parsed.errors,
      warnings: parsed.warnings,
      retryable,
      payload,
      totals,
      processingTimeMs: Date.now() - startTime,
    };
  }
}

/**
 * Get the sync status of an invoice.
 *
 * @param {string} invoiceNumber - Internal invoice number
 * @returns {Object|null} Sync log record
 */
export async function getInvoiceStatus(invoiceNumber) {
  return db('fbr_invoice_sync_log')
    .where('internal_invoice_id', invoiceNumber)
    .orWhere('invoice_number', invoiceNumber)
    .orderBy('created_at', 'desc')
    .first();
}

/**
 * Get all pending retry invoices.
 *
 * @returns {Array} Array of sync log records
 */
export async function getPendingRetries() {
  return db('fbr_invoice_sync_log')
    .where('sync_status', 'FBR_Pending_Retry')
    .where('retry_count', '<', db.raw('max_retries'))
    .where('next_retry_at', '<=', new Date())
    .orderBy('next_retry_at', 'asc');
}

/**
 * Get sync statistics.
 *
 * @returns {Object} Counts by status
 */
export async function getSyncStats() {
  const stats = await db('fbr_invoice_sync_log')
    .select('sync_status')
    .count('id as count')
    .groupBy('sync_status');

  return stats.reduce((acc, row) => {
    acc[row.sync_status] = parseInt(row.count);
    return acc;
  }, {});
}

/**
 * Cancel a queued invoice (prevent submission).
 *
 * @param {string} syncLogId - Sync log record ID
 */
export async function cancelQueuedInvoice(syncLogId) {
  const record = await db('fbr_invoice_sync_log').where('id', syncLogId).first();

  if (!record) throw new Error('Sync log record not found');
  if (record.sync_status === 'FBR_Accepted') {
    throw new Error('Cannot cancel an accepted invoice locally; use FBR cancellation');
  }

  await db('fbr_invoice_sync_log')
    .where('id', syncLogId)
    .update({ sync_status: 'FBR_Cancelled', updated_at: new Date() });

  logger.info('Invoice cancelled locally', { syncLogId });
}

export default {
  processInvoice,
  getInvoiceStatus,
  getPendingRetries,
  getSyncStats,
  cancelQueuedInvoice,
};
