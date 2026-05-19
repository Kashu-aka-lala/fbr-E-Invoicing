/**
 * FBR Scenario SN001 — Sale of Standard Rate Goods to Registered Buyer
 * ═════════════════════════════════════════════════════════════════════
 * Tests the basic B2B sales invoice flow with:
 *   - Registered buyer (valid NTN + STRN)
 *   - Standard GST rate (18%)
 *   - No Further Tax (buyer is registered)
 *   - Input tax credit eligible
 */

export default function buildSN001() {
  return {
    invoiceNumber: 'SN001-TEST-001',
    invoiceType: 'SI',
    invoiceDate: new Date().toISOString(),
    invoiceTime: new Date().toTimeString().slice(0, 8),
    paymentMode: 1,

    buyer: {
      ntn:          '1234567-8',
      strn:         '1234567890123',
      name:         'Registered Buyer Trading Co.',
      address:      '123 Business Avenue, Lahore',
      phone:        '042-35761234',
      isRegistered: true,
    },

    items: [
      {
        itemCode:        'PROD-001',
        description:     'Standard Rate Product A — Widget',
        hsCategoryKey:   'general_goods',
        quantity:        10,
        uom:             'PCS',
        unitPrice:       1500.00,
        discount:        0,
        gstRate:         18,
        isExempt:        false,
        isZeroRated:     false,
      },
      {
        itemCode:        'PROD-002',
        description:     'Standard Rate Product B — Gadget',
        hsCategoryKey:   'general_goods',
        quantity:        5,
        uom:             'PCS',
        unitPrice:       3200.00,
        discount:        500,
        gstRate:         18,
        isExempt:        false,
        isZeroRated:     false,
      },
    ],
  };
}
