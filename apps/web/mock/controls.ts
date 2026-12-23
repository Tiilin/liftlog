import { getThemeChoice, resolveTheme, setThemeChoice } from "../src/theme";

/**
 * The mock's own controls: a small tab on the edge of the screen that opens a panel. In a shadow
 * root and in its own colours, so nobody takes it for part of the app.
 */

const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font: 600 13px/1.4 system-ui, sans-serif; }
  .tab { position: fixed; z-index: 2147483647; right: 0; top: 42%; padding: 12px 5px; border: 0; border-radius: 8px 0 0 8px; background: #7c3aed; color: #fff; writing-mode: vertical-rl; opacity: .8; }
  .tab.warn { background: #b91c1c; opacity: 1; }
  .panel { position: fixed; z-index: 2147483647; right: 12px; top: 30%; width: min(280px, calc(100vw - 24px)); padding: 14px; border-radius: 14px; background: #fff; color: #1f1235; box-shadow: 0 8px 40px #0008; }
  .panel p { margin: 0 0 10px; font-weight: 400; overflow-wrap: anywhere; }
  .panel p.missing { color: #b91c1c; }
  .panel button { display: block; width: 100%; min-height: 44px; margin-top: 8px; border: 0; border-radius: 10px; background: #ede9fe; color: #4c1d95; }
  [hidden] { display: none !important; }
`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]>) => Object.assign(document.createElement(tag), props);

export function mountControls({ onReset }: { onReset: () => Promise<void> }) {
  const host = el("div", {});
  const root = host.attachShadow({ mode: "open" });
  const tab = el("button", { className: "tab", textContent: "Mock" });
  const panel = el("div", { className: "panel", hidden: true });
  const missing = el("p", { className: "missing", hidden: true });
  const show = (open: boolean) => {
    panel.hidden = !open;
    tab.hidden = open;
  };
  tab.onclick = () => show(true);

  const theme = el("button", { textContent: "Switch light / dark" });
  theme.onclick = () => setThemeChoice(resolveTheme(getThemeChoice(), matchMedia("(prefers-color-scheme: light)").matches) === "light" ? "dark" : "light");
  const reset = el("button", { textContent: "Reset demo data" });
  reset.onclick = () => void onReset().then(() => show(false));
  const close = el("button", { textContent: "Close" });
  close.onclick = () => show(false);

  panel.append(
    el("p", { textContent: `Mock with made-up data. ${__MOCK_LABEL__}` }),
    missing,
    theme,
    reset,
    close,
  );
  root.append(el("style", { textContent: CSS }), tab, panel);
  document.body.append(host);

  const calls = new Set<string>();
  return {
    /** The app asked for something the fake API doesn't know. */
    unanswered(call: string) {
      calls.add(call);
      tab.classList.add("warn");
      missing.hidden = false;
      missing.textContent = `Not in the mock yet: ${[...calls].join(", ")}`;
    },
  };
}
