/**
 * HS / PCT Code Lookup Service
 * ════════════════════════════
 * Maps product categories and item codes to valid 8-digit
 * Pakistan Customs Harmonized System / Pakistan Customs Tariff codes.
 *
 * In production, this should be backed by a database table populated
 * from the latest FBR PCT schedule. This module provides the lookup
 * interface and a starter mapping for common FMCG/retail categories.
 */

import logger from '../utils/logger.js';

/**
 * Common HS/PCT code mappings for Pakistani business categories.
 * Format: 8-digit code as per FBR PCT Schedule.
 *
 * Reference: Pakistan Customs Tariff (PCT) 2024-25
 * Full schedule: https://www.fbr.gov.pk/customs-tariff/131254
 */
const HS_CODE_REGISTRY = {
  // ─── Food & Beverages (FMCG) ──────────────────────
  'wheat_flour':       '11010000',
  'rice_basmati':      '10063010',
  'rice_other':        '10063090',
  'sugar_refined':     '17019910',
  'cooking_oil':       '15079010',
  'ghee':              '15179010',
  'tea':               '09024010',
  'milk_powder':       '04022110',
  'milk_uht':          '04012000',
  'mineral_water':     '22011010',
  'soft_drinks':       '22021010',
  'juices':            '20098990',
  'biscuits':          '19053200',
  'chips_snacks':      '20052000',
  'spices_mixed':      '09109100',
  'salt':              '25010010',
  'frozen_meat':       '02023000',
  'frozen_chicken':    '02071400',

  // ─── Personal Care & Household ────────────────────
  'soap':              '34011100',
  'detergent':         '34022010',
  'shampoo':           '33051000',
  'toothpaste':        '33061010',
  'tissue_paper':      '48182010',
  'diapers':           '96190010',

  // ─── Textile & Apparel ────────────────────────────
  'cotton_fabric':     '52091100',
  'polyester_fabric':  '54077200',
  'garment_men':       '62034200',
  'garment_women':     '62044400',
  'garment_children':  '62114300',

  // ─── Electronics & IT ─────────────────────────────
  'mobile_phone':      '85171300',
  'laptop':            '84713000',
  'printer':           '84433210',
  'cable_data':        '85444900',

  // ─── Pharmaceutical ───────────────────────────────
  'medicine_general':  '30049000',
  'vitamins':          '29362900',
  'surgical_mask':     '63079030',

  // ─── Construction & Hardware ──────────────────────
  'cement':            '25232900',
  'steel_bar':         '72142000',
  'paint':             '32091000',
  'pvc_pipe':          '39172300',

  // ─── Automotive ───────────────────────────────────
  'engine_oil':        '27101960',
  'tire_car':          '40111000',
  'brake_pad':         '68131000',

  // ─── Agriculture ──────────────────────────────────
  'fertilizer_urea':   '31021000',
  'pesticide':         '38089110',
  'seed_wheat':        '10011100',

  // ─── Generic / Catch-all ──────────────────────────
  'general_goods':     '99990000',
  'services':          '99800000',
};

/**
 * Looks up the 8-digit HS/PCT code for a given item category key.
 *
 * @param {string} categoryKey - The internal category key (e.g., 'cooking_oil')
 * @returns {string} The 8-digit HS/PCT code
 * @throws {Error} If the category is not found and no fallback is provided
 */
export function lookupHsCode(categoryKey) {
  const normalized = categoryKey?.toLowerCase().trim().replace(/[\s-]+/g, '_');

  if (HS_CODE_REGISTRY[normalized]) {
    return HS_CODE_REGISTRY[normalized];
  }

  logger.warn(`HS code not found for category "${categoryKey}", using general_goods fallback`);
  return HS_CODE_REGISTRY['general_goods'];
}

/**
 * Validates that an HS code is exactly 8 digits.
 *
 * @param {string} hsCode - The HS/PCT code to validate
 * @returns {boolean} True if valid
 */
export function validateHsCode(hsCode) {
  return /^\d{8}$/.test(hsCode);
}

/**
 * Directly set or override an HS code mapping at runtime.
 * Useful for dynamic product catalogs loaded from your ERP.
 *
 * @param {string} categoryKey - The internal category key
 * @param {string} hsCode - The 8-digit HS/PCT code
 */
export function registerHsCode(categoryKey, hsCode) {
  if (!validateHsCode(hsCode)) {
    throw new Error(`Invalid HS/PCT code "${hsCode}": must be exactly 8 digits`);
  }
  const normalized = categoryKey.toLowerCase().trim().replace(/[\s-]+/g, '_');
  HS_CODE_REGISTRY[normalized] = hsCode;
  logger.info(`Registered HS code: ${normalized} → ${hsCode}`);
}

/**
 * Returns the full HS code registry (for debugging/export).
 */
export function getAllHsCodes() {
  return { ...HS_CODE_REGISTRY };
}

export default {
  lookupHsCode,
  validateHsCode,
  registerHsCode,
  getAllHsCodes,
};
