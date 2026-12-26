import { button, compactPath, escapeHtml, pretty, renderProviderOptions, statusDot } from "./shared.js";

export function renderLearningLabPanel(state) {
  const result = state.learningResult;
  const artifact = state.selectedArtifact;
  return `
    <section class="page mode-page">
      <div class="page-header">
        <div>
          <p class="section-kicker">Continuity mode</p>
          <h1>Learning Lab</h1>
        </div>
        <div class="contract-pill">Context on</div>
      </div>

      <div class="mode-layout">
        <form class="run-panel" data-form="learning">
          <label>Topic</label>
          <input name="topic" value="PHP form validation">
          <label>Language
            <select name="language">
              <option value="php">php</option>
              <option value="javascript">javascript</option>
              <option value="plain">plain</option>
            </select>
          </label>
          <label>Instruction</label>
          <textarea name="instruction" rows="7">Explain a compact PHP validator for name, phone, email, selling timeline, and notes.</textarea>
          <label>Provider
            <select name="provider">
              ${renderProviderOptions(state, "factforge_qwen_v3_8k", ["factforge_qwen_v3_8k", "gemma4_surface", "ornith", "qwen_small", "apfel"])}
            </select>
          </label>
          <label class="toggle"><input type="checkbox" name="useContext" checked> Use shared context</label>
          ${button("Run Learning Lab", "run-learning", "primary")}
        </form>

        <div class="result-panel">
          <div class="panel-title">Example</div>
          ${result ? `
            <div class="status-line">${statusDot(result.ok)} ${escapeHtml(result.validationStatus || (result.ok ? "passed" : "failed"))}</div>
            <div class="path-row"><span>Context card</span><strong>${escapeHtml(result.contextCardId || "none")}</strong></div>
            <div class="path-row"><span>Output</span><button class="link-button" data-open-artifact="${escapeHtml(result.outputPath || "")}">${escapeHtml(compactPath(result.outputPath))}</button></div>
            <div class="path-row"><span>Receipt</span><button class="link-button" data-open-receipt="${escapeHtml(result.receiptPath || "")}">${escapeHtml(compactPath(result.receiptPath))}</button></div>
            <pre class="preview">${pretty(artifact?.path === result.outputPath ? artifact.content : "Open artifact to preview example.")}</pre>
          ` : `<div class="empty">No Learning Lab run selected.</div>`}
        </div>
      </div>
    </section>
  `;
}
