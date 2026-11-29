function djb2(input: string) {
  let hash = 5381;

  for (let i = 0; i < input.length; i++) {
    hash = (hash * 33) ^ input.charCodeAt(i);
  }

  return (hash >>> 0).toString(16);
}

export function fingerprintError(error: Error) {
  const stack = typeof error.stack === "string" ? error.stack : "";
  const lines = stack.split("\n").slice(0, 3).join("\n");

  return djb2(`${error.name}\n${lines}`);
}

// Order matters: URLs and quoted strings may contain uuids, hex and numbers.
const MESSAGE_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'`<>()]+/gi, "<url>"],
  [/(?<!\w)(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, "<str>"],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<uuid>"],
  [/\b0x[0-9a-f]+\b/gi, "<hex>"],
  // 6+ hex chars with at least one digit and one letter (hashes, object ids)
  [/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{6,}\b/gi, "<hex>"],
  [/\d+(?:\.\d+)*/g, "<num>"],
];

/** Replaces dynamic parts of a message (urls, quoted strings, uuids, hex, numbers) with fixed placeholders. */
export const normalizeErrorMessage = (message: string): string =>
  MESSAGE_PATTERNS.reduce((acc, [pattern, placeholder]) => acc.replace(pattern, placeholder), message).trim();
