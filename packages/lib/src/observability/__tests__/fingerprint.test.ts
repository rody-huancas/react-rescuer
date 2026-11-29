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

describe("message normalization", () => {
  test("same error with a different id in the message has the same fingerprint", () => {
    const frames = ["loadUser (http://app/main.js:10:5)"];
    const e1 = makeError("NotFoundError", "user 123 not found", v8Stack("user 123 not found", frames));
    const e2 = makeError("NotFoundError", "user 456 not found", v8Stack("user 456 not found", frames));

    expect(fingerprintError(e1)).toBe(fingerprintError(e2));
  });

  test("replaces uuids, numbers, hex, quoted strings and urls with placeholders", () => {
    expect(normalizeErrorMessage("order 3f2504e0-4f89-11d3-9a0c-0305e82c3301 failed")).toBe("order <uuid> failed");
    expect(normalizeErrorMessage("took 1500.25ms after 3 tries")).toBe("took <num>ms after <num> tries");
    expect(normalizeErrorMessage("object 0x1f4a / commit a1b2c3d4e5 missing")).toBe("object <hex> / commit <hex> missing");
    expect(normalizeErrorMessage(`Cannot read 'email' of "user-42"`)).toBe("Cannot read <str> of <str>");
    expect(normalizeErrorMessage("GET https://api.example.com/users/42?token=abc failed")).toBe("GET <url> failed");
  });

  test("keeps apostrophes inside words intact", () => {
    expect(normalizeErrorMessage("can't load 'avatar'")).toBe("can't load <str>");
  });
});
