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

describe("stack normalization", () => {
  test("stacks that differ only in path, chunk hash and line:column match", () => {
    const e1 = makeError("TypeError", "boom", v8Stack("boom", [
      "renderCart (http://localhost:5173/assets/index-a1b2c3.js:120:15)",
      "http://localhost:5173/assets/vendor-ffee99.js:4:2",
      "Object.onClick (http://localhost:5173/assets/index-a1b2c3.js:88:3)",
    ]));
    const e2 = makeError("TypeError", "boom", v8Stack("boom", [
      "renderCart (https://cdn.example.com/static/js/main.9f8e7d.chunk.js:1:48213)",
      "https://cdn.example.com/static/js/vendors.0c1d2e.chunk.js:2:991",
      "Object.onClick (https://cdn.example.com/static/js/main.9f8e7d.chunk.js:1:50112)",
    ]));

    expect(fingerprintError(e1)).toBe(fingerprintError(e2));
    expect(normalizeStackFrames(e1.stack)).toEqual(["renderCart", "anonymous", "Object.onClick"]);
  });

  test("skips react, react-dom and scheduler frames", () => {
    const stack = v8Stack("boom", [
      "renderWithHooks (http://localhost:5173/node_modules/.vite/deps/react-dom_client.js?v=1a2b:5123:22)",
      "workLoop (http://localhost:5173/node_modules/scheduler/cjs/scheduler.development.js:200:3)",
      "useState (http://localhost:5173/node_modules/react/cjs/react.development.js:1:1)",
      "ProductList (http://localhost:5173/src/ProductList.tsx:14:9)",
      "async loadData (http://localhost:5173/src/api.ts:3:1)",
      "new Store (http://localhost:5173/src/store.ts:8:1)",
      "extra (http://localhost:5173/src/extra.ts:1:1)",
    ]);

    expect(normalizeStackFrames(stack)).toEqual(["ProductList", "loadData", "Store"]);
  });

  test("does not treat react-rescuer as a react internal", () => {
    const stack = v8Stack("boom", ["Boundary (http://localhost/node_modules/react-rescuer/dist/index.js:1:1)"]);
    expect(normalizeStackFrames(stack)).toEqual(["Boundary"]);
  });

  test("parses Gecko / WebKit stacks", () => {
    const stack = [
      "renderCart@http://localhost:5173/assets/index-a1b2c3.js:120:15",
      "@http://localhost:5173/assets/index-a1b2c3.js:4:2",
      "dispatch@http://localhost:5173/node_modules/react-dom/cjs/react-dom.development.js:1:1",
    ].join("\n");

    expect(normalizeStackFrames(stack)).toEqual(["renderCart", "anonymous"]);
  });
});

describe("distinct errors", () => {
  const frames = ["loadUser (http://app/main.js:10:5)"];

  test("different name gives a different fingerprint", () => {
    const e1 = makeError("TypeError", "boom", v8Stack("boom", frames));
    const e2 = makeError("RangeError", "boom", v8Stack("boom", frames));

    expect(fingerprintError(e1)).not.toBe(fingerprintError(e2));
  });

  test("different base message gives a different fingerprint", () => {
    const e1 = makeError("TypeError", "user 1 not found", v8Stack("user 1 not found", frames));
    const e2 = makeError("TypeError", "user 1 is locked", v8Stack("user 1 is locked", frames));

    expect(fingerprintError(e1)).not.toBe(fingerprintError(e2));
  });
});

describe("errors without a stack", () => {
  test("do not throw and use name + normalized message", () => {
    const e1 = makeError("TypeError", "user 123 not found");
    const e2 = makeError("TypeError", "user 456 not found");

    expect(e1.stack).toBeUndefined();
    expect(() => fingerprintError(e1)).not.toThrow();
    expect(fingerprintError(e1)).toMatch(/^[0-9a-f]+$/);
    expect(fingerprintError(e1)).toBe(fingerprintError(e2));
  });

  test("handle non-string stack, message and name", () => {
    const weird = { name: undefined, message: undefined, stack: 42 } as unknown as Error;
    expect(() => fingerprintError(weird)).not.toThrow();
  });
});
