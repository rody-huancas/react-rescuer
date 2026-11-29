import type * as React from "react";
import { useEffect } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { ErrorBoundary } from "../../core/ErrorBoundary";
import type { ErrorContext, FallbackProps } from "../../core/types";
import { useErrorBoundary } from "../useErrorBoundary";

function HookThrower() {
  const { showBoundary } = useErrorBoundary();
  return (
    <button
      onClick={() => {
        showBoundary(new Error("from hook"));
      }}
    >
      trigger
    </button>
  );
}

test("showBoundary throws into nearest boundary", () => {
  render(
    <ErrorBoundary fallback={<div>fallback</div>}>
      <HookThrower />
    </ErrorBoundary>,
  );

  fireEvent.click(screen.getByText("trigger"));
  expect(screen.getByText("fallback")).toBeInTheDocument();
});

type OnError = (error: Error, info: React.ErrorInfo, context: ErrorContext) => void;

const renderFallback = ({ error, resetError }: FallbackProps) => (
  <div>
    <p>caught: {error.message}</p>
    <button type="button" onClick={resetError}>
      reset
    </button>
  </div>
);

const Trigger = ({ value, async = false }: { value: unknown; async?: boolean }) => {
  const { showBoundary } = useErrorBoundary();

  const onClick = async (): Promise<void> => {
    if (async) await Promise.resolve();
    showBoundary(value as Error);
  };

  return (
    <button type="button" onClick={() => void onClick()}>
      trigger
    </button>
  );
};

const renderWithBoundary = (value: unknown, async = false) => {
  const onError = vi.fn<OnError>();

  render(
    <ErrorBoundary devOverlay={false} fallbackRender={renderFallback} onError={onError}>
      <Trigger value={value} async={async} />
    </ErrorBoundary>,
  );

  return { onError };
};

test("an error shown from a click handler is caught by the boundary", () => {
  const error = new Error("from click");
  const { onError } = renderWithBoundary(error);

  fireEvent.click(screen.getByText("trigger"));

  expect(screen.getByText("caught: from click")).toBeInTheDocument();
  expect(onError).toHaveBeenCalledTimes(1);
  expect(onError.mock.calls[0]?.[0]).toBe(error);
});

test("the same error object is caught again after a reset", () => {
  const error = new Error("same object");
  const { onError } = renderWithBoundary(error);

  fireEvent.click(screen.getByText("trigger"));
  expect(screen.getByText("caught: same object")).toBeInTheDocument();

  fireEvent.click(screen.getByText("reset"));
  expect(screen.getByText("trigger")).toBeInTheDocument();

  fireEvent.click(screen.getByText("trigger"));
  expect(screen.getByText("caught: same object")).toBeInTheDocument();

  expect(onError).toHaveBeenCalledTimes(2);
  expect(onError.mock.calls[1]?.[0]).toBe(error);
});

test("works from async code after an await", async () => {
  const { onError } = renderWithBoundary(new Error("after await"), true);

  fireEvent.click(screen.getByText("trigger"));

  expect(await screen.findByText("caught: after await")).toBeInTheDocument();
  expect(onError).toHaveBeenCalledTimes(1);
});

test("a non-Error value is normalized to an Error", () => {
  const { onError } = renderWithBoundary("plain string failure");

  fireEvent.click(screen.getByText("trigger"));

  const caught = onError.mock.calls[0]?.[0];
  expect(caught).toBeInstanceOf(Error);
  expect(caught?.message).toBe("plain string failure");
  expect(screen.getByText("caught: plain string failure")).toBeInTheDocument();
});

test("throws during the next render, without committing an extra render first", () => {
  let commitsAfterClick = 0;
  let clicked = false;

  const Counter = () => {
    const { showBoundary } = useErrorBoundary();

    useEffect(() => {
      if (clicked) commitsAfterClick++;
    });

    return (
      <button
        type="button"
        onClick={() => {
          clicked = true;
          showBoundary(new Error("single render"));
        }}
      >
        trigger
      </button>
    );
  };

  render(
    <ErrorBoundary devOverlay={false} fallbackRender={renderFallback}>
      <Counter />
    </ErrorBoundary>,
  );

  fireEvent.click(screen.getByText("trigger"));

  expect(screen.getByText("caught: single render")).toBeInTheDocument();
  expect(commitsAfterClick).toBe(0);
});

test("showBoundary keeps a stable identity across renders", () => {
  const seen = new Set<unknown>();

  const Probe = ({ tick }: { tick: number }) => {
    const { showBoundary } = useErrorBoundary();
    seen.add(showBoundary);
    return <span>tick {tick}</span>;
  };

  const { rerender } = render(<Probe tick={0} />);
  rerender(<Probe tick={1} />);

  expect(seen.size).toBe(1);
});
