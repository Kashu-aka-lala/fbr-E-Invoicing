/**
 * FBR Scenario Payload Factory
 * ════════════════════════════
 * Central factory for generating FBR test scenario payloads.
 * Accepts a scenario number and returns the fully formatted
 * FBR-compliant payload ready for submission.
 *
 * Usage:
 *   const result = buildScenarioPayload('SN001');
 *   const { payload, totals, processedItems, meta } = result;
 */

import { buildInvoicePayload } from './schema.js';
import buildSN001 from './scenarios/SN001.js';
import buildSN002 from './scenarios/SN002.js';
import buildSN026 from './scenarios/SN026.js';
import logger from '../utils/logger.js';

/**
 * Scenario Registry
 * Maps scenario numbers to their data builder functions.
 *
 * To add a new scenario:
 * 1. Create the data builder in src/payloads/scenarios/SNXXX.js
 * 2. Import it here
 * 3. Add it to SCENARIO_BUILDERS map
 */
const SCENARIO_BUILDERS = {
  // ─── Standard Sales Scenarios ─────────────────────
  'SN001': { builder: buildSN001, description: 'Sale of Standard Rate Goods to Registered Buyer' },
  'SN002': { builder: buildSN002, description: 'Sale of Standard Rate Goods to Unregistered Buyer' },

  // ─── Sales Returns ────────────────────────────────
  'SN003': { builder: () => ({ ...buildSN001(), invoiceType: 'SRI', invoiceNumber: 'SN003-TEST-001' }), description: 'Sales Return — Registered Buyer' },
  'SN004': { builder: () => ({ ...buildSN002(), invoiceType: 'SRI', invoiceNumber: 'SN004-TEST-001' }), description: 'Sales Return — Unregistered Buyer' },

  // ─── Exempt & Zero-Rated ──────────────────────────
  'SN005': { builder: () => buildExemptScenario(), description: 'Sale of Exempt Goods (6th Schedule)' },
  'SN006': { builder: () => buildZeroRatedScenario(), description: 'Sale of Zero-Rated Goods (5th Schedule)' },

  // ─── Debit / Credit Notes ─────────────────────────
  'SN007': { builder: () => ({ ...buildSN001(), invoiceType: 'CDN', invoiceNumber: 'SN007-TEST-001' }), description: 'Credit Note — Registered Buyer' },
  'SN008': { builder: () => ({ ...buildSN001(), invoiceType: 'DDN', invoiceNumber: 'SN008-TEST-001' }), description: 'Debit Note — Registered Buyer' },

  // ─── Provincial Tax Scenarios ─────────────────────
  'SN009': { builder: () => buildProvincialScenario('PRA'), description: 'Punjab PRA Sales Tax' },
  'SN010': { builder: () => buildProvincialScenario('SRB'), description: 'Sindh SRB Sales Tax' },
  'SN011': { builder: () => buildProvincialScenario('BRA'), description: 'Balochistan BRA Sales Tax' },
  'SN012': { builder: () => buildProvincialScenario('KPRA'), description: 'KP KPRA Sales Tax' },

  // ─── FED Scenarios ────────────────────────────────
  'SN013': { builder: () => buildFedScenario(), description: 'Federal Excise Duty on Beverages' },

  // ─── Mixed & Complex Scenarios ────────────────────
  'SN026': { builder: () => buildSN026('registered'), description: 'Mixed Multi-Industry FMCG — Registered Buyer' },
  'SN027': { builder: () => buildSN026('unregistered'), description: 'Mixed Multi-Industry FMCG — Unregistered Buyer' },
  'SN028': { builder: () => buildBulkConversionScenario(), description: 'Bulk UOM Conversion & Multi-Pack' },
};

/**
 * Build a complete FBR-ready payload for a given scenario number.
 *
 * @param {string} scenarioNumber - Scenario identifier (e.g., 'SN001')
 * @param {Object} [overrides] - Optional data overrides
 * @returns {Object} Result from buildInvoicePayload()
 * @throws {Error} If scenario is not registered
 */
export function buildScenarioPayload(scenarioNumber, overrides = {}) {
  const normalized = scenarioNumber.toUpperCase().trim();
  const scenario = SCENARIO_BUILDERS[normalized];

  if (!scenario) {
    const available = Object.keys(SCENARIO_BUILDERS).join(', ');
    throw new Error(
      `Unknown scenario "${scenarioNumber}". Available: ${available}`
    );
  }

  logger.info(`Building payload for scenario ${normalized}: ${scenario.description}`);

  // Build the raw invoice data
  let invoiceData = scenario.builder();

  // Apply any overrides
  if (overrides.buyer) {
    invoiceData.buyer = { ...invoiceData.buyer, ...overrides.buyer };
  }
  if (overrides.items) {
    invoiceData.items = overrides.items;
  }
  if (overrides.invoiceNumber) {
    invoiceData.invoiceNumber = overrides.invoiceNumber;
  }

  // Process through schema mapper
  return buildInvoicePayload(invoiceData, { scenarioNumber: normalized });
}

/**
 * Get the list of all registered scenarios with descriptions.
 */
export function listScenarios() {
  return Object.entries(SCENARIO_BUILDERS).map(([key, value]) => ({
    scenarioNumber: key,
    description: value.description,
  }));
}

// ─── Helper Scenario Builders ────────────────────────────

function buildExemptScenario() {
  return {
    invoiceNumber: 'SN005-TEST-001',
    invoiceType: 'SI',
    invoiceDate: new Date().toISOString(),
    invoiceTime: new Date().toTimeString().slice(0, 8),
    paymentMode: 1,
    buyer: {
      ntn: '5555555-5', strn: '5555555555555',
      name: 'Exempt Goods Buyer', address: 'Islamabad',
      phone: '051-1234567', isRegistered: true,
    },
    items: [
      {
        itemCode: 'EXEMPT-001', description: 'Fresh Milk — UHT 1L',
        hsCategoryKey: 'milk_uht', quantity: 100, uom: 'PCS',
        unitPrice: 280.00, discount: 0, isExempt: true,
      },
      {
        itemCode: 'EXEMPT-002', description: 'Wheat Flour — 10kg',
        hsCategoryKey: 'wheat_flour', quantity: 50, uom: 'BAG',
        unitPrice: 1200.00, discount: 0, isExempt: true,
      },
    ],
  };
}

function buildZeroRatedScenario() {
  return {
    invoiceNumber: 'SN006-TEST-001',
    invoiceType: 'SI',
    invoiceDate: new Date().toISOString(),
    invoiceTime: new Date().toTimeString().slice(0, 8),
    paymentMode: 1,
    buyer: {
      ntn: '6666666-6', strn: '6666666666666',
      name: 'Textile Export House', address: 'Faisalabad Textile Zone',
      phone: '041-9876543', isRegistered: true,
    },
    items: [
      {
        itemCode: 'ZR-001', description: 'Grey Cotton Fabric (per metre)',
        hsCategoryKey: 'cotton_fabric', quantity: 500, uom: 'MTR',
        unitPrice: 380.00, discount: 0, isZeroRated: true,
      },
      {
        itemCode: 'ZR-002', description: 'Polyester Blend Fabric (per metre)',
        hsCategoryKey: 'polyester_fabric', quantity: 200, uom: 'YARD',
        unitPrice: 520.00, discount: 0, isZeroRated: true,
      },
    ],
  };
}

function buildProvincialScenario(authority) {
  return {
    invoiceNumber: `SN-${authority}-TEST-001`,
    invoiceType: 'SI',
    invoiceDate: new Date().toISOString(),
    invoiceTime: new Date().toTimeString().slice(0, 8),
    paymentMode: 2,
    buyer: {
      ntn: '7777777-7', strn: '7777777777777',
      name: `${authority} Service Buyer Ltd`, address: `${authority} Region`,
      phone: '0300-1234567', isRegistered: true,
    },
    items: [
      {
        itemCode: 'SVC-PST-001', description: `Professional Service — ${authority} Jurisdiction`,
        hsCategoryKey: 'services', quantity: 1, uom: 'NOS',
        unitPrice: 50000.00, discount: 0,
        gstRate: 0, provincialAuthority: authority,
      },
    ],
  };
}

function buildFedScenario() {
  return {
    invoiceNumber: 'SN013-FED-TEST-001',
    invoiceType: 'SI',
    invoiceDate: new Date().toISOString(),
    invoiceTime: new Date().toTimeString().slice(0, 8),
    paymentMode: 1,
    buyer: {
      ntn: '8888888-8', strn: '8888888888888',
      name: 'Beverages Distributor Ltd', address: 'Karachi Industrial Zone',
      phone: '021-34567890', isRegistered: true,
    },
    items: [
      {
        itemCode: 'FED-001', description: 'Carbonated Soft Drink — 330ml Can (Case of 24)',
        hsCategoryKey: 'soft_drinks', quantity: 10, uom: 'CASE',
        unitPrice: 3600.00, discount: 0, gstRate: 18, fedRate: 13,
      },
      {
        itemCode: 'FED-002', description: 'Fruit Juice — 1L Tetra (Case of 12)',
        hsCategoryKey: 'juices', quantity: 5, uom: 'CASE',
        unitPrice: 2880.00, discount: 0, gstRate: 18, fedRate: 5,
      },
    ],
  };
}

function buildBulkConversionScenario() {
  return {
    invoiceNumber: 'SN028-BULK-TEST-001',
    invoiceType: 'SI',
    invoiceDate: new Date().toISOString(),
    invoiceTime: new Date().toTimeString().slice(0, 8),
    paymentMode: 1,
    buyer: {
      ntn: '9999999-9', strn: '9999999999999',
      name: 'Wholesale Mart Pvt Ltd', address: 'Lahore Wholesale Market',
      phone: '042-12345678', isRegistered: true,
    },
    items: [
      {
        itemCode: 'BULK-001', description: 'Tissue Paper Rolls — Carton of 24',
        hsCategoryKey: 'tissue_paper', quantity: 15, uom: 'CARTON',
        unitPrice: 4800.00, discount: 500, gstRate: 18,
      },
      {
        itemCode: 'BULK-002', description: 'Detergent — 500g (Box of 12)',
        hsCategoryKey: 'detergent', quantity: 30, uom: 'BOX',
        unitPrice: 3600.00, discount: 0, gstRate: 18,
      },
      {
        itemCode: 'BULK-003', description: 'Cooking Oil — 1L Bottles (Gross)',
        hsCategoryKey: 'cooking_oil', quantity: 2, uom: 'GROSS',
        unitPrice: 86400.00, discount: 2000, gstRate: 18,
      },
      {
        itemCode: 'BULK-004', description: 'Rice Basmati — 25kg (Maund)',
        hsCategoryKey: 'rice_basmati', quantity: 10, uom: 'MAUND',
        unitPrice: 9500.00, discount: 0, isExempt: true,
      },
    ],
  };
}

export default { buildScenarioPayload, listScenarios };
