import type { Breadcrumb, BreadcrumbTrailOptions, BreadcrumbType } from "../core/types";

type BreadcrumbInput = Omit<Breadcrumb, "timestamp"> & { timestamp?: number };

type HistoryMethod = History["pushState"];

function now() {
  return Date.now();
}

function pushWithLimit<T>(arr: T[], item: T, limit: number) {
  arr.push(item);
  while (arr.length > limit) arr.shift();
}

// Only tag, id and classes: never reads value, text content or other attributes,
// so typed user input can't leak into click breadcrumbs.
function elementDescriptor(el: Element) {
  const tag = el.tagName.toLowerCase();
  const id  = el.id ? `#${el.id}` : "";
  const cls = el.classList.length ? `.${Array.from(el.classList).slice(0, 3).join(".")}` : "";

  return `${tag}${id}${cls}`;
}

function isBreadcrumbType(value: unknown): value is BreadcrumbType {
  return value === "click" || value === "navigation" || value === "custom";
}

// Pathname only by default: query and hash often carry tokens.
const formatLocation = (options: BreadcrumbTrailOptions): string => {
  const { pathname, search, hash } = window.location;
  return `${pathname}${options.includeSearch ? search : ""}${options.includeHash ? hash : ""}`;
};

export class BreadcrumbTrail {
  private items: Breadcrumb[] = [];
  private started             = false;
  private max                 = 20;
  private options: BreadcrumbTrailOptions;

  constructor(options: BreadcrumbTrailOptions = {}) {
    this.options = { ...options };
  }

  configure = (options: BreadcrumbTrailOptions): void => {
    this.options = { ...this.options, ...options };
  };

  isStarted = (): boolean => this.started;

  private onClick = (e: MouseEvent) => {
    const target = e.target;
    
	if (!(target instanceof Element)) return;

    this.add({
      type   : "click",
      message: elementDescriptor(target),
      data   : {
        x: typeof e.clientX === "number" ? e.clientX : undefined,
        y: typeof e.clientY === "number" ? e.clientY : undefined,
      },
    });
  };

  // private onPopState = () => {
  //   this.add({
  //     type   : "navigation",
  //     message: `${location.pathname}${location.search}${location.hash}`,
  //   });
  // };

  private recordNavigation = (): void => {
    this.add({ type: "navigation", message: formatLocation(this.options) });
  };

  private onPopState = (): void => {
    this.recordNavigation();
  };

  // Resetting one boundary must not wipe the app-wide trail (it is already capped at `max`).
  // private onReset = () => {
  //   this.clear();
  // };

  private originalPushState   : HistoryMethod | null = null;
  private originalReplaceState: HistoryMethod | null = null;
  // Our wrappers, so stop() only restores history methods nobody re-patched after us.
  private patchedPushState    : HistoryMethod | null = null;
  private patchedReplaceState : HistoryMethod | null = null;

  /*
  start() {
    if (this.started) return;
    this.started = true;
    if (typeof window === "undefined") return;

    window.addEventListener("click", this.onClick, true);
    window.addEventListener("popstate", this.onPopState);
    window.addEventListener("react-rescuer:reset", this.onReset as EventListener);

    this.originalPushState    = history.pushState.bind(history);
    this.originalReplaceState = history.replaceState.bind(history);

    const trail = this;

    history.pushState = ((...args: Parameters<History["pushState"]>) => {
      trail.originalPushState?.(...args);
      trail.add({
        type   : "navigation",
        message: `${location.pathname}${location.search}${location.hash}`,
      });
    }) as History["pushState"];

    history.replaceState = ((...args: Parameters<History["replaceState"]>) => {
      trail.originalReplaceState?.(...args);
      trail.add({
        type   : "navigation",
        message: `${location.pathname}${location.search}${location.hash}`,
      });
    }) as History["replaceState"];
  }
  */

  private wrapHistoryMethod = (
    original : HistoryMethod,
    isActive : (self: HistoryMethod) => boolean,
  ): HistoryMethod => {
    const wrapper: HistoryMethod = (...args: Parameters<HistoryMethod>): void => {
      original.apply(history, args);
      // A stale wrapper may still sit in a third-party chain after stop(): stay a passthrough.
      if (isActive(wrapper)) this.recordNavigation();
    };

    return wrapper;
  };

  start = (): void => {
    if (this.started) return;
    if (typeof window === "undefined" || typeof history === "undefined") return;
    this.started = true;

    window.addEventListener("click", this.onClick, true);
    window.addEventListener("popstate", this.onPopState);

    this.originalPushState    = history.pushState;
    this.originalReplaceState = history.replaceState;

    this.patchedPushState = this.wrapHistoryMethod(
      this.originalPushState,
      (self) => this.started && this.patchedPushState === self,
    );
    this.patchedReplaceState = this.wrapHistoryMethod(
      this.originalReplaceState,
      (self) => this.started && this.patchedReplaceState === self,
    );

    history.pushState    = this.patchedPushState;
    history.replaceState = this.patchedReplaceState;
  };

  /*
  stop() {
    if (!this.started) return;
    this.started = false;
    if (typeof window === "undefined") return;

    window.removeEventListener("click", this.onClick, true);
    window.removeEventListener("popstate", this.onPopState);
    window.removeEventListener("react-rescuer:reset", this.onReset as EventListener);

    if (this.originalPushState) history.pushState = this.originalPushState;
    if (this.originalReplaceState) history.replaceState = this.originalReplaceState;

    this.originalPushState = null;
    this.originalReplaceState = null;
  }
  */

  stop = (): void => {
    if (!this.started) return;
    this.started = false;
    if (typeof window === "undefined") return;

    window.removeEventListener("click", this.onClick, true);
    window.removeEventListener("popstate", this.onPopState);

    // Restore only if the method is still ours; otherwise keep the third-party patch.
    if (this.originalPushState && history.pushState === this.patchedPushState) {
      history.pushState = this.originalPushState;
    }
    if (this.originalReplaceState && history.replaceState === this.patchedReplaceState) {
      history.replaceState = this.originalReplaceState;
    }

    this.originalPushState    = null;
    this.originalReplaceState = null;
    this.patchedPushState     = null;
    this.patchedReplaceState  = null;
  };

  /*
  add(input: BreadcrumbInput) {
    const breadcrumb: Breadcrumb = {
      type     : isBreadcrumbType(input.type) ? input.type: "custom",
      timestamp: input.timestamp ?? now(),
    };

	if (input.message !== undefined) {
	  breadcrumb.message = input.message;
	}

    if (input.data !== undefined) {
	  breadcrumb.data = input.data;
	}

    pushWithLimit(this.items, breadcrumb, this.max);
  }
  */

  add = (input: BreadcrumbInput): void => {
    const breadcrumb: Breadcrumb = {
      type     : isBreadcrumbType(input.type) ? input.type : "custom",
      timestamp: input.timestamp ?? now(),
    };

    if (input.message !== undefined) breadcrumb.message = input.message;
    if (input.data !== undefined) breadcrumb.data = input.data;

    const { beforeBreadcrumb } = this.options;
    let result: Breadcrumb | null = breadcrumb;

    if (beforeBreadcrumb) {
      try {
        result = beforeBreadcrumb(breadcrumb);
      } catch {
        // A failing hook must not let an unfiltered breadcrumb through.
        result = null;
      }
    }

    if (!result) return;

    pushWithLimit(this.items, result, this.max);
  };

  get() {
    return [...this.items];
  }

  clear() {
    this.items = [];
  }
}

// let singleton: BreadcrumbTrail | null = null;

// export function getBreadcrumbTrail() {
//   if (!singleton) {
//     singleton = new BreadcrumbTrail();
//     singleton.start();
//   }
//   return singleton;
// }

// Shared on globalThis: each entry point bundles its own copy of this module,
// and the core entry must start the same trail that `react-rescuer/observability` reads.
const GLOBAL_KEY = "__react_rescuer_breadcrumb_trail__";

type TrailStore = { trail: BreadcrumbTrail };

const getTrailStore = (): TrailStore | null => {
  const store = (globalThis as unknown as Record<string, unknown>)[GLOBAL_KEY];
  return store && typeof store === "object" ? (store as TrailStore) : null;
};

export const getBreadcrumbTrail = (): BreadcrumbTrail => {
  const existing = getTrailStore();
  if (existing) return existing.trail;

  const trail = new BreadcrumbTrail();
  (globalThis as unknown as Record<string, unknown>)[GLOBAL_KEY] = { trail } satisfies TrailStore;
  trail.start();

  return trail;
};

/**
 * Starts automatic capture on the shared trail (idempotent, no-op without `window`).
 * Called by ErrorBoundary on mount when a `contextBuilder` is present.
 */
export const startBreadcrumbTracking = (options?: BreadcrumbTrailOptions): void => {
  if (typeof window === "undefined") return;

  const trail = getBreadcrumbTrail();
  if (options) trail.configure(options);
  trail.start();
};

/** Sets capture options on the shared trail (query/hash inclusion, beforeBreadcrumb). */
export const configureBreadcrumbs = (options: BreadcrumbTrailOptions): void => {
  getBreadcrumbTrail().configure(options);
};

// export function addBreadcrumb(input: BreadcrumbInput) {
//   getBreadcrumbTrail().add(input);
// }

export const addBreadcrumb = (input: BreadcrumbInput): void => {
  getBreadcrumbTrail().add(input);
};
