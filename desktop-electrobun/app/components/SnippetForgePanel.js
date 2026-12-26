import { button, compactPath, escapeHtml, pretty, renderProviderOptions, statusDot } from "./shared.js";

export function renderSnippetForgePanel(state) {
  const result = state.snippetResult;
  const artifact = state.selectedArtifact;
  return `
    <section class="page mode-page">
      <div class="page-header">
        <div>
          <p class="section-kicker">Production mode</p>
          <h1>Snippet Forge</h1>
        </div>
        <div class="contract-pill">Code-only contracts</div>
      </div>

      <div class="mode-layout">
        <form class="run-panel" data-form="snippet">
          <label>Snippet type
            <select name="snippetType">
              <option value="php-validator">php-validator</option>
              <option value="php-csv-writer">php-csv-writer</option>
              <option value="php-config-loader">php-config-loader</option>
              <option value="js-ui-helper">js-ui-helper</option>
              <option value="css-component">css-component</option>
            </select>
          </label>
          <label>Language
            <select name="language">
              <option value="php">php</option>
              <option value="javascript">javascript</option>
              <option value="css">css</option>
            </select>
          </label>
          <label>Instruction</label>
          <textarea name="instruction" rows="7">Create a minimal PHP validator function for name, phone, email, selling timeline, and notes.</textarea>
          <label>Provider
            <select name="provider">
              ${renderProviderOptions(state, "factforge_qwen_v3_8k", ["factforge_qwen_v3_8k", "ornith", "gemma4_surface", "qwen_small", "apfel"])}
            </select>
          </label>
          <label class="toggle"><input type="checkbox" name="useContext"> Use shared context</label>
          ${button("Run snippet", "run-snippet", "primary")}
        </form>

        <div class="result-panel">
          <div class="panel-title">Output</div>
          ${result ? `
            <div class="status-line">${statusDot(result.ok)} ${escapeHtml(result.validationStatus || (result.ok ? "passed" : "failed"))}</div>
            <div class="path-row"><span>Output</span><button class="link-button" data-open-artifact="${escapeHtml(result.outputPath || "")}">${escapeHtml(compactPath(result.outputPath))}</button></div>
            <div class="path-row"><span>Receipt</span><button class="link-button" data-open-receipt="${escapeHtml(result.receiptPath || "")}">${escapeHtml(compactPath(result.receiptPath))}</button></div>
            <pre class="preview">${pretty(artifact?.path === result.outputPath ? artifact.content : "Open artifact to preview output.")}</pre>
            ${button("Copy output path", "copy-snippet-path")}
          ` : `<div class="empty">No snippet run selected.</div>`}
        </div>
      </div>
    </section>
  `;
}
