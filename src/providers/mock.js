export async function detectMock() {
  const enabled = process.env.USE_MOCK_PROVIDER_IF_LOCAL_MODEL_UNAVAILABLE !== "false";
  return {
    provider: "mock",
    tier: 9,
    role: "explicit deterministic fallback for contract testing",
    installed: enabled,
    available: enabled,
    canRun: enabled,
    mode: enabled ? "deterministic" : "disabled",
    command: null,
    commandPath: null,
    endpoint: null,
    model: "mock-contract-fixture",
    notes: enabled
      ? ["Mock provider is available only when explicitly selected or as a clearly labeled fallback."]
      : ["Mock provider disabled by USE_MOCK_PROVIDER_IF_LOCAL_MODEL_UNAVAILABLE=false."]
  };
}

function mockStorageKey(value) {
  const key = String(value || "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^[^a-z]+/, "");
  return key || "field";
}

function mockFieldType(label) {
  const text = String(label || "").toLowerCase();
  if (/\bemail\b/.test(text)) return "email";
  if (/\b(phone|mobile|telephone|cell)\b/.test(text)) return "phone";
  if (/\b(date|timeline|when)\b/.test(text)) return "date";
  if (/\b(budget|price|amount|number|wpm|speed)\b/.test(text)) return "number";
  if (/\b(notes|comments|message|description)\b/.test(text)) return "textarea";
  return "text";
}

function mockValidationRulesForType(type) {
  if (type === "email") return ["required", "email"];
  if (type === "phone") return ["required", "phone"];
  if (type === "number") return ["required", "number"];
  if (type === "date") return ["required", "date"];
  return ["required"];
}

function mockField(label, index) {
  const storageKey = mockStorageKey(label);
  const type = mockFieldType(label);
  const fieldId = storageKey.replace(/_/g, "-");
  return {
    field_id: fieldId.length > 1 ? fieldId : `field-${index + 1}`,
    name: storageKey,
    label,
    type,
    required: true,
    placeholder: type === "email" ? "you@example.com" : `Enter ${label.toLowerCase()}`,
    options: [],
    validation: {
      rules: mockValidationRulesForType(type),
      error_message: `${label} is required.`
    },
    storage_key: storageKey
  };
}

function parseCorrectionFieldLabels(promptText) {
  const labels = [];
  let active = false;
  for (const line of String(promptText || "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "All explicitly requested fields:" || trimmed === "Missing requested fields:") {
      active = true;
      continue;
    }
    if (!trimmed.startsWith("- ")) {
      active = false;
      continue;
    }
    if (!active) continue;
    const match = trimmed.match(/^-\s+(.+?)(?:\s+\(storage_key:\s*[^)]+\))?$/);
    if (match?.[1]) labels.push(match[1].trim());
  }
  const seen = new Set();
  return labels.filter((label) => {
    const key = mockStorageKey(label);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function mockCorrectedSurfaceSpec(promptText, now) {
  if (!String(promptText || "").includes("Correction instructions:")) return null;
  const labels = parseCorrectionFieldLabels(promptText);
  if (!labels.length) return null;
  const fields = labels.map(mockField);
  const includeFields = fields.map((field) => field.storage_key);
  return {
    spec_version: "0.1",
    surface_id: "mock-corrected-surface-spec",
    surface_type: "lead_capture",
    title: "Corrected Mock SurfaceSpec",
    purpose: "Create a strict corrected SurfaceSpec for contract testing.",
    audience: {
      primary_user: "Test user",
      buyer_or_operator: "Operator",
      context: "Local contract validation"
    },
    business_context: {
      industry: "testing",
      use_case: "surface spec request fidelity validation",
      offer: "Validated compiler input",
      trust_problem: "The router must reject incomplete field lists."
    },
    primary_outcome: {
      user_action: "Submit requested details",
      business_result: "Validated SurfaceSpec is available",
      success_state: "A receipt is generated"
    },
    inputs: {
      natural_language_request: "Corrected mock SurfaceSpec.",
      source_notes: [],
      assumptions: ["This is a deterministic correction fixture."],
      missing_info: []
    },
    fields,
    sections: [
      {
        section_id: "hero",
        section_type: "hero",
        heading: "Corrected Mock SurfaceSpec",
        subheading: "Strict fixture output.",
        body: "Used for local validator testing.",
        blocks: []
      },
      {
        section_id: "lead-form",
        section_type: "form",
        heading: "Requested Details",
        subheading: "All explicitly requested fields are represented.",
        body: "Submit the requested information for review.",
        blocks: []
      }
    ],
    actions: [
      {
        action_id: "submit-corrected-mock",
        label: "Submit",
        action_type: "submit_form",
        target: fields[0]?.field_id || "requested-details",
        success_message: "Mock receipt ready."
      }
    ],
    validation_rules: fields.map((field) => ({
      rule_id: `${field.field_id}-required`,
      applies_to: field.field_id,
      rule: `${field.label} is required`,
      blocking: true,
      message: `${field.label} is required.`
    })),
    outputs: { display: ["receipt"], files: [], storage: includeFields, notifications: [] },
    receipt: {
      enabled: true,
      receipt_title: "Corrected Mock SurfaceSpec Receipt",
      include_fields: includeFields,
      include_timestamp: true,
      include_status: true,
      status_values: ["submitted", "review_required"]
    },
    security_boundaries: {
      no_credentials: true,
      no_sensitive_data_required: true,
      human_review_required: true,
      notes: ["No secrets or sensitive data."]
    },
    compiler_targets: {
      php: true,
      static_preview: true,
      cloudflare_later: false,
      netlify_static_later: true
    },
    metadata: {
      tags: ["mock", "surface-spec", "validator"],
      keywords: ["corrected mock surface spec"],
      created_by_provider: "mock",
      needs_big_model_review: false,
      corrected_at: now
    }
  };
}

export async function runMock(_status, prompt) {
  const taskType = prompt.taskType;
  const now = new Date().toISOString();
  const json = (value) => JSON.stringify(value, null, 2);
  const outputs = {
    "chat": [
      "Mock chat response:",
      "",
      "I can help shape this into a local-router task, SurfaceSpec, compiler input, or implementation checklist. For a real answer, choose FactForge Qwen v3, qwen-small, ornith, apfel, openrouter, or nvidia-nim."
    ].join("\n"),
    "learning-lab": [
      "# Mock Learning Lab Note",
      "",
      "## Concept",
      "A compact context card summarizes what happened and points to the artifact instead of copying the whole file.",
      "",
      "## Minimal example",
      "`mode=learning_lab`, `topic=PHP form validation`, `artifact_path=scratch/outputs/example.php`.",
      "",
      "## Why it matters",
      "Chat can later retrieve the card and explain the related work without stuffing full artifacts into the prompt.",
      "",
      "## Practical takeaway",
      "Write summaries and pointers; keep receipts as the source of truth."
    ].join("\n"),
    "surface-spec": json({
      spec_version: "0.1",
      surface_id: "mock-surface-spec",
      surface_type: "lead_capture",
      title: "Mock SurfaceSpec",
      purpose: "Create a strict mock SurfaceSpec for contract testing.",
      audience: {
        primary_user: "Test user",
        buyer_or_operator: "Operator",
        context: "Local contract validation"
      },
      business_context: {
        industry: "testing",
        use_case: "surface spec validation",
        offer: "Validated compiler input",
        trust_problem: "The router must reject loose JSON."
      },
      primary_outcome: {
        user_action: "Submit test details",
        business_result: "Validated SurfaceSpec is available",
        success_state: "A receipt is generated"
      },
      inputs: {
        natural_language_request: "Create a mock SurfaceSpec.",
        source_notes: [],
        assumptions: ["This is a deterministic fallback fixture."],
        missing_info: []
      },
      fields: [
        {
          field_id: "contact-email",
          name: "contact_email",
          label: "Email",
          type: "email",
          required: true,
          placeholder: "you@example.com",
          options: [],
          validation: { rules: ["email"], error_message: "Enter a valid email." },
          storage_key: "contact_email"
        }
      ],
      sections: [
        {
          section_id: "hero",
          section_type: "hero",
          heading: "Mock SurfaceSpec",
          subheading: "Strict fixture output.",
          body: "Used for local validator testing.",
          blocks: []
        }
      ],
      actions: [
        {
          action_id: "submit-mock",
          label: "Submit",
          action_type: "submit_form",
          target: "contact-email",
          success_message: "Mock receipt ready."
        }
      ],
      validation_rules: [
        {
          rule_id: "email-required",
          applies_to: "contact-email",
          rule: "email must be valid",
          blocking: true,
          message: "Email is required."
        }
      ],
      outputs: { display: ["receipt"], files: [], storage: ["mock_receipt"], notifications: [] },
      receipt: {
        enabled: true,
        receipt_title: "Mock SurfaceSpec Receipt",
        include_fields: ["contact_email"],
        include_timestamp: true,
        include_status: true,
        status_values: ["submitted", "review_required"]
      },
      security_boundaries: {
        no_credentials: true,
        no_sensitive_data_required: true,
        human_review_required: true,
        notes: ["No secrets or sensitive data."]
      },
      compiler_targets: {
        php: true,
        static_preview: true,
        cloudflare_later: false,
        netlify_static_later: true
      },
      metadata: {
        tags: ["mock", "surface-spec", "validator"],
        keywords: ["mock surface spec"],
        created_by_provider: "mock",
        needs_big_model_review: true
      }
    }),
    "metadata-tags": json({ tags: ["local-router", "contract-bound", "receipt-driven"] }),
    "screenshot-caption": json({ caption: "Provider status and validation results." }),
    "slug-cleanup": json({ slug: "local-micro-worker-router" }),
    "receipt-object": json({ task: "mock_task", status: "accepted", artifact: "mock artifact", timestamp: now }),
    "json-schema-fragment": json({
      type: "object",
      properties: {
        title: { type: "string" },
        status: { type: "string" }
      },
      required: ["title"]
    }),
    "appspec-fragment": json({
      module: "mock_module",
      entities: [],
      operations: []
    }),
    "test-fixture": json({
      valid: [{ title: "Valid fixture", status: "accepted" }],
      invalid: [{ title: "", status: "missing_title" }]
    }),
    "css-component": ".mock-component {\n  border: 1px solid #d7dde5;\n  border-radius: 8px;\n  padding: 12px;\n}\n",
    "js-ui-helper": "function formatStatus(value) {\n  return String(value || '').trim().toLowerCase();\n}\n",
    "regex-parser-helper": "function parseSlug(value) {\n  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');\n}\n",
    "php-validator": "<?php\nfunction validate_mock_row(array $row): array {\n    $errors = [];\n    if (empty($row['title'])) {\n        $errors[] = 'title is required';\n    }\n    return ['ok' => count($errors) === 0, 'errors' => $errors];\n}\n",
    "php-csv-writer": "<?php\nfunction append_mock_csv_row(string $path, array $row): array {\n    return ['ok' => is_string($path) && $path !== '', 'errors' => []];\n}\n",
    "php-config-loader": "<?php\nfunction load_mock_config(array $config): array {\n    return $config;\n}\n",
    "php-receipt-renderer": "<?php\nfunction render_mock_receipt(array $receipt): string {\n    return json_encode($receipt, JSON_PRETTY_PRINT);\n}\n"
  };
  const correctionOutput = taskType === "surface-spec" ? mockCorrectedSurfaceSpec(prompt.flat, now) : null;
  const output = correctionOutput ? json(correctionOutput) : outputs[taskType] || json({ status: "ok", timestamp: now });
  return {
    ok: true,
    provider: "mock",
    output,
    rawOutput: output,
    model: "mock-contract-fixture",
    endpoint: "local-deterministic"
  };
}
