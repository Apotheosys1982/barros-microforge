import { compactPath, escapeHtml, pretty } from "./shared.js";

export function renderArtifactPreview(state) {
  const artifact = state.selectedArtifact;
  if (!artifact) {
    return `
      <div class="inspector-section">
        <div class="empty small">Select an artifact.</div>
      </div>
    `;
  }
  return `
    <div class="inspector-section">
      <div class="panel-title">Artifact</div>
      <div class="path-block">${escapeHtml(compactPath(artifact.path))}</div>
      <div class="action-row compact">
        <button class="button" data-copy="${escapeHtml(artifact.path)}">Copy path</button>
        <button class="button" data-copy-content="artifact">Copy content</button>
      </div>
      ${artifact.truncated ? `<div class="alert warn">Preview truncated at bridge limit.</div>` : ""}
      <pre class="preview">${pretty(artifact.parsedJson || artifact.content)}</pre>
    </div>
  `;
}
