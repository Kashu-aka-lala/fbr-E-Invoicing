/**
 * Idempotency Key Generator
 * ═════════════════════════
 * Prevents duplicate invoice submissions to the FBR DI API.
 * Generates deterministic keys from invoice identifiers so
 * the same invoice always produces the same key.
 */

import crypto from 'crypto';
import db from '../utils/db.js';
import logger from '../utils/logger.js';

/**
 * Generate a deterministic idempotency key from invoice data.
 * The key is a SHA-256 hash of the critical invoice identifiers.
 *
 * @param {Object} params
 * @param {string} params.invoiceNumber - Internal invoice number
 * @param {string} params.invoiceType - Invoice type (SI, SRI, etc.)
 * @param {string} [params.sellerNtn] - Seller NTN
 * @param {string} [params.buyerNtn] - Buyer NTN
 * @returns {string} SHA-256 hex hash (64 chars)
 */
export function generateIdempotencyKey({ invoiceNumber, invoiceType, sellerNtn = '', buyerNtn = '' }) {
  const seed = [
    invoiceNumber,
    invoiceType,
    sellerNtn,
    buyerNtn,
  ].join('|');

  return crypto.createHash('sha256').update(seed).digest('hex');
}

/**
 * Check if an invoice has already been submitted (or is pending).
 * Returns the existing sync log record if found.
 *
 * @param {string} idempotencyKey - The idempotency key to check
 * @returns {Object|null} Existing sync log record, or null if not found
 */
export async function checkDuplicate(idempotencyKey) {
  try {
    const existing = await db('fbr_invoice_sync_log')
      .where('idempotency_key', idempotencyKey)
      .whereIn('sync_status', [
        'FBR_Queued',
        'FBR_Submitted',
        'FBR_Accepted',
        'FBR_Pending_Retry',
      ])
      .first();

    if (existing) {
      logger.warn('Duplicate submission detected', {
        idempotencyKey,
        existingId: existing.id,
        existingStatus: existing.sync_status,
      });
    }

    return existing || null;
  } catch (error) {
    logger.error('Idempotency check failed', { error: error.message });
    throw error;
  }
}

/**
 * Check if this exact invoice can be resubmitted.
 * Only failed or cancelled invoices can be resubmitted.
 *
 * @param {string} idempotencyKey
 * @returns {{ canSubmit: boolean, reason: string, existingRecord: Object|null }}
 */
export async function canSubmit(idempotencyKey) {
  const existing = await db('fbr_invoice_sync_log')
    .where('idempotency_key', idempotencyKey)
    .orderBy('created_at', 'desc')
    .first();

  if (!existing) {
    return { canSubmit: true, reason: 'New submission', existingRecord: null };
  }

  const resubmittableStatuses = ['FBR_Failed', 'FBR_Cancelled'];

  if (resubmittableStatuses.includes(existing.sync_status)) {
    return {
      canSubmit: true,
      reason: `Previous submission was ${existing.sync_status}, resubmission allowed`,
      existingRecord: existing,
    };
  }

  return {
    canSubmit: false,
    reason: `Invoice already exists with status: ${existing.sync_status}`,
    existingRecord: existing,
  };
}

export default {
  generateIdempotencyKey,
  checkDuplicate,
  canSubmit,
};
