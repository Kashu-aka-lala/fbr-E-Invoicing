/**
 * FBR Scenario SN002 — Sale of Standard Rate Goods to Unregistered Buyer
 * ══════════════════════════════════════════════════════════════════════
 * Tests the B2C / unregistered B2B sales invoice flow with:
 *   - Unregistered buyer (no STRN)
 *   - Standard GST rate (18%)
 *   - Further Tax (3%) applicable per Section 3(1A) Sales Tax Act
 *   - No input tax credit for buyer
 */

export default function buildSN002() {
  return {
    invoiceNumber: 'SN002-TEST-001',
    invoiceType: 'SI',
    invoiceDate: new Date().toISOString(),
    invoiceTime: new Date().toTimeString().slice(0, 8),
    paymentMode: 1,

    buyer: {
      ntn:          '',
      strn:         '',
      name:         'Unregistered General Store',
      address:      '45 Market Road, Rawalpindi',
      phone:        '051-44321234',
      isRegistered: false,
    },

    items: [
      {
        itemCode:        'PROD-003',
        description:     'Cooking Oil — 5 Litre Bottle',
        hsCategoryKey:   'cooking_oil',
        quantity:        2,
        uom:             'CARTON',       // Will be converted to base units
        unitPrice:       9600.00,        // Price per carton
        discount:        0,
        gstRate:         18,
        isExempt:        false,
        isZeroRated:     false,
        furtherTaxRate:  3,              // 3% Further Tax for unregistered buyer
      },
      {
        itemCode:        'PROD-004',
        description:     'Detergent Powder — 1kg Pack',
        hsCategoryKey:   'detergent',
        quantity:        5,
        uom:             'BOX',          // 12 per box → 60 PCS
        unitPrice:       2400.00,        // Price per box
        discount:        200,
        gstRate:         18,
        isExempt:        false,
        isZeroRated:     false,
        furtherTaxRate:  3,
      },
      {
        itemCode:        'PROD-005',
        description:     'Bar Soap — 100g',
        hsCategoryKey:   'soap',
        quantity:        10,
        uom:             'DOZEN',        // 12 per dozen → 120 PCS
        unitPrice:       780.00,         // Price per dozen
        discount:        0,
        gstRate:         18,
        isExempt:        false,
        isZeroRated:     false,
        furtherTaxRate:  3,
      },
    ],
  };
}
