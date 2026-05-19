/**
 * FBR Scenario SN026 — Mixed / Multi-Industry Scenario
 * ═════════════════════════════════════════════════════
 * Tests complex, real-world invoice scenarios including:
 *   - Mix of standard-rated, exempt, and zero-rated items
 *   - FMCG products with bulk UOM conversions
 *   - Retail distribution with multiple tax profiles
 *   - Provincial Sales Tax (PRA/SRB) on services
 *   - Federal Excise Duty on specific items
 *   - Both registered and unregistered buyer variants
 */

export default function buildSN026(variant = 'registered') {
  const isRegistered = variant === 'registered';

  return {
    invoiceNumber: `SN026-TEST-${variant.toUpperCase()}-001`,
    invoiceType: 'SI',
    invoiceDate: new Date().toISOString(),
    invoiceTime: new Date().toTimeString().slice(0, 8),
    paymentMode: 2, // Card payment

    buyer: isRegistered
      ? {
          ntn:          '9876543-2',
          strn:         '9876543210123',
          name:         'Multi-Chain Retail Distributors Pvt Ltd',
          address:      '67 Industrial Area, Faisalabad',
          phone:        '041-25678901',
          isRegistered: true,
        }
      : {
          ntn:          '',
          strn:         '',
          name:         'Small Retail Shop — Mixed Goods',
          address:      '12 Bazaar Street, Multan',
          phone:        '061-45612345',
          isRegistered: false,
        },

    items: [
      // ─── Standard Rated FMCG (GST 18%) ────────────
      {
        itemCode:        'FMCG-001',
        description:     'Premium Cooking Oil — 5L (Carton of 6)',
        hsCategoryKey:   'cooking_oil',
        quantity:        3,
        uom:             'CARTON',
        unitPrice:       14400.00,
        discount:        500,
        gstRate:         18,
        isExempt:        false,
        isZeroRated:     false,
        furtherTaxRate:  isRegistered ? 0 : 3,
      },

      // ─── Exempt Item (Basic Food — 6th Schedule) ──
      {
        itemCode:        'FOOD-001',
        description:     'Wheat Flour — 10kg Bag',
        hsCategoryKey:   'wheat_flour',
        quantity:        20,
        uom:             'BAG',
        unitPrice:       1250.00,
        discount:        0,
        isExempt:        true,
        isZeroRated:     false,
      },

      // ─── Zero-Rated (Textile — 5th Schedule) ──────
      {
        itemCode:        'TXT-001',
        description:     'Cotton Fabric — Grey (per metre)',
        hsCategoryKey:   'cotton_fabric',
        quantity:        50,
        uom:             'MTR',
        unitPrice:       450.00,
        discount:        1000,
        isZeroRated:     true,
        isExempt:        false,
      },

      // ─── FED-Applicable Item (Soft Drinks) ────────
      {
        itemCode:        'BEV-001',
        description:     'Carbonated Soft Drink — 1.5L (Case of 12)',
        hsCategoryKey:   'soft_drinks',
        quantity:        5,
        uom:             'CASE',
        unitPrice:       2160.00,
        discount:        0,
        gstRate:         18,
        isExempt:        false,
        isZeroRated:     false,
        fedRate:         13,   // Federal Excise Duty on aerated beverages
        furtherTaxRate:  isRegistered ? 0 : 3,
      },

      // ─── Provincial Sales Tax (Punjab PRA) ────────
      {
        itemCode:        'SVC-001',
        description:     'Distribution & Logistics Service Fee',
        hsCategoryKey:   'services',
        quantity:        1,
        uom:             'NOS',
        unitPrice:       25000.00,
        discount:        0,
        gstRate:         0,      // No federal GST on services in Punjab
        isExempt:        false,
        isZeroRated:     false,
        provincialAuthority: 'PRA',
        provincialTaxRate:   16,
      },

      // ─── Multi-Pack Retail Item ───────────────────
      {
        itemCode:        'RETAIL-001',
        description:     'Biscuit Variety Pack (Bundle of 10 packs)',
        hsCategoryKey:   'biscuits',
        quantity:        8,
        uom:             'BUNDLE',
        unitPrice:       850.00,
        discount:        200,
        gstRate:         18,
        isExempt:        false,
        isZeroRated:     false,
        furtherTaxRate:  isRegistered ? 0 : 3,
      },

      // ─── Pharmaceutical (Exempt) ──────────────────
      {
        itemCode:        'PHARMA-001',
        description:     'General Medicine — Paracetamol 500mg (Box of 100)',
        hsCategoryKey:   'medicine_general',
        quantity:        10,
        uom:             'BOX',
        unitPrice:       350.00,
        discount:        0,
        isExempt:        true,
        isZeroRated:     false,
      },
    ],
  };
}
