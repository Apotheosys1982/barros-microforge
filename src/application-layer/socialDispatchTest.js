import { Readable } from "node:stream";
import { routeBridgeRequest } from "../bridge-routes.js";

const body = Readable.from([Buffer.from(JSON.stringify({
  message: "  @@MicroForgeSocialEngine   GenerateNextCanonicalPost  ",
  socialDryRun: true,
  socialProvider: "mock"
}))]);
const result = await routeBridgeRequest(Object.assign(body, {
  method: "POST",
  url: "/api/chat/run",
  headers: { "content-type": "application/json" }
}));

const ok = Boolean(
  result.ok &&
  result.dryRun &&
  result.taskType === "social-content" &&
  result.socialEngine?.label === "Social Engine" &&
  result.socialEngine?.approvalStatus === "approval_required" &&
  result.validationStatus === "passed" &&
  !/router task|placeholders|below is/i.test(result.post || "")
);

console.log(JSON.stringify({
  ok,
  test: "exact-social-command-dispatch",
  taskType: result.taskType,
  status: result.status,
  validationStatus: result.validationStatus,
  socialEngine: result.socialEngine
}, null, 2));

if (!ok) process.exitCode = 1;
