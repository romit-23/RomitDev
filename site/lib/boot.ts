import { useSyncExternalStore } from "react";

/**
 * Loading, shown on the landing itself (the markup and its styles are in index.html, so they paint
 * before this code arrives). Each part of the page reports in as it becomes ready; the ring round the
 * logo's dot fills with what has really arrived, and when everything has, or after 4 seconds whatever
 * happens, the landing takes over: the dot ignites, tokens stream in, and scrolling is released.
 */
const WEIGHT = { code: 0.4, fonts: 0.2, scene: 0.4 };
type Step = keyof typeof WEIGHT;
const LONGEST = 4000;

const root = document.documentElement;
const done = new Set<Step>();
const listeners = new Set<() => void>();
let ready = root.dataset.boot === "off" || !root.dataset.boot;

function finish() {
  if (ready) return;
  ready = true;
  // Let the full ring be seen for a moment; a visitor who has been here before goes straight in.
  setTimeout(() => {
    root.dataset.boot = "done";
    try { localStorage.setItem("seen", "1"); } catch { /* private mode: the loader simply shows again next time */ }
    window.dispatchEvent(new Event("bootdone"));
    listeners.forEach(l => l());
    setTimeout(() => document.getElementById("boot")?.remove(), 700);
  }, root.dataset.boot === "loading" ? 180 : 0);
}

export function bootStep(step: Step) {
  done.add(step);
  let total = 0;
  for (const s of done) total += WEIGHT[s];
  document.getElementById("boot")?.style.setProperty("--boot", total.toFixed(2));
  if (done.size === Object.keys(WEIGHT).length) finish();
}

/** The first render is on the page: a returning visitor needs nothing more. */
export function bootMounted() {
  bootStep("code");
  if (root.dataset.boot === "quick") finish();
  document.fonts?.ready.then(() => bootStep("fonts")) ?? bootStep("fonts");
  if (!ready) setTimeout(finish, Math.max(0, LONGEST - performance.now()));
}

/** The landing has taken over from the loader. */
export const isBooted = () => root.dataset.boot === "done" || root.dataset.boot === "off" || !root.dataset.boot;
export const useBooted = () => useSyncExternalStore(l => { listeners.add(l); return () => listeners.delete(l); }, isBooted);
