import { sanitizeText } from "../providers/types.js";

function compact(value) {
  return sanitizeText(String(value ?? "")).replace(/\s+/g, " ").trim();
}

export function buildChatAnswerRepairInstruction(fidelityResult) {
  const missingTerms = (fidelityResult?.missingTerms || []).map(compact).filter(Boolean);
  return [
    "Your previous answer omitted required details from the authoritative context.",
    "Missing terms:",
    ...missingTerms.map((term) => `- ${term}`),
    "",
    "Rewrite the answer in plain English and include every missing term naturally.",
    "Do not invent new fields.",
    "Do not overexpand.",
    "Do not mention that this is a rewrite, repair, revision, correction, previous answer, omitted detail, missing term, retrieved context, or authoritative context.",
    "Return the corrected answer only."
  ].join("\n");
}

export function appendDeterministicContextNote(answer, missingTerms = []) {
  const terms = missingTerms.map(compact).filter(Boolean);
  if (!terms.length) return { output: String(answer || "").trim(), noteAdded: false };
  const note = `Authoritative context detail preserved: ${terms.join(", ")}.`;
  return {
    output: [String(answer || "").trim(), "", note].filter(Boolean).join("\n"),
    noteAdded: true,
    note
  };
}
