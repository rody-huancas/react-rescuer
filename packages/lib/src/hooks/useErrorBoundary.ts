// import { useEffect, useMemo, useState } from "react";
import { useCallback, useMemo, useState } from "react";

// export function useErrorBoundary<E extends Error = Error>(): {
//   showBoundary: (error: E) => void;
// } {
//   const [error, setError] = useState<E | null>(null);
//   const [shouldThrow, setShouldThrow] = useState<boolean>(false);
//
//   useEffect(() => {
//     if (error) setShouldThrow(true);
//   }, [error]);
//
//   if (shouldThrow && error) throw error;
//
//   return useMemo(
//     () => ({
//       showBoundary(nextError: E) {
//         setShouldThrow(false);
//         setError(nextError);
//       },
//     }),
//     [],
//   );
// }

export const useErrorBoundary = <E extends Error = Error>(): {
  showBoundary: (error: E) => void;
} => {
  const [, setState] = useState<null>(null);

  // The updater throws while React renders this component, so the nearest boundary catches it.
  // A new updater per call means the same error object can be shown again after a reset.
  const showBoundary = useCallback((error: E): void => {
    setState(() => {
      throw error;
    });
  }, []);

  return useMemo(() => ({ showBoundary }), [showBoundary]);
};
