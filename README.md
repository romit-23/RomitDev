# Romit Addagatla — AI Engineering Portfolio

Personal portfolio of **Romit Addagatla**, Python AI Engineer in Mumbai, who builds multi-agent workflows, RAG pipelines, and REST APIs.

Live site: https://romit-23.github.io/MyPortfolio/

Source lives in [romit-23/RomitDev](https://github.com/romit-23/RomitDev). GitHub Pages project URLs follow the repository name, so the built files are published from `romit-23/MyPortfolio` to keep that address. Run `npm run build` to regenerate `assets/`, `index.html` and `.nojekyll` at the repository root, then commit and push both repositories.

![Hero: the name over arcs of self-attention drawn in particles](docs/screenshots/hero.webp)

## The design

The page is one continuous world: a full-screen WebGL scene of about 102,000 particles (32,000 on touch screens) that **re-forms into the systems an AI engineer builds** as you scroll. The colours move through one day of light, from sunrise to sunset, in **light and dark themes**.

| Section | What the particles form |
| --- | --- |
| **Landing** | Tokens streaming into the dot of the R·A logo. This screen is also the loader (see below). |
| **Hero** | Self-attention: tokens on a line, with arcs between the ones that attend to each other. |
| **About** | A neural network running a forward pass. |
| **JobApply** | An orchestrator, its agents, and each agent's tools. |
| **Research Reader** | Pages whose highlighted lines feed an AI core. |
| **Financial Fraud Detection** | A lattice of 7,200 cells with nine flagged (0.13%, the project's fraud rate). |
| **GuardNet** and **Publication** | Convolution layers, with a kernel scanning each one. |
| **Experience** | A loss landscape and the path descending it. |
| **Toolkit** | Embedding clusters, with a query moving between them. |
| **Contact** | Two hubs and the links between them. |

![Landing: tokens streaming into the logo's dot](docs/screenshots/landing.webp)

### How the scene works

- **Forms:** one GLSL function says where every particle sits in every form. A particle's seed decides its part: a node, a strand of an edge, or a spark.
- **Cursor:** the pointer (or a finger) stirs a small fluid simulation. Particles are carried by its currents with their own momentum, simulated on the GPU, and return to the form in about a second. Particles near the pointer light up.
- **Sharpness:** the scene is drawn at twice the screen's resolution within a pixel budget. If frames run slow it steps down, never below the screen's own resolution, and steps back up when it can.

### Loading

The logo is drawn in `index.html` itself, so it shows at first paint, before any code or font. A ring round its dot fills as the code, the fonts and the scene's first frame really arrive. Then the dot ignites, tokens stream in, and scrolling is released (4 seconds at most after the page starts). Returning visitors, links to a section, and visitors with reduced motion skip it.

Scrolling zooms through the dot into the hero, with an opening adapted from React Bits' Scroll Expand. Scrolling is smoothed by [Lenis](https://github.com/darkroomengineering/lenis), and the scroll choreography is built with [GSAP](https://gsap.com) ScrollTrigger and SplitText on the same clock.

### Dark mode

The sun/moon button in the header switches themes, and so does "Toggle dark / light mode" in quick search. The new theme spreads out in a circle from the button. On a first visit the site follows the system setting; after that it remembers the visitor's choice. A small script in `<head>` applies the theme before the page paints.

![Dark landing](docs/screenshots/dark-landing.webp)

<p>
  <img src="docs/screenshots/dark-hero.webp" alt="Dark hero" width="49%" />
  <img src="docs/screenshots/dark-jobapply.webp" alt="Dark JobApply screen" width="49%" />
</p>

![Dark GuardNet screen](docs/screenshots/dark-guardnet.webp)

## Typography

Type follows the [better-typography](https://github.com/jakubkrehel/skills) guidelines:

| Role | Typeface |
| --- | --- |
| Headings and display text | **Bricolage Grotesque**, a variable font with optical sizing, so large headings automatically get its display cut |
| Body, interface and labels | **Geist**, a text cut built for reading sizes |
| Project diagrams and key hints | **Geist Mono** |
| Italic accents | **Instrument Serif** |

- All four are self-hosted through Fontsource, with no external font requests.
- Font sizes are set in `rem`, so a visitor's browser font-size setting still applies.
- Line heights are unitless, and letter-spacing is in `em` and tuned for each size.
- Long text is capped at 65 characters per line. Headings use `text-wrap: balance` and paragraphs use `text-wrap: pretty`.
- Dates use tabular figures.
- The landing's R and A are outlines, so they never change when fonts arrive.
- Buttons and pills trim their text box so labels sit optically centred.
- Underlines follow the font's own metrics.

### Selected work

Each project has a screen of its own, and the scene behind it is its picture. Each opens a full-height detail sheet.

![Work](docs/screenshots/work.webp)

![JobApply](docs/screenshots/jobapply.webp)

![Research Reader](docs/screenshots/research-reader.webp)

![Financial Fraud Detection System](docs/screenshots/fraud.webp)

![GuardNet](docs/screenshots/guardnet.webp)

![Project detail sheet](docs/screenshots/project-sheet.webp)

### About, publication, experience, toolkit

![About](docs/screenshots/about.webp)

![Publication](docs/screenshots/publication.webp)

![Experience](docs/screenshots/experience.webp)

![Toolkit](docs/screenshots/toolkit.webp)

### Contact and footer

![Contact](docs/screenshots/contact.webp)

![Footer](docs/screenshots/footer.webp)

### Quick search (Ctrl+K / ⌘K)

Press **Ctrl+K** (⌘K on macOS), or use the search button in the header or footer. From there you can jump to any section, open a project, copy the email, download the resume, or open GitHub, LinkedIn and the IEEE paper. ↑ and ↓ move, Enter opens, Esc closes.

![Quick search](docs/screenshots/quick-search.webp)

### Mobile

<p>
  <img src="docs/screenshots/mobile-landing.webp" alt="Mobile landing" width="200" />
  <img src="docs/screenshots/mobile-hero.webp" alt="Mobile hero" width="200" />
  <img src="docs/screenshots/mobile-project.webp" alt="Mobile project screen" width="200" />
  <img src="docs/screenshots/mobile-menu.webp" alt="Mobile menu" width="200" />
</p>

## Interaction details

- **Custom cursor:** a dot and a trailing ring. The ring grows over links and shows labels such as "Open", "PDF" and "Copy". It appears only with a mouse, after the first movement, so touch screens keep their normal behaviour.
- **Scramble text:** navigation and footer links briefly decode through random characters when hovered or focused. Screen readers always get the real word.
- **Section titles:** each line rises out of a mask as it enters (GSAP SplitText). The lines re-split automatically when the window resizes or the fonts load.
- **Magnetic buttons:** the primary buttons lean toward a mouse pointer.
- **Header:** no bar; its controls sit on their own tiles.
- **Buttons and links:** colour fills sweep in on hover, arrows nudge, and buttons press down on click.
- **Diagrams:** each project has a schematic of its pipeline with light pulses running along the wires. The diagrams show only what the resume describes and invent no scores, screenshots or metrics.

## Accessibility and motion

- A skip link is provided, and one high-contrast focus ring works in both themes.
- Dialogs return focus to the button that opened them.
- The scene is decorative and hidden from assistive technology. Focusing a hero link from the logo screen opens the hero.
- Smooth scrolling pauses while a sheet, the quick search or the mobile menu is open, and those panels scroll natively. Touch scrolling is always native.
- Elements fade in using opacity only, never `visibility`, so screen readers and in-page search can find all text before it animates.
- Every button and link outside running text is at least 44 px tall (measured at 1440, 1024, 768 and 390 px wide).
- With `prefers-reduced-motion` turned on:
  - Smooth scrolling is off, and no GSAP animation runs (everything sits inside `gsap.matchMedia()`).
  - The landing and zoom are skipped, and the scene holds still in one place; only its form and colours change.
  - The letters, marquee and diagram pulses stop.
  - The custom cursor is off.
- The footer's **Motion on/off** button pauses the looping animations: the marquee, the diagram pulses and the scene. Smooth scrolling and the scroll-linked effects keep running, because they move only when you scroll.

## Content

All text, facts, dates and links are carried over unchanged from the previous version of the site, which was built from the shared resume ([`site/resume.tex`](site/resume.tex)). Nothing new was added. The headings and short labels (for example "Scroll to enter") are design copy and add no facts.

## Run locally

Run these commands inside this folder, where `package.json` lives (Node 22.13+):

```bash
npm install
npm run dev
```

Open the local URL Vite prints, including `/MyPortfolio/` (for example http://localhost:5173/MyPortfolio/).

## Build and preview

```bash
npm run typecheck
npm run build
npm run preview
```

The build first creates `.build/`, then copies the finished static HTML, assets and resume to the repository root. The repository root on `main` is the existing GitHub Pages source. If the build fails, the previous root files are left untouched.

To publish, commit both the source changes and the generated files, then push `main`.

To roll back, revert the commit and push again.

## Verify

While `npm run preview` is running:

```bash
# macOS / Linux
PORTFOLIO_URL=http://localhost:4173/MyPortfolio npm run verify
```

```powershell
# Windows PowerShell
$env:PORTFOLIO_URL = "http://localhost:4173/MyPortfolio"; npm run verify
```

The script uses an installed Google Chrome (set `CHROME_PATH` to use another Chromium). It checks:

- The resume content is present and previously removed claims are absent.
- Every external link is one of the original links.
- Each project fills a screen of its own.
- Each project sheet has the right links, closes on Escape and returns focus, and keyboard focus brings its project into view.
- Quick search works.
- The theme toggle flips the colours, the choice survives a reload, and a first visit follows the system colour scheme.
- Both resume URLs serve the original PDF.
- Copying the email and the motion toggle work.
- There is no horizontal overflow at 1440, 1024, 768, 390 and 320 px, and the mobile menu works.
- Reduced motion and touch behave as described above.
- The browser reports no runtime errors.

Screenshots are written to the ignored `outputs/` folder.

### Mobile and tablet audit

```bash
# macOS / Linux
PORTFOLIO_URL=http://localhost:4173/MyPortfolio npm run verify:mobile
```

```powershell
# Windows PowerShell
$env:PORTFOLIO_URL = "http://localhost:4173/MyPortfolio"; npm run verify:mobile
```

This runs the site on 10 device sizes as touch devices:

| Group | Sizes |
| --- | --- |
| Phones | 320, 360, 375, 393 (dark) and 412 |
| Landscape phone | 852×393 |
| iPads | iPad mini, iPad Air (dark) and iPad Pro |
| Landscape tablet | 1180×820 |

On each one it checks:

- No sideways scrolling, and nothing on screen poking past the edges.
- No clipped labels, and no overlapping controls in rows.
- Every tap target is at least 44 px, and no text is below about 10.5 px.
- The hero name and main button fit the first screen.
- The menu fits and doesn't run under the header, its links land in the right place, and it closes afterwards.
- The project sheet fits the screen and closes.
- Quick search fits the screen.
- Each project's copy fits and its buttons are reachable.
- Every footer letter lands at the bottom of the page.
- The email stays on one line.

A screenshot of every section on every device goes to `outputs/mobile/`.

`npm run verify:effects` checks the loader, the opening zoom, the scene's forms, reduced motion and the no-WebGL fallback.

## Edit

| File | Purpose |
| --- | --- |
| `site/app/content.ts` | All content: profile, projects, experience, toolkit, education, email, and links |
| `site/app/page.tsx` | Page layout, sections, project screens, sheet, quick search |
| `site/app/fx.ts` | All GSAP scroll choreography (ScrollTrigger, SplitText, magnetic buttons) |
| `site/lib/smooth.ts` | Lenis smooth scroll, wired to GSAP's ticker; pause/resume helpers |
| `site/lib/theme.ts` | Light/dark theme: apply, remember, circular reveal |
| `site/app/globals.css` | Design tokens (light and dark), typography, layout, responsiveness, animation |
| `site/components/orb-scene.tsx` | The WebGL scene: background, particles, simulation, quality control |
| `site/lib/orb-shapes.ts` | Every form the particles take (GLSL) |
| `site/lib/orb-chapters.ts` | Which form, colours and position each section uses |
| `site/lib/orb-fluid.ts` | The fluid the pointer stirs |
| `site/lib/boot.ts` | The loader: what it waits for and when it hands over |
| `site/components/hero-expand.tsx`, `scroll-expand.tsx` | The landing and the zoom into the hero |
| `site/components/cursor.tsx` | Custom cursor |
| `site/components/scramble.tsx` | Hover scramble text |
| `site/components/project-diagram.tsx` | Animated project schematics |
| `site/public/Romit-Addagatla-Resume.pdf` | The exact PDF supplied through [Google Drive](https://drive.google.com/file/d/1usb3TlPHBtoR4Z3ScONdjTCy2A6WqPtc/view), updated on October 6, 2026 |
| `site/index.html` | Page metadata, favicon, the pre-paint theme script, and the logo and loader |
| `site/resume.tex` | An editable LaTeX copy of the resume. The site publishes the original PDF and does not regenerate it from this file. |
| `docs/screenshots/` | The screenshots in this README |

The root `index.html` is generated by the build, so edit `site/index.html` instead. The older `ML-Resume-Romit-2026.pdf` filename is kept as an alias that serves the same PDF. When you replace the resume, update both PDFs in `site/public/` before building.

## Stack

React 19 · TypeScript · Vite · Tailwind CSS 4 · GSAP (ScrollTrigger, SplitText, @gsap/react) · Lenis · Motion · Radix UI · lucide-react · WebGL (OGL) · Fontsource (Bricolage Grotesque, Geist, Geist Mono, Instrument Serif) · View Transitions API · Playwright (verification)
