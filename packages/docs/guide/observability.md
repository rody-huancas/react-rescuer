# Observability

Every time `ErrorBoundary` catches an error, it builds an `ErrorContext` with structured data ready to send to any monitoring backend. Everything is available in `onError`, `fallbackRender`, and `FallbackComponent` with no extra configuration.

## `ErrorContext` — fields and meaning

```ts
type ErrorContext = {
  // The captured Error object.
  error: Error

  // DJB2 hash (hex) of the error name + normalized message + first 3 normalized stack frames.
  // Ignores ids, numbers, urls, file paths, chunk hashes and line:column, so the same
  // error groups together across reloads and builds. See "How the fingerprint is computed".
  // Use it to deduplicate incidents in your monitoring backend.
  fingerprint: string

  // Last ≤20 user actions before the crash (clicks, navigation, custom).
  // Empty array if buildErrorContext or getBreadcrumbs is not used.
  breadcrumbs: Breadcrumb[]

  // React component tree stack at the time of the error.
  componentStack: string

  // Unique session ID generated on page load (format: 'rr_<random>').
  // Constant for the entire page lifetime, resets on reload.
  sessionId: string

  // How many times this boundary has caught an error in the current session.
  // Useful for detecting error loops.
  errorCount: number

  // Unix timestamp (Date.now()) at the exact moment of the catch.
  timestamp: number
}
```

<!-- Removed from the type above:
  // Snapshot of the boundary's props (excludes children and fallback props).
  // Only present when using buildErrorContext as contextBuilder.
  boundaryProps?: unknown
-->

`ErrorContext` is plain data, safe to send as is: `JSON.stringify(ctx)` never throws and the context holds no functions and no boundary props (so no `resetKeys` values or callbacks leak to your backend). `error` is the original `Error` object, and `JSON.stringify` turns it into `{}`, so send `error.name`, `error.message` and `error.stack` explicitly if you need them.

## `buildErrorContext` — full observability in one line

<!--
Pass it as `contextBuilder` to enable automatic breadcrumbs, fingerprinting, and `boundaryProps` capture:
-->

Pass it as `contextBuilder` to enable automatic breadcrumbs and fingerprinting:

```tsx
import { ErrorBoundary } from 'react-rescuer'
import { buildErrorContext } from 'react-rescuer/observability'

<ErrorBoundary
  // buildErrorContext is the reference implementation of contextBuilder.
  // Automatically starts the BreadcrumbTrail singleton on first use.
  contextBuilder={buildErrorContext}
  onError={(error, _info, ctx) => {
    // ctx.breadcrumbs → automatically captured user actions
    // ctx.fingerprint → ready-to-use hash for deduplication
    // ctx.sessionId   → identifies the user in this session
    sendToMonitoring(error, ctx)
  }}
  fallback={<p>Something went wrong.</p>}
>
  <CheckoutForm />
</ErrorBoundary>
```

Without `contextBuilder`, `ErrorBoundary` still builds a basic `ErrorContext` (with fingerprint and sessionId), but without breadcrumbs from the singleton.

## Breadcrumbs — automatic capture

<!--
The first call to `buildErrorContext` or `getBreadcrumbTrail()` starts the `BreadcrumbTrail` singleton, which listens for:

| Type | Event | Captured data |
|---|---|---|
| `click` | Any click in the DOM | Element selector (`tag#id.class`), `(x, y)` coordinates |
| `navigation` | `pushState`, `replaceState`, `popstate` | Full URL at navigation time |
| `custom` | Manual `addBreadcrumb()` | Whatever you define |
-->

Automatic capture starts when the first `ErrorBoundary` with a `contextBuilder` mounts, so the first error already includes the actions that led to it. Calling `getBreadcrumbTrail()`, `addBreadcrumb()`, or `configureBreadcrumbs()` also starts it. Boundaries without `contextBuilder` patch nothing and add no listeners. Starting is idempotent and does nothing during SSR (no `window`).

The shared `BreadcrumbTrail` listens for:

| Type | Event | Captured data |
|---|---|---|
| `click` | Any click in the DOM | Element selector (`tag#id.class`), `(x, y)` coordinates. Never input values or text |
| `navigation` | `pushState`, `replaceState`, `popstate` | `pathname` only. Query and hash are opt-in (see below) |
| `custom` | Manual `addBreadcrumb()` | Whatever you define |

The trail keeps at most **20 entries**. When it's full, it drops the oldest one.

### Privacy — URLs and `beforeBreadcrumb`

Query strings and hashes often carry secrets (`?token=…`, `#access_token=…`), so navigation breadcrumbs store only the `pathname` by default. Opt in with `breadcrumbOptions` on the boundary, or with `configureBreadcrumbs()`:

```tsx
import { ErrorBoundary } from 'react-rescuer'
import { buildErrorContext } from 'react-rescuer/observability'

<ErrorBoundary
  contextBuilder={buildErrorContext}
  breadcrumbOptions={{
    includeSearch: true, // keep `?page=2` (default: false)
    includeHash  : false, // drop `#…` (default: false)
    // Runs for every breadcrumb, automatic or manual.
    // Return a modified breadcrumb, or null to drop it.
    beforeBreadcrumb: (crumb) => {
      if (crumb.type === 'click' && crumb.message?.includes('#card-number')) return null
      return { ...crumb, message: crumb.message?.replace(/token=[^&]+/, 'token=[redacted]') }
    },
  }}
  fallback={<p>Something went wrong.</p>}
>
  <App />
</ErrorBoundary>
```

```ts
import { configureBreadcrumbs } from 'react-rescuer/observability'

// Same options, without a boundary (e.g. at app startup)
configureBreadcrumbs({ includeSearch: true, beforeBreadcrumb: (crumb) => crumb })
```

The trail is app-wide: options are merged into it, and the last applied value of each option wins. If `beforeBreadcrumb` throws, the breadcrumb is dropped.

### Other libraries patching `history`

The trail wraps `history.pushState` and `history.replaceState`. If a router or an SDK (e.g. Sentry) patches them again after the trail starts, `trail.stop()` leaves their patch in place instead of restoring the original, and the trail's wrapper keeps working as a plain passthrough.

### Manual breadcrumbs with `addBreadcrumb`

```tsx
import { addBreadcrumb } from 'react-rescuer/observability'

// In a form handler
function CheckoutForm() {
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    addBreadcrumb({
      type   : 'custom',
      message: 'checkout form submitted',
      // data accepts any serializable object
      data   : { step: 'payment', items: cart.length },
    })

    try {
      await api.checkout(cart)
    } catch (error) {
      // if this throws, the boundary will have the breadcrumb above
      throw error
    }
  }

  return <form onSubmit={handleSubmit}>…</form>
}
```

```ts
type Breadcrumb = {
  type     : 'click' | 'navigation' | 'custom'
  timestamp: number
  message ?: string
  data    ?: Record<string, unknown>
}
```

## `fingerprintError` — standalone fingerprinting

<!--
Generates the same hash `buildErrorContext` uses internally. Useful for fingerprinting outside a boundary:

```ts
import { fingerprintError } from 'react-rescuer/observability'

// Formula: DJB2( error.name + '\n' + first 3 stack lines )
const hash = fingerprintError(new TypeError('Cannot read property')) // e.g. 'a3f9c1d2'
```
-->

Generates the same hash that `ErrorBoundary` and `buildErrorContext` use by default. Useful for fingerprinting outside a boundary:

```ts
import { fingerprintError } from 'react-rescuer/observability'

// Formula: DJB2( error.name + '\n' + normalized message + '\n' + first 3 normalized frames )
const hash = fingerprintError(new TypeError('Cannot read property')) // e.g. 'a3f9c1d2'
```

### How the fingerprint is computed

1. **Name** — `error.name` as is (`TypeError`, `NotFoundError`, …).
2. **Message** — dynamic parts are replaced with fixed placeholders, so `user 123 not found` and `user 456 not found` match:

   | Matches | Placeholder |
   |---|---|
   | URLs (`https://…`) | `<url>` |
   | Quoted strings (`'…'`, `"…"`, `` `…` ``) | `<str>` |
   | UUIDs | `<uuid>` |
   | `0x…` and 6+ char hex strings with letters and digits (hashes, object ids) | `<hex>` |
   | Any number, including decimals | `<num>` |

3. **Stack** — the first 3 frames, reduced to the function name (or `anonymous`). File paths, chunk hashes, query strings and `line:column` are dropped, so a rebuild or a different CDN path doesn't change the result. Frames from `react`, `react-dom` and `scheduler` are skipped. V8 (Chrome, Node, Edge) and Gecko/WebKit (Firefox, Safari) formats are supported.
4. **No stack** — only name + normalized message are used.

The pieces are joined with `\n` and hashed with DJB2 (hex output).

`normalizeErrorMessage(message)` and `normalizeStackFrames(stack, maxFrames?)` are exported from the same module if you want to reuse them in a custom `fingerprint`.

**Limits:**

- **Minified code** — frames keep the function name the browser reports. In minified production builds that name can be meaningless (`t`, `e`, `anonymous`), and the minifier may rename it between builds, so the fingerprint can change across deploys. Ship source maps to your monitoring tool, or pass a custom `fingerprint` (for example, name + normalized message only) if you need cross-deploy stability.
- **Over-grouping** — because all numbers and quoted strings become placeholders, `Expected 2 arguments` and `Expected 3 arguments` share a fingerprint. Two different bugs with the same name, message shape and top frames also collide.
- **Bundled React** — React frames are recognized by file name (`node_modules/react*`, `react-dom*`, `scheduler*`). If your bundler merges React into a generic chunk (e.g. `vendor-abc.js`), its frames aren't skipped.
- **Non-standard stacks** — lines that don't look like V8 or Gecko frames are ignored.

To override fingerprinting on a specific boundary, pass the `fingerprint` prop:

```tsx
<ErrorBoundary
  // custom fingerprint: combines the error name and message
  fingerprint={(error) => `${error.name}:${error.message}`}
  fallback={<p>Error</p>}
>
  <Widget />
</ErrorBoundary>
```

The `fingerprint` prop is honored by both the default contextBuilder and `buildErrorContext`, and replaces the whole algorithm above.

## `getBreadcrumbTrail` — direct access to the singleton

```ts
import { getBreadcrumbTrail } from 'react-rescuer/observability'

// Gets (and starts if not yet created) the BreadcrumbTrail singleton
const trail = getBreadcrumbTrail()

// Available methods:
trail.add({ type: 'custom', message: 'payment initiated' }) // adds an entry
trail.get()                                                 // Breadcrumb[] — copy of current state
trail.clear()                                               // empties the trail
trail.stop()                                                // removes all event listeners
trail.start()                                               // re-installs the listeners
```

### `BreadcrumbTrail` as a class

If you need independent instances (for example, to isolate different areas of the app):

```ts
import { BreadcrumbTrail } from 'react-rescuer/observability'

// Accepts the same options: includeSearch, includeHash, beforeBreadcrumb
const trail = new BreadcrumbTrail()
trail.start() // installs listeners (click, pushState, replaceState, popstate)

// Pass it to the boundary via getBreadcrumbs
<ErrorBoundary
  contextBuilder={buildErrorContext}
  getBreadcrumbs={() => trail.get()}
  fallback={<p>Error</p>}
>
  <IsolatedSection />
</ErrorBoundary>
```

## Resetting breadcrumbs

<!--
Breadcrumbs are cleared automatically whenever any boundary resets. The boundary dispatches the `react-rescuer:reset` DOM event, which the singleton listens to.

You can also clear it manually:

```ts
// via the trail API
getBreadcrumbTrail().clear()

// via the DOM event (useful if you don't have direct access to the trail)
window.dispatchEvent(new CustomEvent('react-rescuer:reset'))
```
-->

Resetting a boundary does **not** clear the trail: it is shared by the whole app, and clearing it would erase the context other boundaries need. It's already a circular buffer of 20 entries, so it never grows unbounded. Boundaries still dispatch the `react-rescuer:reset` DOM event on reset, but the trail no longer listens to it.

To clear it yourself:

```ts
getBreadcrumbTrail().clear()
```

## Custom `contextBuilder`

If you need full control over how the context is built:

```tsx
import type { ErrorBoundaryProps } from 'react-rescuer'

const myContextBuilder: NonNullable<ErrorBoundaryProps['contextBuilder']> = (
  error,
  info,
  { sessionId, errorCount, retryCount, getBreadcrumbs, fingerprint }
) => ({
  error,
  fingerprint   : fingerprint?.(error) ?? myHashFn(error),
  breadcrumbs   : getBreadcrumbs?.() ?? [],
  componentStack: (info.componentStack ?? '').trim(),
  sessionId,
  errorCount,
  timestamp     : Date.now(),
})

<ErrorBoundary contextBuilder={myContextBuilder} fallback={<p>Error</p>}>
  <Page />
</ErrorBoundary>
```

<!-- Removed from the example above:
  { sessionId, errorCount, retryCount, boundaryProps, getBreadcrumbs, fingerprint }
  // boundaryProps is available if you want to include it
-->

Return plain, serializable data from a custom builder: the context is meant to be sent to a backend as JSON.
