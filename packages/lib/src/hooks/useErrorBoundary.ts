import { useCallback, useMemo, useState } from "react";

const toError = (value: unknown): Error =>
  value instanceof Error ? value : new Error(String(value));

export const useErrorBoundary = <E extends Error = Error>(): {
  showBoundary: (error: E) => void;
} => {
  const [, setState] = useState<null>(null);

  // The updater throws while React renders this component, so the nearest boundary catches it.
  // A new updater per call means the same error object can be shown again after a reset.
  const showBoundary = useCallback((error: E): void => {
    const normalized = toError(error);

    setState(() => {
      throw normalized;
    });
  }, []);

  return useMemo(() => ({ showBoundary }), [showBoundary]);
};
