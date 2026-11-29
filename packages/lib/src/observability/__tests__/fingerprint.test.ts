// import { fingerprintError } from "../fingerprint";
import { fingerprintError, normalizeErrorMessage, normalizeStackFrames } from "../fingerprint";

test("fingerprint is deterministic for same error", () => {
  const e1 = new Error("boom");
  
  e1.name  = "TypeError";
  e1.stack = "TypeError: boom\nline1\nline2\nline3\nline4";

  const e2 = new Error("boom");

  e2.name  = "TypeError";
  e2.stack = "TypeError: boom\nline1\nline2\nline3\nline4";

  expect(fingerprintError(e1)).toBe(fingerprintError(e2));
});

// Lines that are not stack frames are now ignored, so this no longer distinguishes the errors.
// test("fingerprint changes when stack changes", () => {
//   const e1 = new Error("boom");
//
//   e1.name  = "TypeError";
//   e1.stack = "TypeError: boom\na\nb\nc";
//
//   const e2 = new Error("boom");
//
//   e2.name  = "TypeError";
//   e2.stack = "TypeError: boom\nx\ny\nz";
//
//   expect(fingerprintError(e1)).not.toBe(fingerprintError(e2));
// });

const makeError = (name: string, message: string, stack?: string): Error => {
  const error = new Error(message);
  error.name  = name;
  if (stack === undefined) delete (error as { stack?: string }).stack;
  else error.stack = stack;
  return error;
};

const v8Stack = (message: string, frames: string[]): string =>
  [`TypeError: ${message}`, ...frames.map((f) => `    at ${f}`)].join("\n");

test("fingerprint changes when the call stack changes", () => {
  const e1 = makeError("TypeError", "boom", v8Stack("boom", ["loadUser (http://app/a.js:1:1)"]));
  const e2 = makeError("TypeError", "boom", v8Stack("boom", ["saveCart (http://app/a.js:1:1)"]));

  expect(fingerprintError(e1)).not.toBe(fingerprintError(e2));
});
