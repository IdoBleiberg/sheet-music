import { h } from "./dom";

const THEMES = ["light", "sepia", "dark"] as const;
type Theme = (typeof THEMES)[number];
const LABELS: Record<Theme, string> = { light: "☀︎", sepia: "◐", dark: "☾" };
const KEY = "theme";

function current(): Theme {
  const saved = localStorage.getItem(KEY) as Theme | null;
  return saved && THEMES.includes(saved) ? saved : "light";
}

export function applyTheme(theme = current()): void {
  document.documentElement.dataset.theme = theme;
  const colors: Record<Theme, string> = { light: "#ffffff", sepia: "#f4ecd8", dark: "#15171a" };
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", colors[theme]);
}

/** A button that cycles light → sepia → dark. */
export function themeButton(): HTMLButtonElement {
  const button = h("button", { className: "icon", title: "Theme" });
  const show = () => (button.textContent = LABELS[current()]);
  button.addEventListener("click", () => {
    const next = THEMES[(THEMES.indexOf(current()) + 1) % THEMES.length];
    localStorage.setItem(KEY, next);
    applyTheme(next);
    document.querySelectorAll<HTMLButtonElement>("button.theme-sync").forEach((b) => (b.textContent = LABELS[next]));
  });
  button.classList.add("theme-sync");
  show();
  return button;
}
