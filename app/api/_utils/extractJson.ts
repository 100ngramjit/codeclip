import { jsonrepair } from "jsonrepair";

/**
 * Removes <think>...</think> reasoning blocks emitted by reasoning models.
 */
function stripThinkBlocks(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

/**
 * Strips an outer markdown code fence without touching fenced code blocks
 * embedded inside JSON string values (such as a "markdown" field).
 */
function stripOuterCodeFence(text: string, languagesPattern = "json"): string {
  const trimmed = text.trim();

  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(new RegExp(`^\\\`\\\`\\\`(?:${languagesPattern})?\\s*\\r?\\n?`, "i"), "")
      .replace(/\r?\n?```\s*$/, "")
      .trim();
  }

  // Handle leading prose before an outer ```json fence, stopping at the final closing fence.
  const fenceStart = trimmed.match(new RegExp("```(?:" + languagesPattern + ")\\s*\\r?\\n", "i"));
  if (fenceStart && fenceStart.index !== undefined) {
    const afterStart = trimmed.slice(fenceStart.index + fenceStart[0].length);
    const lastFence = afterStart.lastIndexOf("```");
    if (lastFence !== -1) {
      return afterStart.slice(0, lastFence).trim();
    }
    return afterStart.trim();
  }

  return trimmed;
}

/**
 * Extracts the first balanced JSON object or array using string-aware brace matching,
 * so braces/brackets/backticks inside JSON string literals cannot truncate the payload.
 */
function extractBalancedJson(text: string): string | null {
  const startIdx = text.search(/[{\[]/);
  if (startIdx === -1) return null;

  const openChar = text[startIdx];
  const closeChar = openChar === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === openChar) {
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return text.slice(startIdx, i + 1);
      }
    }
  }

  // Unclosed/truncated JSON — return from startIdx so jsonrepair can close it.
  return text.slice(startIdx);
}

/**
 * Extracts clean JSON from an AI model response.
 * Handles:
 * - <think>...</think> reasoning blocks
 * - Outer ```json ... ``` or ``` ... ``` markdown code fences
 * - Inner code fences inside JSON string properties (e.g., "markdown")
 * - Leading/trailing prose around a JSON object/array
 */
export function extractJson(raw: string | null | undefined): string {
  if (!raw) return "{}";

  let text = stripThinkBlocks(raw);
  text = stripOuterCodeFence(text, "json");

  if (text.startsWith("{") || text.startsWith("[")) {
    const balanced = extractBalancedJson(text);
    return balanced || text || "{}";
  }

  const balanced = extractBalancedJson(text);
  if (balanced) return balanced;

  return text || "{}";
}

/**
 * Extracts and parses JSON from an AI model response, falling back to jsonrepair
 * when the model emits minor syntax errors (unescaped quotes, missing/trailing commas,
 * unescaped newlines, or truncated output).
 */
export function parseAiJson<T = unknown>(raw: string | null | undefined): T {
  const stripped = stripOuterCodeFence(stripThinkBlocks(raw ?? ""), "json");
  const candidate = extractJson(raw);

  try {
    return JSON.parse(candidate) as T;
  } catch (primaryError) {
    for (const input of [candidate, stripped]) {
      if (!input) continue;
      try {
        const repaired = jsonrepair(input);
        return JSON.parse(repaired) as T;
      } catch {
        // Try next candidate
      }
    }
    throw primaryError;
  }
}

/**
 * Extracts clean code (non-JSON) from an AI model response.
 * Strips think tags and outer code fences while preserving inner backticks.
 */
export function extractCode(raw: string | null | undefined): string {
  if (!raw) return "";

  const text = stripThinkBlocks(raw);
  return stripOuterCodeFence(text, "[a-zA-Z0-9_+-]+");
}
