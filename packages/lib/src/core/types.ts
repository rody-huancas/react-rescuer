import type React from "react";

// Removed with the unused `level` prop.
// export type ErrorBoundaryLevel = "page"  | "section"    | "component";
export type BreadcrumbType     = "click" | "navigation" | "custom";

export type Breadcrumb = {
  type      : BreadcrumbType;
  timestamp : number;
  message  ?: string;
  data     ?: Record<string, unknown>;
};

export type BreadcrumbTrailOptions = {
  /** Include `location.search` in navigation breadcrumbs. Default: `false`. */
  includeSearch?: boolean;
  /** Include `location.hash` in navigation breadcrumbs. Default: `false`. */
  includeHash?: boolean;
  /**
   * Runs for every breadcrumb, automatic or added with `addBreadcrumb`.
   * Return the (possibly modified) breadcrumb, or `null` to drop it.
   */
  beforeBreadcrumb?: (crumb: Breadcrumb) => Breadcrumb | null;
};

export type ErrorContext = {
  error          : Error;
  fingerprint    : string;
  breadcrumbs    : Breadcrumb[];
  componentStack : string;
  timestamp      : number;
  sessionId      : string;
  errorCount     : number;
  // Removed: leaked resetKeys data and held non-serializable functions.
  // boundaryProps ?: unknown;
};

export type FallbackProps<E extends Error = Error> = {
  error       : E;
  errorContext: ErrorContext;
  resetError  : () => void;
  retryCount  : number;
};

export type RecoveryStrategy<E extends Error = Error> = {
  maxRetries          : number;
  retryDelay         ?: number | ((attempt: number, error: E) => number);
  isRecoverable      ?: (error: E) => boolean;
  onMaxRetriesReached?: (error: E, context: ErrorContext) => void;
};

export type ResetReason = "imperative" | "resetKeys" | "retry";

export type ErrorBoundaryProps<E extends Error = Error> = {
  children: React.ReactNode;

  // Removed: declared but never read by any code.
  // level    ?: ErrorBoundaryLevel;
  // isolate  ?: boolean;
  resetKeys?: unknown[];

  /**
   * Wraps the fallback in `<div role="alert" tabIndex={-1}>` and focuses it when it appears,
   * so screen readers announce it and keyboard focus isn't lost. Default `false`: the fallback
   * renders exactly as given, with no extra DOM. Not applied to the DevOverlay.
   */
  focusFallback?: boolean;

  FallbackComponent?: React.ComponentType<FallbackProps<E>>;
  fallbackRender   ?: (props: FallbackProps<E>) => React.ReactNode;
  fallback         ?: React.ReactNode;

  onError?: (
    error       : E,
    errorInfo   : React.ErrorInfo,
    errorContext: ErrorContext,
  ) => void;
  onReset?: (details: { reason: ResetReason }) => void;

  recovery?: RecoveryStrategy<E>;

  /**
   * Controls the built-in DevOverlay shown instead of the fallback.
   * - `true`: always show it.
   * - `false`: never show it (the user's fallback is rendered).
   * - `undefined` (default): show it only when `process.env.NODE_ENV === "development"`.
   */
  devOverlay?: boolean;

  getBreadcrumbs?: () => Breadcrumb[];
  fingerprint   ?: (error: E) => string;
  /**
   * Options for the shared breadcrumb trail, applied when this boundary mounts.
   * Only used when `contextBuilder` is set (that is what starts automatic capture).
   * The trail is app-wide, so the last mounted boundary's options win.
   */
  breadcrumbOptions?: BreadcrumbTrailOptions;
  contextBuilder?: (
    error    : E,
    errorInfo: React.ErrorInfo,
    options  : {
      sessionId      : string;
      errorCount     : number;
      retryCount     : number;
      // boundaryProps ?: unknown;
      getBreadcrumbs?: () => Breadcrumb[];
      fingerprint   ?: (error: E) => string;
    },
  ) => ErrorContext;
};
