import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const PAGE_ROOT = path.join(PROJECT_ROOT, "video-briefing-pages", "microforge-local-ai-operator-layer");

function countMatches(text, regex) {
  return Array.from(text.matchAll(regex)).length;
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function uniqueValues(values) {
  return new Set(values.filter(Boolean));
}

async function main() {
  const files = {
    dsl: path.join(PAGE_ROOT, "briefing.dsl.json"),
    html: path.join(PAGE_ROOT, "index.html"),
    headers: path.join(PAGE_ROOT, "_headers"),
    css: path.join(PAGE_ROOT, "styles.css"),
    js: path.join(PAGE_ROOT, "main.js"),
    imageManifest: path.join(PAGE_ROOT, "image_manifest.json"),
    receipt: path.join(PAGE_ROOT, "compiler-receipt.md"),
    readme: path.join(PAGE_ROOT, "README.md"),
    report: path.join(PROJECT_ROOT, "reports", "VIDEO_BRIEFING_COMPILER_RUN_REPORT.md")
  };

  const checks = [];
  for (const [name, filePath] of Object.entries(files)) {
    checks.push({ name: `${name} exists`, ok: await exists(filePath), detail: path.relative(PROJECT_ROOT, filePath) });
  }

  const spec = JSON.parse(await fs.readFile(files.dsl, "utf8"));
  const html = await fs.readFile(files.html, "utf8");
  const headers = await fs.readFile(files.headers, "utf8");
  const imageManifest = JSON.parse(await fs.readFile(files.imageManifest, "utf8"));

  const cardCount = countMatches(html, /class="card"/g);
  const modalCount = countMatches(html, /class="modal"/g);
  const dataModalCount = countMatches(html, /data-modal="/g);
  const dataCloseCount = countMatches(html, /data-close="/g);
  const sectionImages = (spec.sections || []).map((section) => section.image);
  const uniqueImages = uniqueValues([spec.hero?.image, ...sectionImages]);
  const hasJohn = /\bJohn\b/i.test(html);
  const hasRemoteFontStylesheet = /fonts\.googleapis\.com|fonts\.gstatic\.com|Space\+Grotesk|Source\+Serif\+4/.test(html);

  checks.push({ name: "19 MicroForge topic DSL sections", ok: Array.isArray(spec.sections) && spec.sections.length === 19, detail: String(spec.sections?.length || 0) });
  checks.push({ name: "19 visible section cards", ok: cardCount === 19, detail: String(cardCount) });
  checks.push({ name: "19 full-screen modals", ok: modalCount === 19, detail: String(modalCount) });
  checks.push({ name: "each card has modal trigger", ok: dataModalCount === 19, detail: String(dataModalCount) });
  checks.push({ name: "each modal has close button", ok: dataCloseCount === 19, detail: String(dataCloseCount) });
  checks.push({ name: "hero exists", ok: /class="hero"/.test(html), detail: "hero section" });
  checks.push({ name: "visible hero is about MicroForge", ok: /MicroForge is a local AI operator layer\./.test(html) && /LOCAL AI OPERATOR LAYER/.test(html), detail: "MicroForge hero copy" });
  checks.push({ name: "visible page avoids meta briefing language", ok: !/(Compiled briefing surface|One scrollable master page|screen-recording|B-roll|modal-ready|Use this page as|briefing artifact|mechanics of how|What to explain|Architecture cue|Speaker note|Evidence pointer|Project proof)/i.test(html), detail: "meta copy not rendered in index.html" });
  checks.push({ name: "visible page avoids named-person dependency", ok: !hasJohn, detail: "no John references in public HTML" });
  checks.push({ name: "PHP Compiler structural classes present", ok: /class="site-header"/.test(html) && /class="tray"/.test(html) && /class="flow-panel"/.test(html) && /class="modal-hero-bg"/.test(html), detail: "reference architecture classes" });
  checks.push({ name: "editorial modal structure present", ok: /class="modal-layout"/.test(html) && /class="modal-editorial"/.test(html) && />Explanation<\/p>/.test(html) && />Key points<\/p>/.test(html), detail: "modal editorial baseline" });
  checks.push({ name: "no render-blocking remote font stylesheet", ok: !hasRemoteFontStylesheet, detail: "local/system font stacks only" });
  checks.push({ name: "presentation font stacks present", ok: /Avenir Next Condensed/.test(html) && /Iowan Old Style/.test(html), detail: "display and editorial font stacks" });
  checks.push({ name: "premium hamburger dimensions", ok: /width:\s*34px/.test(html) && /width:\s*30px/.test(html) && /nth-child\(2\)\s*\{\s*width:\s*24px/.test(html), detail: "compact staggered hamburger" });
  checks.push({ name: "Netlify cache headers present", ok: /\/index\.html[\s\S]*must-revalidate/.test(headers) && /\/assets\/images\/\*[\s\S]*immutable/.test(headers), detail: "_headers" });
  checks.push({ name: "no remote runtime dependencies", ok: !/https:\/\//.test(html), detail: "public HTML uses local assets only" });
  checks.push({ name: "local image manifest exists", ok: imageManifest.image_count === 20 && imageManifest.images?.length === 20, detail: `${imageManifest.image_count} images` });
  checks.push({ name: "local image-backed hero/cards/modals", ok: /--hero-image: url\('\.\/assets\/images\//.test(html) && countMatches(html, /background-image:url\('\.\/assets\/images\//g) >= 38, detail: "local image backgrounds" });
  for (const image of imageManifest.images || []) {
    const assetPath = path.join(PAGE_ROOT, image.local_path.replace(/^\.\//, ""));
    checks.push({ name: `local image exists: ${image.id}`, ok: await exists(assetPath) && image.bytes > 0, detail: image.local_path });
  }
  checks.push({ name: "distinct hero and section images", ok: uniqueImages.size === 20, detail: `${uniqueImages.size} unique images` });
  checks.push({ name: "Escape key handler exists", ok: /event\.key !== 'Escape'/.test(html), detail: "inline script" });
  checks.push({ name: "modal scroll lock exists", ok: /modal-locked/.test(html), detail: "scroll lock" });
  checks.push({ name: "readable typography", ok: /clamp\(58px, 9vw, 128px\)/.test(html) && /clamp\(52px, 8\.6vw, 124px\)/.test(html), detail: "large hero/modal type" });
  checks.push({ name: "letter spacing is not negative", ok: !/letter-spacing:\s*-\./.test(html), detail: "no negative letter spacing" });

  const failed = checks.filter((check) => !check.ok);
  const summary = { ok: failed.length === 0, checks };
  console.log(JSON.stringify(summary, null, 2));
  if (failed.length) process.exit(1);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
