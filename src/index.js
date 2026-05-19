/**
 * FBR Digital Invoicing Integration Service
 * ══════════════════════════════════════════
 * Express.js REST API server providing:
 *   - Invoice submission endpoints (single & bulk)
 *   - Scenario testing endpoints
 *   - Sync status & monitoring endpoints
 *   - Retry management
 *   - QR code retrieval
 *
 * PRAL DI API v1.12 — Pakistan Revenue Automation Ltd.
 *
 * @version 1.0.0
 * @author FBR DI Integration Service
 */

import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';

import config, { validateConfig } from './config/index.js';
import logger from './utils/logger.js';
import tokenManager from './auth/tokenManager.js';
import { processInvoice, getInvoiceStatus, getSyncStats, cancelQueuedInvoice } from './sync/manager.js';
import { buildScenarioPayload, listScenarios } from './payloads/factory.js';
import { startRetryWorker, runRetryOnce } from './sync/retryWorker.js';
import { runScenario, runAllScenarios } from './testing/scenarioRunner.js';

// ─── Validate Configuration ─────────────────────────
validateConfig();

// ─── Express App Setup ──────────────────────────────
const app = express();

app.use(helmet({
  contentSecurityPolicy: false,
}));
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 60 * 1000,    // 1 minute
  max: 60,                 // 60 requests per minute
  message: { error: 'Rate limit exceeded. Max 60 requests per minute.' },
});
app.use('/api/', limiter);

// Request logging middleware
app.use((req, _res, next) => {
  logger.debug(`${req.method} ${req.url}`, { ip: req.ip });
  next();
});

// ═══════════════════════════════════════════════════════
// ROUTES
// ═══════════════════════════════════════════════════════

// ─── Health Check ───────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'fbr-di-integration',
    environment: config.fbr.env,
    baseUrl: config.fbr.baseUrl,
    timestamp: new Date().toISOString(),
  });
});

// ─── Submit Single Invoice ──────────────────────────
app.post('/api/invoice/submit', async (req, res) => {
  try {
    const invoiceData = req.body;

    if (!invoiceData.invoiceNumber || !invoiceData.items?.length) {
      return res.status(400).json({
        error: 'Invalid invoice data. Required: invoiceNumber, items[]',
      });
    }

    const result = await processInvoice(invoiceData);
    const statusCode = result.success ? 200 : result.blocked ? 409 : 502;

    res.status(statusCode).json(result);

  } catch (error) {
    logger.error('Invoice submission endpoint error', { error: error.message });
    res.status(500).json({ error: error.message });
  }
});

// ─── Invoice Status ─────────────────────────────────
app.get('/api/invoice/status/:invoiceNumber', async (req, res) => {
  try {
    const status = await getInvoiceStatus(req.params.invoiceNumber);

    if (!status) {
      return res.status(404).json({ error: 'Invoice not found in sync log' });
    }

    res.json(status);

  } catch (error) {
    logger.error('Invoice status endpoint error', { error: error.message });
    res.status(500).json({ error: error.message });
  }
});

// ─── Cancel Queued Invoice ──────────────────────────
app.post('/api/invoice/cancel/:syncLogId', async (req, res) => {
  try {
    await cancelQueuedInvoice(req.params.syncLogId);
    res.json({ success: true, message: 'Invoice cancelled' });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// ─── Sync Statistics ────────────────────────────────
app.get('/api/sync/stats', async (_req, res) => {
  try {
    const stats = await getSyncStats();
    res.json({ environment: config.fbr.env, stats });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ─── Trigger Retry Worker Manually ──────────────────
app.post('/api/sync/retry', async (_req, res) => {
  try {
    await runRetryOnce();
    res.json({ success: true, message: 'Retry cycle completed' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ─── Scenario Testing Endpoints ─────────────────────

// List all available scenarios
app.get('/api/scenarios', (_req, res) => {
  res.json({
    environment: config.fbr.env,
    scenarios: listScenarios(),
  });
});

// Build (dry-run) a scenario payload without submitting
app.get('/api/scenarios/:scenarioNumber/preview', (req, res) => {
  try {
    const result = buildScenarioPayload(req.params.scenarioNumber);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Submit a scenario to FBR sandbox
app.post('/api/scenarios/:scenarioNumber/submit', async (req, res) => {
  try {
    if (config.fbr.isProduction) {
      return res.status(403).json({
        error: 'Scenario testing is only available in sandbox environment',
      });
    }

    const result = await runScenario(req.params.scenarioNumber.toUpperCase());
    res.json(result);

  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Run all scenarios
app.post('/api/scenarios/run-all', async (_req, res) => {
  try {
    if (config.fbr.isProduction) {
      return res.status(403).json({
        error: 'Scenario testing is only available in sandbox environment',
      });
    }

    const results = await runAllScenarios();
    res.json({ results });

  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ─── Token Management ───────────────────────────────
app.put('/api/auth/token', (req, res) => {
  try {
    const { token } = req.body;
    tokenManager.updateToken(token);
    res.json({ success: true, message: 'PRAL token updated' });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// ─── Static QR Code Files & Public Dashboard UI ─────
app.use('/qr-codes', express.static('qr-codes'));
app.use(express.static('public'));

// ─── 404 Handler ────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// ─── Error Handler ──────────────────────────────────
app.use((err, _req, res, _next) => {
  logger.error('Unhandled error', { error: err.message, stack: err.stack });
  res.status(500).json({ error: 'Internal server error' });
});

// ═══════════════════════════════════════════════════════
// START SERVER
// ═══════════════════════════════════════════════════════

const PORT = config.server.port;

app.listen(PORT, () => {
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║   UAN FBR Digital Invoicing Integration Service         ║');
  console.log('║   PRAL DI API v1.12                                    ║');
  console.log('╠══════════════════════════════════════════════════════════╣');
  console.log(`║   Server:      http://localhost:${PORT}${' '.repeat(25 - String(PORT).length)}║`);
  console.log(`║   Environment: ${config.fbr.env.toUpperCase().padEnd(41)}║`);
  console.log(`║   API Base:    ${config.fbr.baseUrl.padEnd(41)}║`);
  console.log(`║   Company:     ${config.company.name.substring(0, 41).padEnd(41)}║`);
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log('');

  logger.info(`FBR DI service started on port ${PORT}`, {
    environment: config.fbr.env,
    apiBase: config.fbr.baseUrl,
  });

  // Start the background retry worker
  if (config.fbr.isProduction || process.env.ENABLE_RETRY_WORKER === 'true') {
    startRetryWorker();
  } else {
    logger.info('Retry worker disabled in sandbox mode. Set ENABLE_RETRY_WORKER=true to enable.');
  }
});

export default app;
