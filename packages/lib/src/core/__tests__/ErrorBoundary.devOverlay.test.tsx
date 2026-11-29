import { render, screen } from "@testing-library/react";
import { ErrorBoundary } from "../ErrorBoundary";

const OVERLAY_TEXT = "react-rescuer dev overlay";

const Thrower = (): never => {
  throw new Error("boom");
};

afterEach(() => {
  vi.unstubAllEnvs();
});

test("shows DevOverlay when devOverlay is true", () => {
  render(
    <ErrorBoundary devOverlay fallback={<div>fallback</div>}>
      <Thrower />
    </ErrorBoundary>,
  );

  expect(screen.getByText(OVERLAY_TEXT)).toBeInTheDocument();
  expect(screen.queryByText("fallback")).not.toBeInTheDocument();
});

test("never shows DevOverlay when devOverlay is false, even in development", () => {
  vi.stubEnv("NODE_ENV", "development");

  render(
    <ErrorBoundary devOverlay={false} fallback={<div>fallback</div>}>
      <Thrower />
    </ErrorBoundary>,
  );

  expect(screen.queryByText(OVERLAY_TEXT)).not.toBeInTheDocument();
  expect(screen.getByText("fallback")).toBeInTheDocument();
});

test("by default shows DevOverlay only when NODE_ENV is development (read at runtime)", () => {
  vi.stubEnv("NODE_ENV", "development");

  const { unmount } = render(
    <ErrorBoundary fallback={<div>fallback</div>}>
      <Thrower />
    </ErrorBoundary>,
  );
  expect(screen.getByText(OVERLAY_TEXT)).toBeInTheDocument();
  unmount();

  vi.stubEnv("NODE_ENV", "production");

  render(
    <ErrorBoundary fallback={<div>fallback</div>}>
      <Thrower />
    </ErrorBoundary>,
  );
  expect(screen.queryByText(OVERLAY_TEXT)).not.toBeInTheDocument();
  expect(screen.getByText("fallback")).toBeInTheDocument();
});
