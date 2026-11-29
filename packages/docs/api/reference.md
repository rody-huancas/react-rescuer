# API Reference

Complete reference for every exported type and entry point in `react-rescuer`.

## Entry points

```ts
import { ErrorBoundary } from 'react-rescuer'
import { withErrorBoundary } from 'react-rescuer/hoc'
import { useErrorBoundary, useErrorContext } from 'react-rescuer/hooks'
import { createTestBoundary, installMatchers } from 'react-rescuer/testing'
import { RetryManager, createExponentialBackoff } from 'react-rescuer/recovery'
import { addBreadcrumb, buildErrorContext, fingerprintError, getBreadcrumbTrail, BreadcrumbTrail } from 'react-rescuer/observability'
```

---

## `react-rescuer`

### `ErrorBoundary<E extends Error = Error>`

Class component. Catches render errors in its subtree.

```ts
type ErrorBoundaryProps<E extends Error = Error> = {
  children: React.ReactNode

  // Fallback UI — pick one of the three
  fallback         ?: React.ReactNode
  fallbackRender   ?: (props: FallbackProps<E>) => React.ReactNode
  FallbackComponent?: React.ComponentType<FallbackProps<E>>

  // Automatic reset when any of these values changes
  resetKeys?: unknown[]

  // Callbacks
  onError?: (error: E, errorInfo: React.ErrorInfo, errorContext: ErrorContext) => void
  onReset?: (details: { reason: ResetReason }) => void

  // Automatic retries
  recovery?: RecoveryStrategy<E>

  // Built-in DevOverlay, decided at runtime
  // true → always, false → never (your fallback renders), undefined → only when NODE_ENV === 'development'
  devOverlay?: boolean

  // Observability — replace or complement the default contextBuilder
  getBreadcrumbs?: () => Breadcrumb[]
  fingerprint   ?: (error: E) => string
  // Shared breadcrumb trail options, applied on mount when contextBuilder is set
  breadcrumbOptions?: BreadcrumbTrailOptions
  contextBuilder?: (
    error    : E,
    errorInfo: React.ErrorInfo,
    options  : {
      sessionId      : string
      errorCount     : number
      retryCount     : number
      getBreadcrumbs?: () => Breadcrumb[]
      fingerprint   ?: (error: E) => string
    }
  ) => ErrorContext

  // Accessibility: wrap the fallback in <div role="alert" tabIndex={-1}> and focus it
  focusFallback?: boolean // default: false
}
```

<!-- Removed from the type above (never read by any code):
  // Semantic hint (does not affect current behavior)
  level  ?: 'page' | 'section' | 'component' // default: 'section'
  isolate?: boolean                          // default: false
-->

| Prop                | Type                                                    | Default     | Description                                                                                  |
| ------------------- | ------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------- |
| `fallback`          | `React.ReactNode`                                       | —           | Static fallback node                                                                         |
| `fallbackRender`    | `(props: FallbackProps<E>) => React.ReactNode`          | —           | Render-prop fallback                                                                         |
| `FallbackComponent` | `React.ComponentType<FallbackProps<E>>`                 | —           | Component fallback                                                                           |
| `resetKeys`         | `unknown[]`                                             | —           | Resets the boundary (reason `'resetKeys'`) when any value changes                            |
| `onError`           | `(error, errorInfo, errorContext) => void`              | —           | Called on every caught error                                                                 |
| `onReset`           | `(details: { reason: ResetReason }) => void`            | —           | Called on every reset                                                                        |
| `recovery`          | `RecoveryStrategy<E>`                                   | —           | Automatic retries, scheduled by the boundary after `retryDelay`                              |
| `devOverlay`        | `boolean`                                               | `undefined` | `true`: always show the DevOverlay. `false`: never (fallback renders). `undefined`: only in development |
| `getBreadcrumbs`    | `() => Breadcrumb[]`                                    | —           | Custom breadcrumb source                                                                     |
| `fingerprint`       | `(error: E) => string`                                  | —           | Custom fingerprint                                                                           |
| `contextBuilder`    | `(error, errorInfo, options) => ErrorContext`           | —           | Replaces the default `ErrorContext` builder. When set, automatic breadcrumb capture starts on mount |
| `breadcrumbOptions` | `BreadcrumbTrailOptions`                                | `{}`        | `includeSearch`, `includeHash` (both `false` by default) and `beforeBreadcrumb` for the shared trail. Applied on mount, only with `contextBuilder` |
| `focusFallback`     | `boolean`                                               | `false`     | Wraps the fallback in `<div role="alert" tabIndex={-1}>` and focuses it when it appears. With `false`, the fallback renders with no extra DOM |

<!-- Removed rows:
| `level`             | `'page' \| 'section' \| 'component'`                    | `'section'` | Semantic hint                                                                                |
| `isolate`           | `boolean`                                               | `false`     | Semantic hint                                                                                |
-->

---

### `FallbackProps<E extends Error = Error>`

Props received by `fallbackRender` and `FallbackComponent`:

```ts
type FallbackProps<E extends Error = Error> = {
  error       : E             // The caught error
  errorContext: ErrorContext  // Structured context (fingerprint, breadcrumbs, etc.)
  resetError  : () => void    // Resets immediately (reason 'imperative'); works even after maxRetries
  retryCount  : number        // Current automatic attempt; back to 0 after a successful retry or manual reset
}
```

<!--
```ts
type FallbackProps<E extends Error = Error> = {
  error       : E             // The caught error
  errorContext: ErrorContext  // Structured context (fingerprint, breadcrumbs, etc.)
  resetError  : () => void    // Clears the error state and re-renders children
  retryCount  : number        // Number of automatic retries performed
}
```
-->

---

### `ErrorContext`

Built automatically by the boundary on every `componentDidCatch`:

```ts
type ErrorContext = {
  error         : Error         // The original Error object
  fingerprint   : string        // DJB2 hash of name + normalized message + top 3 normalized frames
  breadcrumbs   : Breadcrumb[]  // Last ≤20 user actions
  componentStack: string        // React component tree
  sessionId     : string        // Unique ID per page load ('rr_<random>')
  errorCount    : number        // Number of errors caught by this boundary
  timestamp     : number        // Date.now() at catch time
}
```

<!-- Removed from the type above:
  boundaryProps?: unknown       // Boundary props snapshot (via buildErrorContext)
-->

`ErrorContext` is plain, JSON-serializable data: no functions and no boundary props snapshot. `JSON.stringify` serializes `error` as `{}`; send its `name`, `message` and `stack` explicitly.

---

### `RecoveryStrategy<E extends Error = Error>`

```ts
type RecoveryStrategy<E extends Error = Error> = {
  maxRetries          : number
  retryDelay         ?: number | ((attempt: number, error: E) => number)
  isRecoverable      ?: (error: E) => boolean
  onMaxRetriesReached?: (error: E, context: ErrorContext) => void
}
```

When a recoverable error is caught and `retryCount < maxRetries`, the boundary schedules a reset (reason `'retry'`) after `retryDelay`. You don't need to call `resetError`. `retryCount` goes back to `0` after a successful retry. When `maxRetries` is reached, `onMaxRetriesReached` is called once and the fallback stays visible.

---

### `BreadcrumbTrailOptions`

```ts
type BreadcrumbTrailOptions = {
  includeSearch   ?: boolean  // include location.search in navigation breadcrumbs (default: false)
  includeHash     ?: boolean  // include location.hash in navigation breadcrumbs (default: false)
  beforeBreadcrumb?: (crumb: Breadcrumb) => Breadcrumb | null  // modify, or return null to drop
}
```

---

### `Breadcrumb`

```ts
type BreadcrumbType = 'click' | 'navigation' | 'custom'

type Breadcrumb = {
  type     : BreadcrumbType
  timestamp: number
  message ?: string
  data    ?: Record<string, unknown>
}
```

---

### `ResetReason`

```ts
type ResetReason =
  | 'imperative'  // resetError() — immediate, does not count against maxRetries
  | 'resetKeys'   // a value in resetKeys changed
  | 'retry'       // automatic retry scheduled by the boundary (recovery prop, after retryDelay)
```

<!--
```ts
type ResetReason =
  | 'imperative'  // resetError() called manually from the fallback
  | 'resetKeys'   // a value in resetKeys changed
  | 'retry'       // an automatic retry via the recovery prop
```
-->

<!--
---

### `ErrorBoundaryLevel`

```ts
type ErrorBoundaryLevel = 'page' | 'section' | 'component'
```
-->

---

## `react-rescuer/hooks`

### `useErrorBoundary<E extends Error = Error>()`

Forwards errors from event handlers and async code to the nearest boundary.

```ts
function useErrorBoundary<E extends Error = Error>(): {
  showBoundary: (error: E) => void
}
```

<!--
Throws the error on the next render cycle, where `componentDidCatch` catches it normally.
-->

Schedules a state update whose updater throws, so the error is thrown during the next render and the nearest boundary catches it with `componentDidCatch`. Works from event handlers and async code, can show the same error object again after a reset, and wraps non-`Error` values as `new Error(String(value))`. `showBoundary` has a stable identity.

---

### `useErrorContext()`

Returns the `ErrorContext` of the nearest active boundary.

```ts
function useErrorContext(): ErrorContext
```

::: warning
Throws `Error("useErrorContext must be used within an ErrorBoundary fallback")` if called outside an active fallback. Only safe inside `FallbackComponent` or `fallbackRender`.
:::

---

## `react-rescuer/hoc`

### `withErrorBoundary(Component, options?)`

Wraps a component in an `ErrorBoundary`. `options` accepts every `ErrorBoundaryProps` prop except `children`.

```ts
function withErrorBoundary<P extends object>(
  Component: React.ComponentType<P>,
  options  ?: Omit<ErrorBoundaryProps, 'children'>
): React.ComponentType<P>
```

The resulting component's `displayName` is `withErrorBoundary(OriginalName)`.

---

## `react-rescuer/observability`

### `buildErrorContext`

Reference implementation of `contextBuilder`. Uses the `BreadcrumbTrail` singleton to capture breadcrumbs automatically.

```ts
function buildErrorContext<E extends Error = Error>(
  error    : E,
  errorInfo: React.ErrorInfo,
  options  : {
    sessionId      : string
    errorCount     : number
    retryCount     : number
    getBreadcrumbs?: () => Breadcrumb[]
    fingerprint   ?: (error: E) => string
  }
): ErrorContext
```

<!-- Removed from both `options` types above (contextBuilder and buildErrorContext):
    boundaryProps ?: unknown
-->

---

### `addBreadcrumb(input)`

Adds an entry to the `BreadcrumbTrail` singleton:

```ts
function addBreadcrumb(input: {
  type      : BreadcrumbType
  message  ?: string
  data     ?: Record<string, unknown>
  timestamp?: number  // default: Date.now()
}): void
```

---

### `getBreadcrumbTrail()`

Returns the `BreadcrumbTrail` singleton. Starts it on first use (installs click and navigation listeners).

```ts
function getBreadcrumbTrail(): BreadcrumbTrail
```

The singleton is stored on `globalThis`, so `react-rescuer` and `react-rescuer/observability` share the same trail.

---

### `configureBreadcrumbs(options)`

Merges options into the shared trail (and starts it if needed).

```ts
function configureBreadcrumbs(options: BreadcrumbTrailOptions): void
```

---

### `startBreadcrumbTracking(options?)`

Starts automatic capture on the shared trail. Idempotent, and a no-op without `window` (SSR). `ErrorBoundary` calls it on mount when `contextBuilder` is set.

```ts
function startBreadcrumbTracking(options?: BreadcrumbTrailOptions): void
```

---

### `BreadcrumbTrail`

```ts
class BreadcrumbTrail {
  constructor(options?: BreadcrumbTrailOptions)
  configure(options: BreadcrumbTrailOptions): void  // merges options
  isStarted(): boolean
  start(): void   // installs event listeners (click, pushState, replaceState, popstate); idempotent, no-op without window
  stop(): void    // removes listeners; restores history methods only if no one patched them after start()
  add(input: Omit<Breadcrumb, 'timestamp'> & { timestamp?: number }): void  // runs beforeBreadcrumb
  get(): Breadcrumb[]  // returns a copy of the current state
  clear(): void        // empties the trail
}
```

<!--
```ts
class BreadcrumbTrail {
  start(): void   // installs event listeners (click, pushState, replaceState, popstate)
  stop(): void    // removes all event listeners
  add(input: Omit<Breadcrumb, 'timestamp'> & { timestamp?: number }): void
  get(): Breadcrumb[]  // returns a copy of the current state
  clear(): void        // empties the trail
}
```
-->

The trail holds at most 20 entries. The oldest ones are dropped when it's full. Navigation breadcrumbs store only the `pathname` unless `includeSearch` / `includeHash` are enabled. A boundary reset does not clear the trail.

---

### `fingerprintError(error)`

<!--
DJB2 hash of the error name plus the first 3 lines of its stack.

```ts
function fingerprintError(error: Error): string
```
-->

DJB2 hash (hex) of the error name, the normalized message and the first 3 normalized stack frames. Used by default by `ErrorBoundary` and `buildErrorContext`. See [How the fingerprint is computed](/guide/observability#how-the-fingerprint-is-computed).

```ts
function fingerprintError(error: Error): string

// Replaces urls, quoted strings, uuids, hex and numbers with <url>, <str>, <uuid>, <hex>, <num>
function normalizeErrorMessage(message: string): string

// Function names of the first frames (default 3), without paths, chunk hashes or line:column,
// skipping react / react-dom / scheduler frames
function normalizeStackFrames(stack: string | undefined, maxFrames?: number): string[]
```

`normalizeErrorMessage` and `normalizeStackFrames` are exported from `react-rescuer/observability`.

---

## `react-rescuer/recovery`

### `RetryManager<E extends Error = Error>`

Orchestrates retries across multiple boundaries.

```ts
class RetryManager<E extends Error = Error> {
  // default backoff: createExponentialBackoff(250, 10_000)
  constructor(recovery: RecoveryStrategy<E>, backoff?: BackoffFn)

  // Number of attempts registered for a boundary
  getAttempt(boundaryId: string): number

  // true if isRecoverable(error) is not defined or returns true
  canRecover(error: E): boolean

  // Advances the counter and returns whether a retry is possible and how long to wait
  next(boundaryId: string, error: E, context: ErrorContext): {
    ok     : boolean  // false if not recoverable or maxRetries exhausted
    attempt: number   // current attempt number
    delayMs: number   // calculated wait time (0 if ok=false)
  }

  // Clears the counter for a boundary (call it in onReset)
  reset(boundaryId: string): void
}
```

---

### `createExponentialBackoff(baseMs, maxMs)`

```ts
type BackoffFn = (attempt: number) => number

function createExponentialBackoff(baseMs: number, maxMs: number): BackoffFn
// Formula: min(maxMs, baseMs * 2^(attempt - 1))
```

---

## `react-rescuer/testing`

### `createTestBoundary(options?)`

```ts
function createTestBoundary(options?: Partial<ErrorBoundaryProps>): {
  Boundary      : React.ComponentType<{ children: React.ReactNode }>
  getLastError  : () => Error | null
  getLastContext: () => ErrorContext | null
  reset         : () => void
}
```

### `installMatchers()`

Extends vitest/jest `expect` with the react-rescuer matchers. Call it once in your test setup.

```ts
function installMatchers(): void
```

### `toHaveCaughtError()`

Passes when the boundary caught at least one error.

### `toHaveCaughtErrorMatching(pattern: string | RegExp)`

Passes when the caught error's message contains the string or matches the RegExp.
