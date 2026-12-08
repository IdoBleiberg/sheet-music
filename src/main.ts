import "./styles.css";
import { registerSW } from "virtual:pwa-register";
import { requestPersistentStorage } from "./library/store";
import { libraryView } from "./views/libraryView";
import { scoreView } from "./views/scoreView";
import { applyTheme } from "./views/theme";

interface View {
  root: HTMLElement;
  dispose(): void;
}

const app = document.getElementById("app")!;
let current: View | undefined;

/** #/ = library, #/score/<id> = one score. Hash routes work offline and from the Home Screen. */
function route() {
  current?.dispose();
  const match = location.hash.match(/^#\/score\/(.+)$/);
  current = match
    ? scoreView(decodeURIComponent(match[1]), () => (location.hash = "#/"))
    : libraryView((id) => (location.hash = `#/score/${encodeURIComponent(id)}`));
  if (!match) document.title = "Sheet Music";
  app.replaceChildren(current.root);
}

applyTheme();
window.addEventListener("hashchange", route);
route();
void requestPersistentStorage();
registerSW({ immediate: true });
