import type { Breadcrumb } from "../../core/types";
import { BreadcrumbTrail, addBreadcrumb, configureBreadcrumbs, getBreadcrumbTrail } from "../breadcrumbs";

const GLOBAL_KEY = "__react_rescuer_breadcrumb_trail__";
const SECRET_URL = "/account?token=abc#access_token=xyz";

const originalPushState    = history.pushState;
const originalReplaceState = history.replaceState;

let trail: BreadcrumbTrail | null = null;

const startTrail = (...args: ConstructorParameters<typeof BreadcrumbTrail>): BreadcrumbTrail => {
  trail = new BreadcrumbTrail(...args);
  trail.start();
  return trail;
};

const messages = (t: BreadcrumbTrail): (string | undefined)[] => t.get().map((b) => b.message);

afterEach(() => {
  trail?.stop();
  trail = null;
  getBreadcrumbTrail().stop();
  delete (globalThis as unknown as Record<string, unknown>)[GLOBAL_KEY];
  history.pushState    = originalPushState;
  history.replaceState = originalReplaceState;
  originalReplaceState.call(history, null, "", "/");
});

describe("navigation URLs", () => {
  test("store only the pathname by default", () => {
    const t = startTrail();

    history.pushState(null, "", SECRET_URL);
    history.replaceState(null, "", SECRET_URL);
    window.dispatchEvent(new PopStateEvent("popstate"));

    expect(messages(t)).toEqual(["/account", "/account", "/account"]);
  });

  test("include query and hash only when enabled", () => {
    const t = startTrail({ includeSearch: true, includeHash: true });

    history.pushState(null, "", SECRET_URL);
    expect(messages(t)).toEqual([SECRET_URL]);
  });

  test("includeSearch and includeHash are independent", () => {
    const t = startTrail({ includeSearch: true });

    history.pushState(null, "", SECRET_URL);
    t.configure({ includeSearch: false, includeHash: true });
    history.pushState(null, "", SECRET_URL);

    expect(messages(t)).toEqual(["/account?token=abc", "/account#access_token=xyz"]);
  });
});

describe("beforeBreadcrumb", () => {
  const beforeBreadcrumb = (crumb: Breadcrumb): Breadcrumb | null => {
    if (crumb.message === "drop me") return null;
    return { ...crumb, message: `[redacted] ${crumb.message ?? ""}` };
  };

  test("modifies and drops manual breadcrumbs", () => {
    const t = startTrail({ beforeBreadcrumb });

    t.add({ type: "custom", message: "keep" });
    t.add({ type: "custom", message: "drop me" });

    expect(messages(t)).toEqual(["[redacted] keep"]);
  });

  test("applies to automatic breadcrumbs", () => {
    const t = startTrail({
      beforeBreadcrumb: (crumb) => (crumb.type === "click" ? null : beforeBreadcrumb(crumb)),
    });

    document.body.click();
    history.pushState(null, "", "/next");

    expect(t.get()).toHaveLength(1);
    expect(t.get()[0]).toMatchObject({ type: "navigation", message: "[redacted] /next" });
  });

  test("applies to addBreadcrumb on the shared trail", () => {
    configureBreadcrumbs({ beforeBreadcrumb });

    addBreadcrumb({ type: "custom", message: "keep" });
    addBreadcrumb({ type: "custom", message: "drop me" });

    expect(messages(getBreadcrumbTrail())).toEqual(["[redacted] keep"]);
  });

  test("drops the breadcrumb when the hook throws", () => {
    const t = startTrail({
      beforeBreadcrumb: () => {
        throw new Error("hook failed");
      },
    });

    t.add({ type: "custom", message: "secret" });
    expect(t.get()).toHaveLength(0);
  });
});

test("click breadcrumbs never include input values", () => {
  const t = startTrail();

  const input = document.createElement("input");
  input.id        = "password";
  input.className = "field";
  input.value     = "hunter2";
  document.body.appendChild(input);

  input.click();
  input.remove();

  expect(messages(t)).toEqual(["input#password.field"]);
  expect(JSON.stringify(t.get())).not.toContain("hunter2");
});

describe("stop()", () => {
  test("restores the original history methods when they are still ours", () => {
    const t = startTrail();
    expect(history.pushState).not.toBe(originalPushState);

    t.stop();

    expect(history.pushState).toBe(originalPushState);
    expect(history.replaceState).toBe(originalReplaceState);
  });

  test("does not overwrite a third-party patch applied after start()", () => {
    const t = startTrail();

    const ours = history.pushState;
    const thirdParty = vi.fn((...args: Parameters<History["pushState"]>) => ours.apply(history, args));
    history.pushState = thirdParty;

    t.stop();
    expect(history.pushState).toBe(thirdParty);

    // Our stale wrapper stays in their chain as a passthrough.
    history.pushState(null, "", "/after-stop");
    expect(thirdParty).toHaveBeenCalledTimes(1);
    expect(location.pathname).toBe("/after-stop");
    expect(t.get()).toHaveLength(0);
  });
});
