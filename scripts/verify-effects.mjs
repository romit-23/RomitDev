// Browser checks for the React Bits effects: Scroll Expand run in reverse (a logo landing that zooms
// through its orange dot into the hero) and the page-wide Ripple Distortion layer, which runs the whole
// page under the content. Run against `npm run preview`:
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
const open = async (ctxOptions, tag) => {
  const ctx = await browser.newContext(ctxOptions);
  const page = await ctx.newPage();
  watch(page, tag);
  const res = await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  assert.equal(res.status(), 200);
  await page.waitForTimeout(1200);
  return { ctx, page };
};
const progress = page => page.evaluate(() => Number(document.querySelector('#home .scroll-expand-stage').dataset.progress));
const field = page => page.evaluate(() => ({ ...document.querySelector('.ripple-field')?.dataset }));
const headerTone = page => page.evaluate(() => /tone-(\w+)/.exec(document.querySelector('.site-header').className)[1]);
// Scroll to an offset from the top of the page (the opening track starts at 0) and let the frame settle.
const scrollToY = async (page, y) => { await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(700); };
// Where the zoom is fully open: 1.3 stage heights into the track (a hair past, for rounding).
const openY = page => page.evaluate(() => Math.ceil(document.querySelector('.scroll-expand-stage').clientHeight * 1.3) + 2);
const sweep = async (page, box, steps = 24) => { for (let i = 0; i <= steps; i++) await page.mouse.move(box.x + box.width * (0.25 + 0.5 * i / steps), box.y + box.height * (0.5 + 0.15 * Math.sin(i / 3))); };
const zoomState = page => page.evaluate(() => {
  const b = document.querySelector('.scroll-expand-backdrop'), f = document.querySelector('.scroll-expand-frame'), c = document.querySelector('.scroll-expand-cover');
  const m = /circle\(([\d.]+)px at ([\d.]+)px ([\d.]+)px\)/.exec(f.style.clipPath);
  return { back: Number(getComputedStyle(b).opacity), cover: Number(getComputedStyle(c).opacity), open: f.dataset.open, clip: f.style.clipPath, r: m ? Number(m[1]) : null, x: m ? Number(m[2]) : null, y: m ? Number(m[3]) : null };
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
  assert.equal(await page.locator('.ripple-distortion').count(), 0, 'no separate poster any more');
  const dims = await page.evaluate(() => { const t = document.querySelector('.scroll-expand-track'), s = document.querySelector('.scroll-expand-stage'); return { track: t.offsetHeight, stage: s.offsetHeight, pos: getComputedStyle(s).position, vh: innerHeight }; });
  assert.equal(dims.pos, 'sticky');
  assert.equal(dims.stage, dims.vh);
  assert(Math.abs(dims.track - dims.vh * 2.45) <= 2, `track is 2.45 screens (${dims.track} vs ${dims.vh})`);
  checks.push('Opening: #home holds a decorative logo landing and the hero inside a sticky zoom window');

  // First screen: the logo, with the window closed down to exactly the logo's orange dot.
  assert.equal(await progress(page), 0);
  const start = await zoomState(page);
  const dot = await page.evaluate(() => { const r = document.querySelector('.landing-dot').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; });
  assert.equal(start.back, 1, 'logo fully visible');
  assert.equal(start.cover, 1, 'window shows as the orange dot');
  assert(Math.abs(start.r - dot.r) < 1 && Math.abs(start.x - dot.x) < 1.5 && Math.abs(start.y - dot.y) < 1.5, `window sits on the dot: ${JSON.stringify({ start, dot })}`);
  assert.equal(await lettersAtRest(page), false, 'hero intro waits until the hero is revealed');
  assert.equal(await headerTone(page), 'light');
  await expect(page.locator('.scroll-expand-hint')).toBeVisible();
  await page.screenshot({ path: shot('desktop-1-logo.png') });
  checks.push('First screen is the logo; the zoom window sits exactly on its orange dot; hero intro waits');

  // Zooming: the logo grows around the dot and fades, the window widens.
  await scrollToY(page, 450);
  const mid = await zoomState(page);
  const midP = await progress(page);
  assert(midP > 0.3 && midP < 0.5, `part way: ${midP}`);
  assert(mid.r > start.r * 2 && mid.back < 1 && mid.cover < 0.5, `zooming through the dot: ${JSON.stringify(mid)}`);
  assert(Math.abs(mid.x - start.x) < 0.5 && Math.abs(mid.y - start.y) < 0.5, 'the zoom stays centred on the dot');
  await page.screenshot({ path: shot('desktop-2-zooming.png') });

  // Fully open: no clip, logo gone, hero at rest and clickable, then held before the page moves on.
  await scrollToY(page, await openY(page));
  assert.equal(await progress(page), 1);
  const end = await zoomState(page);
  assert.deepEqual({ clip: end.clip, open: end.open, back: end.back, cover: end.cover }, { clip: 'none', open: 'true', back: 0, cover: 0 });
  await expect.poll(() => lettersAtRest(page), { timeout: 4000 }).toBe(true);
  const cta = await page.evaluate(() => { const b = document.querySelector('.hero-ctas .btn-signal'), r = b.getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.hero-ctas .btn-signal'); });
  assert(cta, 'hero CTA takes the pointer once open');
  assert.equal(Math.round(await page.locator('#home .scroll-expand-stage').evaluate(el => el.getBoundingClientRect().top)), 0, 'stage stays stuck while held');
  await page.screenshot({ path: shot('desktop-3-hero.png') });
  await scrollToY(page, (await openY(page)) + 600);
  assert(await page.locator('#home .scroll-expand-stage').evaluate(el => el.getBoundingClientRect().top) < -300, 'after the hold the hero scrolls away with the page');
  checks.push('Scroll Expand: logo → zoom through the dot → hero fully open, intro played, CTAs live → hero scrolls on');

  // Keyboard focus in the hero while the window is still closed jumps to where it is fully open.
  await scrollToY(page, 0);
  await page.getByRole('link', { name: 'Explore my work' }).focus();
  await expect.poll(() => progress(page), { timeout: 4000 }).toBe(1);
  await page.evaluate(() => document.activeElement.blur());
  checks.push('Focusing a hero link from the logo screen opens the hero');

  // Page-wide ripple layer: fixed, full-screen, click-through, between section backgrounds and content.
  const layer = await page.evaluate(() => {
    const m = document.querySelector('.ripple-field'), c = m.querySelector('canvas'), s = getComputedStyle(m);
    const sections = [...document.querySelectorAll('main > section, main > .marquee, .footer')];
    return {
      ripple: m.dataset.ripple, pos: s.position, pe: s.pointerEvents, z: Number(s.zIndex), header: Number(getComputedStyle(document.querySelector('.site-header')).zIndex),
      w: c.clientWidth, h: c.clientHeight, vw: document.documentElement.clientWidth, vh: innerHeight,
      // Sections paint their backgrounds in the root context (no stacking context of their own)…
      flat: sections.every(el => { const st = getComputedStyle(el); return st.zIndex === 'auto' && st.transform === 'none' && st.isolation !== 'isolate' && st.opacity === '1'; }),
      // …and every piece of content is lifted above the layer.
      lifted: sections.every(el => [...el.children].every(ch => Number(getComputedStyle(ch).zIndex) > Number(s.zIndex))),
    };
  });
  assert.equal(layer.ripple, 'webgl');
  assert.deepEqual({ pos: layer.pos, pe: layer.pe, w: layer.w, h: layer.h }, { pos: 'fixed', pe: 'none', w: layer.vw, h: layer.vh });
  assert(layer.z < layer.header, 'ripples stay under the header');
  assert(layer.flat, 'section backgrounds sit below the ripple layer');
  assert(layer.lifted, 'all section content sits above the ripple layer');

  // Ripples show on every band, top to bottom: the logo, paper, night, signal.
  for (const id of ['logo', 'about', 'work', 'toolkit', 'contact']) {
    if (id === 'logo') await scrollToY(page, 0);
    else { await page.evaluate(i => document.getElementById(i).scrollIntoView(), id); await page.waitForTimeout(700); }
    await page.mouse.move(5, 895);
    await expect.poll(async () => (await field(page)).rippleActive ?? 'false', { timeout: 8000 }).toBe('false');
    const before = await page.screenshot();
    await sweep(page, { x: 0, y: 150, width: 1440, height: 500 });
    await expect.poll(async () => (await field(page)).rippleActive).toBe('true');
    assert.notDeepEqual(await page.screenshot({ path: shot(`desktop-4-ripple-${id}.png`) }), before, `ripples show over ${id}`);
  }
  // Content under a live ripple still gets the pointer.
  const through = await page.evaluate(() => { const el = document.querySelector('#contact .contact-title'); const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + 20, r.y + r.height / 2); return !!hit?.closest('#contact') && !hit.closest('.ripple-field'); });
  assert(through, 'content under a ripple still gets the pointer');
  await page.mouse.move(5, 895);
  await expect.poll(async () => (await field(page)).rippleActive, { timeout: 8000 }).toBe('false');
  checks.push('Ripples run the whole page (logo, paper, night and signal bands) under the content; click-through; idle when calm');

  // Motion toggle: paused means no ripples; resuming restores them.
  await page.getByRole('button', { name: 'Pause decorative animations' }).click();
  await page.evaluate(() => document.getElementById('about').scrollIntoView());
  // The click on the toggle itself dropped a ripple before the pause took effect; let it fade.
  await expect.poll(async () => (await field(page)).rippleActive ?? 'false', { timeout: 8000 }).toBe('false');
  await sweep(page, { x: 0, y: 150, width: 1440, height: 500 });
  await page.waitForTimeout(300);
  assert.equal((await field(page)).rippleActive ?? 'false', 'false', 'no page ripples while paused');
  await page.getByRole('button', { name: 'Resume decorative animations' }).click();
  await sweep(page, { x: 0, y: 150, width: 1440, height: 500 });
  await expect.poll(async () => (await field(page)).rippleActive).toBe('true');
  await page.mouse.move(5, 5);
  checks.push('Motion toggle pauses and resumes the ripples');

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

  // The pinned gallery still pins and slides.
  const galleryTop = await page.locator('.gallery').evaluate(el => el.getBoundingClientRect().top + scrollY);
  await page.evaluate(y => scrollTo(0, y), galleryTop + 1500);
  await expect.poll(() => page.locator('.gallery-track').evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m41)).toBeLessThan(-500);
  await expect.poll(() => page.locator('.gallery-stage').evaluate(el => Math.abs(el.getBoundingClientRect().top))).toBeLessThan(1);
  checks.push('Work gallery still pins at the top and slides sideways');

  // Resize: the stage, the zoom point and the ripple layer follow the viewport.
  await page.setViewportSize({ width: 1100, height: 760 });
  await scrollToY(page, 0);
  await expect.poll(() => page.evaluate(() => { const s = document.querySelector('.scroll-expand-stage'), f = document.querySelector('.ripple-field'); return s.clientHeight === innerHeight && f.clientHeight === innerHeight && f.clientWidth === document.documentElement.clientWidth; })).toBe(true);
  const resized = await zoomState(page);
  const dot2 = await page.evaluate(() => { const r = document.querySelector('.landing-dot').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  assert(Math.abs(resized.x - dot2.x) < 1.5 && Math.abs(resized.y - dot2.y) < 1.5, 'window follows the dot after a resize');
  checks.push('Stage, zoom point and ripple layer follow a resize');
  await ctx.close();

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
    if (touch) {
      await p.evaluate(() => document.getElementById('about').scrollIntoView());
      await p.waitForTimeout(600);
      await p.touchscreen.tap(w / 2, h / 2);
      await expect.poll(async () => (await field(p)).rippleActive).toBe('true');
    }
    checks.push(`${tag}: ${isStatic ? 'static fallback (hero taller than the screen)' : 'logo zoom'}, no layout problems${touch ? ', taps ripple the page' : ''}`);
    await c.close();
  }

  // ---------------------------------------------------------------- Reduced motion
  const { ctx: rctx, page: rp } = await open({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }, 'reduced');
  const r = await rp.evaluate(() => {
    const s = document.querySelector('.scroll-expand-stage'), t = document.querySelector('.scroll-expand-track'), b = document.querySelector('.scroll-expand-backdrop'), f = document.querySelector('.scroll-expand-frame');
    return { static: document.querySelector('.scroll-expand').classList.contains('is-static'), pos: getComputedStyle(s).position, same: t.offsetHeight === s.offsetHeight, landing: getComputedStyle(b).display, clip: getComputedStyle(f).clipPath, open: f.dataset.open, hint: !!document.querySelector('.scroll-expand-hint'), layer: !!document.querySelector('.ripple-field') };
  });
  assert.deepEqual(r, { static: true, pos: 'relative', same: true, landing: 'none', clip: 'none', open: 'true', hint: false, layer: false });
  assert.equal(await lettersAtRest(rp), true);
  assert.equal(await headerTone(rp), 'light');
  await rp.screenshot({ path: shot('reduced-motion.png') });
  await rctx.close();
  checks.push('Reduced motion: no landing or zoom, the hero as a normal first section, no ripple layer');

  // ---------------------------------------------------------------- No WebGL
  const noGL = await launch(['--disable-webgl', '--disable-webgl2', '--disable-3d-apis']);
  try {
    const nctx = await noGL.newContext({ viewport: { width: 1440, height: 900 } });
    const np = await nctx.newPage();
    const nerr = [];
    np.on('pageerror', e => nerr.push(e.message));
    await np.goto(`${base}/`, { waitUntil: 'networkidle' });
    await np.waitForTimeout(1200);
    assert.equal((await field(np)).ripple, 'off');
    await scrollToY(np, await openY(np));
    assert.equal(await progress(np), 1, 'the logo zoom does not need WebGL');
    await np.screenshot({ path: shot('no-webgl.png') });
    assert.deepEqual(nerr, [], 'no page errors without WebGL');
    await nctx.close();
  } finally { await noGL.close(); }
  checks.push('Without WebGL the logo zoom still works, the ripple layer stays off, no errors');

  assert.deepEqual(errors, [], 'No browser runtime errors');
  checks.push('No browser runtime errors');
  console.log(JSON.stringify({ passed: checks, screenshots: fileURLToPath(outDir) }, null, 2));
} finally {
  await browser.close();
}
