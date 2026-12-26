import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..", "..");
const htmlPath = path.join(projectRoot, "video-briefing-pages", "microforge-local-ai-operator-layer", "index.html");

console.log(htmlPath);
spawn("open", [htmlPath], { stdio: "ignore", detached: true }).unref();
