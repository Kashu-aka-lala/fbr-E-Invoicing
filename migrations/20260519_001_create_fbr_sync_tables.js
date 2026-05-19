/**
 * Migration: Create FBR Invoice Sync Log
 * ═══════════════════════════════════════
 * Primary audit table for tracking every invoice submission
 * to the FBR DI API, including request/response payloads,
 * sync status, and retry metadata.
 */
export function up(knex) {
  return knex.schema

    // ─── Invoice Sync Log ──────────────────────────────
    .createTable('fbr_invoice_sync_log', (t) => {
      t.uuid('id').primary().defaultTo(knex.fn.uuid());
      t.string('idempotency_key', 128).notNullable().unique()
        .comment('SHA-256 hash of invoice identifiers to prevent duplicate submissions');

      // Invoice reference
      t.string('internal_invoice_id', 64).notNullable().index();
      t.string('invoice_number', 64).notNullable();
      t.enum('invoice_type', ['SI', 'SRI', 'DBI', 'DBNI', 'CDN', 'DDN']).notNullable()
        .comment('SI=Sales Invoice, SRI=Sales Return, DBI=Debit Invoice, etc.');

      // FBR response fields
      t.string('irn', 128).nullable().comment('Invoice Registration Number from FBR');
      t.string('usin', 128).nullable().comment('Unique Sales Invoice Number from FBR');
      t.text('qr_code_data').nullable().comment('QR code data string returned by FBR');
      t.text('qr_code_image_path').nullable().comment('Local file path to generated QR image');

      // Sync status
      t.enum('sync_status', [
        'FBR_Queued',
        'FBR_Submitted',
        'FBR_Accepted',
        'FBR_Rejected',
        'FBR_Pending_Retry',
        'FBR_Failed',
        'FBR_Cancelled'
      ]).notNullable().defaultTo('FBR_Queued').index();

      // Request / Response payloads (full JSON for audit)
      t.jsonb('request_payload').notNullable();
      t.jsonb('response_payload').nullable();
      t.text('error_message').nullable();
      t.integer('http_status_code').nullable();

      // Retry tracking
      t.integer('retry_count').notNullable().defaultTo(0);
      t.integer('max_retries').notNullable().defaultTo(5);
      t.timestamp('next_retry_at').nullable();
      t.timestamp('last_attempted_at').nullable();

      // Environment context
      t.enum('environment', ['sandbox', 'production']).notNullable().defaultTo('sandbox');
      t.string('scenario_number', 8).nullable().comment('For FBR scenario testing (SN001–SN028)');

      // Buyer info snapshot
      t.string('buyer_ntn', 32).nullable();
      t.string('buyer_strn', 32).nullable();
      t.string('buyer_name', 256).nullable();

      // Financial summary
      t.decimal('total_exclusive_amount', 18, 2).notNullable().defaultTo(0);
      t.decimal('total_tax_amount', 18, 2).notNullable().defaultTo(0);
      t.decimal('total_inclusive_amount', 18, 2).notNullable().defaultTo(0);

      // Timestamps
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    })

    // ─── Invoice Line Items Log ────────────────────────
    .createTable('fbr_invoice_line_items', (t) => {
      t.uuid('id').primary().defaultTo(knex.fn.uuid());
      t.uuid('sync_log_id').notNullable()
        .references('id').inTable('fbr_invoice_sync_log')
        .onDelete('CASCADE');

      t.integer('line_number').notNullable();
      t.string('item_code', 64).nullable();
      t.string('item_description', 512).notNullable();
      t.string('hs_code', 16).notNullable().comment('8-digit HS/PCT code');
      t.string('original_uom', 32).notNullable().comment('Original unit (Carton, Box, etc.)');
      t.string('fbr_uom', 32).notNullable().comment('FBR-compliant base unit (PCS, KGS, etc.)');
      t.decimal('original_quantity', 18, 4).notNullable();
      t.decimal('converted_quantity', 18, 4).notNullable();
      t.decimal('unit_price', 18, 4).notNullable();
      t.decimal('discount', 18, 2).notNullable().defaultTo(0);
      t.decimal('exclusive_amount', 18, 2).notNullable();
      t.decimal('gst_rate', 5, 2).notNullable().defaultTo(18.00);
      t.decimal('gst_amount', 18, 2).notNullable();
      t.decimal('further_tax_rate', 5, 2).notNullable().defaultTo(0);
      t.decimal('further_tax_amount', 18, 2).notNullable().defaultTo(0);
      t.decimal('extra_tax_amount', 18, 2).notNullable().defaultTo(0);
      t.decimal('fed_amount', 18, 2).notNullable().defaultTo(0);
      t.decimal('provincial_tax_amount', 18, 2).notNullable().defaultTo(0);
      t.string('provincial_tax_authority', 8).nullable().comment('PRA, SRB, BRA, KPRA');
      t.decimal('inclusive_amount', 18, 2).notNullable();

      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    })

    // ─── API Request Audit Trail ───────────────────────
    .createTable('fbr_api_audit_log', (t) => {
      t.uuid('id').primary().defaultTo(knex.fn.uuid());
      t.uuid('sync_log_id').nullable()
        .references('id').inTable('fbr_invoice_sync_log')
        .onDelete('SET NULL');

      t.string('http_method', 10).notNullable();
      t.text('endpoint_url').notNullable();
      t.jsonb('request_headers').nullable();
      t.jsonb('request_body').nullable();
      t.integer('response_status').nullable();
      t.jsonb('response_headers').nullable();
      t.jsonb('response_body').nullable();
      t.integer('response_time_ms').nullable();
      t.text('error_stack').nullable();

      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    });
}

export function down(knex) {
  return knex.schema
    .dropTableIfExists('fbr_api_audit_log')
    .dropTableIfExists('fbr_invoice_line_items')
    .dropTableIfExists('fbr_invoice_sync_log');
}
