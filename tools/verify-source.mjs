import { readFileSync, lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../",import.meta.url));
const files = JSON.parse(readFileSync(new URL("./runtime-inputs.json",import.meta.url),"utf8"));
const errors = [];
for (const [name, hash] of Object.entries(files)) {
  const file = path.resolve(root,name);
  try {
    if (!file.startsWith(root) || realpathSync(file) !== file || !lstatSync(file).isFile()) throw Error();
    if (createHash("sha256").update(readFileSync(file)).digest("hex") !== hash) errors.push({name,reason:"changed"});
  } catch { errors.push({name,reason:"missing or redirected"}); }
}
for (const sub of ["",...(process.argv.includes("--desktop") ? ["desktop-electrobun"] : [])]) {
  const manifest = path.join(root,sub,"package.json");
  const require = createRequire(manifest);
  for (const name of Object.keys(JSON.parse(readFileSync(manifest)).dependencies)) {
    try {
      const dir = path.join(root,sub,"node_modules",name);
      if (realpathSync(dir) !== dir || JSON.parse(readFileSync(path.join(dir,"package.json"))).name !== name) throw Error();
      if (!sub && !require.resolve(name).startsWith(dir + path.sep)) throw Error();
    } catch { errors.push({name,reason:"local dependency missing or redirected"}); }
  }
}
if (Number(process.versions.node.split(".")[0]) < 20) errors.push({name:"node",reason:"requires Node >=20"});
console.log(JSON.stringify({ok:!errors.length,inputs:Object.keys(files).length,errors}));
if (errors.length) process.exitCode=1;
