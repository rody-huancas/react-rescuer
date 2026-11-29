# Changelog

## 0.2.0

### Breaking changes

- `ErrorContext.boundaryProps` was removed. The context is now serializable with `JSON.stringify` (note: the `error` field serializes as `{}`, send `error.name`, `error.message` and `error.stack` explicitly).
- The `level` and `isolate` props and the `ErrorBoundaryLevel` type were removed. They were declared but never used.
- `resetError` now resets immediately (reason `"imperative"`) and no longer counts against `maxRetries`.
- The fingerprint algorithm changed, so error groups in your monitoring tool will restart. See "Fixed" below.
- Breadcrumb URLs now keep only the `pathname` by default (no query string or hash).
- A boundary reset no longer clears the breadcrumb trail.

### Added

- `devOverlay` prop (`true` / `false` / `undefined`). By default the overlay shows only when `NODE_ENV` is `"development"`, decided at runtime.
- `focusFallback` prop: wraps the fallback in `role="alert"` and moves focus to it. The DevOverlay now has `role="alert"`.
- `breadcrumbOptions` prop, `configureBreadcrumbs()` and `startBreadcrumbTracking()`, with `includeSearch`, `includeHash` and `beforeBreadcrumb` options.
- `normalizeErrorMessage` and `normalizeStackFrames` exports from `react-rescuer/observability`.
- `"use client"` directive on the `react-rescuer`, `/hooks`, `/hoc` and `/testing` entries, so they work in the Next.js App Router. `/observability` and `/recovery` stay importable from server code.

### Fixed

- The DevOverlay never appeared in published builds because `NODE_ENV` was inlined as `"production"` at build time.
- `recovery` now retries automatically after an error is caught. `retryCount` goes back to `0` after a successful retry, `onMaxRetriesReached` fires once, and the fallback stays visible with a working `resetError`.
- Breadcrumbs are no longer empty on the first error: tracking starts when the first boundary with a `contextBuilder` mounts, and the trail is shared across entry points.
- The fingerprint now normalizes error messages (ids, numbers, UUIDs, URLs, quoted strings) and stack frames (function names only), so it no longer changes with every build or dynamic message. With minified code, function names may still change between builds.
- `useErrorBoundary` throws during render (`setState(() => { throw error })`), so it works with the same error object more than once.
- `stop()` on the breadcrumb trail no longer overwrites `history.pushState` / `replaceState` patched by other libraries.

## 0.1.0

- Initial release.
