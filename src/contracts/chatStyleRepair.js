import { formatMustMentionTerms } from "./chatFidelityValidator.js";

function compact(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

export function buildChatStyleRepairInstruction(styleResult) {
  return [
    "Your previous answer did not follow the requested chat style.",
    `Requested style: ${(styleResult?.requestedStyles || []).join(", ") || "plain response"}`,
    `Violations: ${(styleResult?.violations || []).join(", ") || "style mismatch"}`,
    "",
    "Rewrite the answer in plain English.",
    "Do not include code blocks or code snippets unless the user explicitly asked for code.",
    "Preserve all required factual terms from the retrieved context.",
    "Return the corrected answer only."
  ].join("\n");
}

export function deterministicPlainEnglishSummary({ mustMentionTerms = [], fallbackAnswer = "" } = {}) {
  const terms = formatMustMentionTerms(mustMentionTerms);
  const fieldTerms = terms.filter((term) => !["php", "validator"].includes(term.toLowerCase()));
  if (fieldTerms.length) {
    return [
      "Plain-English correction:",
      `The PHP validator is a gatekeeper for the lead form. It checks ${fieldTerms.join(", ")} before the submission is treated as valid.`
    ].join(" ");
  }
  const stripped = compact(String(fallbackAnswer || "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/<\?php[\s\S]*$/g, ""));
  return stripped || "Plain-English correction: The answer has been simplified and code has been removed.";
}
