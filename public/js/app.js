/**
 * FBR Digital Invoicing — Dashboard Frontend
 * ═══════════════════════════════════════════
 */

const API = '';
let lineItemCount = 0;
let startTime = Date.now();

// ─── Init ────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  refreshDashboard();
  loadScenarios();
  addLineItem();
  generateNewInvoiceNumber();
  setInterval(updateUptime, 1000);

  // Attach programmatic listeners for navigation and settings to prevent CSP blocks
  document.querySelectorAll('.sidebar-nav .nav-item').forEach(item => {
    item.addEventListener('click', () => {
      const page = item.getAttribute('data-page');
      if (page) showPage(page);
    });
  });

  // Action buttons
  document.getElementById('btn-refresh')?.addEventListener('click', refreshDashboard);
  document.getElementById('btn-new-invoice')?.addEventListener('click', () => showPage('invoice'));
  document.getElementById('btnRunAll')?.addEventListener('click', submitAllScenarios);
  document.getElementById('inv-buyer-type')?.addEventListener('change', toggleBuyerFields);
  document.getElementById('btn-add-item')?.addEventListener('click', addLineItem);
  document.getElementById('btn-submit-invoice')?.addEventListener('click', submitInvoice);
  document.getElementById('btn-inspect')?.addEventListener('click', inspectPayload);
  document.getElementById('btn-update-token')?.addEventListener('click', updateToken);

  // Modal setup
  const overlay = document.getElementById('modalOverlay');
  if (overlay) {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });
  }
  document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
});

function generateNewInvoiceNumber() {
  const num = 'INV-2026-' + Math.floor(1000 + Math.random() * 9000);
  const el = document.getElementById('inv-number');
  if (el) el.value = num;
}

// ─── Navigation ──────────────────────────────────
function showPage(page) {
  document.querySelectorAll('.page-section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById(`page-${page}`)?.classList.add('active');
  document.querySelector(`.nav-item[data-page="${page}"]`)?.classList.add('active');
}

// ─── Dashboard ───────────────────────────────────
async function refreshDashboard() {
  try {
    const health = await api('/health');
    document.getElementById('apiEnv').textContent = health.environment?.toUpperCase() || 'SANDBOX';
    document.getElementById('apiUrl').textContent = health.baseUrl || '—';
    document.getElementById('apiStatus').innerHTML = '● Online';
    document.getElementById('apiStatus').className = 'value badge badge-success';

    const envBadge = document.getElementById('envBadge');
    const envText = document.getElementById('envText');
    if (health.environment === 'production') {
      envBadge.className = 'env-badge production';
      envText.textContent = 'PRODUCTION';
    } else {
      envBadge.className = 'env-badge sandbox';
      envText.textContent = 'SANDBOX';
    }
  } catch (e) {
    document.getElementById('apiStatus').innerHTML = '● Offline';
    document.getElementById('apiStatus').className = 'value badge badge-danger';
  }

  try {
    const stats = await api('/api/sync/stats');
    const s = stats.stats || {};
    document.getElementById('stat-total').textContent = Object.values(s).reduce((a, b) => a + b, 0);
    document.getElementById('stat-accepted').textContent = s.FBR_Accepted || 0;
    document.getElementById('stat-pending').textContent = (s.FBR_Pending_Retry || 0) + (s.FBR_Queued || 0);
    document.getElementById('stat-failed').textContent = (s.FBR_Failed || 0) + (s.FBR_Rejected || 0);
    document.getElementById('authStatus').innerHTML = '<span class="badge badge-success">Configured</span>';
    document.getElementById('retryStatus').textContent = stats.environment === 'production' ? 'Active' : 'Disabled (Sandbox)';
  } catch (e) {
    document.getElementById('authStatus').innerHTML = '<span class="badge badge-warning">Check .env</span>';
  }
  animateCounters();
}

function updateUptime() {
  const s = Math.floor((Date.now() - startTime) / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  document.getElementById('serverUptime').textContent = `${h}h ${m % 60}m ${s % 60}s`;
}

function animateCounters() {
  document.querySelectorAll('.stat-value').forEach(el => {
    const final = parseInt(el.textContent) || 0;
    if (final === 0) return;
    let current = 0;
    const step = Math.max(1, Math.floor(final / 20));
    const timer = setInterval(() => {
      current += step;
      if (current >= final) { el.textContent = final; clearInterval(timer); }
      else el.textContent = current;
    }, 30);
  });
}

// ─── Scenarios ───────────────────────────────────
async function loadScenarios() {
  try {
    const data = await api('/api/scenarios');
    const grid = document.getElementById('scenariosGrid');
    const select = document.getElementById('inspectScenario');
    grid.innerHTML = '';
    data.scenarios.forEach(sc => {
      const card = document.createElement('div');
      card.className = 'scenario-card';
      card.id = `sc-${sc.scenarioNumber}`;
      card.innerHTML = `
        <span class="sn-badge">${sc.scenarioNumber}</span>
        <div class="sn-info"><h4>${sc.description}</h4></div>
        <div class="sn-actions">
          <button class="btn btn-secondary btn-sm btn-preview">Preview</button>
          <button class="btn btn-primary btn-sm btn-submit">Submit</button>
        </div>`;
      
      card.querySelector('.btn-preview').addEventListener('click', () => previewScenario(sc.scenarioNumber));
      card.querySelector('.btn-submit').addEventListener('click', () => submitScenario(sc.scenarioNumber));
      grid.appendChild(card);

      select.innerHTML += `<option value="${sc.scenarioNumber}">${sc.scenarioNumber} — ${sc.description}</option>`;
    });
    document.getElementById('stat-scenarios').textContent = data.scenarios.length;
  } catch (e) {
    document.getElementById('scenariosGrid').innerHTML = '<p style="color:var(--red);padding:20px">Failed to load scenarios. Is the server running?</p>';
  }
}

async function previewScenario(sn) {
  try {
    toast('Generating payload...', 'info');
    const data = await api(`/api/scenarios/${sn}/preview`);
    openModal(`${sn} — Payload Preview`, `
      <div class="tax-breakdown" style="margin-bottom:16px">
        <div class="tax-row"><span class="label">Invoice Number</span><span class="value">${data.payload.InvoiceNumber}</span></div>
        <div class="tax-row"><span class="label">Items</span><span class="value">${data.payload.Items.length}</span></div>
        <div class="tax-row"><span class="label">Total Exclusive</span><span class="value">PKR ${fmt(data.totals.totalExclusiveAmount)}</span></div>
        <div class="tax-row"><span class="label">Total GST (18%)</span><span class="value" style="color:var(--accent)">PKR ${fmt(data.totals.totalGst)}</span></div>
        <div class="tax-row"><span class="label">Further Tax</span><span class="value" style="color:var(--amber)">PKR ${fmt(data.totals.totalFurtherTax)}</span></div>
        <div class="tax-row"><span class="label">FED</span><span class="value">PKR ${fmt(data.totals.totalFed)}</span></div>
        <div class="tax-row"><span class="label">Provincial Tax</span><span class="value">PKR ${fmt(data.totals.totalProvincialTax)}</span></div>
        <div class="tax-row total"><span class="label">Total Inclusive</span><span class="value">PKR ${fmt(data.totals.totalInclusiveAmount)}</span></div>
      </div>
      <h4 style="margin-bottom:10px;font-size:13px;color:var(--text-secondary)">📦 Line Items (with UOM conversion)</h4>
      ${data.processedItems.map((item, i) => `
        <div class="item-row">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <strong style="font-size:13px">${i+1}. ${item.ItemName}</strong>
            <span class="badge badge-info" style="font-family:'JetBrains Mono',monospace">${item.PCTCode}</span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;font-size:12px;color:var(--text-secondary)">
            <div>UOM: ${item._meta.originalQty} ${item._meta.originalUom} → <strong style="color:var(--green)">${item._meta.convertedQty} ${item._meta.convertedUnit}</strong></div>
            <div>Rate: PKR ${fmt(item.Rate)}/${item.UOM}</div>
            <div>Total: <strong style="color:var(--text-primary)">PKR ${fmt(item.TotalAmount)}</strong></div>
          </div>
        </div>
      `).join('')}
      <details style="margin-top:16px">
        <summary style="cursor:pointer;font-size:13px;color:var(--accent)">View Raw JSON Payload</summary>
        <div class="json-viewer" style="margin-top:10px">${syntaxHighlight(JSON.stringify(data.payload, null, 2))}</div>
      </details>
    `);
  } catch (e) {
    toast('Failed to preview: ' + e.message, 'error');
  }
}

async function submitScenario(sn) {
  const card = document.getElementById(`sc-${sn}`);
  const btn = card?.querySelector('.btn-primary');
  if (btn) { btn.disabled = true; btn.innerHTML = '<div class="spinner"></div>'; }

  try {
    toast(`Submitting ${sn} to FBR sandbox...`, 'info');
    const data = await api(`/api/scenarios/${sn}/submit`, 'POST');
    if (data.success || data.result?.success) {
      toast(`${sn} — PASSED ✅`, 'success');
      if (card) card.style.borderColor = 'var(--green)';
    } else if (data.result?.blocked || data.blocked) {
      toast(`${sn} — Skipped (duplicate)`, 'info');
      if (card) card.style.borderColor = 'var(--amber)';
    } else {
      toast(`${sn} — ${data.result?.errors?.join('; ') || data.error || 'Failed'}`, 'error');
      if (card) card.style.borderColor = 'var(--red)';
    }
  } catch (e) {
    toast(`${sn} — Error: ${e.message}`, 'error');
    if (card) card.style.borderColor = 'var(--red)';
  }

  if (btn) { btn.disabled = false; btn.innerHTML = 'Submit'; }
  refreshDashboard();
}

async function submitAllScenarios() {
  const btn = document.getElementById('btnRunAll');
  btn.disabled = true; btn.innerHTML = '<div class="spinner"></div> Running...';
  toast('Running all scenarios...', 'info');
  try {
    const data = await api('/api/scenarios/run-all', 'POST');
    const passed = data.results?.filter(r => r.success).length || 0;
    const total = data.results?.length || 0;
    toast(`Complete: ${passed}/${total} scenarios passed`, passed === total ? 'success' : 'error');
    openModal('Scenario Results', data.results.map(r => `
      <div class="tax-row">
        <span class="label">${r.scenario}</span>
        <span class="value">${r.success ? '<span class="badge badge-success">PASSED</span>' : r.blocked ? '<span class="badge badge-warning">SKIPPED</span>' : '<span class="badge badge-danger">FAILED</span>'}</span>
      </div>
    `).join(''));
  } catch (e) {
    toast('Failed: ' + e.message, 'error');
  }
  btn.disabled = false; btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><polygon points="5 3 19 12 5 21 5 3"/></svg> Run All Scenarios';
  refreshDashboard();
}

// ─── Payload Inspector ───────────────────────────
async function inspectPayload() {
  const sn = document.getElementById('inspectScenario').value;
  if (!sn) { toast('Select a scenario first', 'error'); return; }
  try {
    const data = await api(`/api/scenarios/${sn}/preview`);
    document.getElementById('inspectorPanels').style.display = 'grid';
    document.getElementById('requestPayload').innerHTML = syntaxHighlight(JSON.stringify(data.payload, null, 2));
    document.getElementById('computedTotals').innerHTML = `
      <h4 style="font-size:13px;margin-bottom:12px;color:var(--text-secondary)">Invoice Totals</h4>
      <div class="tax-breakdown">
        ${Object.entries(data.totals).map(([k,v]) => `<div class="tax-row${k==='totalInclusiveAmount'?' total':''}"><span class="label">${k.replace(/([A-Z])/g,' $1').trim()}</span><span class="value">PKR ${fmt(v)}</span></div>`).join('')}
      </div>`;
    document.getElementById('processedItemsList').innerHTML = `
      <h4 style="font-size:13px;margin-bottom:12px;color:var(--text-secondary)">Processed Items (${data.processedItems.length})</h4>
      ${data.processedItems.map((item,i) => `
        <div class="item-row">
          <div style="font-size:12px"><strong>${i+1}.</strong> ${item.ItemName} — <span style="color:var(--cyan)">${item.PCTCode}</span></div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:4px">
            ${item._meta.originalQty} ${item._meta.originalUom} → ${item._meta.convertedQty} ${item._meta.convertedUnit} @ PKR ${fmt(item.Rate)} | GST: ${item.SalesTaxRate}% | FT: ${item.FurtherTaxRate}% | Total: PKR ${fmt(item.TotalAmount)}
          </div>
        </div>`).join('')}`;
    toast(`Inspected ${sn} payload`, 'success');
  } catch (e) {
    toast('Failed: ' + e.message, 'error');
  }
}

// ─── Invoice Builder ─────────────────────────────
function addLineItem() {
  lineItemCount++;
  const n = lineItemCount;
  const container = document.getElementById('lineItemsContainer');
  const div = document.createElement('div');
  div.className = 'item-row';
  div.id = `item-row-${n}`;
  div.innerHTML = `
    <div class="item-row-header">
      <h4>Item #${n}</h4>
      <button class="remove-item" type="button">✕</button>
    </div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">Description</label><input class="form-input item-desc" placeholder="Product name" value="Sample Product ${n}"></div>
      <div class="form-group"><label class="form-label">HS Category</label>
        <select class="form-select item-hs">
          <option value="general_goods">General Goods</option>
          <option value="cooking_oil">Cooking Oil</option>
          <option value="detergent">Detergent</option>
          <option value="soap">Soap</option>
          <option value="soft_drinks">Soft Drinks</option>
          <option value="biscuits">Biscuits</option>
          <option value="wheat_flour">Wheat Flour (Exempt)</option>
          <option value="cotton_fabric">Cotton Fabric (Zero-Rated)</option>
          <option value="medicine_general">Medicine (Exempt)</option>
          <option value="cement">Cement</option>
          <option value="mobile_phone">Mobile Phone</option>
          <option value="services">Services</option>
        </select>
      </div>
    </div>
    <div class="form-row-3">
      <div class="form-group"><label class="form-label">Quantity</label><input class="form-input item-qty" type="number" value="10" min="1"></div>
      <div class="form-group"><label class="form-label">UOM</label>
        <select class="form-select item-uom">
          <option value="PCS">Pieces (PCS)</option>
          <option value="CARTON">Carton (24 pcs)</option>
          <option value="BOX">Box (12 pcs)</option>
          <option value="DOZEN">Dozen (12 pcs)</option>
          <option value="KGS">Kilograms</option>
          <option value="LTR">Litres</option>
          <option value="MTR">Metres</option>
          <option value="NOS">Numbers</option>
          <option value="MAUND">Maund (37.3 kg)</option>
        </select>
      </div>
      <div class="form-group"><label class="form-label">Unit Price (PKR)</label><input class="form-input item-price" type="number" value="1500" min="0" step="0.01"></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">Discount (PKR)</label><input class="form-input item-discount" type="number" value="0" min="0"></div>
      <div class="form-group"><label class="form-label">GST Rate (%)</label><input class="form-input item-gst" type="number" value="18" min="0" max="100" step="0.5"></div>
    </div>
  `;

  // Attach programmatic listeners to bypass CSP blocks
  div.querySelector('.remove-item').addEventListener('click', () => {
    div.remove();
    updateTaxPreview();
  });

  div.querySelectorAll('input, select').forEach(input => {
    input.addEventListener('input', updateTaxPreview);
    input.addEventListener('change', updateTaxPreview);
  });

  container.appendChild(div);
  updateTaxPreview();
}

function getLineItems() {
  const items = [];
  document.querySelectorAll('.item-row').forEach(row => {
    items.push({
      description: row.querySelector('.item-desc')?.value || '',
      hsCategoryKey: row.querySelector('.item-hs')?.value || 'general_goods',
      quantity: parseFloat(row.querySelector('.item-qty')?.value) || 0,
      uom: row.querySelector('.item-uom')?.value || 'PCS',
      unitPrice: parseFloat(row.querySelector('.item-price')?.value) || 0,
      discount: parseFloat(row.querySelector('.item-discount')?.value) || 0,
      gstRate: parseFloat(row.querySelector('.item-gst')?.value) || 18,
    });
  });
  return items;
}

function updateTaxPreview() {
  const items = getLineItems();
  if (items.length === 0) {
    document.getElementById('taxPreviewPanel').innerHTML = '<p style="color:var(--text-muted);font-size:13px;text-align:center;padding:30px 0">Add items to see tax breakdown</p>';
    return;
  }

  const isReg = document.getElementById('inv-buyer-type').value === 'registered';
  // UOM conversion ratios for client-side preview
  const ratios = { CARTON: 24, BOX: 12, DOZEN: 12, CASE: 48, GROSS: 144, MAUND: 37.3242, PCS: 1, KGS: 1, LTR: 1, MTR: 1, NOS: 1 };

  let totalExcl = 0, totalGst = 0, totalFt = 0, totalIncl = 0, totalDisc = 0;
  let previewItems = '';

  items.forEach((item, i) => {
    const ratio = ratios[item.uom] || 1;
    const convQty = Math.round(item.quantity * ratio * 10000) / 10000;
    const convPrice = (item.unitPrice * item.quantity) / convQty;
    const excl = Math.round(convQty * convPrice * 100) / 100;
    const disc = Math.min(item.discount, excl);
    const taxable = excl - disc;
    const gst = Math.round(taxable * (item.gstRate / 100) * 100) / 100;
    const ft = !isReg ? Math.round(taxable * 0.03 * 100) / 100 : 0;
    const incl = taxable + gst + ft;

    totalExcl += excl; totalGst += gst; totalFt += ft; totalIncl += incl; totalDisc += disc;

    previewItems += `<div style="display:flex;justify-content:space-between;padding:4px 0;font-size:12px;border-bottom:1px solid var(--border)">
      <span style="color:var(--text-secondary)">${i+1}. ${item.description.substring(0,25)}${item.description.length>25?'...':''}</span>
      <span style="font-family:'JetBrains Mono',monospace">PKR ${fmt(incl)}</span>
    </div>`;
  });

  document.getElementById('taxPreviewPanel').innerHTML = `
    ${previewItems}
    <div class="tax-breakdown" style="margin-top:14px">
      <div class="tax-row"><span class="label">Subtotal</span><span class="value">PKR ${fmt(totalExcl)}</span></div>
      <div class="tax-row"><span class="label">Discount</span><span class="value" style="color:var(--red)">-PKR ${fmt(totalDisc)}</span></div>
      <div class="tax-row"><span class="label">GST (${items[0]?.gstRate || 18}%)</span><span class="value" style="color:var(--accent)">PKR ${fmt(totalGst)}</span></div>
      ${!isReg ? `<div class="tax-row"><span class="label">Further Tax (3%)</span><span class="value" style="color:var(--amber)">PKR ${fmt(totalFt)}</span></div>` : ''}
      <div class="tax-row total"><span class="label">Total Payable</span><span class="value">PKR ${fmt(totalIncl)}</span></div>
    </div>
    <div style="text-align:center;margin-top:12px">
      <span class="badge ${isReg ? 'badge-success' : 'badge-warning'}">${isReg ? '✓ Registered Buyer' : '⚠ Unregistered — Further Tax Applied'}</span>
    </div>
  `;
}

function toggleBuyerFields() {
  const isReg = document.getElementById('inv-buyer-type').value === 'registered';
  document.getElementById('buyerRegFields').style.display = isReg ? 'grid' : 'none';
  updateTaxPreview();
}

async function submitInvoice() {
  const items = getLineItems();
  if (items.length === 0) { toast('Add at least one line item', 'error'); return; }

  const isReg = document.getElementById('inv-buyer-type').value === 'registered';
  const invoiceData = {
    invoiceNumber: document.getElementById('inv-number').value,
    invoiceType: document.getElementById('inv-type').value,
    paymentMode: parseInt(document.getElementById('inv-payment').value),
    buyer: {
      ntn: document.getElementById('inv-buyer-ntn').value,
      strn: document.getElementById('inv-buyer-strn').value,
      name: document.getElementById('inv-buyer-name').value,
      address: document.getElementById('inv-buyer-addr').value,
      phone: document.getElementById('inv-buyer-phone').value,
      isRegistered: isReg,
    },
    items: items.map((item, i) => ({
      itemCode: `ITEM-${i+1}`,
      ...item,
      isExempt: false,
      isZeroRated: false,
      furtherTaxRate: isReg ? 0 : 3,
    })),
  };

  toast('Submitting invoice to FBR...', 'info');
  try {
    const result = await api('/api/invoice/submit', 'POST', invoiceData);
    if (result.success) {
      toast(`Invoice accepted! IRN: ${result.irn}`, 'success');
      generateNewInvoiceNumber(); // Automatically prepare next unique invoice number
      openModal('🎉 Invoice Accepted by FBR', `
        <div class="tax-breakdown">
          <div class="tax-row"><span class="label">IRN</span><span class="value" style="color:var(--green);font-family:'JetBrains Mono',monospace">${result.irn || 'N/A'}</span></div>
          <div class="tax-row"><span class="label">USIN</span><span class="value" style="font-family:'JetBrains Mono',monospace">${result.usin || 'N/A'}</span></div>
          <div class="tax-row"><span class="label">Total Amount</span><span class="value">PKR ${fmt(result.totals?.totalInclusiveAmount)}</span></div>
          <div class="tax-row"><span class="label">Processing Time</span><span class="value">${result.processingTimeMs}ms</span></div>
        </div>
        ${result.qrCode?.base64 ? `<div style="text-align:center;margin-top:20px"><img src="${result.qrCode.base64}" style="width:200px;border-radius:8px;border:1px solid var(--border)"><p style="font-size:12px;color:var(--text-muted);margin-top:8px">FBR QR Code v2.0</p></div>` : ''}
      `);
    } else if (result.blocked) {
      toast(`Blocked: ${result.reason}`, 'error');
    } else {
      toast(`Submission failed: ${result.errors?.join('; ') || result.status}`, 'error');
    }
    refreshDashboard();
  } catch (e) {
    toast('Error: ' + e.message, 'error');
  }
}

// ─── Settings ────────────────────────────────────
async function updateToken() {
  const token = document.getElementById('cfg-token').value;
  if (!token) { toast('Enter a token', 'error'); return; }
  try {
    await api('/api/auth/token', 'PUT', { token });
    toast('PRAL token updated successfully', 'success');
    document.getElementById('cfg-token').value = '';
    refreshDashboard();
  } catch (e) {
    toast('Failed: ' + e.message, 'error');
  }
}

// ─── Utilities ───────────────────────────────────
async function api(path, method = 'GET', body = null) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(API + path, opts);
  if (!res.ok && res.status >= 500) throw new Error(`Server error ${res.status}`);
  return res.json();
}

function fmt(n) {
  if (n === undefined || n === null) return '0.00';
  return Number(n).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function syntaxHighlight(json) {
  return json.replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(\.\d+)?([eE][+-]?\d+)?)/g, m => {
    let cls = 'json-number';
    if (/^"/.test(m)) { cls = /:$/.test(m) ? 'json-key' : 'json-string'; }
    else if (/true|false/.test(m)) cls = 'json-boolean';
    else if (/null/.test(m)) cls = 'json-null';
    return `<span class="${cls}">${m}</span>`;
  });
}

function openModal(title, bodyHtml) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML = bodyHtml;
  document.getElementById('modalOverlay').classList.add('active');
}

function closeModal() {
  document.getElementById('modalOverlay').classList.remove('active');
}

function toast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  const icon = type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️';
  el.innerHTML = `${icon} ${message}`;
  container.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(100px)'; setTimeout(() => el.remove(), 300); }, 4000);
}

document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
