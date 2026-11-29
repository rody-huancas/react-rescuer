import { render } from "@testing-library/react";
import { ErrorBoundary } from "../ErrorBoundary";
import { fingerprintError } from "../../observability/fingerprint";

const thrown: Error[] = [];

const Bomb = (): never => {
  const error = new Error("user 7 not found");
  thrown.push(error);
  throw error;
};

test("default context uses fingerprintError", () => {
  const fingerprints: string[] = [];

  render(
    <ErrorBoundary devOverlay={false} fallback={null} onError={(_e, _i, ctx) => fingerprints.push(ctx.fingerprint)}>
      <Bomb />
    </ErrorBoundary>,
  );

  expect(fingerprints[0]).toBe(fingerprintError(thrown[thrown.length - 1] as Error));
});

test("the fingerprint prop still overrides the default", () => {
  const fingerprints: string[] = [];

  render(
    <ErrorBoundary
      devOverlay={false}
      fallback={null}
      fingerprint={(error) => `custom:${error.message}`}
      onError={(_e, _i, ctx) => fingerprints.push(ctx.fingerprint)}
    >
      <Bomb />
    </ErrorBoundary>,
  );

  expect(fingerprints[0]).toBe("custom:user 7 not found");
});
