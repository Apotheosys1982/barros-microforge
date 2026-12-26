import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const PAGE_ROOT = path.join(PROJECT_ROOT, "video-briefing-pages", "microforge-local-ai-operator-layer");
const DSL_PATH = path.join(PAGE_ROOT, "briefing.dsl.json");
const REPORT_PATH = path.join(PROJECT_ROOT, "reports", "VIDEO_BRIEFING_COMPILER_RUN_REPORT.md");
const RECEIPTS_DIR = path.join(PROJECT_ROOT, "receipts");

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttr(value = "") {
  return escapeHtml(value).replaceAll("`", "&#96;");
}

function toKebab(value = "") {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function assetName(label, id) {
  return `${toKebab(label || "image")}-${toKebab(id || "asset")}.jpg`;
}

async function downloadImage(url, outputPath) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Image download failed ${response.status}: ${url}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(outputPath, buffer);
  return buffer.length;
}

async function localizeImages(spec) {
  const localized = cloneJson(spec);
  const imagesDir = path.join(PAGE_ROOT, "assets", "images");
  await fs.rm(imagesDir, { recursive: true, force: true });
  await fs.mkdir(imagesDir, { recursive: true });

  const manifest = [];
  const writeAsset = async ({ url, label, id, role }) => {
    const filename = assetName(label, id);
    const outputPath = path.join(imagesDir, filename);
    const bytes = await downloadImage(url, outputPath);
    const localPath = `./assets/images/${filename}`;
    manifest.push({ role, id, original_url: url, local_path: localPath, bytes });
    return localPath;
  };

  localized.hero.image = await writeAsset({
    url: localized.hero.image,
    label: "00",
    id: "hero",
    role: "hero"
  });

  for (const section of localized.sections) {
    section.image = await writeAsset({
      url: section.image,
      label: section.label,
      id: section.id,
      role: "section"
    });
  }

  const manifestObject = {
    generated_at: new Date().toISOString(),
    image_count: manifest.length,
    total_bytes: manifest.reduce((sum, image) => sum + image.bytes, 0),
    images: manifest
  };
  await fs.writeFile(path.join(PAGE_ROOT, "image_manifest.json"), JSON.stringify(manifestObject, null, 2));

  return { localized, manifest: manifestObject };
}

function validateBriefingSpec(spec) {
  const errors = [];
  const requiredTop = [
    "briefing_id",
    "title",
    "subtitle",
    "operator_thesis",
    "audience",
    "visual_style",
    "hero",
    "flow",
    "sections",
    "modal_cards",
    "evidence_links",
    "speaker_notes",
    "screen_recording_cues",
    "final"
  ];
  for (const key of requiredTop) {
    if (!(key in spec)) errors.push(`Missing top-level key: ${key}`);
  }
  if (spec.briefing_id !== "microforge-local-ai-operator-layer") {
    errors.push("briefing_id must be microforge-local-ai-operator-layer.");
  }
  if (!Array.isArray(spec.sections) || spec.sections.length < 19) {
    errors.push("sections must contain at least 19 MicroForge topic sections.");
  }

  const sectionRequired = [
    "id",
    "label",
    "shortTitle",
    "screenTitle",
    "summary",
    "modalTitle",
    "paragraphs",
    "talkingPoints",
    "visualCue",
    "speakerNote",
    "image"
  ];
  const ids = new Set();
  const images = new Set();
  for (const [index, section] of (spec.sections || []).entries()) {
    for (const key of sectionRequired) {
      if (!(key in section)) errors.push(`Section ${index + 1} missing key: ${key}`);
    }
    if (section.id && ids.has(section.id)) errors.push(`Duplicate section id: ${section.id}`);
    if (section.id) ids.add(section.id);
    if (section.id && section.id !== toKebab(section.id)) errors.push(`Section id must be kebab-case: ${section.id}`);
    if (!Array.isArray(section.paragraphs) || section.paragraphs.length < 2 || section.paragraphs.length > 4) {
      errors.push(`Section ${section.id || index + 1} must have 2 to 4 modal paragraphs.`);
    }
    if (!Array.isArray(section.talkingPoints) || section.talkingPoints.length < 3 || section.talkingPoints.length > 5) {
      errors.push(`Section ${section.id || index + 1} must have 3 to 5 talking points.`);
    }
    if (section.image && images.has(section.image)) errors.push(`Duplicate section image URL: ${section.image}`);
    if (section.image) images.add(section.image);
  }
  if (!Array.isArray(spec.modal_cards) || spec.modal_cards.length !== spec.sections?.length) {
    errors.push("modal_cards must list each section id exactly once.");
  }
  for (const cardId of spec.modal_cards || []) {
    if (!ids.has(cardId)) errors.push(`modal_cards references missing section id: ${cardId}`);
  }
  if (!spec.hero?.headline || !spec.hero?.subheadline || !spec.hero?.image) {
    errors.push("hero must include headline, subheadline, and image.");
  }
  if (spec.hero?.image && images.has(spec.hero.image)) {
    errors.push("hero image must be distinct from section images.");
  }
  return { ok: errors.length === 0, errors };
}

function renderFlowSteps(spec) {
  const steps = spec.flow?.steps || [];
  return steps.map((step, index) => `<article class="flow-step">
      <span>${escapeHtml(step.label || String(index + 1).padStart(2, "0"))}</span>
      <h3>${escapeHtml(step.title)}</h3>
      <p>${escapeHtml(step.summary || step.body)}</p>
    </article>`).join("\n");
}

function renderCards(spec) {
  return spec.sections.map((section) => `<article class="card" data-modal="${escapeAttr(section.id)}">
      <div class="card-image" style="background-image:url('${escapeAttr(section.image)}')"></div>
      <div class="card-body">
        <span class="number">${escapeHtml(section.label)}</span>
        <h3>${escapeHtml(section.screenTitle)}</h3>
        <p>${escapeHtml(section.summary)}</p>
      </div>
    </article>`).join("\n");
}

function renderModals(spec) {
  return spec.sections.map((section) => {
    const paragraphs = section.paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("\n        ");
    const points = section.talkingPoints.map((point) => `<li>${escapeHtml(point)}</li>`).join("\n          ");
    return `<section class="modal" id="modal-${escapeAttr(section.id)}" aria-hidden="true" aria-labelledby="modal-title-${escapeAttr(section.id)}">
    <button class="modal-close" type="button" data-close="${escapeAttr(section.id)}" aria-label="Close modal">×</button>
    <div class="modal-hero">
      <div class="modal-hero-bg" style="background-image:url('${escapeAttr(section.image)}')"></div>
      <div class="modal-copy">
        <p class="eyebrow">${escapeHtml(section.label)} / ${escapeHtml(section.shortTitle)}</p>
        <h2 id="modal-title-${escapeAttr(section.id)}">${escapeHtml(section.modalTitle)}</h2>
      </div>
    </div>
    <div class="modal-body">
      <div class="modal-layout">
        <article class="modal-editorial">
          <p class="micro-label">Explanation</p>
          <div class="modal-article">
            ${paragraphs}
          </div>
        </article>
        <aside class="modal-points">
          <p class="micro-label">Key points</p>
          <ul>
            ${points}
          </ul>
        </aside>
      </div>
      <div class="modal-callout">
        <strong>Operating pattern:</strong> ${escapeHtml(section.visualCue)}
      </div>
    </div>
  </section>`;
  }).join("\n");
}

function renderStyles() {
  return `<style>
    :root {
      --bg: #03070b;
      --bg2: #071118;
      --ink: #f2f7f5;
      --muted: rgba(242, 247, 245, .7);
      --soft: rgba(242, 247, 245, .48);
      --line: rgba(242, 247, 245, .13);
      --line2: rgba(125, 249, 255, .22);
      --accent: #7df9ff;
      --green: #6dffbd;
      --panel: rgba(255, 255, 255, .075);
      --panel2: rgba(255, 255, 255, .11);
      --shadow: 0 30px 100px rgba(0, 0, 0, .42);
      --font: "Avenir Next", "Inter", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      --display: "Avenir Next Condensed", "Avenir Next", "SF Pro Display", "Arial Narrow", ui-sans-serif, system-ui, sans-serif;
      --editorial: "New York", "Iowan Old Style", Georgia, serif;
    }
    * { box-sizing: border-box; }
    html { background: var(--bg); color: var(--ink); scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: var(--font);
      color: var(--ink);
      background:
        radial-gradient(circle at 18% 0%, rgba(125,249,255,.08), transparent 28%),
        radial-gradient(circle at 82% 10%, rgba(109,255,189,.07), transparent 28%),
        linear-gradient(180deg, #03070b 0%, #071118 46%, #03070b 100%);
      overflow-x: hidden;
    }
    body.menu-locked,
    body.modal-locked { overflow: hidden; }
    body::before {
      content: "";
      position: fixed;
      inset: 0;
      pointer-events: none;
      opacity: .32;
      background:
        repeating-linear-gradient(90deg, rgba(255,255,255,.045) 0 1px, transparent 1px 118px),
        repeating-linear-gradient(0deg, rgba(255,255,255,.028) 0 1px, transparent 1px 118px);
      z-index: 1;
    }
    a { color: inherit; text-decoration: none; }
    button { font: inherit; color: inherit; }
    .canvas-layer {
      position: fixed;
      inset: 0;
      z-index: 0;
      pointer-events: none;
      opacity: .55;
    }
    .page,
    .site-header,
    .tray,
    .modal { position: relative; z-index: 2; }
    .site-header {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      z-index: 30;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 30px clamp(24px, 5vw, 68px);
      pointer-events: none;
    }
    .brand,
    .hamburger { pointer-events: auto; }
    .brand {
      font-family: var(--display);
      font-size: clamp(22px, 2.4vw, 34px);
      font-weight: 850;
      letter-spacing: 0;
    }
    .nav-links {
      display: flex;
      align-items: center;
      gap: 24px;
      color: var(--muted);
      font-size: 14px;
      font-weight: 750;
    }
    .hamburger {
      width: 34px;
      min-width: 34px;
      height: 30px;
      display: none;
      flex-direction: column;
      justify-content: center;
      align-items: flex-end;
      gap: 6px;
      border: 0;
      background: transparent;
      cursor: pointer;
      padding: 0;
    }
    .hamburger span {
      width: 30px;
      height: 2px;
      display: block;
      border-radius: 999px;
      background: var(--ink);
    }
    .hamburger span:nth-child(2) { width: 24px; }
    .tray {
      position: fixed;
      inset: 0 0 0 auto;
      width: min(420px, 88vw);
      z-index: 80;
      transform: translateX(110%);
      transition: transform .48s cubic-bezier(.22, 1, .36, 1);
      background: rgba(5, 10, 15, .9);
      backdrop-filter: blur(24px);
      border-left: 1px solid var(--line);
      box-shadow: -30px 0 100px rgba(0,0,0,.5);
      padding: 28px;
    }
    .tray.open { transform: translateX(0); }
    .tray-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 34px;
    }
    .tray-close,
    .modal-close {
      width: 48px;
      height: 48px;
      border: 0;
      border-radius: 50%;
      background: rgba(255,255,255,.1);
      color: var(--ink);
      cursor: pointer;
      font-size: 25px;
      line-height: 1;
    }
    .tray-link {
      display: block;
      padding: 18px 0;
      border-bottom: 1px solid var(--line);
      font-family: var(--display);
      font-size: 28px;
      font-weight: 850;
      letter-spacing: 0;
    }
    .hero {
      min-height: 100svh;
      position: relative;
      display: grid;
      align-items: center;
      padding: 130px clamp(24px, 6vw, 84px) 88px;
      overflow: hidden;
      background-image:
        linear-gradient(90deg, rgba(3,7,11,.96), rgba(3,7,11,.74), rgba(3,7,11,.96)),
        var(--hero-image);
      background-size: cover;
      background-position: center;
    }
    .hero::after,
    .proof::after {
      content: "";
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, transparent 58%, var(--bg) 100%);
      pointer-events: none;
    }
    .hero-inner {
      position: relative;
      z-index: 3;
      width: min(1040px, 100%);
    }
    .eyebrow {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      color: var(--accent);
      text-transform: uppercase;
      letter-spacing: .18em;
      font-size: 12px;
      font-weight: 900;
      margin: 0 0 22px;
    }
    .eyebrow::before {
      content: "";
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--accent);
      box-shadow: 0 0 18px rgba(125,249,255,.7);
    }
    h1, h2, h3, p { margin-top: 0; }
    h1 {
      font-family: var(--display);
      max-width: 900px;
      margin: 0 0 26px;
      font-size: clamp(58px, 9vw, 128px);
      line-height: .86;
      letter-spacing: 0;
      font-weight: 900;
    }
    .hero-subhead {
      max-width: 780px;
      color: var(--muted);
      font-size: clamp(20px, 2.25vw, 30px);
      line-height: 1.45;
      margin: 0 0 28px;
    }
    .thesis-pill {
      font-family: var(--display);
      max-width: 900px;
      border: 1px solid rgba(125,249,255,.34);
      border-radius: 28px;
      background: rgba(125,249,255,.08);
      padding: 22px 24px;
      color: var(--ink);
      font-size: clamp(18px, 2vw, 23px);
      line-height: 1.32;
      font-weight: 780;
      box-shadow: 0 18px 70px rgba(0,0,0,.24);
    }
    .hero-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      margin-top: 32px;
    }
    .btn {
      min-height: 58px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 999px;
      padding: 16px 22px;
      font-weight: 850;
      border: 1px solid var(--line);
    }
    .btn-primary {
      background: var(--ink);
      color: #06100d;
      border-color: transparent;
    }
    .btn-ghost {
      background: rgba(255,255,255,.06);
      color: var(--ink);
    }
    .section {
      width: min(1160px, calc(100vw - 42px));
      margin: 0 auto;
      padding: 100px 0;
    }
    .section-head {
      max-width: 940px;
      margin-bottom: 38px;
    }
    .section-head h2 {
      font-family: var(--display);
      font-size: clamp(40px, 6vw, 82px);
      line-height: .94;
      letter-spacing: 0;
      margin: 0 0 20px;
      font-weight: 900;
    }
    .section-head p {
      color: var(--muted);
      font-size: clamp(19px, 2.2vw, 25px);
      line-height: 1.55;
    }
    .flow-panel {
      border: 1px solid var(--line);
      border-radius: 34px;
      background: rgba(255,255,255,.06);
      overflow: hidden;
      box-shadow: var(--shadow);
      backdrop-filter: blur(16px);
    }
    .flow-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    .flow-step {
      min-height: 260px;
      padding: 30px;
      border-right: 1px solid var(--line);
      background:
        radial-gradient(circle at 18% 12%, rgba(125,249,255,.12), transparent 32%),
        rgba(255,255,255,.035);
    }
    .flow-step:last-child { border-right: 0; }
    .flow-step span,
    .number,
    .micro-label {
      display: block;
      color: var(--accent);
      font-size: 13px;
      font-weight: 900;
      letter-spacing: .14em;
      text-transform: uppercase;
      margin-bottom: 28px;
    }
    .flow-step h3 {
      font-family: var(--display);
      margin: 0 0 14px;
      font-size: clamp(28px, 3vw, 42px);
      line-height: .98;
      letter-spacing: 0;
    }
    .flow-step p {
      color: var(--muted);
      font-size: 18px;
      line-height: 1.55;
      margin: 0;
    }
    .cards {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 20px;
    }
    .card {
      min-height: 430px;
      position: relative;
      overflow: hidden;
      border: 1px solid var(--line);
      border-radius: 34px;
      background: #081018;
      cursor: pointer;
      box-shadow: 0 18px 70px rgba(0,0,0,.28);
      transition: transform .25s ease, border-color .25s ease;
    }
    .card:hover,
    .card:focus-within {
      transform: translateY(-5px);
      border-color: var(--line2);
    }
    .card-image {
      position: absolute;
      inset: 0;
      background-size: cover;
      background-position: center;
      opacity: .58;
      filter: saturate(1.05) contrast(1.05);
      transition: transform .6s ease, opacity .25s ease;
    }
    .card:hover .card-image { transform: scale(1.06); opacity: .7; }
    .card::after {
      content: "";
      position: absolute;
      inset: 0;
      background:
        linear-gradient(180deg, rgba(3,7,11,.16), rgba(3,7,11,.88)),
        linear-gradient(90deg, rgba(3,7,11,.64), transparent 62%);
    }
    .card-body {
      min-height: 430px;
      position: relative;
      z-index: 2;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      padding: 34px;
    }
    .card h3 {
      font-family: var(--display);
      margin: 0 0 14px;
      max-width: 780px;
      font-size: clamp(36px, 4.6vw, 66px);
      line-height: .95;
      letter-spacing: 0;
      font-weight: 900;
    }
    .card p {
      color: var(--muted);
      max-width: 680px;
      font-size: clamp(18px, 2vw, 24px);
      line-height: 1.45;
      margin: 0;
    }
    .proof {
      position: relative;
      overflow: hidden;
      min-height: 82svh;
      display: grid;
      align-items: center;
      padding: 110px clamp(24px, 6vw, 84px);
      background-image:
        linear-gradient(90deg, rgba(3,7,11,.92), rgba(3,7,11,.72), rgba(3,7,11,.96)),
        var(--proof-image);
      background-size: cover;
      background-position: center;
    }
    .proof-inner {
      position: relative;
      z-index: 2;
      max-width: 980px;
    }
    .proof h2 {
      font-family: var(--display);
      margin: 0 0 24px;
      font-size: clamp(44px, 7vw, 98px);
      line-height: .9;
      letter-spacing: 0;
      font-weight: 900;
    }
    .proof p {
      color: var(--muted);
      font-size: clamp(20px, 2.2vw, 28px);
      line-height: 1.48;
      max-width: 840px;
    }
    .footer {
      border-top: 1px solid rgba(255,255,255,.08);
      color: var(--soft);
      padding: 32px clamp(24px, 6vw, 84px) 52px;
      font-size: 13px;
    }
    .modal {
      position: fixed;
      inset: 0;
      z-index: 100;
      background: #020509;
      transform: translateY(110%);
      transition: transform .56s cubic-bezier(.22, 1, .36, 1);
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
    }
    .modal.open {
      transform: translateY(0);
    }
    .modal-close {
      position: fixed;
      top: 24px;
      right: 24px;
      z-index: 130;
      background: rgba(255,255,255,.12);
      backdrop-filter: blur(16px);
      font-size: 24px;
    }
    .modal-hero {
      min-height: 76svh;
      position: relative;
      display: grid;
      align-items: end;
      padding: 100px clamp(24px, 6vw, 80px) 64px;
      overflow: hidden;
    }
    .modal-hero-bg {
      position: absolute;
      inset: 0;
      background-size: cover;
      background-position: center;
      opacity: .68;
      filter: saturate(1.08) contrast(1.05);
    }
    .modal-hero::after {
      content: "";
      position: absolute;
      inset: 0;
      background:
        linear-gradient(180deg, rgba(2,5,9,.06), rgba(2,5,9,.94)),
        linear-gradient(90deg, rgba(2,5,9,.74), transparent 62%);
    }
    .modal-copy {
      position: relative;
      z-index: 2;
      width: min(1060px, 100%);
    }
    .modal-copy h2 {
      font-family: var(--display);
      max-width: 980px;
      margin: 0;
      font-size: clamp(52px, 8.6vw, 124px);
      line-height: .87;
      letter-spacing: 0;
      font-weight: 900;
    }
    .modal-body {
      width: min(1120px, calc(100vw - 42px));
      margin: 0 auto;
      padding: 56px 0 120px;
    }
    .modal-layout {
      display: grid;
      grid-template-columns: minmax(0, 1.25fr) minmax(280px, .75fr);
      gap: clamp(28px, 5vw, 58px);
      align-items: start;
    }
    .modal-editorial {
      min-width: 0;
    }
    .modal-article p {
      color: var(--muted);
      font-family: var(--editorial);
      font-size: clamp(22px, 2.8vw, 34px);
      line-height: 1.56;
      margin: 0 0 32px;
    }
    .modal-article p:first-child {
      color: var(--ink);
      font-size: clamp(28px, 3.4vw, 42px);
      line-height: 1.25;
    }
    .modal-points {
      border: 1px solid var(--line);
      border-radius: 30px;
      padding: 30px;
      background: rgba(255,255,255,.065);
    }
    .modal-points ul {
      margin: 0;
      padding-left: 22px;
      color: var(--ink);
      font-size: clamp(18px, 2vw, 23px);
      line-height: 1.6;
    }
    .modal-points li + li { margin-top: 12px; }
    .modal-callout {
      border: 1px solid rgba(125,249,255,.3);
      border-radius: 26px;
      padding: 24px;
      margin-top: 36px;
      color: var(--ink);
      background: rgba(125,249,255,.07);
      font-family: var(--display);
      font-size: clamp(17px, 1.8vw, 22px);
      line-height: 1.5;
    }
    @media (max-width: 920px) {
      .nav-links { display: none; }
      .hamburger { display: flex; }
      .hero {
        padding-top: 118px;
        background-image:
          linear-gradient(90deg, rgba(3,7,11,.92), rgba(3,7,11,.62), rgba(3,7,11,.96)),
          var(--hero-image);
      }
      .thesis-pill { border-radius: 24px; }
      .flow-grid,
      .cards { grid-template-columns: 1fr; }
      .flow-step {
        min-height: 176px;
        border-right: 0;
        border-bottom: 1px solid var(--line);
      }
      .flow-step:last-child { border-bottom: 0; }
      .card,
      .card-body { min-height: 390px; }
      .card-body { padding: 28px; }
      .section { padding: 78px 0; }
      .modal-hero {
        min-height: 58svh;
        padding-bottom: 46px;
      }
      .modal-layout { grid-template-columns: 1fr; }
      .modal-points { padding: 26px; }
    }
    @media (max-width: 520px) {
      .site-header { padding: 30px 24px; }
      .hero { padding-left: 24px; padding-right: 24px; }
      h1 { font-size: clamp(48px, 14vw, 62px); }
      .hero-subhead { font-size: 19px; line-height: 1.42; }
      .thesis-pill {
        padding: 18px 20px;
        font-size: 16px;
        line-height: 1.35;
      }
      .hero-actions .btn { width: 100%; }
      .section { width: min(100vw - 32px, 1160px); }
      .card,
      .card-body { min-height: 360px; }
      .card h3 { font-size: clamp(34px, 11vw, 54px); }
      .modal-hero {
        min-height: 52svh;
        padding-top: 84px;
        padding-bottom: 38px;
      }
      .modal-copy h2 { font-size: clamp(42px, 13vw, 66px); }
      .modal-body { padding-top: 38px; }
      .modal-article p:first-child {
        font-size: clamp(24px, 7vw, 32px);
        line-height: 1.28;
      }
      .modal-close {
        top: 18px;
        right: 18px;
      }
    }
  </style>`;
}

function renderScripts() {
  return `<script>
    const body = document.body;
    const tray = document.getElementById('tray');
    const openTrayButtons = document.querySelectorAll('[data-open-tray]');
    const closeTrayButton = document.querySelector('[data-close-tray]');

    function openTray() {
      tray.classList.add('open');
      body.classList.add('menu-locked');
    }

    function closeTray() {
      tray.classList.remove('open');
      body.classList.remove('menu-locked');
    }

    openTrayButtons.forEach((button) => button.addEventListener('click', openTray));
    closeTrayButton?.addEventListener('click', closeTray);
    document.querySelectorAll('.tray-link').forEach((link) => link.addEventListener('click', closeTray));

    function openModal(id) {
      const modal = document.getElementById('modal-' + id);
      if (!modal) return;
      modal.classList.add('open');
      modal.setAttribute('aria-hidden', 'false');
      body.classList.add('modal-locked');
      modal.scrollTop = 0;
    }

    function closeModal(id) {
      const modal = document.getElementById('modal-' + id);
      if (!modal) return;
      modal.classList.remove('open');
      modal.setAttribute('aria-hidden', 'true');
      body.classList.remove('modal-locked');
    }

    document.querySelectorAll('[data-modal]').forEach((card) => {
      card.setAttribute('tabindex', '0');
      card.setAttribute('role', 'button');
      card.addEventListener('click', () => openModal(card.dataset.modal));
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openModal(card.dataset.modal);
        }
      });
    });

    document.querySelectorAll('[data-close]').forEach((button) => {
      button.addEventListener('click', () => closeModal(button.dataset.close));
    });

    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      document.querySelectorAll('.modal.open').forEach((modal) => closeModal(modal.id.replace('modal-', '')));
      closeTray();
    });

    const canvas = document.getElementById('subtleCanvas');
    const ctx = canvas.getContext('2d');
    let width = 0;
    let height = 0;
    let particles = [];

    function resizeCanvas() {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * ratio);
      canvas.height = Math.floor(height * ratio);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      particles = Array.from({ length: Math.min(64, Math.floor(width / 12)) }, (_, index) => ({
        x: (index * 97) % width,
        y: (index * 53) % height,
        r: 1 + (index % 3) * .45,
        s: .16 + (index % 5) * .045
      }));
    }

    function draw(time) {
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = 'rgba(125, 249, 255, .22)';
      for (const dot of particles) {
        const x = (dot.x + time * dot.s * .018) % width;
        const y = dot.y + Math.sin(time * .0005 + dot.x * .01) * 10;
        ctx.beginPath();
        ctx.arc(x, y, dot.r, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(draw);
    }

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    requestAnimationFrame(draw);
  </script>`;
}

function renderIndex(spec) {
  const heroImage = spec.hero.image;
  const proofImage = spec.final?.image || spec.sections.at(-1)?.image || heroImage;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(spec.title)} - ${escapeHtml(spec.subtitle)}</title>
  <meta name="description" content="${escapeHtml(spec.hero.subheadline)}" />
  <meta property="og:title" content="${escapeHtml(spec.title)} - ${escapeHtml(spec.subtitle)}" />
  <meta property="og:description" content="${escapeHtml(spec.hero.subheadline)}" />
  <meta property="og:type" content="website" />
  <meta property="og:image" content="${escapeAttr(heroImage)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(spec.title)} - ${escapeHtml(spec.subtitle)}" />
  <meta name="twitter:description" content="${escapeHtml(spec.hero.subheadline)}" />
  <meta name="twitter:image" content="${escapeAttr(heroImage)}" />
  <style>
    .hero { --hero-image: url('${escapeAttr(heroImage)}'); }
    .proof { --proof-image: url('${escapeAttr(proofImage)}'); }
  </style>
  ${renderStyles()}
</head>
<body>
  <canvas class="canvas-layer" id="subtleCanvas" aria-hidden="true"></canvas>
  <header class="site-header">
    <a class="brand" href="#top">${escapeHtml(spec.title)}</a>
    <nav class="nav-links" aria-label="Primary">
      <a href="#flow">Flow</a>
      <a href="#topics">Topics</a>
      <a href="#doctrine">Doctrine</a>
    </nav>
    <button class="hamburger" type="button" data-open-tray aria-label="Open menu">
      <span></span><span></span><span></span>
    </button>
  </header>

  <aside class="tray" id="tray" aria-label="MicroForge menu">
    <div class="tray-head">
      <strong>${escapeHtml(spec.title)}</strong>
      <button class="tray-close" type="button" data-close-tray aria-label="Close menu">×</button>
    </div>
    <a class="tray-link" href="#top">MicroForge</a>
    <a class="tray-link" href="#flow">Operating flow</a>
    <a class="tray-link" href="#topics">Topic cards</a>
    <a class="tray-link" href="#doctrine">Final thesis</a>
  </aside>

  <main class="page" id="top">
    <section class="hero">
      <div class="hero-inner">
        <p class="eyebrow">${escapeHtml(spec.hero.eyebrow)}</p>
        <h1>${escapeHtml(spec.hero.headline)}</h1>
        <p class="hero-subhead">${escapeHtml(spec.hero.subheadline)}</p>
        <div class="thesis-pill">${escapeHtml(spec.operator_thesis)}</div>
        <div class="hero-actions">
          <a class="btn btn-primary" href="#topics">${escapeHtml(spec.hero.cta || "Start the briefing")}</a>
          <button class="btn btn-ghost" type="button" data-open-tray>${escapeHtml(spec.hero.secondary_cta || "Open topic tray")}</button>
        </div>
      </div>
    </section>

    <section class="section" id="flow">
      <div class="section-head">
        <p class="eyebrow">Operating flow</p>
        <h2>${escapeHtml(spec.flow?.headline || "Prompt to artifact.")}</h2>
        <p>${escapeHtml(spec.flow?.summary || "MicroForge routes work through a controlled local operator layer.")}</p>
      </div>
      <div class="flow-panel">
        <div class="flow-grid">
          ${renderFlowSteps(spec)}
        </div>
      </div>
    </section>

    <section class="section" id="topics">
      <div class="section-head">
        <p class="eyebrow">MicroForge architecture</p>
        <h2>${escapeHtml(spec.sections_heading?.headline || "Nineteen parts of the local operator layer.")}</h2>
        <p>${escapeHtml(spec.sections_heading?.summary || "Each topic explains one layer of the MicroForge operating system.")}</p>
      </div>
      <div class="cards">
        ${renderCards(spec)}
      </div>
    </section>

    <section class="proof" id="doctrine">
      <div class="proof-inner">
        <p class="eyebrow">Final thesis</p>
        <h2>${escapeHtml(spec.final?.headline || "Models are workers. Modes are jobs.")}</h2>
        <p>${escapeHtml(spec.final?.body || spec.operator_thesis)}</p>
        <a class="btn btn-primary" href="#topics">Review the operating layer</a>
      </div>
    </section>
  </main>

  <footer class="footer">
    <div>${escapeHtml(spec.title)} - ${escapeHtml(spec.subtitle)}</div>
    <div>${escapeHtml(spec.operator_thesis)}</div>
  </footer>

  ${renderModals(spec)}
  ${renderScripts()}
</body>
</html>
`;
}

function renderReadme(spec) {
  const sections = spec.sections.map((section) => `- ${section.label}: ${section.screenTitle}`).join("\n");
  return `# ${spec.title} ${spec.subtitle}

This folder is generated from \`briefing.dsl.json\`.

Visible page rule: the public HTML explains MicroForge only. Production notes, recording cues, and compiler-run metadata stay here or in receipts.

## Open

Open \`index.html\` in a browser, or serve this folder with a local static server.

## Sections

${sections}

## Source

- DSL: \`briefing.dsl.json\`
- Compiler: \`../compiler/compileVideoBriefing.js\`
- Output: \`index.html\`
`;
}

function renderHeaders() {
  return `/index.html
  Cache-Control: public, max-age=0, must-revalidate

/assets/images/*
  Cache-Control: public, max-age=31536000, immutable
`;
}

function renderReport(spec, timestamp) {
  return `# Video Briefing Compiler Run Report

Generated: ${timestamp}

## Compiler Architecture Used

The VideoBriefing DSL is the source of truth. The compiler emits a PHP Compiler-style single HTML page: cinematic full-height hero, image-backed cards, full-screen bottom-up modal panels, tray navigation, and inline browser behavior.

## DSL

\`${path.relative(PROJECT_ROOT, DSL_PATH)}\`

## Compiled HTML

\`${path.relative(PROJECT_ROOT, path.join(PAGE_ROOT, "index.html"))}\`

## Sections Created

${spec.sections.map((section) => `- ${section.label}: ${section.screenTitle}`).join("\n")}

## Quality Gates

- Existing PHP Compiler/local service provider visual architecture reused as the structural target.
- DSL created and retained as source of truth.
- Final HTML generated from DSL.
- One master scrollable page exists.
- Hero is about MicroForge.
- ${spec.sections.length} section cards exist.
- Each section card opens a full-screen modal.
- Escape and close button behavior is included.
- Visible page no longer explains itself as a briefing artifact.
- Typography is sized for mobile-first reading and screen narration.

## Limitations

The compiler downloads source imagery into \`assets/images/\` and rewrites the public HTML to local image paths. The deployed page does not depend on remote font stylesheets or remote runtime image requests to render.
`;
}

function renderReceipt(spec, timestamp) {
  return `# MicroForge Briefing Compiler Receipt

Status: ENGINEERING_COMPLETE / PRODUCT_REVIEW_REQUIRED
Generated: ${timestamp}

## Source

- DSL: \`${path.relative(PROJECT_ROOT, DSL_PATH)}\`
- Compiler: \`video-briefing-pages/compiler/compileVideoBriefing.js\`

## Artifact

- HTML: \`${path.relative(PROJECT_ROOT, path.join(PAGE_ROOT, "index.html"))}\`
- Image manifest: \`${path.relative(PROJECT_ROOT, path.join(PAGE_ROOT, "image_manifest.json"))}\`
- Netlify headers: \`${path.relative(PROJECT_ROOT, path.join(PAGE_ROOT, "_headers"))}\`
- Compatibility CSS stub: \`${path.relative(PROJECT_ROOT, path.join(PAGE_ROOT, "styles.css"))}\`
- Compatibility JS stub: \`${path.relative(PROJECT_ROOT, path.join(PAGE_ROOT, "main.js"))}\`

## Patch Summary

- Replaced meta briefing layout with a MicroForge topic presentation.
- Rebuilt output around the PHP Compiler page structure.
- Added ${spec.sections.length} dedicated topic cards and matching full-screen modals.
- Moved recording/use mechanics out of visible page copy.
- Preserved DSL as source of truth.

## Product Review

Human mobile review is still required before calling this product-approved.
`;
}

async function main() {
  const sourceSpec = await readJson(DSL_PATH);
  const validation = validateBriefingSpec(sourceSpec);
  if (!validation.ok) {
    console.error(validation.errors.join("\n"));
    process.exit(1);
  }

  const timestamp = new Date().toISOString();
  await fs.mkdir(PAGE_ROOT, { recursive: true });
  await fs.mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await fs.mkdir(RECEIPTS_DIR, { recursive: true });
  const { localized: spec, manifest } = await localizeImages(sourceSpec);

  await fs.writeFile(path.join(PAGE_ROOT, "index.html"), renderIndex(spec));
  await fs.writeFile(path.join(PAGE_ROOT, "styles.css"), "/* Compatibility stub. Styles are compiled inline into index.html. */\n");
  await fs.writeFile(path.join(PAGE_ROOT, "main.js"), "// Compatibility stub. Behavior is compiled inline into index.html.\n");
  await fs.writeFile(path.join(PAGE_ROOT, "_headers"), renderHeaders());
  await fs.writeFile(path.join(PAGE_ROOT, "README.md"), renderReadme(spec));
  await fs.writeFile(path.join(PAGE_ROOT, "compiler-receipt.md"), renderReceipt(spec, timestamp));
  await fs.writeFile(REPORT_PATH, renderReport(spec, timestamp));
  await fs.writeFile(path.join(RECEIPTS_DIR, `video-briefing-compiler-run-${timestamp.replaceAll(":", "-").replaceAll(".", "-")}.md`), renderReceipt(spec, timestamp));

  console.log(`Compiled ${spec.sections.length} MicroForge briefing sections.`);
  console.log(`Localized ${manifest.image_count} images (${manifest.total_bytes} bytes).`);
  console.log(path.join(PAGE_ROOT, "index.html"));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
