import { act, fireEvent, render, screen } from "@testing-library/react";
import { ErrorBoundary } from "../ErrorBoundary";
import type { ErrorContext, FallbackProps, ResetReason } from "../types";

const RETRY_DELAY = 100;

// Mutable switch so each test decides whether the next render throws.
const control = { throwing: true };

// `tick` only forces a re-render from the test.
const Flaky = (_props: { tick?: number }) => {
  if (control.throwing) throw new Error("flaky");
  return <div>ok</div>;
};

const renderFallback = ({ retryCount, resetError }: FallbackProps) => (
  <div>
    <span>retries: {retryCount}</span>
    <button type="button" onClick={resetError}>
      manual reset
    </button>
  </div>
);

const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  control.throwing = true;
});

afterEach(() => {
  vi.useRealTimers();
});

test("retries automatically after retryDelay without calling resetError", () => {
  const onReset = vi.fn<(details: { reason: ResetReason }) => void>();

  render(
    <ErrorBoundary
      devOverlay={false}
      recovery={{ maxRetries: 3, retryDelay: RETRY_DELAY }}
      fallbackRender={renderFallback}
      onReset={onReset}
    >
      <Flaky />
    </ErrorBoundary>,
  );

  expect(screen.getByText("retries: 1")).toBeInTheDocument();

  control.throwing = false;
  advance(RETRY_DELAY - 1);
  expect(screen.queryByText("ok")).not.toBeInTheDocument();

  advance(1);
  expect(screen.getByText("ok")).toBeInTheDocument();
  expect(onReset).toHaveBeenCalledWith({ reason: "retry" });
});

test("supports retryDelay as a function of the attempt", () => {
  const retryDelay = vi.fn((attempt: number) => attempt * RETRY_DELAY);

  render(
    <ErrorBoundary
      devOverlay={false}
      recovery={{ maxRetries: 3, retryDelay }}
      fallbackRender={renderFallback}
    >
      <Flaky />
    </ErrorBoundary>,
  );

  advance(RETRY_DELAY);
  expect(screen.getByText("retries: 2")).toBeInTheDocument();
  expect(retryDelay).toHaveBeenNthCalledWith(2, 2, expect.any(Error));
});

test("does not auto-retry non recoverable errors", () => {
  const onReset = vi.fn();

  render(
    <ErrorBoundary
      devOverlay={false}
      recovery={{ maxRetries: 3, retryDelay: RETRY_DELAY, isRecoverable: () => false }}
      fallbackRender={renderFallback}
      onReset={onReset}
    >
      <Flaky />
    </ErrorBoundary>,
  );

  control.throwing = false;
  advance(RETRY_DELAY * 10);
  expect(screen.getByText("retries: 0")).toBeInTheDocument();
  expect(onReset).not.toHaveBeenCalled();
});

test("retryCount goes back to 0 after a successful retry", () => {
  const onMaxRetriesReached = vi.fn();

  const ui = (tick: number) => (
    <ErrorBoundary
      devOverlay={false}
      recovery={{ maxRetries: 1, retryDelay: RETRY_DELAY, onMaxRetriesReached }}
      fallbackRender={renderFallback}
    >
      <Flaky tick={tick} />
    </ErrorBoundary>
  );

  const { rerender } = render(ui(0));
  expect(screen.getByText("retries: 1")).toBeInTheDocument();

  control.throwing = false;
  advance(RETRY_DELAY);
  expect(screen.getByText("ok")).toBeInTheDocument();
  // Let the "retry succeeded" check run.
  advance(1);

  // Unrelated later error: must start with the full retry budget.
  control.throwing = true;
  rerender(ui(1));
  expect(screen.getByText("retries: 1")).toBeInTheDocument();
  expect(onMaxRetriesReached).not.toHaveBeenCalled();

  control.throwing = false;
  advance(RETRY_DELAY);
  expect(screen.getByText("ok")).toBeInTheDocument();
});

test("respects maxRetries, calls onMaxRetriesReached once and keeps the fallback", () => {
  const onReset = vi.fn<(details: { reason: ResetReason }) => void>();
  const onMaxRetriesReached = vi.fn<(error: Error, context: ErrorContext) => void>();

  render(
    <ErrorBoundary
      devOverlay={false}
      recovery={{ maxRetries: 2, retryDelay: RETRY_DELAY, onMaxRetriesReached }}
      fallbackRender={renderFallback}
      onReset={onReset}
    >
      <Flaky />
    </ErrorBoundary>,
  );

  advance(RETRY_DELAY);
  advance(RETRY_DELAY);
  advance(RETRY_DELAY * 10);

  expect(onReset).toHaveBeenCalledTimes(2);
  expect(onReset).toHaveBeenNthCalledWith(1, { reason: "retry" });
  expect(onReset).toHaveBeenNthCalledWith(2, { reason: "retry" });
  expect(onMaxRetriesReached).toHaveBeenCalledTimes(1);
  expect(onMaxRetriesReached.mock.calls[0]?.[0].message).toBe("flaky");
  expect(screen.getByText("retries: 2")).toBeInTheDocument();
});

test("manual resetError works after retries are exhausted", () => {
  const onReset = vi.fn<(details: { reason: ResetReason }) => void>();
  const onMaxRetriesReached = vi.fn();

  render(
    <ErrorBoundary
      devOverlay={false}
      recovery={{ maxRetries: 1, retryDelay: RETRY_DELAY, onMaxRetriesReached }}
      fallbackRender={renderFallback}
      onReset={onReset}
    >
      <Flaky />
    </ErrorBoundary>,
  );

  advance(RETRY_DELAY);
  expect(onMaxRetriesReached).toHaveBeenCalledTimes(1);

  control.throwing = false;
  fireEvent.click(screen.getByText("manual reset"));

  expect(screen.getByText("ok")).toBeInTheDocument();
  expect(onReset).toHaveBeenLastCalledWith({ reason: "imperative" });
});

test("manual resetError cancels a pending automatic retry", () => {
  const onReset = vi.fn<(details: { reason: ResetReason }) => void>();

  render(
    <ErrorBoundary
      devOverlay={false}
      recovery={{ maxRetries: 3, retryDelay: RETRY_DELAY }}
      fallbackRender={renderFallback}
      onReset={onReset}
    >
      <Flaky />
    </ErrorBoundary>,
  );

  control.throwing = false;
  fireEvent.click(screen.getByText("manual reset"));
  advance(RETRY_DELAY * 10);

  expect(onReset).toHaveBeenCalledTimes(1);
  expect(onReset).toHaveBeenCalledWith({ reason: "imperative" });
});

test("clears the pending retry on unmount", () => {
  const onReset = vi.fn();

  const { unmount } = render(
    <ErrorBoundary
      devOverlay={false}
      recovery={{ maxRetries: 3, retryDelay: RETRY_DELAY }}
      fallbackRender={renderFallback}
      onReset={onReset}
    >
      <Flaky />
    </ErrorBoundary>,
  );

  unmount();
  expect(vi.getTimerCount()).toBe(0);
  advance(RETRY_DELAY * 10);
  expect(onReset).not.toHaveBeenCalled();
});
