/**
 * FBR Scenario Testing Runner
 * ═══════════════════════════
 * Executes the mandatory FBR scenario testing suite (SN001–SN028).
 * This must be completed successfully in the sandbox environment
 * before your production token is activated via IRIS 2.0.
 *
 * Usage:
 *   npm run test:scenarios                     (run all)
 *   node src/testing/scenarioRunner.js SN001   (run specific)
 */

import { buildScenarioPayload, listScenarios } from '../payloads/factory.js';
import { processInvoice } from '../sync/manager.js';
import logger from '../utils/logger.js';
import config from '../config/index.js';

/**
 * Run a single scenario test.
 *
 * @param {string} scenarioNumber - e.g., 'SN001'
 * @returns {Object} Test result
 */
async function runScenario(scenarioNumber) {
  const startTime = Date.now();

  console.log(`\n${'═'.repeat(60)}`);
  console.log(`  📋 Scenario: ${scenarioNumber}`);
  console.log(`  🌐 Environment: ${config.fbr.env.toUpperCase()}`);
  console.log(`${'═'.repeat(60)}`);

  try {
    // Build the payload (validates data transformation)
    const built = buildScenarioPayload(scenarioNumber);

    console.log(`\n  ✅ Payload built successfully`);
    console.log(`     Invoice: ${built.payload.InvoiceNumber}`);
    console.log(`     Items: ${built.payload.Items.length}`);
    console.log(`     Total Exclusive: PKR ${built.totals.totalExclusiveAmount.toLocaleString()}`);
    console.log(`     Total Tax: PKR ${built.totals.totalTaxAmount.toLocaleString()}`);
    console.log(`     Total Inclusive: PKR ${built.totals.totalInclusiveAmount.toLocaleString()}`);

    // Log detailed item breakdown
    console.log(`\n  📦 Line Items:`);
    built.processedItems.forEach((item, i) => {
      console.log(`     ${i + 1}. ${item.ItemName}`);
      console.log(`        HS: ${item.PCTCode} | ${item._meta.originalQty} ${item._meta.originalUom} → ${item._meta.convertedQty} ${item._meta.convertedUnit}`);
      console.log(`        Price: PKR ${item.Rate}/unit | Tax: ${item.SalesTaxRate}% GST + ${item.FurtherTaxRate}% FT`);
      console.log(`        Amount: PKR ${item.TotalAmount.toLocaleString()}`);
    });

    // Submit to FBR (sandbox)
    console.log(`\n  🚀 Submitting to FBR ${config.fbr.env}...`);

    // Build fresh invoice data from the scenario
    const scenarios = await import(`../payloads/scenarios/${scenarioNumber}.js`);
    const invoiceData = scenarios.default();
    
    // Append timestamp suffix in sandbox to avoid duplicate checks blocking runs
    if (config.fbr.isSandbox) {
      invoiceData.invoiceNumber = `${invoiceData.invoiceNumber}-${Date.now().toString().slice(-4)}`;
    }

    const result = await processInvoice(invoiceData, { scenarioNumber });

    const elapsed = Date.now() - startTime;

    if (result.success) {
      console.log(`\n  ✅ PASSED — ${scenarioNumber}`);
      console.log(`     IRN: ${result.irn}`);
      console.log(`     USIN: ${result.usin}`);
      if (result.qrCode) {
        console.log(`     QR Code: ${result.qrCode.filePath}`);
      }
    } else if (result.blocked) {
      console.log(`\n  ⏭️  SKIPPED — ${scenarioNumber} (duplicate: ${result.reason})`);
    } else {
      console.log(`\n  ❌ FAILED — ${scenarioNumber}`);
      console.log(`     Status: ${result.status}`);
      console.log(`     Errors: ${result.errors?.join('; ')}`);
      console.log(`     Retryable: ${result.retryable}`);
    }

    console.log(`     Duration: ${elapsed}ms`);

    return {
      scenario: scenarioNumber,
      success: result.success,
      blocked: result.blocked || false,
      elapsed,
      result,
    };

  } catch (error) {
    console.log(`\n  💥 ERROR — ${scenarioNumber}`);
    console.log(`     ${error.message}`);

    return {
      scenario: scenarioNumber,
      success: false,
      error: error.message,
      elapsed: Date.now() - startTime,
    };
  }
}

/**
 * Run all registered scenarios.
 */
async function runAllScenarios() {
  console.log('\n');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║   FBR Digital Invoicing — Scenario Testing Suite        ║');
  console.log('║   PRAL DI API v1.12                                    ║');
  console.log(`║   Environment: ${config.fbr.env.toUpperCase().padEnd(41)}║`);
  console.log('╚══════════════════════════════════════════════════════════╝');

  const scenarios = listScenarios();
  const results = [];

  for (const { scenarioNumber } of scenarios) {
    try {
      const result = await runScenario(scenarioNumber);
      results.push(result);
    } catch (error) {
      results.push({
        scenario: scenarioNumber,
        success: false,
        error: error.message,
      });
    }
  }

  // ─── Summary ──────────────────────────────────────
  console.log('\n\n');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║                  TEST RESULTS SUMMARY                   ║');
  console.log('╚══════════════════════════════════════════════════════════╝');

  const passed = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success && !r.blocked).length;
  const skipped = results.filter(r => r.blocked).length;

  results.forEach(r => {
    const icon = r.success ? '✅' : r.blocked ? '⏭️ ' : '❌';
    console.log(`  ${icon} ${r.scenario} — ${r.success ? 'PASSED' : r.blocked ? 'SKIPPED' : 'FAILED'}`);
  });

  console.log(`\n  Total: ${results.length} | Passed: ${passed} | Failed: ${failed} | Skipped: ${skipped}`);
  console.log('');

  return results;
}

// ─── CLI Execution ──────────────────────────────────
const args = process.argv.slice(2);

if (args.length > 0) {
  // Run specific scenario(s)
  (async () => {
    for (const sn of args) {
      await runScenario(sn.toUpperCase());
    }
    process.exit(0);
  })();
} else if (process.argv[1]?.includes('scenarioRunner')) {
  // Run all scenarios
  (async () => {
    await runAllScenarios();
    process.exit(0);
  })();
}

export { runScenario, runAllScenarios };
export default { runScenario, runAllScenarios };
