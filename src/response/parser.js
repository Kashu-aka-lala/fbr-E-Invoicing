/**
 * FBR Response Parser
 * ═══════════════════
 * Parses and validates responses from the PRAL DI API.
 * Extracts critical FBR transaction fields:
 *   - IRN (Invoice Registration Number)
 *   - USIN (Unique Sales Invoice Number)
 *   - QR Code data / verification URL
 */

import logger from '../utils/logger.js';

/**
 * @typedef {Object} ParsedFBRResponse
 * @property {boolean} isValid           - Whether the response indicates success
 * @property {string|null} irn           - Invoice Registration Number
 * @property {string|null} usin          - Unique Sales Invoice Number
 * @property {string|null} qrCodeData    - QR code data string / URL
 * @property {string|null} invoiceNumber - Echo of submitted invoice number
 * @property {Object|null} rawResponse   - Original response data
 * @property {Array} errors              - Array of validation errors
 * @property {Array} warnings            - Array of warnings
 */

/**
 * Parse the FBR API response and extract key transaction fields.
 *
 * @param {Object} apiResult - Result from fbrClient.submitInvoice()
 * @returns {ParsedFBRResponse}
 */
export function parseFBRResponse(apiResult) {
  const result = {
    isValid: false,
    irn: null,
    usin: null,
    qrCodeData: null,
    invoiceNumber: null,
    rawResponse: apiResult.data,
    errors: [],
    warnings: [],
  };

  if (!apiResult.success || !apiResult.data) {
    result.errors.push(apiResult.error || 'No response data received');
    logger.error('FBR response parsing failed: no valid data', {
      error: apiResult.error,
      httpStatus: apiResult.httpStatus,
    });
    return result;
  }

  const data = apiResult.data;

  // ─── Extract IRN ──────────────────────────────────
  result.irn = data.InvoiceRegistrationNumber
    || data.IRN
    || data.irn
    || data.invoiceRegistrationNumber
    || null;

  // ─── Extract USIN ─────────────────────────────────
  result.usin = data.UniqueSalesInvoiceNumber
    || data.USIN
    || data.usin
    || data.uniqueSalesInvoiceNumber
    || null;

  // ─── Extract QR Code Data ─────────────────────────
  result.qrCodeData = data.QRCodeData
    || data.QRCode
    || data.qrCode
    || data.VerificationUrl
    || data.verificationUrl
    || null;

  // ─── Invoice Number Echo ──────────────────────────
  result.invoiceNumber = data.InvoiceNumber
    || data.invoiceNumber
    || null;

  // ─── Validation Status ────────────────────────────
  const status = (data.Status || data.status || '').toString().toUpperCase();
  const code = data.Code || data.code || data.ResponseCode || null;

  if (
    status === 'SUCCESS' ||
    status === 'ACCEPTED' ||
    code === '200' ||
    code === 200 ||
    (result.irn && result.usin)
  ) {
    result.isValid = true;
  }

  // ─── Extract Errors ───────────────────────────────
  if (data.Errors && Array.isArray(data.Errors)) {
    result.errors = data.Errors.map(e =>
      typeof e === 'string' ? e : (e.Message || e.message || JSON.stringify(e))
    );
  } else if (data.Error || data.error) {
    result.errors.push(data.Error || data.error);
  }

  // ─── Extract Warnings ─────────────────────────────
  if (data.Warnings && Array.isArray(data.Warnings)) {
    result.warnings = data.Warnings.map(w =>
      typeof w === 'string' ? w : (w.Message || w.message || JSON.stringify(w))
    );
  }

  if (result.isValid) {
    logger.info('FBR response parsed successfully', {
      irn: result.irn,
      usin: result.usin,
      hasQrCode: !!result.qrCodeData,
    });
  } else {
    logger.warn('FBR response indicates failure', {
      errors: result.errors,
      status,
      code,
    });
  }

  return result;
}

/**
 * Determine if a failed response is retryable.
 * Network errors and server errors are retryable.
 * Validation/authentication errors are NOT retryable.
 *
 * @param {Object} apiResult - Result from fbrClient
 * @returns {boolean}
 */
export function isRetryableError(apiResult) {
  // No HTTP status = network error → retryable
  if (!apiResult.httpStatus) return true;

  // Server errors → retryable
  if (apiResult.httpStatus >= 500) return true;

  // Rate limited → retryable
  if (apiResult.httpStatus === 429) return true;

  // Request timeout → retryable
  if (apiResult.httpStatus === 408) return true;

  // Auth errors, validation errors → NOT retryable
  if (apiResult.httpStatus === 401 || apiResult.httpStatus === 403) return false;
  if (apiResult.httpStatus === 400 || apiResult.httpStatus === 422) return false;

  return false;
}

export default { parseFBRResponse, isRetryableError };
