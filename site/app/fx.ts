import type { RefObject } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";
import { startSmooth, stopSmooth } from "@/lib/smooth";

gsap.registerPlugin(ScrollTrigger, SplitText, useGSAP);

/**
 * All scroll choreography for the page, created top-to-bottom so ScrollTrigger
 * refreshes in page order. Everything lives inside gsap.matchMedia(): under
 * prefers-reduced-motion nothing is split or hidden, and switching the
 * preference reverts every tween and inline style automatically.
 *
 * Content is only ever faded with `opacity` (never `visibility`) so text stays
 * readable to assistive tech and in-page search before it animates in.
 */
export function useScrollFX(root: RefObject<HTMLElement | null>) {
  useGSAP(() => {
    const mm = gsap.matchMedia();

    mm.add({ motion: "(prefers-reduced-motion: no-preference)" }, ctx => {
      const { motion } = ctx.conditions as { motion: boolean };
      if (!motion) return;
      startSmooth();

      // 1. Hero: the two halves of the name drift apart as you leave it.
      // Measured on #home (the scroll track): the hero sits in a sticky stage, opened by the logo zoom,
      // and only starts to leave once the track ends and the stage lets go.
      const hero = gsap.timeline({ scrollTrigger: { trigger: "#home", start: "bottom bottom", end: "bottom top", scrub: true, invalidateOnRefresh: true } });
      hero.to(".hero-name .line:first-child", { xPercent: -6, ease: "none" }, 0)
        .to(".hero-name .line-2", { xPercent: 5, ease: "none" }, 0)
        .to(".hero-foot", { y: -60, opacity: 0, ease: "none" }, 0);

      // 2. Section titles: lines rise out of a mask once, as they enter.
      gsap.utils.toArray<HTMLElement>(".title, .contact-title").forEach(el => {
        SplitText.create(el, {
          type: "lines", mask: "lines", autoSplit: true,
          onSplit: self => gsap.from(self.lines, {
            yPercent: 105, duration: 1.1, ease: "expo.out", stagger: 0.09,
            scrollTrigger: { trigger: el, start: "top 85%", once: true },
          }),
        });
      });

      // 3. About statement: each word brightens as the reader passes it (scrubbed).
      // aria "none": the words stay readable as normal text (a label on a <p> is not reliably announced).
      SplitText.create(".statement", {
        type: "words", autoSplit: true, aria: "none",
        onSplit: self => gsap.fromTo(self.words, { opacity: 0.16 }, {
          opacity: 1, ease: "none", stagger: 0.1,
          scrollTrigger: { trigger: ".statement", start: "top 80%", end: "bottom 45%", scrub: true },
        }),
      });

      // 4. Publication: architecture steps cascade in.
      gsap.from(".arch li", { x: 60, opacity: 0, duration: 0.9, ease: "power3.out", stagger: 0.08, scrollTrigger: { trigger: ".arch", start: "top 80%", once: true } });

      // 5. Experience: each row draws its rule as it enters.
      gsap.utils.toArray<HTMLElement>(".xp-row").forEach(row => gsap.from(row.querySelector(".xp-rule"), { scaleX: 0, duration: 1.2, ease: "expo.inOut", scrollTrigger: { trigger: row, start: "top 85%", once: true } }));

      // 6. Footer name: each letter rises out of its word-mask in a scroll-scrubbed stagger.
      // The name is split into chars; words have overflow:clip so the motion is a clean upward reveal.
      SplitText.create(".footer-name-wrap", {
        type: "chars", aria: "none", autoSplit: true,
        onSplit: self => gsap.from(self.chars, {
          yPercent: 115, rotate: 5, transformOrigin: "0% 100%", ease: "none", stagger: 0.03,
          scrollTrigger: { trigger: ".footer", start: "top 85%", end: "bottom bottom", scrub: 0.6 },
        }),
      });

      // Magnetic primary buttons: they lean toward the pointer (fine pointers only).
      if (window.matchMedia("(pointer: fine)").matches) {
        gsap.utils.toArray<HTMLElement>(".btn-signal, .talk, .btn-ink").forEach(btn => {
          const xTo = gsap.quickTo(btn, "x", { duration: 0.5, ease: "power3.out" });
          const yTo = gsap.quickTo(btn, "y", { duration: 0.5, ease: "power3.out" });
          const move = (e: PointerEvent) => { const r = btn.getBoundingClientRect(); xTo((e.clientX - r.left - r.width / 2) * 0.25); yTo((e.clientY - r.top - r.height / 2) * 0.35); };
          const leave = () => { xTo(0); yTo(0); };
          btn.addEventListener("pointermove", move);
          btn.addEventListener("pointerleave", leave);
          ctx.add(() => () => { btn.removeEventListener("pointermove", move); btn.removeEventListener("pointerleave", leave); });
        });
      }

      // Fonts change line breaks and widths: re-measure once they are in.
      document.fonts?.ready.then(() => ScrollTrigger.refresh());

      return () => stopSmooth();
    });

    return () => mm.revert();
  }, { scope: root, dependencies: [] });
}
