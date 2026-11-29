<!-- # react-rescuer -->

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/rody-huancas/react-rescuer/develop/packages/playground/public/logo-react-rescuer-lockup-dark.png" />
    <img src="https://raw.githubusercontent.com/rody-huancas/react-rescuer/develop/packages/playground/public/logo-react-rescuer-lockup.png" alt="react-rescuer" width="420" />
  </picture>
</p>

<!--
<p>
  <a href="https://github.com/rody-huancas/react-rescuer">
    <img src="https://raw.githubusercontent.com/rody-huancas/react-rescuer/develop/packages/playground/public/logo-react-rescuer.webp" alt="react-rescuer" width="520" />
  </a>
</p>
-->

**Error boundaries for React 18 — with automatic recovery, observability, and zero config DevOverlay.**

[![npm](https://img.shields.io/npm/v/react-rescuer)](https://www.npmjs.com/package/react-rescuer)
[![CI](https://img.shields.io/github/actions/workflow/status/rody-huancas/react-rescuer/ci.yml?branch=develop)](https://github.com/rody-huancas/react-rescuer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/rody-huancas/react-rescuer/blob/main/LICENSE)

## Why react-rescuer?

React's built-in error boundaries catch render errors — and that's it. react-rescuer adds automatic retry with backoff, structured observability (breadcrumbs, fingerprinting, session tracking), a zero-config DevOverlay in development, and testing utilities. All opt-in, zero config to start.

## Install

```bash
npm i react-rescuer
# pnpm add react-rescuer  |  yarn add react-rescuer  |  bun add react-rescuer
```

Peer deps: `react >= 18`, `react-dom >= 18`

## Quick start

```tsx
import { ErrorBoundary } from "react-rescuer";

export function App() {
  return (
    <ErrorBoundary fallback={<p>Something went wrong.</p>}>
      <Page />
    </ErrorBoundary>
  );
}
```

That's it for the happy path. Everything below is opt-in.

## Features

### Fallback UI

Three modes — pick the one that fits:

```tsx
// static node
<ErrorBoundary fallback={<p>Error</p>}>

// render prop — access error + reset
<ErrorBoundary fallbackRender={({ error, resetError }) => (
  <div>
    <p>{error.message}</p>
    <button onClick={resetError}>Retry</button>
  </div>
)}>

// component
<ErrorBoundary FallbackComponent={MyFallback}>
```

`FallbackProps` received by `fallbackRender` / `FallbackComponent`:

```ts
type FallbackProps = {
  error: Error;
  errorContext: ErrorContext; // fingerprint, breadcrumbs, sessionId, …
  resetError: () => void;
  retryCount: number;
};
```

### Automatic recovery

Pass a `recovery` prop to retry automatically with exponential backoff:

```tsx
import { ErrorBoundary } from "react-rescuer";

<ErrorBoundary
  recovery={{
    maxRetries: 3,
    retryDelay: (attempt) => Math.min(8000, 250 * 2 ** (attempt - 1)), // 250 → 500 → 1000 …
    isRecoverable: (error) => error.name !== "FatalError",
    onMaxRetriesReached: (error, ctx) => reportToSentry(error, ctx),
  }}
  fallbackRender={({ error, retryCount }) => (
    <p>
      {error.message} — attempt {retryCount}
    </p>
  )}
>
  <DataWidget />
</ErrorBoundary>;
```

How the recovery flow works:

- When a recoverable error is caught (`isRecoverable` returns `true` or is omitted) and `retryCount < maxRetries`, the boundary schedules the reset itself after `retryDelay` (reset reason `"retry"`). You don't need to call `resetError`.
- When a retry renders successfully, `retryCount` goes back to `0`, so a later unrelated error starts with the full retry budget.
- When `maxRetries` is reached, `onMaxRetriesReached` is called once and the fallback stays visible.
- `resetError` always resets immediately (reason `"imperative"`), doesn't count against `maxRetries`, and keeps working after retries are exhausted.

For orchestrating retries across multiple boundaries, use `RetryManager` from `react-rescuer/recovery`:

```ts
import { RetryManager, createExponentialBackoff } from "react-rescuer/recovery";

const manager = new RetryManager(
  { maxRetries: 5 },
  createExponentialBackoff(250, 10_000),
);

const { ok, delayMs } = manager.next("widget-boundary", error, context);
```

### Observability

Every error gives you a structured `ErrorContext` out of the box:

```ts
type ErrorContext = {
  error: Error;
  fingerprint: string; // groups the same error: name + normalized message + top stack frames
  breadcrumbs: Breadcrumb[]; // last 20 user actions before the crash
  componentStack: string;
  sessionId: string;
  errorCount: number;
  timestamp: number;
};
```

<!-- `fingerprint` comment above was: "stable hash across deploys" -->

The fingerprint ignores ids, numbers, URLs, file paths, chunk hashes and line:column, so the same error groups together across reloads and rebuilds. In minified builds, function names in the stack can change between deploys; pass a custom `fingerprint` if you need it to stay stable across them.

Auto-capture clicks and navigation events, then attach them to the boundary:

```tsx
import { ErrorBoundary } from "react-rescuer";
import { addBreadcrumb, buildErrorContext } from "react-rescuer/observability";

// manually add a breadcrumb anywhere in your app
addBreadcrumb({ type: "custom", message: "user submitted form" });

<ErrorBoundary
  contextBuilder={buildErrorContext}
  onError={(error, _info, ctx) => {
    sendToMonitoring({ error, ctx }); // fingerprint + breadcrumbs included
  }}
  fallback={<p>Something went wrong.</p>}
>
  <CheckoutForm />
</ErrorBoundary>;
```

<!--
`getBreadcrumbTrail()` auto-starts on first call and captures `click`, `pushState`, `replaceState`, and `popstate`. Breadcrumbs clear on boundary reset.
-->

Automatic capture of `click`, `pushState`, `replaceState`, and `popstate` starts when the first boundary with a `contextBuilder` mounts, so the first error already has breadcrumbs. Without `contextBuilder`, nothing is patched. Navigation breadcrumbs keep only the `pathname` by default; use `breadcrumbOptions={{ includeSearch, includeHash, beforeBreadcrumb }}` to opt in to query/hash or to redact and drop breadcrumbs. Resetting a boundary doesn't clear the shared trail.

### DevOverlay

<!--
In `development`, `ErrorBoundary` automatically renders a built-in overlay with the error, stack, component tree, retries left, and breadcrumbs. No setup needed — it tree-shakes to zero in production.
-->

`ErrorBoundary` can render a built-in overlay with the error, stack, component tree, retries left, and breadcrumbs in place of your fallback. The overlay is always part of the bundle; whether it shows is decided at runtime by the `devOverlay` prop:

| `devOverlay`          | Behavior                                                    |
| --------------------- | ----------------------------------------------------------- |
| `true`                | Always show the overlay                                     |
| `false`               | Never show it — your fallback is rendered                   |
| `undefined` (default) | Show it only when `process.env.NODE_ENV === "development"` |

```tsx
// Always render your own fallback, even in development
<ErrorBoundary devOverlay={false} fallback={<p>Something went wrong.</p>}>
  <Page />
</ErrorBoundary>
```

`NODE_ENV` is read at runtime from `process.env.NODE_ENV`, which bundlers such as Vite, webpack, or Next.js replace for you. If `process` isn't available, the overlay stays hidden unless `devOverlay` is `true`.

### Async errors

React's `componentDidCatch` only catches render-time errors. Use `useErrorBoundary` to route async or event-handler errors into the nearest boundary:

```tsx
import { ErrorBoundary } from "react-rescuer";
import { useErrorBoundary } from "react-rescuer/hooks";

function SaveButton() {
  const { showBoundary } = useErrorBoundary();

  return (
    <button
      onClick={async () => {
        try {
          await api.save();
        } catch (e) {
          showBoundary(e as Error);
        }
      }}
    >
      Save
    </button>
  );
}

<ErrorBoundary fallback={<p>Save failed.</p>}>
  <SaveButton />
</ErrorBoundary>;
```

### HOC

```tsx
import { withErrorBoundary } from "react-rescuer/hoc";

const SafeWidget = withErrorBoundary(Widget, {
  fallback: <p>Widget failed to load.</p>,
});
```

### Testing

```tsx
import { render } from "@testing-library/react";
import { createTestBoundary, installMatchers } from "react-rescuer/testing";

installMatchers(); // adds toHaveCaughtError + toHaveCaughtErrorMatching to expect

const tb = createTestBoundary();
const { Boundary, getLastContext } = tb;

function Bomb() {
  throw new Error("boom");
  return null;
}

render(
  <Boundary>
    <Bomb />
  </Boundary>,
);

expect(tb).toHaveCaughtError();
expect(tb).toHaveCaughtErrorMatching("boom");
expect(getLastContext()?.fingerprint).toBeTruthy();
```

## Import paths

```ts
import { ErrorBoundary } from "react-rescuer";
import { withErrorBoundary } from "react-rescuer/hoc";
import { useErrorBoundary, useErrorContext } from "react-rescuer/hooks";
import { createTestBoundary, installMatchers } from "react-rescuer/testing";
import { RetryManager, createExponentialBackoff } from "react-rescuer/recovery";
import { addBreadcrumb, buildErrorContext, fingerprintError, getBreadcrumbTrail } from "react-rescuer/observability";
```

## Contributing

Issues and PRs welcome. See the [repository](https://github.com/rody-huancas/react-rescuer) for setup instructions.

## License

MIT © [Rody Huancas](https://github.com/rody-huancas)
