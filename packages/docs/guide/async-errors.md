# Async Errors

React's `componentDidCatch` only catches errors thrown while rendering the component tree. Errors in event handlers, `setTimeout`, `Promise.catch`, or `async/await` code are invisible to the boundary — unless you forward them manually.

## Why `componentDidCatch` doesn't catch async errors

```tsx
function BadExample() {
  const handleClick = async () => {
    const data = await fetch('/api/data').then(r => r.json())
    // ❌ If this throws, React does NOT catch it. The error reaches
    //    the global unhandledrejection and the app can fail silently.
    processData(data)
  }

  return <button onClick={handleClick}>Load</button>
}
```

## `useErrorBoundary` — forward errors to the boundary

```tsx
import { useErrorBoundary } from 'react-rescuer/hooks'

function SaveButton() {
  // showBoundary queues the error into React state.
  // On the next render, the component throws and the boundary catches it.
  const { showBoundary } = useErrorBoundary()

  const handleClick = async () => {
    try {
      await api.save()
    } catch (error) {
      // The error now enters the normal error boundary flow
      showBoundary(error as Error)
    }
  }

  return (
    <button type="button" onClick={handleClick}>
      Save
    </button>
  )
}
```

The component that uses `useErrorBoundary` must be inside an `ErrorBoundary`:

```tsx
import { ErrorBoundary } from 'react-rescuer'

<ErrorBoundary
  fallback={<p>Save failed. Please try again.</p>}
>
  <SaveButton />
</ErrorBoundary>
```

## How it works internally

<!--
`showBoundary` calls `setError(error)`, which updates internal state. A `useEffect` detects the change and calls `setShouldThrow(true)`. On the next render, the component throws synchronously — and the boundary catches it with `componentDidCatch`.
-->

`showBoundary(error)` schedules a state update whose updater function throws:

```ts
setState(() => {
  throw error
})
```

React runs that updater while it re-renders the component, so the error is thrown **during render** — exactly where error boundaries work — and the nearest `ErrorBoundary` catches it with `componentDidCatch`. This means:

- **One render.** The component doesn't commit an extra render or wait for an effect before throwing.
- **Works anywhere.** Event handlers, `setTimeout`, promise callbacks and code after an `await` all work, because the throw happens later, inside React's render, not in your callback.
- **The same error object can be shown again.** Each call schedules a new updater, so calling `showBoundary(sameError)` after a reset throws again (a state value would be ignored when unchanged).
- **Non-`Error` values are normalized.** If you pass something that isn't an `Error` (for example, a rejected string), it is wrapped as `new Error(String(value))` before being thrown.

`showBoundary` keeps the same identity across renders, so it's safe to list it in effect dependencies.

## Common patterns

### `useEffect` with fetch

```tsx
import { useEffect, useState } from 'react'
import { useErrorBoundary } from 'react-rescuer/hooks'

function UserProfile({ userId }: { userId: string }) {
  const { showBoundary } = useErrorBoundary()
  const [user, setUser] = useState<User | null>(null)

  useEffect(() => {
    let cancelled = false

    fetchUser(userId)
      .then(data => { if (!cancelled) setUser(data) })
      .catch(showBoundary) // rejection is forwarded to the boundary

    return () => { cancelled = true }
  }, [userId, showBoundary])

  if (!user) return <Spinner />
  return <Profile user={user} />
}
```

### Third-party library callbacks

```tsx
import { useEffect } from 'react'
import { useErrorBoundary } from 'react-rescuer/hooks'

function MapWidget() {
  const { showBoundary } = useErrorBoundary()

  useEffect(() => {
    // The map SDK may fail internally.
    // With onError we can redirect the error to the boundary.
    const map = createMap({
      onError: (err) => showBoundary(err),
    })

    return () => map.destroy()
  }, [showBoundary])

  return <div id="map-container" />
}
```

### Typed errors

The generic `E` carries the error type through to the fallback:

```tsx
class ApiError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message)
    this.name = 'ApiError'
  }
}

function DataLoader() {
  const { showBoundary } = useErrorBoundary<ApiError>()

  useEffect(() => {
    fetchData().catch(err => {
      if (err instanceof ApiError) {
        showBoundary(err) // typed as ApiError
      }
    })
  }, [showBoundary])

  return <Data />
}

// In the fallback, error is already typed as ApiError
<ErrorBoundary<ApiError>
  fallbackRender={({ error }) => <p>HTTP {error.statusCode}: {error.message}</p>}
>
  <DataLoader />
</ErrorBoundary>
```

## `useErrorContext` — access the context from the fallback

Available inside the fallback tree to access the active boundary's `ErrorContext`:

```tsx
import { useErrorContext } from 'react-rescuer/hooks'

function FallbackDetails() {
  // Throws if used outside an active fallback.
  // Only call it inside FallbackComponent or fallbackRender.
  const ctx = useErrorContext()

  return (
    <div>
      <p>Error ID: <code>{ctx.fingerprint}</code></p>
      <p>Session: <code>{ctx.sessionId}</code></p>
      <p>Occurred at: {new Date(ctx.timestamp).toLocaleString()}</p>

      {ctx.breadcrumbs.length > 0 && (
        <details>
          <summary>Last {ctx.breadcrumbs.length} actions</summary>
          
          <ol>
            {ctx.breadcrumbs.map((b, i) => (
              <li key={i}>[{b.type}] {b.message}</li>
            ))}
          </ol>
        </details>
      )}
    </div>
  )
}

// Use it inside a FallbackComponent
function MyFallback({ error, resetError }: FallbackProps) {
  return (
    <div role="alert">
      <h2>{error.message}</h2>
      <FallbackDetails />
      <button type="button" onClick={resetError}>Try again</button>
    </div>
  )
}

<ErrorBoundary FallbackComponent={MyFallback}>
  <Page />
</ErrorBoundary>
```

::: warning
`useErrorContext` throws `Error("useErrorContext must be used within an ErrorBoundary fallback")` if called outside an active fallback. It isn't safe to call from regular children.
:::
