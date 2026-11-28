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
