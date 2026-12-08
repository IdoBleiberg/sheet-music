import "./styles.css";
import { registerSW } from "virtual:pwa-register";
import { requestPersistentStorage } from "./library/store";
import { libraryView } from "./views/libraryView";
import { applyTheme } from "./views/theme";

interface View {
  root: HTMLElement;
  dispose(): void;
}

const app = document.getElementById("app")!;
let current: View | undefined;
let routeId = 0;

/** #/ = library, #/score/<id> = one score. Hash routes work offline and from the Home Screen. */
async function route() {
  const id = ++routeId;
  try {
    current?.dispose();
  } catch (err) {
    console.error(err); // a failed cleanup must never stop you from leaving a screen
  }
  current = undefined;
  const match = location.hash.match(/^#\/score\/(.+)$/);
  let next: View;
  if (match) {
    // the score screen (notation + audio) is loaded on first use, so the library opens fast
    const { scoreView } = await import("./views/scoreView");
    if (id !== routeId) return;
    next = scoreView(decodeURIComponent(match[1]), () => (location.hash = "#/"));
  } else {
    next = libraryView((scoreId) => (location.hash = `#/score/${encodeURIComponent(scoreId)}`));
    document.title = "Sheet Music";
  }
  current = next;
  app.replaceChildren(next.root);
}

/** Without this, a failure leaves a blank screen on the iPad, where there is no console to look at. */
function showError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  let banner = document.getElementById("error-banner");
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "error-banner";
    banner.className = "error-banner";
    banner.addEventListener("click", () => banner!.remove());
    document.body.append(banner);
  }
  banner.textContent = `Something went wrong: ${message} (tap to hide)`;
}
window.addEventListener("error", (e) => showError(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => showError(e.reason));

applyTheme();
window.addEventListener("hashchange", () => void route().catch(showError));
void route().catch(showError);
void requestPersistentStorage();
registerSW({ immediate: true });
