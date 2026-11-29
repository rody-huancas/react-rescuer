function djb2(input: string) {
  let hash = 5381;

  for (let i = 0; i < input.length; i++) {
    hash = (hash * 33) ^ input.charCodeAt(i);
  }

  return (hash >>> 0).toString(16);
}

// export function fingerprintError(error: Error) {
//   const stack = typeof error.stack === "string" ? error.stack : "";
//   const lines = stack.split("\n").slice(0, 3).join("\n");
//
//   return djb2(`${error.name}\n${lines}`);
// }

const MAX_FRAMES = 3;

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

const V8_FRAME_WITH_LOCATION = /^\s*at\s+(?:async\s+)?(?:new\s+)?(.*?)(?:\s+\[as [^\]]+\])?\s+\((.*)\)\s*$/;
const V8_FRAME_LOCATION_ONLY = /^\s*at\s+(?:async\s+)?(.*?)\s*$/;
const GECKO_FRAME            = /^\s*(.*?)@(.*?)\s*$/;

// react / react-dom / scheduler, from node_modules or pre-bundled deps (e.g. Vite's react-dom_client.js)
const INTERNAL_LOCATION = /(?:node_modules[\\/](?:react|react-dom|scheduler)[\\/])|(?:[\\/](?:react-dom|scheduler)[^\\/]*$)|(?:[\\/]react(?:[._][^\\/]*)?$)/;

type ParsedFrame = { fn: string; location: string };

const stripPosition = (location: string): string =>
  location.replace(/[?#][^:]*/, "").replace(/(?::\d+){1,2}$/, "");

const normalizeFunctionName = (name: string): string => {
  const trimmed = name.trim();
  return trimmed === "" || trimmed === "<anonymous>" ? "anonymous" : trimmed;
};

const parseFrame = (line: string, isV8: boolean): ParsedFrame | null => {
  if (isV8) {
    const withLocation = V8_FRAME_WITH_LOCATION.exec(line);
    if (withLocation) return { fn: withLocation[1] ?? "", location: withLocation[2] ?? "" };

    const locationOnly = V8_FRAME_LOCATION_ONLY.exec(line);
    return locationOnly ? { fn: "", location: locationOnly[1] ?? "" } : null;
  }

  const gecko = GECKO_FRAME.exec(line);
  return gecko ? { fn: gecko[1] ?? "", location: gecko[2] ?? "" } : null;
};

/** Replaces dynamic parts of a message (urls, quoted strings, uuids, hex, numbers) with fixed placeholders. */
export const normalizeErrorMessage = (message: string): string =>
  MESSAGE_PATTERNS.reduce((acc, [pattern, placeholder]) => acc.replace(pattern, placeholder), message).trim();

/**
 * Returns the function names of the first frames (default 3), without paths, chunk hashes or
 * line:column, skipping react / react-dom / scheduler internals. Supports V8 and Gecko/WebKit stacks.
 */
export const normalizeStackFrames = (stack: string | undefined, maxFrames: number = MAX_FRAMES): string[] => {
  if (!stack) return [];

  const lines = stack.split("\n");
  const isV8  = lines.some((line) => /^\s*at\s/.test(line));
  const frames: string[] = [];

  for (const line of lines) {
    if (frames.length >= maxFrames) break;
    // V8 stacks start with "Name: message"; only "at ..." lines are frames.
    if (isV8 && !/^\s*at\s/.test(line)) continue;

    const frame = parseFrame(line, isV8);
    if (!frame) continue;
    if (INTERNAL_LOCATION.test(stripPosition(frame.location))) continue;

    frames.push(normalizeFunctionName(frame.fn));
  }

  return frames;
};

/** DJB2 (hex) of `name + normalized message + first 3 normalized stack frames`. */
export const fingerprintError = (error: Error): string => {
  const name    = typeof error.name === "string" ? error.name : "Error";
  const message = normalizeErrorMessage(typeof error.message === "string" ? error.message : "");
  const frames  = normalizeStackFrames(typeof error.stack === "string" ? error.stack : undefined);

  return djb2([name, message, ...frames].join("\n"));
};
