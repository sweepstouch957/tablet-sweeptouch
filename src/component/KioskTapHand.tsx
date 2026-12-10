"use client";

/* ══ Mano que marca la demo del modo atracción ══════════════════════════════
   Adaptación del componente "Mano tap ligera": una mano 3D estilo caricatura
   (imagen WebP, sin librerías) que entra, marca el número tecla por tecla y
   aprieta ENVIAR/SEND. Del original se queda solo la mano: el teclado que
   traía no se usa, la mano pulsa las teclas REALES del kiosco.

   Sincronización con la demo (useKeypadDemo):
   · La demo ilumina cada dígito con un ritmo fijo (DEMO_TIMING).
   · En cada toque se anota el momento y cuál es la siguiente tecla; con el
     ritmo conocido, la mano sube, viaja y baja justo cuando la demo ilumina.
   · Las posiciones salen del DOM (data-key en cada tecla): siguen a la
     pantalla aunque esté achicada dentro del marco o escalada a la tablet.
   · Al apretar SEND la mano se va hacia abajo y explota BIG DEALS.
   · Al terminar la explosión vuelve a entrar desde afuera y toca "FOR FREE!"
     (cierre, ver KioskCta). Cuando el cierre se desvanece NO se va: baja
     directo al primer dígito y la vuelta siguiente arranca desde ahí.

   Todo se mueve con `transform` (sin repintar), un cuadro por rAF. */

import React, { useEffect, useRef } from "react";
import { CTA_TARGET, CTA_TIMING, DEMO_NUMBER, DEMO_TIMING, type DemoState } from "./KioskAttract";

const HAND_SRC = "/kiosk2026/hand-tap.webp";

/* Medidas de la imagen (del componente original): tamaño, punta del índice y
   el ancho de tecla para el que está dibujada a escala 1. */
const HAND = { w: 560, h: 707, tipX: 59.5, tipY: 4.4, keyPx: 289.6 };

type Track = {
  cycleAt: number;
  pressAt: number;
  /** Lo que se espera hasta el próximo toque, en ms. */
  interval: number;
  fromKey: string;
  toKey: string;
  /** Recién arrancó la vuelta: la mano entra y baja al primer dígito. */
  isStart: boolean;
  /** Momento en que se apretó SEND (la mano se va), o -1. */
  doneAt: number;
  /** Momento en que apareció el cierre (la mano entra a tocarlo), o -1. */
  ctaAt: number;
  /** La vuelta arranca con la mano sobre el cierre (no desde afuera). */
  fromCta: boolean;
};

type Pose = { x: number; y: number; s: number; r: number };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const seg = (t: number, a: number, b: number) => (b <= a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a), 0, 1));
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOutBack = (x: number) => { const c1 = 1.25, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const easeIn = (x: number) => x * x * x;
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const mix = (a: Pose, b: Pose, k: number): Pose => ({
  x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, s: a.s + (b.s - a.s) * k, r: a.r + (b.r - a.r) * k,
});

type Pt = { x: number; y: number; w: number };

/** Centro de una tecla (un poco abajo del medio, donde apoya el dedo). */
function keyPoint(k: string): Pt | null {
  const el = document.querySelector(`.kiosk-a-content [data-key="${k}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height * 0.52, w: r.width };
}

/** Punto donde toca el cierre: el centro de la píldora "FOR FREE!". */
function ctaPoint(): Pt | null {
  const el = document.querySelector(CTA_TARGET);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.55, w: r.width };
}

export default function KioskTapHand({ demo, visible }: { demo: DemoState; visible: boolean }) {
  const img = useRef<HTMLImageElement>(null);
  const track = useRef<Track>({
    cycleAt: 0, pressAt: 0, interval: DEMO_TIMING.start,
    fromKey: DEMO_NUMBER[0], toKey: DEMO_NUMBER[0], isStart: true, doneAt: -1, ctaAt: -1, fromCta: false,
  });

  /* Eventos de la demo → agenda de la mano: arranca la vuelta, se marca un
     dígito, se aprieta SEND, aparece el cierre. */
  const len = demo.typed.length;
  const sending = demo.pressed === "send";
  const ctaShown = demo.cta != null;
  useEffect(() => {
    const T = track.current;
    const t = performance.now();
    if (ctaShown) {
      if (T.ctaAt < 0) Object.assign(T, { ctaAt: t, doneAt: -1, isStart: false });
      return;
    }
    if (sending) {
      Object.assign(T, { pressAt: t, fromKey: "send", toKey: "send", isStart: false, doneAt: t, ctaAt: -1 });
      return;
    }
    if (len === 0) {
      // Si venimos del cierre, la mano está sobre el texto: baja desde ahí.
      const fromCta = T.ctaAt >= 0;
      Object.assign(T, {
        cycleAt: t, pressAt: t, interval: DEMO_TIMING.start,
        fromKey: DEMO_NUMBER[0], toKey: DEMO_NUMBER[0], isStart: true, doneAt: -1, ctaAt: -1, fromCta,
      });
      return;
    }
    if (demo.done) return;
    const last = len >= DEMO_NUMBER.length;
    Object.assign(T, {
      pressAt: t,
      fromKey: DEMO_NUMBER[len - 1],
      toKey: last ? "send" : DEMO_NUMBER[len],
      interval: last ? DEMO_TIMING.key + DEMO_TIMING.beforeSend : DEMO_TIMING.key,
      isStart: false,
    });
  }, [demo.cycle, len, sending, demo.done, ctaShown]);

  useEffect(() => {
    if (!visible) return;
    const el = img.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let pressed = false;
    // Último punto del cierre: cuando el texto ya se fue, la mano baja desde ahí.
    let lastCta: Pt | null = null;

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const T = track.current;
      const a = keyPoint(T.fromKey), b = keyPoint(T.toKey);
      if (!a || !b) { el.style.opacity = "0"; return; }

      // Escala: la imagen está dibujada para teclas de 289.6px de ancho
      // (siempre la de una tecla, también cuando toca el cierre).
      const sc = a.w / HAND.keyPx;
      const lx = a.w * 0.05, ly = a.w * 0.13; // cuánto se levanta (abajo-derecha, como en el original)
      const at = (p: { x: number; y: number }, s = 1, r = 0): Pose => ({ x: p.x, y: p.y, s, r });
      const lifted = (p: { x: number; y: number }, k = 1): Pose => ({ x: p.x + lx * k, y: p.y + ly * k, s: 1 + 0.06 * k, r: 0 });

      const e = performance.now() - T.pressAt;
      const I = T.interval;
      let pose: Pose;
      let down = false;

      const c = T.ctaAt >= 0 || (T.fromCta && T.isStart) ? ctaPoint() : null;
      if (c) lastCta = c;

      if (reduce) {
        pose = at(b);
      } else if (T.ctaAt >= 0) {
        // Cierre: entra desde abajo a la derecha (como al principio), baja y
        // toca "FOR FREE!" justo cuando el texto brilla; después se queda
        // apenas levantada encima.
        const p = c ?? lastCta;
        if (!p) { el.style.opacity = "0"; return; }
        const d = performance.now() - T.ctaAt;
        const I = CTA_TIMING.tap, descend = 150;
        const from: Pose = { x: p.x + 120 * sc * 4, y: window.innerHeight + 160, s: 1.12, r: -14 };
        if (d < I - descend) pose = mix(from, lifted(p), easeOutBack(seg(d, 250, I - descend)));
        else if (d < I) pose = mix(lifted(p), at(p), easeIn(seg(d, I - descend, I)));
        else if (d < I + 90) { pose = at(p); down = true; }
        else pose = mix(at(p), lifted(p, 0.8), easeOut(seg(d, I + 90, I + 260)));
      } else if (T.isStart && T.fromCta && lastCta) {
        // Vuelta siguiente: la mano no sale de la pantalla, baja desde el
        // cierre (ya desvanecido) hasta el primer dígito.
        const descend = Math.min(150, I * 0.2);
        if (e < I - descend) pose = mix(lifted(lastCta, 0.8), lifted(b), easeInOut(seg(e, 0, I - descend)));
        else pose = mix(lifted(b), at(b), easeIn(seg(e, I - descend, I)));
      } else if (T.doneAt >= 0) {
        // Apretó SEND: se queda un instante y se va hacia abajo.
        const d = performance.now() - T.doneAt;
        const away: Pose = { x: a.x + 120 * sc * 4, y: window.innerHeight + 200, s: 1.12, r: -12 };
        if (d < 70) { pose = at(a); down = true; }
        else if (d < 220) pose = mix(at(a), lifted(a, 0.8), easeOut(seg(d, 70, 220)));
        else pose = mix(lifted(a, 0.8), away, easeIn(seg(d, 470, 1170)));
      } else if (T.isStart) {
        // Entrada: desde abajo a la derecha, girada, con un pequeño rebote.
        const from: Pose = { x: b.x + 120 * sc * 4, y: window.innerHeight + 160, s: 1.12, r: -14 };
        const descend = Math.min(150, I * 0.2);
        if (e < I - descend) pose = mix(from, lifted(b), easeOutBack(seg(e, 0, Math.min(900, I - descend))));
        else pose = mix(lifted(b), at(b), easeIn(seg(e, I - descend, I)));
      } else {
        // Toque en `a` → sube → viaja a `b` → baja justo al llegar el próximo toque.
        const descend = Math.min(130, I * 0.3);
        if (e < 70) { pose = at(a); down = true; }
        else if (e < 200) pose = mix(at(a), lifted(a, 0.8), easeOut(seg(e, 70, 200)));
        else if (e < I - descend) pose = mix(lifted(a, 0.8), lifted(b), easeInOut(seg(e, 200, I - descend)));
        else pose = mix(lifted(b), at(b), easeIn(seg(e, I - descend, I)));
      }

      el.style.opacity = "1";
      el.style.width = `${HAND.w * sc}px`;
      el.style.transform =
        `translate(${pose.x - HAND.tipX * sc}px, ${pose.y - HAND.tipY * sc}px) rotate(${pose.r}deg) scale(${pose.s})`;
      if (down !== pressed) {
        pressed = down;
        el.classList.toggle("press", down);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [visible]);

  return (
    <>
      <style>{`
        .kiosk-tap-hand{position:fixed;left:0;top:0;z-index:2050;pointer-events:none;opacity:0;
          transform-origin:0 0;will-change:transform;height:auto;
          filter:drop-shadow(10px -14px 16px rgba(40,10,30,.22));transition:filter .14s,opacity .4s}
        .kiosk-tap-hand.press{filter:drop-shadow(2px -3px 4px rgba(40,10,30,.32))}
      `}</style>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={img}
        src={HAND_SRC}
        alt=""
        aria-hidden
        className="kiosk-tap-hand"
        style={visible ? undefined : { opacity: 0 }}
      />
    </>
  );
}
