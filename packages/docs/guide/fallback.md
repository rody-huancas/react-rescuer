# Fallback UI

`ErrorBoundary` accepts three mutually exclusive fallback modes. If you pass more than one, the priority order is `FallbackComponent` → `fallbackRender` → `fallback`.

## `fallback` — static node

The simplest mode. Accepts any `React.ReactNode`:

```tsx
import { ErrorBoundary } from 'react-rescuer'

export function App() {
  return (
    <ErrorBoundary fallback={<p>Something went wrong.</p>}>
      <Page />
    </ErrorBoundary>
  )
}
```

Use it when you don't need access to the error or a reset button.

## `fallbackRender` — render prop

Receives [`FallbackProps`](#fallbackprops) and returns a node. It's the most flexible mode without defining a separate component:

```tsx
import { ErrorBoundary } from 'react-rescuer'
import type { FallbackProps } from 'react-rescuer'

<ErrorBoundary
  fallbackRender={({ error, errorContext, resetError, retryCount }: FallbackProps) => (
    <div role="alert">
      <h2>Something went wrong</h2>
      <pre>{error.message}</pre>

      {/* errorContext includes fingerprint, breadcrumbs, sessionId, etc. */}
      <p>Error ID: {errorContext.fingerprint}</p>
      <p>Session: {errorContext.sessionId}</p>

      {/* retryCount increments on each retry */}
      {retryCount > 0 && <p>Retried {retryCount} time(s)</p>}

      <button type="button" onClick={resetError}>
        Try again
      </button>
    </div>
  )}
>
  <Page />
</ErrorBoundary>
```

## `FallbackComponent` — component

Same props as `fallbackRender`, but as a component. Prefer it when the fallback has its own hooks or local state:

```tsx
import { ErrorBoundary } from 'react-rescuer'
import type { FallbackProps } from 'react-rescuer'

function ErrorFallback({ error, errorContext, resetError, retryCount }: FallbackProps) {
  // can use hooks normally
  const [copied, setCopied] = useState(false)

  const copyId = () => {
    navigator.clipboard.writeText(errorContext.fingerprint)
    setCopied(true)
  }

  return (
    <div role="alert">
      <h2>{error.name}</h2>
      <p>{error.message}</p>

      <button type="button" onClick={copyId}>
        {copied ? 'Copied!' : 'Copy error ID'}
      </button>
      
      <button type="button" onClick={resetError}>
        Retry {retryCount > 0 && `(attempt ${retryCount})`}
      </button>
    </div>
  )
}

<ErrorBoundary FallbackComponent={ErrorFallback}>
  <Page />
</ErrorBoundary>
```

## `FallbackProps`

Fields available inside `fallbackRender` and `FallbackComponent`:

```ts
type FallbackProps<E extends Error = Error> = {
  // The caught error. The generic E allows type narrowing.
  error: E

  // Structured context built at catch time.
  // Includes fingerprint, breadcrumbs, sessionId, componentStack, etc.
  errorContext: ErrorContext

  // Clears the error state and re-renders children immediately (reset reason 'imperative').
  // Cancels any pending automatic retry, does not count against `maxRetries`,
  // and keeps working after retries are exhausted.
  resetError: () => void

  // Current automatic retry attempt when the `recovery` prop is used.
  // Goes back to 0 after a successful retry or a manual reset.
  // Is always 0 if the `recovery` prop is not used.
  retryCount: number
}
```

<!--
```ts
type FallbackProps<E extends Error = Error> = {
  // The caught error. The generic E allows type narrowing.
  error: E

  // Structured context built at catch time.
  // Includes fingerprint, breadcrumbs, sessionId, componentStack, etc.
  errorContext: ErrorContext

  // Clears the error state and re-renders children.
  // If the `recovery` prop is active, applies the retry logic instead.
  resetError: () => void

  // Number of automatic retries performed so far.
  // Is 0 if the `recovery` prop is not used or no retries have occurred.
  retryCount: number
}
```
-->

## Reset with `resetKeys`

`resetKeys` accepts an array of values. When any of them changes while the boundary is in the error state, it resets automatically — without the user having to click anything:

```tsx
import { useState } from 'react'
import { ErrorBoundary } from 'react-rescuer'

function UserProfile({ userId }: { userId: string }) {
  // If this component throws, the boundary catches it.
  // When userId changes, resetKeys changes → the boundary resets automatically.
  return <Profile id={userId} />
}

export function App() {
  const [userId, setUserId] = useState('user-1')

  return (
    <>
      <button onClick={() => setUserId('user-2')}>Switch user</button>

      {/*
        resetKeys={[userId]}: when userId changes, the boundary
        detects it in componentDidUpdate and calls reset('resetKeys').
      */}
      <ErrorBoundary
        resetKeys={[userId]}
        fallback={<p>Failed to load profile. Switching user will retry.</p>}
      >
        <UserProfile userId={userId} />
      </ErrorBoundary>
    </>
  )
}
```

Values in the array are compared with `Object.is`. You can pass any primitive, object, or reference.

## `onError` — error reporting

Called once every time the boundary catches an error. Receives the error, the `React.ErrorInfo`, and the full [`ErrorContext`](/api/reference#errorcontext):

```tsx
<ErrorBoundary
  onError={(error, info, ctx) => {
    // Send to your monitoring backend with the full context
    fetch('/api/errors', {
      method: 'POST',
      body: JSON.stringify({
        message    : error.message,
        stack      : error.stack,
        fingerprint: ctx.fingerprint,   // stable hash → useful for deduplication
        sessionId  : ctx.sessionId,     // identifies the user session
        breadcrumbs: ctx.breadcrumbs,   // last actions before the crash
        errorCount : ctx.errorCount,    // how many times this boundary has failed
      }),
    })
  }}
  fallback={<p>Error reported. Our team has been notified.</p>}
>
  <Page />
</ErrorBoundary>
```

## `onReset` — reset callback

Called every time the boundary resets, with the reason:

```tsx
<ErrorBoundary
  onReset={({ reason }) => {
    /*
      reason can be:
        'imperative' → the user called resetError() manually
        'resetKeys'  → a value in resetKeys changed
        'retry'      → an automatic retry via the `recovery` prop
    */
    console.log('Boundary reset, reason:', reason)

    if (reason === 'imperative') {
      analytics.track('error_boundary_manual_retry')
    }
  }}
  fallback={<p>Error</p>}
>
  <Page />
</ErrorBoundary>
```

What each `ResetReason` means:

| Reason         | Triggered by                                                                                                   |
| -------------- | -------------------------------------------------------------------------------------------------------------- |
| `'retry'`      | An automatic retry: the boundary scheduled it after catching a recoverable error (`recovery` prop, `retryDelay`) |
| `'imperative'` | A call to `resetError()`. Always immediate, does not count against `maxRetries`                                 |
| `'resetKeys'`  | A value in `resetKeys` changed while the boundary was showing the fallback                                    |

## Accessibility — `focusFallback`

By default the fallback renders exactly as you pass it, with no extra DOM. Set `focusFallback` to make it accessible out of the box:

```tsx
<ErrorBoundary focusFallback fallback={<p>Something went wrong.</p>}>
  <Page />
</ErrorBoundary>
```

With `focusFallback`, the boundary:

- wraps your fallback in `<div role="alert" tabIndex={-1}>`, so screen readers announce it as soon as it appears;
- moves keyboard focus to that wrapper when the fallback appears, so focus isn't lost on an element that was just unmounted.

```html
<!-- rendered DOM with focusFallback -->
<div role="alert" tabindex="-1">
  <p>Something went wrong.</p>
</div>
```

It works with all three fallback modes. It's opt-in because the wrapper changes your DOM (and styling selectors such as `.parent > p`). If you already handle focus and roles in your own fallback, leave it off.

## DevOverlay and your fallback

`ErrorBoundary` ships a built-in DevOverlay (error, stack, component tree, retries left, breadcrumbs). When it is shown, it replaces your fallback. The `devOverlay` prop decides at runtime:

| `devOverlay`          | Behavior                                                    |
| --------------------- | ----------------------------------------------------------- |
| `true`                | Always show the overlay                                     |
| `false`               | Never show it — your fallback is rendered                   |
| `undefined` (default) | Show it only when `process.env.NODE_ENV === "development"` |

```tsx
// Keep your own fallback visible while developing (e.g. to style it)
<ErrorBoundary devOverlay={false} fallback={<p>Something went wrong.</p>}>
  <Page />
</ErrorBoundary>
```

The DevOverlay always renders with `role="alert"`. `focusFallback` applies only to your fallback, not to the overlay.

## Narrowing the error type

The generic `E` in `ErrorBoundary<E>` and `FallbackProps<E>` lets you narrow the type of the caught error:

```tsx
class NetworkError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message)
    this.name = 'NetworkError'
  }
}

<ErrorBoundary<NetworkError>
  fallbackRender={({ error }) => (
    // error is typed as NetworkError — direct access to statusCode
    <p>HTTP {error.statusCode}: {error.message}</p>
  )}
>
  <DataFetcher />
</ErrorBoundary>
```
