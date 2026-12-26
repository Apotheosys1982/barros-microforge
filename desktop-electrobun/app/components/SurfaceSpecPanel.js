import { button, compactPath, escapeHtml, fieldsFromSurface, renderProviderOptions, statusDot } from "./shared.js";

export function renderSurfaceSpecPanel(state) {
  const result = state.surfaceResult || state.latestSurface;
  const summary = result?.summary || {};
  return `
    <section class="page mode-page">
      <div class="page-header">
        <div>
          <p class="section-kicker">Production mode</p>
          <h1>SurfaceSpec Builder</h1>
        </div>
        <div class="contract-pill">SurfaceSpec v0.1 JSON</div>
      </div>

      <div class="mode-layout">
        <form class="run-panel" data-form="surface">
          <label>Instruction</label>
          <textarea name="instruction" rows="8">Create a SurfaceSpec for a seller lead form with name, phone, email, property address, selling timeline, and notes.</textarea>
          <div class="form-grid">
            <label>Provider
              <select name="provider">
                ${renderProviderOptions(state, "factforge_qwen_v3_8k", ["factforge_qwen_v3_8k", "gemma4_surface", "ornith", "apfel", "qwen_small"])}
              </select>
            </label>
            <label>Fallback
              <select name="fallbackPolicy">
                <option value="local_only">local_only</option>
                <option value="none">none</option>
                <option value="cloud_allowed">cloud_allowed</option>
              </select>
            </label>
          </div>
          <label class="toggle"><input type="checkbox" name="useContext"> Use shared context</label>
          <div class="action-row">
            ${button("Run SurfaceSpec", "run-surface", "primary")}
            ${button("Preview latest", "refresh-surface")}
          </div>
        </form>

        <div class="result-panel">
          <div class="panel-title">Result</div>
          ${result ? `
            <div class="status-line">${statusDot(result.validationStatus === "passed" || result.ok)} ${escapeHtml(result.validationStatus || (result.ok ? "passed" : "failed"))}</div>
            <h2>${escapeHtml(summary.title || result.taskId || "SurfaceSpec")}</h2>
            <div class="meta-row"><span>Type</span><strong>${escapeHtml(summary.surface_type || "unknown")}</strong></div>
            <div class="tag-wrap">${fieldsFromSurface(summary)}</div>
            <div class="path-row"><span>Output</span><button class="link-button" data-open-artifact="${escapeHtml(result.outputPath || "")}">${escapeHtml(compactPath(result.outputPath))}</button></div>
            <div class="path-row"><span>Receipt</span><button class="link-button" data-open-receipt="${escapeHtml(result.receiptPath || result.receipt?.receiptPath || "")}">${escapeHtml(compactPath(result.receiptPath || result.receipt?.receiptPath))}</button></div>
            <div class="action-row">
              ${button("Export to compiler", "export-surface", "primary")}
              ${button("Open artifact", "open-surface-artifact")}
              ${button("Open receipt", "open-surface-receipt")}
            </div>
          ` : `<div class="empty">No SurfaceSpec run selected.</div>`}
        </div>
      </div>
    </section>
  `;
}
