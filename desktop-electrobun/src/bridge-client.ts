import path from "node:path";
import fs from "node:fs";
export function bridgeUrlFromEnv() {
  const url = new URL(Bun.env.MICROFORGE_BRIDGE_URL || "http://127.0.0.1:" + (Bun.env.MICROFORGE_BRIDGE_PORT || "38731"));
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.username || url.password) {
    throw new Error("A local MicroForge bridge is required.");
  }
  return url.origin;
}

export function projectRootFromEnv() {
  const root = Bun.env.MICROFORGE_PROJECT_ROOT || path.resolve(process.cwd(), "..");
  if (!fs.existsSync(path.join(root, "src", "bridge-server.js"))) throw new Error("Missing MicroForge runtime.");
  return fs.realpathSync(root);
}
