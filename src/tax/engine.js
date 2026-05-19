/**
 * Pakistani Tax Calculation Engine
 * ════════════════════════════════
 * Computes all tax components required by the FBR DI API:
 *   - Exclusive Amount (value excluding all taxes)
 *   - Sales Tax / GST (standard rate: 18%)
 *   - Further Tax (3% for sales to unregistered buyers)
 *   - Extra Tax / FED
 *   - Provincial Sales Tax (PRA / SRB / BRA / KPRA)
 *   - Inclusive Total Amount
 *
 * All calculations conform to FBR Sales Tax Act 1990 and
 * applicable provincial tax legislation.
 */

import config from '../config/index.js';
import logger from '../utils/logger.js';

/**
 * @typedef {Object} TaxBreakdown
 * @property {number} exclusiveAmount    - Value excluding all taxes
 * @property {number} discount           - Discount amount
 * @property {number} taxableAmount      - Amount after discount, before tax
 * @property {number} gstRate            - GST percentage applied
 * @property {number} gstAmount          - Calculated GST amount
 * @property {number} furtherTaxRate     - Further Tax percentage (unregistered buyers)
 * @property {number} furtherTaxAmount   - Calculated Further Tax amount
 * @property {number} extraTaxAmount     - Extra Tax / FED amount
 * @property {number} fedRate            - Federal Excise Duty rate
 * @property {number} fedAmount          - Calculated FED amount
 * @property {number} provincialTaxRate  - Provincial tax rate
 * @property {number} provincialTaxAmount - Calculated provincial tax
 * @property {string|null} provincialAuthority - Tax authority code (PRA/SRB/BRA/KPRA)
 * @property {number} totalTaxAmount     - Sum of all tax components
 * @property {number} inclusiveAmount    - Total including all taxes
 */

/**
 * Calculate the complete tax breakdown for a single line item.
 *
 * @param {Object} params
 * @param {number} params.quantity        - Quantity in FBR base units
 * @param {number} params.unitPrice       - Price per base unit (exclusive of tax)
 * @param {number} [params.discount=0]    - Discount amount (absolute, not percentage)
 * @param {number} [params.gstRate]       - GST rate override (default: 18%)
 * @param {boolean} [params.isExempt=false]        - Whether this item is GST-exempt
 * @param {boolean} [params.isZeroRated=false]     - Whether this item is zero-rated
 * @param {boolean} [params.buyerRegistered=true]  - Whether the buyer has a valid STRN
 * @param {number} [params.furtherTaxRate]         - Override further tax rate
 * @param {number} [params.extraTaxAmount=0]       - Extra tax / levies (absolute amount)
 * @param {number} [params.fedRate=0]              - Federal Excise Duty rate (%)
 * @param {string|null} [params.provincialAuthority=null] - Provincial tax authority
 * @param {number|null} [params.provincialTaxRate=null]   - Provincial tax rate override
 * @returns {TaxBreakdown}
 */
export function calculateLineItemTax({
  quantity,
  unitPrice,
  discount = 0,
  gstRate = null,
  isExempt = false,
  isZeroRated = false,
  buyerRegistered = true,
  furtherTaxRate = null,
  extraTaxAmount = 0,
  fedRate = 0,
  provincialAuthority = null,
  provincialTaxRate = null,
}) {
  // ─── Step 1: Exclusive Amount ────────────────────
  const exclusiveAmount = round(quantity * unitPrice);

  // ─── Step 2: Apply Discount ──────────────────────
  const discountAmount = round(Math.min(discount, exclusiveAmount));
  const taxableAmount = round(exclusiveAmount - discountAmount);

  // ─── Step 3: GST Calculation ─────────────────────
  let effectiveGstRate = 0;
  let gstAmount = 0;

  if (isExempt) {
    effectiveGstRate = 0;
  } else if (isZeroRated) {
    effectiveGstRate = 0;
  } else {
    effectiveGstRate = gstRate ?? config.tax.standardGstRate;
    gstAmount = round(taxableAmount * (effectiveGstRate / 100));
  }

  // ─── Step 4: Further Tax (Unregistered Buyers) ───
  let effectiveFurtherTaxRate = 0;
  let furtherTaxAmount = 0;

  if (!buyerRegistered && !isExempt && !isZeroRated) {
    effectiveFurtherTaxRate = furtherTaxRate ?? config.tax.furtherTaxRate;
    furtherTaxAmount = round(taxableAmount * (effectiveFurtherTaxRate / 100));
  }

  // ─── Step 5: Federal Excise Duty (FED) ───────────
  let fedAmount = 0;
  if (fedRate > 0) {
    fedAmount = round(taxableAmount * (fedRate / 100));
  }

  // ─── Step 6: Provincial Sales Tax ────────────────
  let effectiveProvincialRate = 0;
  let provincialTaxAmount = 0;

  if (provincialAuthority) {
    const authority = provincialAuthority.toUpperCase();
    effectiveProvincialRate = provincialTaxRate ??
      (config.tax.provincialRates[authority] || 0);

    if (effectiveProvincialRate > 0) {
      provincialTaxAmount = round(taxableAmount * (effectiveProvincialRate / 100));
    }
  }

  // ─── Step 7: Totals ─────────────────────────────
  const totalTaxAmount = round(
    gstAmount + furtherTaxAmount + extraTaxAmount + fedAmount + provincialTaxAmount
  );
  const inclusiveAmount = round(taxableAmount + totalTaxAmount);

  return {
    exclusiveAmount,
    discount: discountAmount,
    taxableAmount,
    gstRate: effectiveGstRate,
    gstAmount,
    furtherTaxRate: effectiveFurtherTaxRate,
    furtherTaxAmount,
    extraTaxAmount: round(extraTaxAmount),
    fedRate,
    fedAmount,
    provincialTaxRate: effectiveProvincialRate,
    provincialTaxAmount,
    provincialAuthority: provincialAuthority?.toUpperCase() || null,
    totalTaxAmount,
    inclusiveAmount,
  };
}

/**
 * Calculate the aggregate tax summary for an entire invoice.
 *
 * @param {TaxBreakdown[]} lineItems - Array of line item tax breakdowns
 * @returns {Object} Aggregate totals
 */
export function calculateInvoiceTotals(lineItems) {
  const totals = lineItems.reduce(
    (acc, item) => ({
      totalExclusiveAmount: acc.totalExclusiveAmount + item.exclusiveAmount,
      totalDiscount: acc.totalDiscount + item.discount,
      totalTaxableAmount: acc.totalTaxableAmount + item.taxableAmount,
      totalGst: acc.totalGst + item.gstAmount,
      totalFurtherTax: acc.totalFurtherTax + item.furtherTaxAmount,
      totalExtraTax: acc.totalExtraTax + item.extraTaxAmount,
      totalFed: acc.totalFed + item.fedAmount,
      totalProvincialTax: acc.totalProvincialTax + item.provincialTaxAmount,
      totalTaxAmount: acc.totalTaxAmount + item.totalTaxAmount,
      totalInclusiveAmount: acc.totalInclusiveAmount + item.inclusiveAmount,
    }),
    {
      totalExclusiveAmount: 0,
      totalDiscount: 0,
      totalTaxableAmount: 0,
      totalGst: 0,
      totalFurtherTax: 0,
      totalExtraTax: 0,
      totalFed: 0,
      totalProvincialTax: 0,
      totalTaxAmount: 0,
      totalInclusiveAmount: 0,
    }
  );

  // Round all aggregate values
  for (const key of Object.keys(totals)) {
    totals[key] = round(totals[key]);
  }

  return totals;
}

/**
 * Determine the GST rate for a given HS code.
 * Some HS codes have special rates (reduced, exempt, zero-rated).
 *
 * @param {string} hsCode - 8-digit HS/PCT code
 * @returns {{ rate: number, isExempt: boolean, isZeroRated: boolean }}
 */
export function getGstRateForHsCode(hsCode) {
  // Exempt categories (6th Schedule Sales Tax Act 1990)
  const exemptPrefixes = [
    '01', '02', '03', '04', '07', '08', '10', '11', // Basic food
    '30',                                             // Pharma
  ];

  // Zero-rated categories (5th Schedule)
  const zeroRatedPrefixes = [
    '52', '53', '54', '55', '56', '57', '58', '59', '60', '61', '62', '63', // Textiles
  ];

  const prefix2 = hsCode.substring(0, 2);

  if (exemptPrefixes.includes(prefix2)) {
    return { rate: 0, isExempt: true, isZeroRated: false };
  }

  if (zeroRatedPrefixes.includes(prefix2)) {
    return { rate: 0, isExempt: false, isZeroRated: true };
  }

  // Standard rate
  return { rate: config.tax.standardGstRate, isExempt: false, isZeroRated: false };
}

/**
 * Round to 2 decimal places (Pakistani Rupee precision).
 */
function round(value) {
  return Math.round(value * 100) / 100;
}

export default {
  calculateLineItemTax,
  calculateInvoiceTotals,
  getGstRateForHsCode,
};
