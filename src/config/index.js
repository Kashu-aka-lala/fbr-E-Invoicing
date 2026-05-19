import 'dotenv/config';

/**
 * Configuration Manager
 * ═════════════════════
 * Centralizes all environment configuration and provides
 * a clean toggle between FBR sandbox and production environments.
 */

const FBR_ENV = process.env.FBR_ENV || 'sandbox';

const ENDPOINTS = {
  sandbox: process.env.FBR_SANDBOX_URL || 'https://gw-sandbox.fbr.gov.pk/di/api/v1',
  production: process.env.FBR_PRODUCTION_URL || 'https://gw.fbr.gov.pk/di/api/v1',
};

const config = {
  // ─── FBR Environment ──────────────────────────────
  fbr: {
    env: FBR_ENV,
    baseUrl: ENDPOINTS[FBR_ENV],
    token: process.env.PRAL_SECURITY_TOKEN || '',
    isSandbox: FBR_ENV === 'sandbox',
    isProduction: FBR_ENV === 'production',

    endpoints: {
      submitInvoice: '/api/InvoiceSubmit',
      submitBulk: '/api/BulkInvoiceSubmit',
      getInvoice: '/api/InvoiceGet',
      cancelInvoice: '/api/InvoiceCancel',
    },
  },

  // ─── Company Master Data ──────────────────────────
  company: {
    ntn: process.env.COMPANY_NTN || 'YOUR_NTN',
    strn: process.env.COMPANY_STRN || 'YOUR_STRN',
    name: process.env.COMPANY_NAME || 'YOUR_BUSINESS_NAME',
    province: process.env.COMPANY_PROVINCE || 'Punjab',
    address: process.env.COMPANY_ADDRESS || 'YOUR_ADDRESS',
    phone: process.env.COMPANY_PHONE || 'YOUR_PHONE',
    email: process.env.COMPANY_EMAIL || 'YOUR_EMAIL',
  },

  // ─── Database ─────────────────────────────────────
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    name: process.env.DB_NAME || 'fbr_di_integration',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
  },

  // ─── Server ───────────────────────────────────────
  server: {
    port: parseInt(process.env.PORT || '3500'),
    nodeEnv: process.env.NODE_ENV || 'development',
  },

  // ─── Retry Configuration ─────────────────────────
  retry: {
    maxAttempts: parseInt(process.env.MAX_RETRY_ATTEMPTS || '5'),
    intervalMs: parseInt(process.env.RETRY_INTERVAL_MS || '30000'),
    cronSchedule: process.env.SYNC_CRON_SCHEDULE || '*/5 * * * *',
  },

  // ─── Tax Defaults ─────────────────────────────────
  tax: {
    standardGstRate: 18.0,
    furtherTaxRate: 3.0,     // Applies to sales to unregistered persons
    extraTaxRate: 0.0,
    fedRate: 0.0,
    provincialRates: {
      PRA: 16.0,   // Punjab Revenue Authority
      SRB: 13.0,   // Sindh Revenue Board
      BRA: 15.0,   // Balochistan Revenue Authority
      KPRA: 15.0,  // Khyber Pakhtunkhwa Revenue Authority
    },
  },
};

/**
 * Validates critical configuration at startup.
 * Throws if required values are missing.
 */
export function validateConfig() {
  const errors = [];

  if (!config.fbr.token || config.fbr.token === 'your_pral_security_token_here') {
    errors.push('PRAL_SECURITY_TOKEN is not configured');
  }
  if (config.company.ntn === 'YOUR_NTN') {
    errors.push('COMPANY_NTN is not configured');
  }
  if (config.company.strn === 'YOUR_STRN') {
    errors.push('COMPANY_STRN is not configured');
  }

  if (errors.length > 0) {
    console.warn('⚠️  Configuration warnings:\n  - ' + errors.join('\n  - '));
    if (config.fbr.isProduction) {
      throw new Error('Cannot start in production with incomplete configuration');
    }
  }

  return true;
}

export default config;
