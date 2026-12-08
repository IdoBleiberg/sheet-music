type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], "style">> & {
  style?: string;
};

/** Tiny element builder: h("button", { className: "x", onclick }, "Label"). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props<K> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { style, ...rest } = props;
  Object.assign(el, rest);
  if (style) el.setAttribute("style", style);
  el.append(...children);
  return el;
}

let toastTimer: number | undefined;

export function toast(message: string): void {
  let el = document.querySelector<HTMLDivElement>(".toast");
  if (!el) {
    el = h("div", { className: "toast", role: "status" });
    document.body.append(el);
  }
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove("show"), 3500);
}

export interface SheetAction {
  label: string;
  destructive?: boolean;
  run: () => void | Promise<void>;
}

/** An iOS-style action sheet. Resolves after the chosen action ran, or on cancel. */
export function actionSheet(title: string, actions: SheetAction[]): Promise<void> {
  return new Promise((resolve) => {
    const dialog = h("dialog", { className: "sheet" });
    const close = () => {
      dialog.close();
      dialog.remove();
      resolve();
    };
    dialog.append(
      h("div", { className: "sheet-title" }, title),
      ...actions.map((a) =>
        h(
          "button",
          {
            className: a.destructive ? "sheet-action destructive" : "sheet-action",
            onclick: async () => {
              dialog.close();
              dialog.remove();
              await a.run();
              resolve();
            },
          },
          a.label,
        ),
      ),
      h("button", { className: "sheet-action cancel", onclick: close }, "Cancel"),
    );
    dialog.addEventListener("cancel", close);
    dialog.addEventListener("click", (e) => e.target === dialog && close());
    document.body.append(dialog);
    dialog.showModal();
  });
}
