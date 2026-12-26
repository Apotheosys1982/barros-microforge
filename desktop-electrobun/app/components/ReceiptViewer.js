import { compactPath, escapeHtml, pretty } from "./shared.js";

export function renderReceiptsPage(state) {
  const receipts = state.receipts?.receipts || [];
  return `
    <section class="page mode-page">
      <div class="page-header">
        <div>
          <p class="section-kicker">Receipts and artifacts</p>
          <h1>Receipts</h1>
        </div>
        <button class="button" data-action="refresh-receipts">Refresh</button>
      </div>
      <div class="receipt-list">
        ${receipts.map((receipt) => `
          <button class="receipt-row" data-open-receipt="${escapeHtml(receipt.path)}">
            <strong>${escapeHtml(receipt.name)}</strong>
            <span>${escapeHtml(receipt.modifiedAt || "")}</span>
            <small>${escapeHtml(compactPath(receipt.path))}</small>
          </button>
        `).join("") || `<div class="empty">No receipts found.</div>`}
      </div>
    </section>
  `;
}

export function renderReceiptViewer(state) {
  const receipt = state.selectedReceipt;
  if (!receipt) {
    return `
      <div class="inspector-section">
        <div class="empty small">Select a receipt.</div>
      </div>
    `;
  }
  const parsed = receipt.parsedJson || null;
  const outputPath = parsed?.outputPath || parsed?.receipt?.outputPath || null;
  return `
    <div class="inspector-section">
      <div class="panel-title">Receipt</div>
      <div class="path-block">${escapeHtml(compactPath(receipt.path))}</div>
      ${outputPath ? `<button class="button" data-open-artifact="${escapeHtml(outputPath)}">Open artifact</button>` : ""}
      <button class="button" data-copy="${escapeHtml(receipt.path)}">Copy path</button>
      <pre class="preview">${pretty(parsed || receipt.content)}</pre>
    </div>
  `;
}
