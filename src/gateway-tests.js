#!/usr/bin/env node

import assert from "node:assert/strict";
import http from "node:http";
import { detectOmniRoute, runOmniRoute } from "./providers/omniroute.js";
import { detectNineRouter, runNineRouter } from "./providers/ninerouter.js";

function startFixture({ port, models }) {
  const server = http.createServer(async (request, response) => {
    response.setHeader("content-type", "application/json");
    if (request.url === "/v1/models") {
      response.end(JSON.stringify({ data: models.map((id) => ({ id, object: "model" })) }));
      return;
    }
    if (request.url === "/v1/chat/completions" && request.method === "POST") {
      let body = "";
      for await (const chunk of request) body += chunk;
      const parsed = JSON.parse(body);
      response.end(JSON.stringify({ choices: [{ message: { content: `fixture response from ${parsed.model}` } }] }));
      return;
    }
    response.writeHead(404);
    response.end(JSON.stringify({ error: "not found" }));
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

async function main() {
  const omniServer = await startFixture({ port: 23128, models: ["auto", "auto/fast"] });
  const nineServer = await startFixture({ port: 23129, models: ["kr/claude-sonnet-4.5", "opencode/free"] });
  const original = {
    OMNIROUTE_BASE_URL: process.env.OMNIROUTE_BASE_URL,
    OMNIROUTE_DEFAULT_MODEL: process.env.OMNIROUTE_DEFAULT_MODEL,
    NINEROUTER_BASE_URL: process.env.NINEROUTER_BASE_URL,
    NINEROUTER_DEFAULT_MODEL: process.env.NINEROUTER_DEFAULT_MODEL
  };

  try {
    process.env.OMNIROUTE_BASE_URL = "http://127.0.0.1:23128/v1";
    process.env.OMNIROUTE_DEFAULT_MODEL = "auto/fast";
    process.env.NINEROUTER_BASE_URL = "http://127.0.0.1:23129/v1";
    process.env.NINEROUTER_DEFAULT_MODEL = "kr/claude-sonnet-4.5";

    const omni = await detectOmniRoute();
    const nine = await detectNineRouter();
    assert.equal(omni.canRun, true);
    assert.equal(omni.model, "auto/fast");
    assert.equal(omni.gateway, true);
    assert.equal(omni.completionRequiresExplicitSelection, true);
    assert.equal(nine.canRun, true);
    assert.equal(nine.model, "kr/claude-sonnet-4.5");
    assert.equal(nine.gateway, true);

    process.env.OMNIROUTE_BASE_URL = "https://example.com/v1";
    const blocked = await detectOmniRoute();
    assert.equal(blocked.canRun, false);
    assert.equal(blocked.mode, "blocked_non_loopback");
    process.env.OMNIROUTE_BASE_URL = "http://127.0.0.1:23128/v1";

    const prompt = { taskType: "chat", messages: [{ role: "user", content: "Say hello." }] };
    const omniRun = await runOmniRoute(omni, prompt);
    const nineRun = await runNineRouter(nine, prompt);
    assert.equal(omniRun.ok, true);
    assert.equal(nineRun.ok, true);
    assert.match(omniRun.output, /auto\/fast/);
    assert.match(nineRun.output, /claude-sonnet/);

    console.log(JSON.stringify({
      ok: true,
      checks: [
        "OmniRoute /v1/models discovery",
        "9Router /v1/models discovery",
        "Dynamic model selection",
        "OpenAI-compatible completion adapter",
        "Gateway providers marked explicit-selection only"
      ]
    }, null, 2));
  } finally {
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await Promise.all([
      new Promise((resolve) => omniServer.close(resolve)),
      new Promise((resolve) => nineServer.close(resolve))
    ]);
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error.message }, null, 2));
  process.exitCode = 1;
});
