import assert from "node:assert/strict";
import test from "node:test";
import { fetchJson } from "../src/providers/types.js";
import { getTerminalBridgeToken, validateTerminalBridgeToken } from "../src/terminal/terminalSecurity.js";
import { buildTerminalEnvironment } from "../src/terminal/shellEnvironment.js";

if (process.env.MICROFORGE_MODEL_FREE !== "1") throw Error("Use a disposable, model-free profile");

test("upgrade tickets expire and cannot be replayed", () => {
  const token = getTerminalBridgeToken();
  assert.equal(validateTerminalBridgeToken("invalid"), false);
  assert.equal(validateTerminalBridgeToken(token), true);
  assert.equal(validateTerminalBridgeToken(token), false);
  const expired = getTerminalBridgeToken();
  const original = globalThis.performance;
  try {
    globalThis.performance = { now: () => original.now() + 31000 };
    assert.equal(validateTerminalBridgeToken(expired), false);
  } finally { globalThis.performance = original; }
});

test("synthetic provider transport honors cancellation, timeouts and error status", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = (_, {signal}) => new Promise((resolve, reject) => {
      signal.throwIfAborted();
      signal.addEventListener("abort", () => reject(signal.reason), {once:true});
    });
    const request = new AbortController();
    const pending = fetchJson("https://fixture.invalid", {signal:request.signal}, 1000);
    request.abort();
    assert.equal((await pending).failure, "cancelled");
    assert.equal((await fetchJson("https://fixture.invalid", {}, 10)).failure, "timeout");
    globalThis.fetch = async () => new Response("unavailable",{status:503});
    const result = await fetchJson("https://fixture.invalid");
    assert.equal(result.ok,false);
    assert.equal(result.status,503);
  } finally { globalThis.fetch = original; }
});

test("the interactive shell does not receive the provider profile", () => {
  const marker = "synthetic-" + Date.now();
  const shell = buildTerminalEnvironment({OPENROUTER_API_KEY:marker,LOCAL_MICRO_WORKER_ENV_FILE:marker});
  assert(!JSON.stringify(shell).includes(marker));
});
