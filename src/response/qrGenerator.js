/**
 * QR Code Generator v2.0
 * ══════════════════════
 * Generates FBR-compliant QR codes matching the receipt
 * printing specification (Version 2.0).
 *
 * FBR QR Code Requirements:
 *   - High error correction (Level H — 30% recovery)
 *   - Minimum 25mm × 25mm at 300 DPI
 *   - High contrast (dark modules on white background)
 *   - Contains the FBR verification URL or data string
 */

import QRCode from 'qrcode';
import fs from 'fs/promises';
import path from 'path';
import logger from '../utils/logger.js';

/**
 * Default QR code options matching FBR v2.0 specification.
 */
const FBR_QR_OPTIONS = {
  errorCorrectionLevel: 'H',   // Highest error correction (30%)
  type: 'png',
  margin: 2,                    // Quiet zone (2 modules)
  width: 300,                   // 300px ≈ 25mm at 300 DPI
  color: {
    dark: '#000000',             // Black modules
    light: '#FFFFFF',            // White background
  },
  rendererOpts: {
    quality: 1.0,                // Maximum quality
  },
};

/**
 * Generate a QR code image from FBR response data.
 *
 * @param {string} qrData - The QR code data string or FBR verification URL
 * @param {Object} [options] - Override options
 * @param {string} [options.outputDir='./qr-codes'] - Output directory
 * @param {string} [options.filename] - Custom filename (without extension)
 * @param {number} [options.width=300] - Image width in pixels
 * @returns {Object} { filePath, base64, dataUrl }
 */
export async function generateQRCode(qrData, options = {}) {
  if (!qrData || typeof qrData !== 'string' || qrData.trim().length === 0) {
    throw new Error('QR code data is empty or invalid');
  }

  const outputDir = options.outputDir || './qr-codes';
  const filename = options.filename || `fbr-qr-${Date.now()}`;
  const filePath = path.join(outputDir, `${filename}.png`);

  // Ensure output directory exists
  await fs.mkdir(outputDir, { recursive: true });

  // Merge options with FBR defaults
  const qrOptions = {
    ...FBR_QR_OPTIONS,
    width: options.width || FBR_QR_OPTIONS.width,
  };

  try {
    // ─── Generate PNG file ──────────────────────────
    await QRCode.toFile(filePath, qrData, qrOptions);

    // ─── Generate Base64 for inline embedding ───────
    const base64 = await QRCode.toDataURL(qrData, {
      ...qrOptions,
      type: 'image/png',
    });

    logger.info('QR code generated successfully', {
      filePath,
      dataLength: qrData.length,
      width: qrOptions.width,
    });

    return {
      filePath: path.resolve(filePath),
      base64,
      dataUrl: base64,
      rawData: qrData,
    };

  } catch (error) {
    logger.error('QR code generation failed', {
      error: error.message,
      dataLength: qrData.length,
    });
    throw new Error(`QR code generation failed: ${error.message}`);
  }
}

/**
 * Generate a QR code as an SVG string (for embedding in HTML receipts).
 *
 * @param {string} qrData - The QR code data string
 * @returns {string} SVG markup
 */
export async function generateQRCodeSVG(qrData) {
  if (!qrData) throw new Error('QR code data is empty');

  const svgString = await QRCode.toString(qrData, {
    type: 'svg',
    errorCorrectionLevel: 'H',
    margin: 2,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });

  return svgString;
}

/**
 * Build the FBR verification URL from response components.
 * Use this if the API returns components instead of a full URL.
 *
 * @param {Object} params
 * @param {string} params.irn - Invoice Registration Number
 * @param {string} params.usin - Unique Sales Invoice Number
 * @param {string} [params.sellerNtn] - Seller NTN
 * @returns {string} FBR verification URL
 */
export function buildVerificationUrl({ irn, usin, sellerNtn = '' }) {
  // FBR verification URL format
  const baseUrl = 'https://tp.fbr.gov.pk/VerifyInvoice';
  const params = new URLSearchParams();

  if (irn) params.set('irn', irn);
  if (usin) params.set('usin', usin);
  if (sellerNtn) params.set('ntn', sellerNtn);

  return `${baseUrl}?${params.toString()}`;
}

export default {
  generateQRCode,
  generateQRCodeSVG,
  buildVerificationUrl,
};
