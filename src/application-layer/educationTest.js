import assert from "node:assert/strict";
import {
  buildDeterministicEducationAnswer,
  buildUserEducationGrounding,
  validateUserEducationAnswer
} from "./userEducation.js";

const question = "What is the application layer in MicroForge and how is it different from the routing layer?";
const education = await buildUserEducationGrounding({
  question,
  task: {
    preferred_provider: "deepseek",
    preferred_model: "deepseek-microforge:v1"
  },
  providerStatuses: {
    deepseek: {
      displayName: "DeepSeek local worker",
      model: "deepseek-microforge:v1",
      canRun: true
    }
  }
});

assert.equal(education?.intent, "architecture");

const genericAnswer = "The application has a frontend, backend, database, and API. The routing layer provides a structured map for moving data through the system.";
const genericResult = validateUserEducationAnswer({
  question,
  answer: genericAnswer,
  education
});
assert.equal(genericResult.ok, false);
assert.ok(genericResult.missingTerms.includes("MicroForge"));

const deterministicAnswer = await buildDeterministicEducationAnswer({ question, education });
const deterministicResult = validateUserEducationAnswer({
  question,
  answer: deterministicAnswer,
  education
});
assert.equal(deterministicResult.ok, true);

console.log(JSON.stringify({
  ok: true,
  intent: education.intent,
  genericAnswer: {
    status: genericResult.status,
    missingTerms: genericResult.missingTerms,
    violations: genericResult.violations
  },
  deterministicAnswer: {
    status: deterministicResult.status,
    requiredTerms: deterministicResult.requiredTerms
  }
}, null, 2));
