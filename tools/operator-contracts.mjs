import assert from "node:assert/strict";
import test from "node:test";
import {verifyTerminalProof} from "../src/terminal/terminalCheck.js";
import {assertLocalRequest} from "../src/bridge-security.js";
import {buildTerminalEnvironment} from "../src/terminal/shellEnvironment.js";
import {loadRegistry} from "../src/application-layer/registryLoader.js";
import {validateRegistry} from "../src/application-layer/schemaValidator.js";
import {evaluatePolicy} from "../src/application-layer/policyEngine.js";
import {detectAllProviders} from "../src/router.js";

if (process.env.MICROFORGE_MODEL_FREE !== "1") throw Error("Use an isolated model-free profile.");
test("receipt requires real output and matching bytes",()=>{
  assert(!verifyTerminalProof("printf '%s' $((51+37))","88\n","case",51));
  assert(!verifyTerminalProof("case=88","89\n","case",51));
  assert(verifyTerminalProof("case=88\r\n","88\n","case",51));
});
test("WebView requests belong to this listener",()=>{
  const local={socket:{remoteAddress:"127.0.0.1",localPort:40123},headers:{host:"127.0.0.1:40123",origin:"http://127.0.0.1:40123"}};
  assertLocalRequest(local);
  for (const origin of ["null","http://localhost:60222"]) {
    assert.throws(()=>assertLocalRequest({...local,headers:{...local.headers,origin}}));
  }
});
test("no ambient marker in shell environment",()=>{
  process.env.MF_OPERATOR_MARKER="synthetic";
  try{assert(!buildTerminalEnvironment().MF_OPERATOR_MARKER);}
  finally{delete process.env.MF_OPERATOR_MARKER;}
});
test("mandatory tool and unknown action fail closed",async()=>{
  const registry=await loadRegistry();
  assert.equal((await evaluatePolicy({registry,actionId:"invalid_fixture"})).decision,"deny");
  registry.objects.tool.find(t=>t.id==="embedded_terminal").status="unavailable";
  assert.equal((await validateRegistry(registry)).ok,false);
});
test("model-free discovery keeps live providers disabled",async()=>{
  for (const [id,p] of Object.entries(await detectAllProviders())) {
    if(id!=="mock") assert.equal(p.canRun,false);
  }
});
