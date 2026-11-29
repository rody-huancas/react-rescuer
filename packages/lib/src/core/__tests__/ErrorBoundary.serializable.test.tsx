import type * as React from "react";
import { render, screen } from "@testing-library/react";
import { ErrorBoundary } from "../ErrorBoundary";
import type { ErrorBoundaryProps, ErrorContext } from "../types";
import { buildErrorContext } from "../../observability/context";
import { getBreadcrumbTrail } from "../../observability/breadcrumbs";

const TRAIL_KEY = "__react_rescuer_breadcrumb_trail__";
const SECRET    = "secret-user@example.com";

const originalPushState    = history.pushState;
const originalReplaceState = history.replaceState;

type OnError = (error: Error, info: React.ErrorInfo, context: ErrorContext) => void;

const Bomb = (): never => {
  throw new Error("boom");
};

// Paths of every function reachable from `value`.
const findFunctions = (value: unknown, path = "ctx", seen = new WeakSet<object>()): string[] => {
  if (typeof value === "function") return [path];
  if (!value || typeof value !== "object" || seen.has(value)) return [];
  seen.add(value);

  return Object.entries(value).flatMap(([key, child]) => findFunctions(child, `${path}.${key}`, seen));
};

const captureContext = (extra: Partial<ErrorBoundaryProps> = {}): ErrorContext => {
  const onError = vi.fn<OnError>();

  render(
    <ErrorBoundary
      devOverlay={false}
      fallback={<p>fallback</p>}
      resetKeys={[{ email: SECRET }, SECRET]}
      recovery={{ maxRetries: 0, isRecoverable: () => true, onMaxRetriesReached: () => {} }}
      onReset={() => {}}
      onError={onError}
      {...extra}
    >
      <Bomb />
    </ErrorBoundary>,
  );

  const ctx = onError.mock.calls[0]?.[2];
  if (!ctx) throw new Error("onError was not called");
  return ctx;
};

afterEach(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  if (g[TRAIL_KEY]) getBreadcrumbTrail().stop();
  delete g[TRAIL_KEY];
  history.pushState    = originalPushState;
  history.replaceState = originalReplaceState;
});

describe.each([
  ["default context", {}],
  ["buildErrorContext", { contextBuilder: buildErrorContext }],
] as const)("ErrorContext from %s", (_label, extra) => {
  test("JSON.stringify does not throw", () => {
    const ctx = captureContext(extra);
    expect(() => JSON.stringify(ctx)).not.toThrow();
  });

  test("contains no functions", () => {
    const ctx = captureContext(extra);
    expect(findFunctions(ctx)).toEqual([]);
  });

  test("does not carry boundary props, resetKeys or their data", () => {
    const ctx = captureContext(extra);
    const json = JSON.stringify(ctx);

    expect("boundaryProps" in ctx).toBe(false);
    expect(json).not.toContain("boundaryProps");
    expect(json).not.toContain("resetKeys");
    expect(json).not.toContain(SECRET);
    expect(json).not.toContain("recovery");
  });

  test("round-trips the plain fields through JSON", () => {
    const ctx = captureContext(extra);
    const parsed = JSON.parse(JSON.stringify(ctx)) as Record<string, unknown>;

    expect(parsed).toMatchObject({
      fingerprint   : ctx.fingerprint,
      breadcrumbs   : ctx.breadcrumbs,
      componentStack: ctx.componentStack,
      timestamp     : ctx.timestamp,
      sessionId     : ctx.sessionId,
      errorCount    : ctx.errorCount,
    });
  });
});

test("DevOverlay still shows retries left from the boundary's recovery prop", () => {
  render(
    <ErrorBoundary devOverlay recovery={{ maxRetries: 3, retryDelay: 60_000 }}>
      <Bomb />
    </ErrorBoundary>,
  );

  // The first automatic retry is already scheduled (retryCount 1).
  expect(screen.getByText(/retries left: 2/)).toBeInTheDocument();
});
