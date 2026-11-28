import type * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { ErrorBoundary } from "../ErrorBoundary";
import type { ErrorContext, FallbackProps } from "../types";
import { buildErrorContext } from "../../observability/context";
import { addBreadcrumb, getBreadcrumbTrail } from "../../observability/breadcrumbs";

const GLOBAL_KEY = "__react_rescuer_breadcrumb_trail__";

const originalPushState    = history.pushState;
const originalReplaceState = history.replaceState;

type OnError = (error: Error, info: React.ErrorInfo, context: ErrorContext) => void;

const Widget = ({ explode }: { explode: boolean }) => {
  if (explode) throw new Error("boom");
  return (
    <button type="button" className="buy">
      buy
    </button>
  );
};

const renderFallback = ({ resetError }: FallbackProps) => (
  <button type="button" onClick={resetError}>
    reset
  </button>
);

const hasSharedTrail = (): boolean =>
  (globalThis as unknown as Record<string, unknown>)[GLOBAL_KEY] !== undefined;

afterEach(() => {
  if (hasSharedTrail()) getBreadcrumbTrail().stop();
  delete (globalThis as unknown as Record<string, unknown>)[GLOBAL_KEY];
  history.pushState    = originalPushState;
  history.replaceState = originalReplaceState;
  originalReplaceState.call(history, null, "", "/");
  vi.restoreAllMocks();
});

test("the first error already carries breadcrumbs captured before it", () => {
  // Recorded before the boundary even mounts.
  addBreadcrumb({ type: "custom", message: "app booted" });

  const onError = vi.fn<OnError>();
  const ui = (explode: boolean) => (
    <ErrorBoundary devOverlay={false} contextBuilder={buildErrorContext} onError={onError} fallback={<p>fallback</p>}>
      <Widget explode={explode} />
    </ErrorBoundary>
  );

  const { rerender } = render(ui(false));

  // Automatic capture is running from mount, before any error.
  fireEvent.click(screen.getByText("buy"));
  history.pushState(null, "", "/checkout?token=abc");

  rerender(ui(true));

  expect(onError).toHaveBeenCalledTimes(1);
  const ctx = onError.mock.calls[0]?.[2];
  expect(ctx?.breadcrumbs.map((b) => [b.type, b.message])).toEqual([
    ["custom", "app booted"],
    ["click", "button.buy"],
    ["navigation", "/checkout"],
  ]);
});

test("applies breadcrumbOptions to the shared trail on mount", () => {
  render(
    <ErrorBoundary
      devOverlay={false}
      contextBuilder={buildErrorContext}
      breadcrumbOptions={{ includeSearch: true }}
      fallback={<p>fallback</p>}
    >
      <Widget explode={false} />
    </ErrorBoundary>,
  );

  history.pushState(null, "", "/search?q=shoes");
  expect(getBreadcrumbTrail().get().at(-1)?.message).toBe("/search?q=shoes");
});

test("without contextBuilder nothing is patched and no listeners are added", () => {
  const addListener = vi.spyOn(window, "addEventListener");

  render(
    <ErrorBoundary devOverlay={false} fallback={<p>fallback</p>}>
      <Widget explode />
    </ErrorBoundary>,
  );

  expect(screen.getByText("fallback")).toBeInTheDocument();
  expect(history.pushState).toBe(originalPushState);
  expect(history.replaceState).toBe(originalReplaceState);
  expect(addListener.mock.calls.filter(([type]) => type === "click" || type === "popstate")).toHaveLength(0);
  expect(hasSharedTrail()).toBe(false);
});

test("resetError on one boundary does not clear the breadcrumbs", () => {
  const ui = (explode: boolean) => (
    <ErrorBoundary devOverlay={false} contextBuilder={buildErrorContext} fallbackRender={renderFallback}>
      <Widget explode={explode} />
    </ErrorBoundary>
  );

  const { rerender } = render(ui(false));
  addBreadcrumb({ type: "custom", message: "before crash" });
  rerender(ui(true));

  fireEvent.click(screen.getByText("reset"));

  expect(getBreadcrumbTrail().get().map((b) => b.message)).toContain("before crash");
});
