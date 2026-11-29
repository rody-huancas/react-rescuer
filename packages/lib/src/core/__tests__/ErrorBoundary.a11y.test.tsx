import { render, screen } from "@testing-library/react";
import { ErrorBoundary } from "../ErrorBoundary";
import type { ErrorBoundaryProps, FallbackProps } from "../types";
import { DevOverlay } from "../../dev/DevOverlay";

const Bomb = ({ explode = true }: { explode?: boolean }) => {
  if (explode) throw new Error("boom");
  return <button type="button">ok</button>;
};

const Fallback = ({ error }: FallbackProps) => <p>oops: {error.message}</p>;

type FallbackMode = Pick<ErrorBoundaryProps, "fallback" | "fallbackRender" | "FallbackComponent">;

const modes: [string, FallbackMode][] = [
  ["fallback", { fallback: <p>oops: boom</p> }],
  ["fallbackRender", { fallbackRender: (props) => <Fallback {...props} /> }],
  ["FallbackComponent", { FallbackComponent: Fallback }],
];

describe.each(modes)("focusFallback with %s", (_label, mode) => {
  test("wraps the fallback in role=alert and focuses it", () => {
    render(
      <ErrorBoundary devOverlay={false} focusFallback {...mode}>
        <Bomb />
      </ErrorBoundary>,
    );

    const alert = screen.getByRole("alert");
    expect(alert.tagName).toBe("DIV");
    expect(alert).toHaveAttribute("tabindex", "-1");
    expect(alert).toContainElement(screen.getByText("oops: boom"));
    expect(document.activeElement).toBe(alert);
  });

  test("without focusFallback renders the fallback with no extra wrapper", () => {
    const { container } = render(
      <ErrorBoundary devOverlay={false} {...mode}>
        <Bomb />
      </ErrorBoundary>,
    );

    expect(container.innerHTML).toBe("<p>oops: boom</p>");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

test("focusFallback={false} renders exactly like the default", () => {
  const { container } = render(
    <ErrorBoundary devOverlay={false} focusFallback={false} fallback={<p>oops</p>}>
      <Bomb />
    </ErrorBoundary>,
  );

  expect(container.innerHTML).toBe("<p>oops</p>");
});

test("focus moves to the fallback when an error happens after mount", () => {
  const ui = (explode: boolean) => (
    <ErrorBoundary devOverlay={false} focusFallback fallback={<p>oops</p>}>
      <Bomb explode={explode} />
    </ErrorBoundary>
  );

  const { rerender } = render(ui(false));
  screen.getByText("ok").focus();
  expect(document.activeElement).toBe(screen.getByText("ok"));

  rerender(ui(true));

  expect(document.activeElement).toBe(screen.getByRole("alert"));
});

test("does not wrap the children while there is no error", () => {
  const { container } = render(
    <ErrorBoundary devOverlay={false} focusFallback fallback={<p>oops</p>}>
      <Bomb explode={false} />
    </ErrorBoundary>,
  );

  expect(container.innerHTML).toBe('<button type="button">ok</button>');
});

describe("DevOverlay", () => {
  test("has role=alert when rendered by the boundary", () => {
    render(
      <ErrorBoundary devOverlay fallback={<p>oops</p>}>
        <Bomb />
      </ErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("react-rescuer dev overlay");
  });

  test("is not wrapped by focusFallback (a single alert)", () => {
    render(
      <ErrorBoundary devOverlay focusFallback fallback={<p>oops</p>}>
        <Bomb />
      </ErrorBoundary>,
    );

    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  test("has role=alert when rendered directly", () => {
    const error = new Error("boom");

    render(
      <DevOverlay
        error={error}
        errorContext={{
          error,
          fingerprint   : "fp",
          breadcrumbs   : [],
          componentStack: "",
          timestamp     : 1,
          sessionId     : "s",
          errorCount    : 1,
        }}
        resetError={() => {}}
        retryCount={0}
      />,
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
