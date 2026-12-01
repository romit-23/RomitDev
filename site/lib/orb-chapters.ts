import { hexToRGB } from "@/lib/color";
import { SHAPE } from "@/lib/orb-shapes";

/**
 * The chapters of the page, as the scene behind it sees them (see components/orb-scene.tsx). Each names
 * a section, the form the particles take there (lib/orb-shapes.ts), its colours, and where the form sits
 * while that section is on screen. The scene moves from one to the next as you scroll. Together the
 * colours are one day of light: sunrise, gold, spring green, clear sky, deep blue, rose dusk, sunset.
 */

export type RGB = [number, number, number];
/** CSS pixels, y down; `a` is how strong the particles are (less where text runs over them). */
export type Pose = { x: number; y: number; r: number; a: number };
export type Palette = { bg0: RGB; bg1: RGB; bg2: RGB; core: RGB; edge: RGB; rim: RGB; fleck: RGB; spark: RGB };
export type Chapter = { selector: string; shape: number; light: Palette; dark: Palette; pose: (w: number, h: number) => Pose };

type Hexes = { bg: [string, string, string]; core: string; edge: string; fleck: string; signal?: string };

const rgb = (hex: string) => [...hexToRGB(hex)] as RGB;
const mix = (a: RGB, b: RGB, t: number) => a.map((v, i) => v + (b[i] - v) * t) as RGB;
const NIGHT = rgb("#0b0b0a"), WHITE = rgb("#fffaf0");

function chapter(selector: string, shape: number, c: Hexes, pose: Chapter["pose"]): Chapter {
  const core = rgb(c.core), edge = rgb(c.edge), fleck = rgb(c.fleck), signal = c.signal ? rgb(c.signal) : WHITE;
  return {
    selector, shape, pose,
    light: { bg0: rgb(c.bg[0]), bg1: rgb(c.bg[1]), bg2: rgb(c.bg[2]), core, edge, rim: WHITE, fleck, spark: signal },
    // Dark theme: the same hues at night, with the structure itself giving the light.
    dark: {
      bg0: NIGHT, bg1: mix(NIGHT, edge, 0.08), bg2: mix(NIGHT, edge, 0.22),
      core: mix(NIGHT, edge, 0.34), edge: mix(NIGHT, edge, 0.44), rim: mix(edge, core, 0.35), fleck: mix(edge, core, 0.45), spark: c.signal ? mix(signal, WHITE, 0.25) : mix(core, WHITE, 0.6),
    },
  };
}

const tall = (w: number, h: number) => w < h * 0.85;
const SIGNAL = "#ff4d12";
/** A form beside the copy: `x` is where its centre sits on a wide screen; on a tall one it sits above the copy. */
const beside = (x: number, size = 0.3, a = 1, y = 0.5): Chapter["pose"] => (w, h) =>
  tall(w, h) ? { x: w * 0.5, y: h * 0.28, r: w * 0.36, a: a * 0.9 } : { x: w * x, y: h * y, r: Math.min(w * size, h * 0.46), a };
/** A form behind a heading: to one side, and quieter on a tall screen. */
const behind = (x: number, y: number, size: number, a: number): Chapter["pose"] => (w, h) =>
  tall(w, h) ? { x: w * 0.6, y: h * 0.17, r: w * 0.36, a: a * 0.5 } : { x: w * x, y: h * y, r: Math.min(w * size, h * 0.6), a };

export const chapters: Chapter[] = [
  // Hero: attention arcs rising from a line of tokens, like a sun coming up under the name.
  chapter("#home", SHAPE.attention, { bg: ["#f1efe9", "#fbdcc6", "#f9a67c"], core: "#ffc79b", edge: "#ff6a3c", fleck: "#d8380a" },
    (w, h) => tall(w, h) ? { x: w / 2, y: h * 0.84, r: w * 0.265, a: 1 }
      // The tallest arc stops short of the buttons above it (about 23% of the screen plus 200px down).
      : { x: w / 2, y: h - 124, r: Math.max(90, Math.min(w * 0.263, (h - 124 - (h * 0.23 + 200)) / 0.86)), a: 1 }),
  chapter("#about", SHAPE.network, { bg: ["#f3efe2", "#f5e0b0", "#f0bd78"], core: "#ffe0a3", edge: "#f79a3c", fleck: "#b4560a" }, behind(0.23, 0.5, 0.21, 1)),
  // The Work heading stands over the agents; they then move aside for the first project.
  chapter("#work", SHAPE.agents, { bg: ["#f3f0e3", "#ebe6b8", "#d8d285"], core: "#f6f0b0", edge: "#b9ac3e", fleck: "#6d640f", signal: SIGNAL },
    (w, h) => tall(w, h) ? { x: w / 2, y: h * 0.62, r: w * 0.36, a: 1 } : { x: w / 2, y: h * 0.66, r: Math.min(w * 0.3, h * 0.42), a: 1 }),
  chapter("#project-jobapply", SHAPE.agents, { bg: ["#f2f1e4", "#e2e6bd", "#c6d492"], core: "#eef2b4", edge: "#9cb44a", fleck: "#5c6d16", signal: SIGNAL }, beside(0.73, 0.23)),
  chapter("#project-research-reader", SHAPE.retrieval, { bg: ["#eff1e6", "#d3e5c6", "#a9d09c"], core: "#d8f0b8", edge: "#66b266", fleck: "#2c6b34", signal: SIGNAL }, beside(0.3, 0.21)),
  chapter("#project-fraud", SHAPE.transactions, { bg: ["#edf1ea", "#c6e4d6", "#93ceb8"], core: "#c4f0dc", edge: "#45b094", fleck: "#0c6654", signal: SIGNAL }, beside(0.755, 0.2)),
  chapter("#project-guardnet", SHAPE.convolution, { bg: ["#ecf1f0", "#c3e2e2", "#8fc8d2"], core: "#bdeeee", edge: "#3fa6bb", fleck: "#0a5c70", signal: SIGNAL }, beside(0.29, 0.22)),
  chapter("#publication", SHAPE.convolution, { bg: ["#ecf0f1", "#c4dfe9", "#92c2de"], core: "#b8e4f6", edge: "#4796d2", fleck: "#0f5488", signal: SIGNAL }, behind(0.8, 0.5, 0.23, 0.75)),
  chapter("#experience", SHAPE.landscape, { bg: ["#eceff1", "#c6daee", "#95b9e6"], core: "#c0dcff", edge: "#7c9ff2", fleck: "#2c4cb4", signal: SIGNAL }, behind(0.58, 0.3, 0.34, 0.7)),
  chapter("#toolkit", SHAPE.embeddings, { bg: ["#f5ecec", "#f6cdd0", "#eca3aa"], core: "#ffd2d0", edge: "#ec6b7c", fleck: "#ad2240" }, behind(0.78, 0.34, 0.24, 0.9)),
  // Contact: two hubs and the links between them.
  chapter("#contact", SHAPE.bridge, { bg: ["#f7e9df", "#ffc7a5", "#ff8f5f"], core: "#ffdcb8", edge: "#ff6630", fleck: "#c43000" },
    (w, h) => tall(w, h) ? { x: w / 2, y: h * 0.73, r: w * 0.34, a: 0.9 } : { x: w / 2, y: h * 0.56, r: Math.min(w * 0.36, h * 0.62), a: 1 }),
];

/** The opening zoom: progress, and the logo's dot as it grows. Written by HeroExpand, read by the scene on every frame. */
export const opening = { p: 0, x: 0, y: 0, r: 0 };
