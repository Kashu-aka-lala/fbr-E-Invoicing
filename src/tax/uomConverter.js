/**
 * UOM (Unit of Measurement) Conversion Utility
 * ═════════════════════════════════════════════
 * Converts business-level bulk units (Cartons, Boxes, Bundles, etc.)
 * into FBR-compliant individual base units (PCS, KGS, LTR, MTR, etc.).
 *
 * FBR requires quantities reported in standard base units.
 * This module provides ratio-based conversion with configurable
 * conversion factors per product or category.
 */

import logger from '../utils/logger.js';

/**
 * FBR-accepted Unit of Measurement codes.
 * Reference: PRAL DI API v1.12 specification
 */
export const FBR_UOM_CODES = {
  PCS: 'PCS',   // Pieces
  KGS: 'KGS',   // Kilograms
  LTR: 'LTR',   // Litres
  MTR: 'MTR',   // Metres
  SQM: 'SQM',   // Square Metres
  CBM: 'CBM',   // Cubic Metres
  GMS: 'GMS',   // Grams
  MLT: 'MLT',   // Millilitres
  NOS: 'NOS',   // Numbers (generic count)
  SET: 'SET',   // Sets
  PAR: 'PAR',   // Pairs
  DOZ: 'DOZ',   // Dozens
  ROL: 'ROL',   // Rolls
  BAG: 'BAG',   // Bags
  BTL: 'BTL',   // Bottles
  PKT: 'PKT',   // Packets
};

/**
 * Default conversion ratios from business units to FBR base units.
 *
 * Structure: { [businessUnit]: { baseUnit: FBR_UOM_CODE, ratio: number } }
 *
 * `ratio` = how many base units are in 1 business unit.
 * Example: 1 Carton = 24 Pieces → ratio = 24
 *
 * These defaults can be overridden per-product using
 * registerConversionFactor().
 */
const CONVERSION_TABLE = {
  // ─── Count-based ──────────────────────────────────
  'CARTON':    { baseUnit: 'PCS', ratio: 24 },
  'CTN':       { baseUnit: 'PCS', ratio: 24 },
  'BOX':       { baseUnit: 'PCS', ratio: 12 },
  'CASE':      { baseUnit: 'PCS', ratio: 48 },
  'BUNDLE':    { baseUnit: 'PCS', ratio: 10 },
  'PACK':      { baseUnit: 'PCS', ratio: 6 },
  'DOZEN':     { baseUnit: 'PCS', ratio: 12 },
  'DOZ':       { baseUnit: 'PCS', ratio: 12 },
  'PAIR':      { baseUnit: 'PCS', ratio: 2 },
  'GROSS':     { baseUnit: 'PCS', ratio: 144 },
  'PALLET':    { baseUnit: 'PCS', ratio: 1000 },
  'UNIT':      { baseUnit: 'PCS', ratio: 1 },
  'PCS':       { baseUnit: 'PCS', ratio: 1 },
  'PIECE':     { baseUnit: 'PCS', ratio: 1 },
  'NOS':       { baseUnit: 'NOS', ratio: 1 },

  // ─── Weight-based ─────────────────────────────────
  'KG':        { baseUnit: 'KGS', ratio: 1 },
  'KGS':       { baseUnit: 'KGS', ratio: 1 },
  'GRAM':      { baseUnit: 'GMS', ratio: 1 },
  'GMS':       { baseUnit: 'GMS', ratio: 1 },
  'TONNE':     { baseUnit: 'KGS', ratio: 1000 },
  'TON':       { baseUnit: 'KGS', ratio: 1000 },
  'MAUND':     { baseUnit: 'KGS', ratio: 37.3242 },  // Traditional Pakistani unit
  'SEER':      { baseUnit: 'KGS', ratio: 0.9331 },   // Traditional Pakistani unit
  'POUND':     { baseUnit: 'KGS', ratio: 0.4536 },
  'LB':        { baseUnit: 'KGS', ratio: 0.4536 },
  'OUNCE':     { baseUnit: 'GMS', ratio: 28.3495 },

  // ─── Volume-based ─────────────────────────────────
  'LTR':       { baseUnit: 'LTR', ratio: 1 },
  'LITRE':     { baseUnit: 'LTR', ratio: 1 },
  'ML':        { baseUnit: 'MLT', ratio: 1 },
  'MLT':       { baseUnit: 'MLT', ratio: 1 },
  'GALLON':    { baseUnit: 'LTR', ratio: 3.78541 },

  // ─── Length-based ─────────────────────────────────
  'MTR':       { baseUnit: 'MTR', ratio: 1 },
  'METRE':     { baseUnit: 'MTR', ratio: 1 },
  'METER':     { baseUnit: 'MTR', ratio: 1 },
  'YARD':      { baseUnit: 'MTR', ratio: 0.9144 },
  'FOOT':      { baseUnit: 'MTR', ratio: 0.3048 },
  'FEET':      { baseUnit: 'MTR', ratio: 0.3048 },
  'INCH':      { baseUnit: 'MTR', ratio: 0.0254 },

  // ─── Area-based ───────────────────────────────────
  'SQM':       { baseUnit: 'SQM', ratio: 1 },
  'SQFT':      { baseUnit: 'SQM', ratio: 0.0929 },

  // ─── Other ────────────────────────────────────────
  'SET':       { baseUnit: 'SET', ratio: 1 },
  'ROL':       { baseUnit: 'ROL', ratio: 1 },
  'ROLL':      { baseUnit: 'ROL', ratio: 1 },
  'BAG':       { baseUnit: 'BAG', ratio: 1 },
  'BTL':       { baseUnit: 'BTL', ratio: 1 },
  'BOTTLE':    { baseUnit: 'BTL', ratio: 1 },
  'PKT':       { baseUnit: 'PKT', ratio: 1 },
  'PACKET':    { baseUnit: 'PKT', ratio: 1 },
};

/**
 * Product-specific conversion overrides.
 * Keyed by product/item code for precise per-product ratios.
 */
const PRODUCT_OVERRIDES = {};

/**
 * Convert a quantity from a business unit to an FBR base unit.
 *
 * @param {number} quantity - Original quantity in business units
 * @param {string} fromUnit - Business unit (e.g., 'CARTON', 'BOX')
 * @param {string|null} productCode - Optional product code for per-product overrides
 * @returns {{ quantity: number, unit: string, originalQuantity: number, originalUnit: string }}
 */
export function convertToBaseUnit(quantity, fromUnit, productCode = null) {
  const normalizedUnit = fromUnit.toUpperCase().trim();

  // Check product-specific override first
  if (productCode && PRODUCT_OVERRIDES[productCode]?.[normalizedUnit]) {
    const override = PRODUCT_OVERRIDES[productCode][normalizedUnit];
    return {
      quantity: roundQuantity(quantity * override.ratio),
      unit: override.baseUnit,
      originalQuantity: quantity,
      originalUnit: fromUnit,
    };
  }

  // Fall back to default conversion table
  const conversion = CONVERSION_TABLE[normalizedUnit];
  if (!conversion) {
    logger.warn(`Unknown UOM "${fromUnit}", passing through as-is with NOS`);
    return {
      quantity: roundQuantity(quantity),
      unit: 'NOS',
      originalQuantity: quantity,
      originalUnit: fromUnit,
    };
  }

  return {
    quantity: roundQuantity(quantity * conversion.ratio),
    unit: conversion.baseUnit,
    originalQuantity: quantity,
    originalUnit: fromUnit,
  };
}

/**
 * Register a product-specific conversion override.
 *
 * @param {string} productCode - Internal product/item code
 * @param {string} fromUnit - Business unit to convert from
 * @param {string} toBaseUnit - FBR base unit code
 * @param {number} ratio - Conversion ratio (1 fromUnit = ratio × toBaseUnit)
 *
 * @example
 * // 1 Carton of Product X = 36 pieces (instead of default 24)
 * registerConversionFactor('PROD-X', 'CARTON', 'PCS', 36);
 */
export function registerConversionFactor(productCode, fromUnit, toBaseUnit, ratio) {
  if (!FBR_UOM_CODES[toBaseUnit]) {
    throw new Error(`Invalid FBR UOM code "${toBaseUnit}". Valid codes: ${Object.keys(FBR_UOM_CODES).join(', ')}`);
  }
  if (typeof ratio !== 'number' || ratio <= 0) {
    throw new Error(`Conversion ratio must be a positive number, got: ${ratio}`);
  }

  if (!PRODUCT_OVERRIDES[productCode]) {
    PRODUCT_OVERRIDES[productCode] = {};
  }

  PRODUCT_OVERRIDES[productCode][fromUnit.toUpperCase().trim()] = {
    baseUnit: toBaseUnit,
    ratio,
  };

  logger.info(`UOM override registered: ${productCode} ${fromUnit} → ${ratio} ${toBaseUnit}`);
}

/**
 * Rounds a quantity to 4 decimal places.
 */
function roundQuantity(value) {
  return Math.round(value * 10000) / 10000;
}

/**
 * Calculates the adjusted unit price after conversion.
 * If converting 1 carton @ PKR 2400 to 24 PCS, unit price becomes PKR 100/PCS.
 *
 * @param {number} originalPrice - Price per original unit
 * @param {number} originalQty - Original quantity
 * @param {number} convertedQty - Converted quantity in base units
 * @returns {number} Price per base unit
 */
export function calculateConvertedUnitPrice(originalPrice, originalQty, convertedQty) {
  if (convertedQty === 0) return 0;
  const totalValue = originalPrice * originalQty;
  return roundQuantity(totalValue / convertedQty);
}

export default {
  FBR_UOM_CODES,
  convertToBaseUnit,
  registerConversionFactor,
  calculateConvertedUnitPrice,
};
