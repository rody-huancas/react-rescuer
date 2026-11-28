# Testing

`react-rescuer/testing` exports helpers for testing error boundaries with vitest (and jest) without boilerplate.

## Setup — `installMatchers`

Call `installMatchers()` once in your test setup file. It extends `expect` globally with the two custom matchers:

```ts
// vitest.setup.ts
import { installMatchers } from 'react-rescuer/testing'

installMatchers()
```

Register it in your `vitest.config.ts`:

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles : ['./vitest.setup.ts'],
    globals    : true,
  },
})
```

## `createTestBoundary`

Creates a preconfigured boundary that records what it catches. Returns four utilities:

```ts
import { createTestBoundary } from 'react-rescuer/testing'

const tb = createTestBoundary()
//    ^-- { Boundary, getLastError, getLastContext, reset }
```

| Field | Type | Description |
|---|---|---|
| `Boundary` | `ComponentType` | Wraps the tree under test |
| `getLastError()` | `() => Error \| null` | Last caught error, or `null` if there is none |
| `getLastContext()` | `() => ErrorContext \| null` | Last built `ErrorContext`, or `null` |
| `reset()` | `() => void` | Calls `resetError()` on the active boundary |

## Basic test with matchers

```tsx
import { render, screen } from '@testing-library/react'
import { createTestBoundary, installMatchers } from 'react-rescuer/testing'

installMatchers()

// Component that always throws during render
function Bomb(): never {
  throw new Error('Something went wrong')
}

describe('ErrorBoundary', () => {
  test('catches the error and exposes it via getLastError', () => {
    const tb = createTestBoundary()

    render(
      <tb.Boundary>
        <Bomb />
      </tb.Boundary>
    )

    // Asserts that the boundary caught something
    expect(tb).toHaveCaughtError()

    // Matches the error message (string → substring, RegExp → test)
    expect(tb).toHaveCaughtErrorMatching('Something went wrong')
    expect(tb).toHaveCaughtErrorMatching(/went wrong/i)

    // Direct access to the error and context
    expect(tb.getLastError()).toBeInstanceOf(Error)
    expect(tb.getLastContext()?.fingerprint).toBeTruthy()
    expect(tb.getLastContext()?.sessionId).toMatch(/^rr_/)
  })

  test('catches nothing when children render fine', () => {
    const tb = createTestBoundary()

    render(
      <tb.Boundary>
        <div>All good</div>
      </tb.Boundary>
    )

    expect(screen.getByText('All good')).toBeInTheDocument()
    expect(tb).not.toHaveCaughtError()
    expect(tb.getLastError()).toBeNull()
  })
})
```

## Available matchers

### `toHaveCaughtError()`

Passes when the boundary has caught at least one error in its current state:

```ts
expect(tb).toHaveCaughtError()        // there must be a caught error
expect(tb).not.toHaveCaughtError()    // there must be none
```

### `toHaveCaughtErrorMatching(pattern)`

Passes when the caught error's message matches the pattern:

```ts
expect(tb).toHaveCaughtErrorMatching('network')          // substring
expect(tb).toHaveCaughtErrorMatching(/5\d\d/)            // RegExp
expect(tb).not.toHaveCaughtErrorMatching('auth')         // negation
```

## Passing options to the boundary

`createTestBoundary` accepts any `Partial<ErrorBoundaryProps>`. Use it to test recovery, callbacks, or any other prop:

```tsx
test('calls onError with the correct context', () => {
  const onError = vi.fn()

  // The test boundary inherits all props you pass
  const tb = createTestBoundary({ onError })

  render(
    <tb.Boundary>
      <Bomb />
    </tb.Boundary>
  )

  expect(onError).toHaveBeenCalledTimes(1)

  const [error, , ctx] = onError.mock.calls[0]
  expect(error).toBeInstanceOf(Error)
  expect(typeof ctx.fingerprint).toBe('string')
  expect(ctx.errorCount).toBe(1)
})
```

## Testing reset

```tsx
import { render, screen } from '@testing-library/react'
import { useState } from 'react'

function MaybeThrow({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) throw new Error('boom')
  return <div>recovered</div>
}

test('recovers after reset', () => {
  const tb = createTestBoundary()

  // First render: throws
  const { rerender } = render(
    <tb.Boundary>
      <MaybeThrow shouldThrow />
    </tb.Boundary>
  )

  expect(tb).toHaveCaughtError()

  // Reset the boundary
  tb.reset()

  // Second render: does not throw — children appear again
  rerender(
    <tb.Boundary>
      <MaybeThrow shouldThrow={false} />
    </tb.Boundary>
  )

  expect(screen.getByText('recovered')).toBeInTheDocument()
  expect(tb).not.toHaveCaughtError()
  expect(tb.getLastError()).toBeNull()
})
```

## Testing with recovery

Retries are scheduled automatically with `setTimeout`, so use fake timers and advance them. Don't call `tb.reset()` to simulate retries: it calls `resetError`, which is a manual reset (reason `'imperative'`) and sets `retryCount` back to `0`.

```tsx
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

test('calls onMaxRetriesReached once after retries are exhausted', () => {
  const onMaxRetriesReached = vi.fn()

  const tb = createTestBoundary({
    recovery: {
      maxRetries: 2,
      retryDelay: 100,
      onMaxRetriesReached,
    },
  })

  render(
    <tb.Boundary>
      <Bomb />
    </tb.Boundary>
  )

  expect(tb).toHaveCaughtError()

  // Each automatic retry runs after retryDelay; advance one at a time
  act(() => { vi.advanceTimersByTime(100) }) // retry 1 → throws again
  act(() => { vi.advanceTimersByTime(100) }) // retry 2 → throws again, maxRetries reached

  expect(onMaxRetriesReached).toHaveBeenCalledTimes(1)
  expect(tb).toHaveCaughtError() // the fallback stays visible
})
```

<!--
```tsx
import { vi } from 'vitest'

test('llama onMaxRetriesReached tras agotar reintentos', () => {
  const onMaxRetriesReached = vi.fn()

  const tb = createTestBoundary({
    recovery: {
      maxRetries          : 2,
      retryDelay          : 0,   // 0 ms so the test doesn't wait
      onMaxRetriesReached,
    },
  })

  render(
    <tb.Boundary>
      <Bomb />
    </tb.Boundary>
  )

  expect(tb).toHaveCaughtError()

  // Simulate the two retries
  tb.reset() // attempt 1
  tb.reset() // attempt 2

  expect(onMaxRetriesReached).toHaveBeenCalledTimes(1)
})
```
-->

## TypeScript — typing the matchers

The custom matchers aren't in vitest's `@types` by default. Add the type declaration to your project:

```ts
// vitest.d.ts (or any .d.ts file included in tsconfig)
import type { createTestBoundary } from 'react-rescuer/testing'

type TestBoundaryResult = ReturnType<typeof createTestBoundary>

interface CustomMatchers<R = unknown> {
  toHaveCaughtError(): R
  toHaveCaughtErrorMatching(pattern: RegExp | string): R
}

declare module 'vitest' {
  interface Assertion<T = TestBoundaryResult> extends CustomMatchers<T> {}
  interface AsymmetricMatchersContaining extends CustomMatchers {}
}
```
