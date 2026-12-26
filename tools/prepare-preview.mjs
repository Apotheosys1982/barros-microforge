import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";

const root = fileURLToPath(new URL("../", import.meta.url));
if (process.platform !== "darwin" || process.arch !== "arm64") throw Error("Requires macOS arm64");
const build = path.join(root, "desktop-electrobun/build/dev-macos-arm64/MicroForge-dev.app");
if (fs.existsSync(build)) throw Error("Use a fresh evaluation export without an existing app");
for (const args of [["tools/verify-source.mjs","--desktop"],["src/desktop-runner.js","build"]]) {
  const result = spawnSync(process.execPath, args, { cwd:root, stdio:"inherit",
    env:{...process.env, MICROFORGE_MODEL_FREE:"1", MICROFORGE_PREVIEW:"1"} });
  if (result.status !== 0) throw Error("Preview preparation failed");
}
const server = createServer();
await new Promise((resolve,reject) => server.once("error",reject).listen(0,"127.0.0.1",resolve));
const port = server.address().port;
server.close();
fs.writeFileSync(path.join(build,"Contents/Resources/microforge-preview.json"),
  JSON.stringify({port}), {flag:"wx", mode:0o600});
console.log(JSON.stringify({build,port,profile:"model-free evaluation"}));
