import path from "node:path";

const CONTRACTS = {
  "surface-spec": {
    outputFormat: "json",
    extension: "json",
    returnDirective: "valid SurfaceSpec v0.1 JSON only, matching the fixed schema and no markdown.",
    requiredKeys: [
      "spec_version",
      "surface_id",
      "surface_type",
      "title",
      "purpose",
      "audience",
      "business_context",
      "primary_outcome",
      "inputs",
      "fields",
      "sections",
      "actions",
      "validation_rules",
      "outputs",
      "receipt",
      "security_boundaries",
      "compiler_targets",
      "metadata"
    ]
  },
  "chat": {
    outputFormat: "markdown",
    extension: "md",
    returnDirective: "a concise, useful chat response in plain Markdown.",
    requiredKeys: [],
    allowsMarkdown: true,
    allowsConversational: true,
    allowsReferences: true
  },
  "learning-lab": {
    outputFormat: "markdown",
    extension: "md",
    returnDirective: "a compact learning note with a concept explanation, minimal example, and one practical takeaway.",
    requiredKeys: [],
    allowsMarkdown: true,
    allowsConversational: true,
    allowsReferences: true
  },
  "php-validator": {
    outputFormat: "php",
    extension: "php",
    returnDirective: "PHP code only, beginning with <?php, containing one validation function and no markdown.",
    requiredKeys: []
  },
  "php-csv-writer": {
    outputFormat: "php",
    extension: "php",
    returnDirective: "PHP code only, beginning with <?php, containing one CSV writer function and no markdown.",
    requiredKeys: [],
    allowsFileWriteCode: true
  },
  "php-config-loader": {
    outputFormat: "php",
    extension: "php",
    returnDirective: "PHP code only, beginning with <?php, containing one config loader function and no markdown.",
    requiredKeys: []
  },
  "php-receipt-renderer": {
    outputFormat: "php",
    extension: "php",
    returnDirective: "PHP code only, beginning with <?php, containing one receipt renderer function and no markdown.",
    requiredKeys: []
  },
  "json-schema-fragment": {
    outputFormat: "json",
    extension: "json",
    returnDirective: "valid JSON only, with a JSON Schema object as the root and no markdown.",
    requiredKeys: []
  },
  "appspec-fragment": {
    outputFormat: "json",
    extension: "json",
    returnDirective: "valid JSON only, with an AppSpec fragment object as the root and no markdown.",
    requiredKeys: []
  },
  "css-component": {
    outputFormat: "css",
    extension: "css",
    returnDirective: "CSS only, containing one component block and no HTML or markdown.",
    requiredKeys: []
  },
  "js-ui-helper": {
    outputFormat: "javascript",
    extension: "js",
    returnDirective: "JavaScript only, containing one browser helper and no markdown.",
    requiredKeys: []
  },
  "regex-parser-helper": {
    outputFormat: "javascript",
    extension: "js",
    returnDirective: "JavaScript only, containing one regex or parser helper and no markdown.",
    requiredKeys: []
  },
  "test-fixture": {
    outputFormat: "json",
    extension: "json",
    returnDirective: "valid JSON only, containing valid and invalid fixture objects and no markdown.",
    requiredKeys: []
  },
  "metadata-tags": {
    outputFormat: "json",
    extension: "json",
    returnDirective: "valid JSON only, containing short metadata and no markdown.",
    requiredKeys: ["tags"]
  },
  "screenshot-caption": {
    outputFormat: "json",
    extension: "json",
    returnDirective: "valid JSON only, containing a short caption and no markdown.",
    requiredKeys: ["caption"]
  },
  "slug-cleanup": {
    outputFormat: "json",
    extension: "json",
    returnDirective: "valid JSON only, containing one safe slug and no markdown.",
    requiredKeys: ["slug"]
  },
  "receipt-object": {
    outputFormat: "json",
    extension: "json",
    returnDirective: "valid JSON only, containing a receipt object and no markdown.",
    requiredKeys: ["task", "status", "artifact", "timestamp"]
  }
};

export function getOutputContract(taskType) {
  const contract = CONTRACTS[taskType];
  if (!contract) {
    throw new Error(`Unknown task type: ${taskType}`);
  }
  return { taskType, ...contract };
}

export function listContracts() {
  return Object.fromEntries(Object.entries(CONTRACTS).map(([taskType, contract]) => [taskType, { ...contract }]));
}

export function getOutputExtension(taskType) {
  return getOutputContract(taskType).extension;
}

export function inferTaskTypeFromPath(filePath) {
  const baseName = path.basename(filePath).toLowerCase();
  const taskTypes = Object.keys(CONTRACTS).sort((a, b) => b.length - a.length);
  for (const taskType of taskTypes) {
    if (baseName.includes(taskType)) return taskType;
    if (baseName.includes(taskType.replaceAll("-", "_"))) return taskType;
  }
  const extension = path.extname(filePath).replace(".", "").toLowerCase();
  if (extension === "php") return "php-validator";
  if (extension === "css") return "css-component";
  if (extension === "js" || extension === "mjs") return "js-ui-helper";
  if (extension === "md" || extension === "txt") return "chat";
  if (extension === "json") return "json-schema-fragment";
  throw new Error(`Could not infer task type from output file: ${filePath}`);
}
