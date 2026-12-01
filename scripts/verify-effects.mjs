// Browser checks for the opening effect: React Bits' Scroll Expand run in reverse (a logo landing that
// zooms through its dot, the sphere of the scene behind the page, into the hero). Run against `npm run preview`:
//   PORTFOLIO_URL=http://localhost:4173/MyPortfolio npm run verify:effects
// Screenshots are written to outputs/effects/.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const base = (process.env.PORTFOLIO_URL || 'http://localhost:4173/MyPortfolio').replace(/\/$/, '');
const outDir = new URL('../outputs/effects/', import.meta.url);
await fs.mkdir(outDir, { recursive: true });
const shot = name => fileURLToPath(new URL(name, outDir));
const launch = args => chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true, args } : { channel: 'chrome', headless: true, args });
const browser = await launch([]);
const checks = [];
const errors = [];
const watch = (page, tag) => {
  page.on('pageerror', e => errors.push(`[${tag}] ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`[${tag}] ${m.text()}`); });
};
const booted = page => page.waitForFunction(() => ['done', 'off'].includes(document.documentElement.dataset.boot), null, { timeout: 8000 });
const open = async (ctxOptions, tag) => {
  const ctx = await browser.newContext(ctxOptions);
  const page = await ctx.newPage();
  watch(page, tag);
  const res = await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  assert.equal(res.status(), 200);
  await booted(page);
  await page.waitForTimeout(1200);
  return { ctx, page };
};
const progress = page => page.evaluate(() => Number(document.querySelector('#home .scroll-expand-stage').dataset.progress));
const headerTone = page => page.evaluate(() => /tone-(\w+)/.exec(document.querySelector('.site-header').className)[1]);
// Scroll to an offset from the top of the page (the opening track starts at 0) and let the frame settle.
const scrollToY = async (page, y) => { await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(700); };
// Where the zoom is fully open: 1.3 stage heights into the track (a hair past, for rounding).
const openY = page => page.evaluate(() => Math.ceil(document.querySelector('.scroll-expand-stage').clientHeight * 1.3) + 2);
const zoomState = page => page.evaluate(() => {
  const b = document.querySelector('.scroll-expand-backdrop'), f = document.querySelector('.scroll-expand-frame');
  const [x, y, r] = (document.querySelector('.orb-scene').dataset.sphere ?? '').split(',').map(Number);
  return { back: Number(getComputedStyle(b).opacity), hero: Number(getComputedStyle(f).opacity), open: f.dataset.open, x, y, r };
});
const lettersAtRest = page => page.locator('.hero-name .ch').evaluateAll(els => els.every(el => new DOMMatrix(getComputedStyle(el).transform).m42 === 0));

/** Layout problems in the opening, in the same terms as verify-mobile. */
function heroProblems() {
  const vw = document.documentElement.clientWidth, problems = [];
  const transparent = el => { for (let n = el; n && n !== document.body; n = n.parentElement) if (parseFloat(getComputedStyle(n).opacity) < 0.05) return true; return false; };
  const visible = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && s.display !== 'none' && s.visibility !== 'hidden' && !transparent(el) && !el.closest('[aria-hidden="true"]'); };
  if (document.documentElement.scrollWidth > vw + 1) problems.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${vw})`);
  for (const el of document.querySelectorAll('#home *')) {
    // The giant name is wider than the screen by design (clipped).
    if (!visible(el) || el.closest('.hero-name')) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) problems.push(`off-screen: ${el.className}`);
    if ([...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) < 10.5) problems.push(`tiny text: ${el.className}`);
  }
  // The hero is never cut off: it either fits the sticky stage or the section falls back to the static layout.
  const hero = document.querySelector('.scroll-expand-media > *'), probe = document.querySelector('.scroll-expand-probe');
  const isStatic = document.querySelector('#home .scroll-expand').classList.contains('is-static');
  if (!isStatic && hero.scrollHeight > probe.offsetHeight + 1) problems.push(`hero clipped (${hero.scrollHeight} > ${probe.offsetHeight})`);
  // The landing logo fits the first screen.
  if (!isStatic && scrollY === 0) {
    const mark = document.querySelector('.landing-mark').getBoundingClientRect();
    if (mark.left < -1 || mark.right > vw + 1 || mark.top < 0 || mark.bottom > innerHeight) problems.push('logo does not fit the first screen');
  }
  return problems;
}

try {
  // ---------------------------------------------------------------- Desktop
  const { ctx, page } = await open({ viewport: { width: 1440, height: 900 } }, 'desktop');

  // Placement and semantics: #home holds the (decorative) logo landing and the hero inside the zoom window.
  const order = await page.evaluate(() => [...document.querySelectorAll('main > *')].map(el => el.id || el.className.split(' ')[0]));
  assert.deepEqual(order, ['home', 'marquee', 'about', 'work', 'publication', 'experience', 'toolkit', 'contact']);
  await expect(page.getByRole('region', { name: 'Introduction' })).toHaveCount(1);
  assert.equal(await page.locator('#home .scroll-expand-backdrop[aria-hidden="true"] .landing-mark').count(), 1, 'logo landing is decorative');
  assert.equal(await page.locator('#home .scroll-expand-frame .scroll-expand-media .hero h1.hero-name').count(), 1, 'hero sits in the zoom window');
  const dims = await page.evaluate(() => { const t = document.querySelector('.scroll-expand-track'), s = document.querySelector('.scroll-expand-stage'); return { track: t.offsetHeight, stage: s.offsetHeight, pos: getComputedStyle(s).position, vh: innerHeight }; });
  assert.equal(dims.pos, 'sticky');
  assert.equal(dims.stage, dims.vh);
  assert(Math.abs(dims.track - dims.vh * 2.45) <= 2, `track is 2.45 screens (${dims.track} vs ${dims.vh})`);
  checks.push('Opening: #home holds a decorative logo landing and the hero inside a sticky zoom window');

  // First screen: the logo, whose dot is the scene's sphere.
  assert.equal(await progress(page), 0);
  const scene = await page.evaluate(() => { const o = document.querySelector('.orb-scene'), s = getComputedStyle(o); return { mode: o.dataset.orb, pe: s.pointerEvents, pos: s.position, vis: s.visibility }; });
  assert.deepEqual(scene, { mode: 'webgl', pe: 'none', pos: 'fixed', vis: 'visible' }, 'the scene is behind the logo too');
  const dot = await page.evaluate(() => { const r = document.querySelector('.landing-dot').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; });
  await expect.poll(async () => Math.abs((await zoomState(page)).r - dot.r), { timeout: 8000 }).toBeLessThan(1); // the sphere grows in on load
  const start = await zoomState(page);
  assert.equal(start.back, 1, 'logo fully visible');
  assert.equal(start.hero, 0, 'hero hidden behind the logo');
  assert(Math.abs(start.x - dot.x) < 1.5 && Math.abs(start.y - dot.y) < 1.5, `sphere sits on the dot: ${JSON.stringify({ start, dot })}`);
  assert.equal(await lettersAtRest(page), false, 'hero intro waits until the hero is revealed');
  assert.equal(await headerTone(page), 'light');
  await expect(page.locator('.scroll-expand-hint')).toBeVisible();
  const heroHit = await page.evaluate(() => { const r = document.querySelector('.hero-ctas .btn').getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.hero-ctas'); });
  assert.equal(heroHit, false, 'hidden hero buttons do not take the pointer');
  await page.screenshot({ path: shot('desktop-1-logo.png') });
  checks.push('First screen is the logo; its dot is the sphere of the scene; hero hidden and its intro waits');

  // Zooming: the logo and the sphere grow from the dot together.
  await scrollToY(page, 450);
  const mid = await zoomState(page);
  const midP = await progress(page);
  assert(midP > 0.3 && midP < 0.5, `part way: ${midP}`);
  assert(mid.r > start.r * 2 && mid.back < 1 && mid.hero === 0, `zooming through the dot: ${JSON.stringify(mid)}`);
  await page.screenshot({ path: shot('desktop-2-zooming.png') });

  // Fully open: logo gone, hero at rest and clickable, then held before the page moves on.
  await scrollToY(page, await openY(page));
  assert.equal(await progress(page), 1);
  const end = await zoomState(page);
  assert.deepEqual({ open: end.open, back: end.back, hero: end.hero }, { open: 'true', back: 0, hero: 1 });
  await expect.poll(() => lettersAtRest(page), { timeout: 4000 }).toBe(true);
  const cta = await page.evaluate(() => { const b = document.querySelector('.hero-ctas .btn-signal'), r = b.getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.hero-ctas .btn-signal'); });
  assert(cta, 'hero CTA takes the pointer once open');
  assert.equal(Math.round(await page.locator('#home .scroll-expand-stage').evaluate(el => el.getBoundingClientRect().top)), 0, 'stage stays stuck while held');
  await page.screenshot({ path: shot('desktop-3-hero.png') });
  await scrollToY(page, (await openY(page)) + 600);
  assert(await page.locator('#home .scroll-expand-stage').evaluate(el => el.getBoundingClientRect().top) < -300, 'after the hold the hero scrolls away with the page');
  checks.push('Scroll Expand: logo → zoom through the sphere → hero open, intro played, CTAs live → hero scrolls on');

  // Keyboard focus in the hero while the window is still closed jumps to where it is fully open.
  await scrollToY(page, 0);
  await page.getByRole('link', { name: 'Explore my work' }).focus();
  await expect.poll(() => progress(page), { timeout: 4000 }).toBe(1);
  await page.evaluate(() => document.activeElement.blur());
  checks.push('Focusing a hero link from the logo screen opens the hero');

  // Scene: fixed, full-screen, click-through, under all content.
  assert.equal(await page.locator('.ripple-field').count(), 0, 'no ripple layer');
  const layer = await page.evaluate(() => {
    const m = document.querySelector('.orb-scene'), c = m.querySelector('canvas'), s = getComputedStyle(m);
    const sections = [...document.querySelectorAll('main > section, main > .marquee, .footer')];
    return {
      pos: s.position, pe: s.pointerEvents, z: Number(s.zIndex), header: Number(getComputedStyle(document.querySelector('.site-header')).zIndex),
      w: c.clientWidth, h: c.clientHeight, vw: document.documentElement.clientWidth, vh: innerHeight, gl: !!c.getContext('webgl2'),
      flat: sections.every(el => { const st = getComputedStyle(el); return st.zIndex === 'auto' && st.transform === 'none' && st.isolation !== 'isolate' && st.opacity === '1'; }),
      lifted: sections.every(el => [...el.children].every(ch => Number(getComputedStyle(ch).zIndex) > Number(s.zIndex))),
    };
  });
  assert.deepEqual({ pos: layer.pos, pe: layer.pe, w: layer.w, h: layer.h, gl: layer.gl }, { pos: 'fixed', pe: 'none', w: layer.vw, h: layer.vh, gl: true });
  assert(layer.z < layer.header, 'the scene stays under the header');
  assert(layer.flat, 'sections form no stacking contexts');
  assert(layer.lifted, 'all section content sits above the scene');
  // Content over the scene still gets the pointer.
  const through = await page.evaluate(() => { const el = document.querySelector('#contact .contact-title'); el.scrollIntoView(); const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + 20, r.y + r.height / 2); return !!hit?.closest('#contact') && !hit.closest('.orb-scene'); });
  assert(through, 'content over the scene still gets the pointer');
  checks.push('Scene sits under the content; click-through');

  // Particles: as many as designed, stirred by a fluid that the pointer drives.
  const swarm = await page.evaluate(() => ({ ...document.querySelector('.orb-scene').dataset }));
  assert(Number(swarm.particles) > 70000, `particles: ${swarm.particles}`);
  assert.equal(swarm.fluid, 'on');
  // Each chapter takes its own form.
  for (const [id, form] of [['about', 2], ['project-jobapply', 3], ['project-research-reader', 4], ['project-fraud', 5], ['project-guardnet', 6], ['experience', 7], ['toolkit', 8], ['contact', 9]]) {
    await page.evaluate(i => { const e = document.getElementById(i); scrollTo(0, e.getBoundingClientRect().top + scrollY); }, id);
    await expect.poll(() => page.evaluate(() => document.querySelector('.orb-scene').dataset.form), { timeout: 60000, message: `form at ${id}` }).toBe(`${form}`);
  }
  checks.push('The particles take a different form for every chapter');
  checks.push('Scene holds 70,000+ particles in a pointer-driven fluid');

  // Every in-page glide must finish (Lenis drops its smooth state), so later native scrolls are not pulled back.
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('lenis-smooth')), { timeout: 6000 }).toBe(false);
  for (const name of ['Toolkit', 'Experience', 'About']) {
    await page.getByRole('navigation').getByRole('link', { name }).click();
    const id = name.toLowerCase();
    await expect.poll(() => page.evaluate(i => Math.abs(document.getElementById(i).getBoundingClientRect().top - parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header'))), id), { timeout: 6000 }).toBeLessThan(2);
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('lenis-smooth')), { timeout: 6000 }).toBe(false);
    const before = await page.evaluate(() => scrollY);
    await page.evaluate(() => scrollBy(0, 300));
    await page.waitForTimeout(300);
    assert.equal(Math.round(await page.evaluate(() => scrollY) - before), 300, `native scroll works after gliding to ${name}`);
  }
  checks.push('In-page glides always finish (whole-pixel targets), so the page never gets held in place');

  // Resize: the stage and the zoom point follow the viewport.
  await page.setViewportSize({ width: 1100, height: 760 });
  await scrollToY(page, 0);
  await expect.poll(() => page.evaluate(() => { const s = document.querySelector('.scroll-expand-stage'); return s.clientHeight === innerHeight; })).toBe(true);
  const dot2 = await page.evaluate(() => { const r = document.querySelector('.landing-dot').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await expect.poll(async () => { const z = await zoomState(page); return Math.max(Math.abs(z.x - dot2.x), Math.abs(z.y - dot2.y)); }, { timeout: 4000 }).toBeLessThan(1.5);
  checks.push('Stage and zoom point follow a resize');
  await ctx.close();

  // ---------------------------------------------------------------- Loading
  {
    const lctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const lp = await lctx.newPage();
    watch(lp, 'loading');
    // Hold the code back: the logo is there without it, the ring is empty, and scrolling waits.
    let release; const held = new Promise(r => { release = r; });
    await lp.route(/main\.tsx|assets\/index-.*\.js/, async route => { await held; await route.continue(); });
    await lp.goto(`${base}/`, { waitUntil: 'commit' });
    await expect(lp.locator('#boot .mark-r')).toBeVisible();
    assert.equal(await lp.evaluate(() => document.documentElement.dataset.boot), 'loading');
    const before = await lp.locator('#boot .mark-r').boundingBox();
    release();
    await lp.waitForFunction(() => !!document.querySelector('.site-header'));
    if (await lp.evaluate(() => document.documentElement.dataset.boot) === 'loading') { await lp.mouse.wheel(0, 600); await lp.waitForTimeout(60); if (await lp.evaluate(() => document.documentElement.dataset.boot) === 'loading') assert.equal(await lp.evaluate(() => scrollY), 0, 'scrolling waits for the scene'); }
    await booted(lp);
    await expect(lp.locator('.site-header')).toBeVisible();
    await expect(lp.locator('#boot')).toHaveCount(0, { timeout: 3000 });
    const after = await lp.locator('.landing .mark-r').boundingBox();
    assert(Math.abs(after.x - before.x) < 9 && Math.abs(after.y - before.y) < 1.5 && Math.abs(after.width - before.width) < 1, `the logo stays put at hand-over: ${JSON.stringify({ before, after })}`);
    await lp.mouse.move(700, 400); await lp.mouse.wheel(0, 600);
    await expect.poll(() => lp.evaluate(() => scrollY), { timeout: 5000 }).toBeGreaterThan(100);
    await lp.unrouteAll();
    // Coming back: no ring. Linking to a section: no loader at all.
    await lp.goto(`${base}/`, { waitUntil: 'commit' });
    assert.notEqual(await lp.evaluate(() => document.documentElement.dataset.boot), 'loading', 'a returning visitor is not held');
    await lp.goto('about:blank'); await lp.goto(`${base}/#toolkit`, { waitUntil: 'commit' });
    assert.equal(await lp.evaluate(() => document.documentElement.dataset.boot), 'off');
    await lctx.close();
    checks.push('Loading: logo before code, scroll held until ready, seamless hand-over, skipped for returning visitors and section links');
  }

  // ---------------------------------------------------------------- Layout across sizes and themes
  for (const [w, h, scheme, touch] of [[1440, 900, 'light'], [1440, 900, 'dark'], [1024, 768, 'light'], [768, 1024, 'dark', true], [390, 844, 'light', true], [320, 568, 'dark', true], [852, 393, 'light', true]]) {
    const tag = `${w}x${h}-${scheme}`;
    const { ctx: c, page: p } = await open({ viewport: { width: w, height: h }, colorScheme: scheme, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) }, tag);
    const isStatic = await p.evaluate(() => document.querySelector('#home .scroll-expand').classList.contains('is-static'));
    for (const [name, off] of [['logo', 0], ['open', isStatic ? 0 : await openY(p)]]) {
      await scrollToY(p, off);
      const problems = await p.evaluate(heroProblems);
      assert.deepEqual(problems, [], `${tag} ${name}: ${problems.join('; ')}`);
      await p.screenshot({ path: shot(`size-${tag}-${name}.png`) });
    }
    assert.equal(await progress(p), 1, `${tag}: fully open`);
    await expect.poll(() => lettersAtRest(p), { timeout: 4000 }).toBe(true);
    checks.push(`${tag}: ${isStatic ? 'static fallback (hero taller than the screen)' : 'logo zoom'}, no layout problems`);
    await c.close();
  }

  // ---------------------------------------------------------------- Reduced motion
  const { ctx: rctx, page: rp } = await open({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }, 'reduced');
  const r = await rp.evaluate(() => {
    const s = document.querySelector('.scroll-expand-stage'), t = document.querySelector('.scroll-expand-track'), b = document.querySelector('.scroll-expand-backdrop'), f = document.querySelector('.scroll-expand-frame');
    return { static: document.querySelector('.scroll-expand').classList.contains('is-static'), pos: getComputedStyle(s).position, same: t.offsetHeight === s.offsetHeight, landing: getComputedStyle(b).display, shown: getComputedStyle(f).opacity, open: f.dataset.open, hint: !!document.querySelector('.scroll-expand-hint') };
  });
  assert.deepEqual(r, { static: true, pos: 'relative', same: true, landing: 'none', shown: '1', open: 'true', hint: false });
  assert.equal(await lettersAtRest(rp), true);
  assert.equal(await headerTone(rp), 'light');
  await rp.screenshot({ path: shot('reduced-motion.png') });
  await rctx.close();
  checks.push('Reduced motion: no landing or zoom, the hero as a normal first section');

  // ---------------------------------------------------------------- No WebGL
  const noGL = await launch(['--disable-webgl', '--disable-webgl2', '--disable-3d-apis']);
  try {
    const nctx = await noGL.newContext({ viewport: { width: 1440, height: 900 } });
    const np = await nctx.newPage();
    const nerr = [];
    np.on('pageerror', e => nerr.push(e.message));
    await np.goto(`${base}/`, { waitUntil: 'networkidle' });
    await booted(np);
    await np.waitForTimeout(1200);
    await scrollToY(np, await openY(np));
    assert.equal(await progress(np), 1, 'the logo zoom does not need WebGL');
    assert.equal(await np.locator('.orb-scene').getAttribute('data-orb'), 'off', 'gradient fallback without WebGL');
    await np.screenshot({ path: shot('no-webgl.png') });
    assert.deepEqual(nerr, [], 'no page errors without WebGL');
    await nctx.close();
  } finally { await noGL.close(); }
  checks.push('Without WebGL the logo zoom still works, no errors');

  assert.deepEqual(errors, [], 'No browser runtime errors');
  checks.push('No browser runtime errors');
  console.log(JSON.stringify({ passed: checks, screenshots: fileURLToPath(outDir) }, null, 2));
} finally {
  await browser.close();
}
