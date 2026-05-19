/**
 * FBR Invoice Schema Mapper
 * ═════════════════════════
 * Maps internal business data structures to the rigid FBR DI API
 * JSON schema (PRAL DI API v1.12).
 *
 * This is the single source of truth for the FBR payload structure.
 */

import config from '../config/index.js';
import { convertToBaseUnit, calculateConvertedUnitPrice } from '../tax/uomConverter.js';
import { lookupHsCode, validateHsCode } from '../tax/hsCodes.js';
import { calculateLineItemTax, calculateInvoiceTotals } from '../tax/engine.js';
import logger from '../utils/logger.js';

/**
 * Build a complete FBR-compliant invoice payload from internal business data.
 *
 * @param {Object} invoice - Internal invoice object
 * @param {string} invoice.invoiceNumber - Your internal invoice number
 * @param {string} invoice.invoiceType - Type: 'SI', 'SRI', 'DBI', 'DBNI', 'CDN', 'DDN'
 * @param {string} invoice.invoiceDate - Date in ISO format or DD/MM/YYYY
 * @param {string} invoice.invoiceTime - Time in HH:mm:ss format
 * @param {Object} invoice.buyer - Buyer information
 * @param {string} [invoice.buyer.ntn] - Buyer NTN (null for unregistered)
 * @param {string} [invoice.buyer.strn] - Buyer STRN (null for unregistered)
 * @param {string} [invoice.buyer.name] - Buyer business name
 * @param {string} [invoice.buyer.address] - Buyer address
 * @param {string} [invoice.buyer.phone] - Buyer phone
 * @param {boolean} [invoice.buyer.isRegistered=true] - Whether buyer is registered
 * @param {Array} invoice.items - Array of line items
 * @param {string} invoice.items[].itemCode - Internal product code
 * @param {string} invoice.items[].description - Item description
 * @param {string} [invoice.items[].hsCode] - HS/PCT code (8 digits), or category key
 * @param {string} [invoice.items[].hsCategoryKey] - Category key for HS code lookup
 * @param {number} invoice.items[].quantity - Quantity in business units
 * @param {string} invoice.items[].uom - Business unit of measurement
 * @param {number} invoice.items[].unitPrice - Price per business unit
 * @param {number} [invoice.items[].discount=0] - Discount amount
 * @param {number} [invoice.items[].gstRate] - GST rate override
 * @param {boolean} [invoice.items[].isExempt] - Whether item is GST-exempt
 * @param {boolean} [invoice.items[].isZeroRated] - Whether item is zero-rated
 * @param {number} [invoice.items[].furtherTaxRate] - Further tax rate override
 * @param {number} [invoice.items[].extraTaxAmount] - Extra tax amount
 * @param {number} [invoice.items[].fedRate] - FED rate
 * @param {string} [invoice.items[].provincialAuthority] - Provincial tax authority
 * @param {number} [invoice.items[].provincialTaxRate] - Provincial tax rate
 * @param {Object} [options] - Additional options
 * @param {string} [options.scenarioNumber] - FBR scenario testing number (SN001–SN028)
 * @returns {Object} FBR-compliant JSON payload
 */
export function buildInvoicePayload(invoice, options = {}) {
  const buyerRegistered = invoice.buyer?.isRegistered ?? !!invoice.buyer?.strn;

  // ─── Process Line Items ──────────────────────────
  const processedItems = invoice.items.map((item, index) => {
    // Resolve HS code
    let hsCode = item.hsCode;
    if (!hsCode || !validateHsCode(hsCode)) {
      hsCode = lookupHsCode(item.hsCategoryKey || item.itemCode || 'general_goods');
    }

    // Convert UOM
    const uomResult = convertToBaseUnit(item.quantity, item.uom, item.itemCode);
    const convertedUnitPrice = calculateConvertedUnitPrice(
      item.unitPrice,
      item.quantity,
      uomResult.quantity
    );

    // Calculate taxes
    const taxBreakdown = calculateLineItemTax({
      quantity: uomResult.quantity,
      unitPrice: convertedUnitPrice,
      discount: item.discount || 0,
      gstRate: item.gstRate,
      isExempt: item.isExempt || false,
      isZeroRated: item.isZeroRated || false,
      buyerRegistered,
      furtherTaxRate: item.furtherTaxRate,
      extraTaxAmount: item.extraTaxAmount || 0,
      fedRate: item.fedRate || 0,
      provincialAuthority: item.provincialAuthority,
      provincialTaxRate: item.provincialTaxRate,
    });

    return {
      _meta: {
        originalUom: uomResult.originalUnit,
        originalQty: uomResult.originalQuantity,
        convertedQty: uomResult.quantity,
        convertedUnit: uomResult.unit,
        convertedUnitPrice,
      },
      ItemCode: item.itemCode || `ITEM-${index + 1}`,
      ItemName: item.description,
      PCTCode: hsCode,
      Quantity: uomResult.quantity,
      UOM: uomResult.unit,
      Rate: convertedUnitPrice,
      Discount: taxBreakdown.discount,
      TaxableAmount: taxBreakdown.taxableAmount,
      SalesTaxRate: taxBreakdown.gstRate,
      SalesTaxAmount: taxBreakdown.gstAmount,
      FurtherTaxRate: taxBreakdown.furtherTaxRate,
      FurtherTaxAmount: taxBreakdown.furtherTaxAmount,
      ExtraTaxAmount: taxBreakdown.extraTaxAmount,
      FEDRate: taxBreakdown.fedRate,
      FEDAmount: taxBreakdown.fedAmount,
      PSTRate: taxBreakdown.provincialTaxRate,
      PSTAmount: taxBreakdown.provincialTaxAmount,
      TotalAmount: taxBreakdown.inclusiveAmount,
      InvoiceType: invoice.invoiceType || 'SI',
    };
  });

  // ─── Calculate Invoice Totals ────────────────────
  const lineItemTaxes = processedItems.map((pi) => ({
    exclusiveAmount: pi.TaxableAmount + pi.Discount,
    discount: pi.Discount,
    taxableAmount: pi.TaxableAmount,
    gstAmount: pi.SalesTaxAmount,
    furtherTaxAmount: pi.FurtherTaxAmount,
    extraTaxAmount: pi.ExtraTaxAmount,
    fedAmount: pi.FEDAmount,
    provincialTaxAmount: pi.PSTAmount,
    totalTaxAmount: pi.SalesTaxAmount + pi.FurtherTaxAmount + pi.ExtraTaxAmount + pi.FEDAmount + pi.PSTAmount,
    inclusiveAmount: pi.TotalAmount,
  }));

  const totals = calculateInvoiceTotals(lineItemTaxes);

  // ─── Strip _meta from items for API payload ──────
  const apiItems = processedItems.map(({ _meta, ...item }) => item);

  // ─── Build Final Payload ─────────────────────────
  const payload = {
    InvoiceNumber: invoice.invoiceNumber,
    InvoiceType: mapInvoiceType(invoice.invoiceType || 'SI'),
    InvoiceDate: formatDate(invoice.invoiceDate),
    InvoiceTime: invoice.invoiceTime || new Date().toTimeString().slice(0, 8),

    // Seller (Your Company)
    SellerNTN: config.company.ntn,
    SellerSTRN: config.company.strn,
    SellerName: config.company.name,
    SellerAddress: config.company.address,
    SellerPhone: config.company.phone,
    SellerProvince: mapProvince(config.company.province),

    // Buyer
    BuyerNTN: invoice.buyer?.ntn || '',
    BuyerSTRN: invoice.buyer?.strn || '',
    BuyerName: invoice.buyer?.name || 'Walk-in Customer',
    BuyerAddress: invoice.buyer?.address || '',
    BuyerPhone: invoice.buyer?.phone || '',
    BuyerType: buyerRegistered ? 'Registered' : 'Unregistered',

    // Totals
    TotalSaleValue: totals.totalExclusiveAmount,
    TotalTaxableValue: totals.totalTaxableAmount,
    TotalDiscount: totals.totalDiscount,
    TotalSalesTax: totals.totalGst,
    TotalFurtherTax: totals.totalFurtherTax,
    TotalExtraTax: totals.totalExtraTax,
    TotalFED: totals.totalFed,
    TotalPST: totals.totalProvincialTax,
    TotalBillAmount: totals.totalInclusiveAmount,

    // Line Items
    Items: apiItems,

    // Payment info
    PaymentMode: invoice.paymentMode || 1, // 1=Cash, 2=Card, 3=Wallet, 4=Credit
  };

  return {
    payload,
    totals,
    processedItems,
    meta: {
      scenarioNumber: options.scenarioNumber || null,
      environment: config.fbr.env,
      timestamp: new Date().toISOString(),
    },
  };
}

/**
 * Map internal invoice type codes to FBR numeric codes.
 */
function mapInvoiceType(type) {
  const typeMap = {
    'SI':   1,  // Sales Invoice
    'SRI':  2,  // Sales Return Invoice
    'DBI':  3,  // Debit Invoice
    'DBNI': 4,  // Debit Note Invoice
    'CDN':  5,  // Credit Note
    'DDN':  6,  // Debit Note
  };
  return typeMap[type] || 1;
}

/**
 * Map province names to FBR province codes.
 */
function mapProvince(province) {
  const provinceMap = {
    'PUNJAB':                1,
    'SINDH':                 2,
    'KHYBER PAKHTUNKHWA':    3,
    'KP':                    3,
    'BALOCHISTAN':           4,
    'ISLAMABAD':             5,
    'ICT':                   5,
    'AJK':                   6,
    'AZAD JAMMU AND KASHMIR': 6,
    'GILGIT BALTISTAN':      7,
    'GB':                    7,
  };
  return provinceMap[province.toUpperCase()] || 1;
}

/**
 * Format date to DD/MM/YYYY as required by FBR.
 */
function formatDate(dateStr) {
  if (!dateStr) {
    const now = new Date();
    return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  }

  // If already in DD/MM/YYYY format
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateStr)) {
    return dateStr;
  }

  // Parse ISO or other formats
  const d = new Date(dateStr);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export default { buildInvoicePayload };
