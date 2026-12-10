"use client";

/* ══ Explosión "BIG DEALS" del modo atracción ════════════════════════════════
   Adaptación de big-deals-explosion.html (versión mejorada). Sale cuando la
   mano termina de marcar el número ("¡Ya participas!") y pasa por las TRES
   escenas seguidas, una cada `intervalo` ms:

     1. BIG DEALS ...... etiquetas rojas "DEALS", % y $ en 3D, y un $ y un %
                          gigantes que entran girando a los lados de "BIG".
     2. BIG SWEEPSTAKES  cae una caja de regalo, tiembla, se le va la tapa y
                          salen regalitos 3D con moño + confeti.
     3. BIG SAVING ..... billetes de $100 que salen disparados, se frenan con
                          el aire y caen aleteando (algunos doblados).

   Cada escena: destello, onda expansiva, chispas, confeti y un titular 3D
   dorado. Al salir el titular, lo que quedó cayendo se acelera para despejar
   la pantalla antes de la escena siguiente.

   Va FUERA del lienzo escalado (position: fixed, a pantalla completa): el
   canvas dibuja en píxeles reales y así se ve nítido en cualquier tablet.
   No recibe toques (pointer-events: none): el toque lo atrapa el marco. */

import React, { useEffect, useRef } from "react";

const BILL_FRONT = "/kiosk2026/bill-front.webp";
const BILL_BACK = "/kiosk2026/bill-back.webp";

type Escena = { lineas: readonly [string, string]; tipo?: "deals" | "regalo" };

export const BIG_DEALS = {
  billetes: 40, // billetes por explosión
  tamano: 100, // tamaño base de regalos, etiquetas y símbolos (px CSS)
  tamanoBillete: 170, // ancho del billete (px CSS): más grande que el resto a propósito
  fuerza: 1, // multiplica la velocidad de salida
  curvos: 40, // % de billetes que se doblan
  chispas: 50,
  confeti: 140, // papelitos por explosión
  intervalo: 5000, // ms entre escenas
  textos: [
    { lineas: ["BIG", "DEALS"], tipo: "deals" }, // etiquetas + % y $ en 3D
    { lineas: ["BIG", "SWEEPSTAKES"], tipo: "regalo" }, // sale de una caja de regalo
    { lineas: ["BIG", "SAVING"] }, // billetes
  ] as Escena[],
  coloresRegalos: [
    // [caja, listón]
    ["#e63946", "#f1faee"], ["#457b9d", "#ffd54a"], ["#2fbf5b", "#ffffff"],
    ["#8e44ad", "#ffd54a"], ["#f5b400", "#e63946"], ["#e8336d", "#ffffff"], ["#2a9d8f", "#f1faee"],
  ] as [string, string][],
  coloresConfeti: ["#ffd54a", "#f5b400", "#2fbf5b", "#1f7a3a", "#ffffff", "#e8336d", "#4aa8ff"],
};
/** Lo que dura la secuencia completa de las tres escenas, en ms. */
export const BIG_DEALS_TOTAL_MS = BIG_DEALS.textos.length * BIG_DEALS.intervalo;

const CONFIG = BIG_DEALS;
const MAX_BILLS = 160;
const MAX_CONF = 500;
const G = 900;
const FLUSH_G = 4200; // al salir el texto, todo lo que está en pantalla cae rápido

const CSS = `
  .kbd-root{position:fixed;inset:0;z-index:2100;pointer-events:none;transition:opacity .6s ease}
  .kbd-root[data-hidden="true"]{opacity:0}
  .kbd-canvas{position:absolute;inset:0;width:100%;height:100%}
  .kbd-head{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;perspective:900px}
  .kbd-wrap{text-align:center;transform-style:preserve-3d;opacity:0;will-change:transform,opacity}
  /* Sin -webkit-text-stroke: en Android no hay Arial Black y la letra de
     respaldo está hecha de piezas superpuestas; el stroke dibujaba el borde
     de cada pieza y se veían "trazos raros" adentro de las letras. El
     contorno claro sale de sombras en 8 direcciones, que no tienen ese
     problema. Archivo (cargada por la app) es el respaldo en la tablet. */
  .kbd-line{display:block;font-family:"Arial Black",var(--font-archivo),"Impact",sans-serif;font-weight:900;line-height:.92;letter-spacing:.02em;color:#ffd54a;
    text-shadow:2px 0 0 #fff6cf,-2px 0 0 #fff6cf,0 -2px 0 #fff6cf,1.4px 1.4px 0 #fff6cf,-1.4px 1.4px 0 #fff6cf,1.4px -1.4px 0 #fff6cf,-1.4px -1.4px 0 #fff6cf,0 1px 0 #e9b322,0 2px 0 #dca516,0 3px 0 #cf970c,0 4px 0 #c28a05,0 5px 0 #b57e02,0 6px 0 #a87200,0 7px 0 #9a6700,0 8px 0 #8c5c00,
      0 14px 18px rgba(0,0,0,.55),0 0 40px rgba(255,200,60,.35)}
  .kbd-big{font-size:var(--s1)}
  .kbd-word{font-size:var(--s2)}
  .kbd-wrap.in{animation:kbdIn .7s cubic-bezier(.2,1.5,.4,1) forwards,kbdFloat 2.4s ease-in-out .7s infinite alternate}
  .kbd-wrap.out{animation:kbdOut .45s ease-in forwards}
  @keyframes kbdIn{0%{opacity:0;transform:translateZ(-600px) rotateX(75deg) scale(.3)}60%{opacity:1}100%{opacity:1;transform:translateZ(0) rotateX(0) scale(1)}}
  @keyframes kbdFloat{0%{opacity:1;transform:rotateY(-10deg) rotateX(6deg)}100%{opacity:1;transform:rotateY(10deg) rotateX(-4deg)}}
  @keyframes kbdOut{0%{opacity:1;transform:scale(1)}100%{opacity:0;transform:translateZ(300px) scale(1.6)}}
`;

type Kind = "tag" | "pct" | "dol" | null;
type Piece = {
  x: number; y: number; vx: number; vy: number; sc: number; p: number;
  drag: number; term: number; swA: number; swF: number;
  rx: number; ry: number; rz: number; wx: number; wy: number; wz: number;
  tx: number; ty: number; tz: number;
  gift: boolean; kind: Kind; gc: number; curved: boolean;
  bendK: number; wave: number; waveS: number; bendF: number; flush?: boolean;
};
type Spark = { x: number; y: number; vx: number; vy: number; life: number; t: number; w: number };
type Ring = { x: number; y: number; t: number; max: number };
type Flash = { x: number; y: number; t: number };
type Conf = {
  x: number; y: number; vx: number; vy: number; w: number; h: number; col: string; dark: string;
  a: number; wa: number; f: number; wf: number; drag: number; term: number; swA: number; swF: number; p: number; flush?: boolean;
};
type Lid = { init?: boolean; x: number; y: number; vx: number; vy: number; a: number; va: number };
type Box = { t: number; S: number; pop: number; x: number; ty: number; lid: Lid };
type Hero = { ch: "$" | "%"; side: number; x: number; y: number; S: number; t: number; out: number };
type C2 = HTMLCanvasElement;
type GlyphTex = { face: C2; side: C2; dark: C2 };

/** Como `arr = arr.filter(keep)` pero en el mismo arreglo: no deja basura por
    cuadro (menos pausas del recolector de memoria en la tablet). */
const compact = <T,>(arr: T[], keep: (x: T) => boolean) => {
  let j = 0;
  for (let i = 0; i < arr.length; i++) if (keep(arr[i])) arr[j++] = arr[i];
  arr.length = j;
};

/** Color de cada chispa según su brillo (0..60): calculados una sola vez. */
const SPARK_COL = Array.from({ length: 61 }, (_, i) => `rgb(255,${190 + i},90)`);

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const sgn = () => (Math.random() < 0.5 ? -1 : 1);
const shadeColor = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${((n >> 16) * 0.6) | 0},${(((n >> 8) & 255) * 0.6) | 0},${((n & 255) * 0.6) | 0})`;
};
const darken = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${((n >> 16) * k) | 0},${(((n >> 8) & 255) * k) | 0},${((n & 255) * k) | 0})`;
};
const rot = (x: number, y: number, z: number, rx: number, ry: number, rz: number) => {
  let c = Math.cos(rx), s = Math.sin(rx), t = y * c - z * s;
  z = y * s + z * c; y = t;
  c = Math.cos(ry); s = Math.sin(ry); t = x * c + z * s; z = -x * s + z * c; x = t;
  c = Math.cos(rz); s = Math.sin(rz); t = x * c - y * s; y = x * s + y * c; x = t;
  return [x, y, z];
};
const ease = (p: number) => 1 - Math.pow(1 - p, 3);
const bounce = (p: number) => {
  const n = 7.5625, d = 2.75;
  if (p < 1 / d) return n * p * p;
  if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75;
  if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375;
  return n * (p -= 2.625 / d) * p + 0.984375;
};
const backOut = (p: number) => { const c = 2.2; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
const loadImg = (url: string) =>
  new Promise<HTMLImageElement | null>((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = url;
  });
const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
};
/** Silueta negra de una textura, para sombrear respetando la transparencia. */
const darkOf = (src: C2) => {
  const c = canvas(src.width, src.height), g = c.getContext("2d")!;
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = "source-in"; g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height);
  return c;
};

/* Caras del cubo de regalo: normal, eje u, eje v, ¿es tapa (1) o fondo (2)? */
const FACES: [number[], number[], number[], number][] = [
  [[0, 0, 1], [1, 0, 0], [0, 1, 0], 0], [[0, 0, -1], [-1, 0, 0], [0, 1, 0], 0],
  [[1, 0, 0], [0, 0, -1], [0, 1, 0], 0], [[-1, 0, 0], [0, 0, 1], [0, 1, 0], 0],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1], 1], [[0, 1, 0], [1, 0, 0], [0, 0, -1], 2],
];
const LIGHT = (() => { const l = [-0.4, -0.7, 0.6], m = Math.hypot(...l); return l.map((v) => v / m); })();
const GIFT_K = 0.75, TAG_H = 1.15, TAG_R = 0.45, GLYPH_K = 0.75;

/** Familia para los símbolos del canvas: Arial Black y, donde no exista
    (Android), la Archivo que carga la app. El canvas no lee variables CSS,
    así que se resuelve el nombre real de la fuente. */
let heavyFamily = "'Arial Black', Impact, sans-serif";
function resolveHeavyFamily() {
  const archivo = getComputedStyle(document.documentElement).getPropertyValue("--font-archivo").trim()
    || getComputedStyle(document.body).getPropertyValue("--font-archivo").trim();
  heavyFamily = archivo ? `'Arial Black', ${archivo}, Impact, sans-serif` : heavyFamily;
}

type Engine = { playAll: () => void; destroy: () => void };

/**
 * Motor de la explosión: el del HTML original, encapsulado. El bucle de
 * dibujo solo corre mientras hay algo en pantalla.
 * `shakeTarget`: elemento que se sacude al explotar (la pantalla del kiosco).
 */
function createEngine(
  cv: HTMLCanvasElement,
  head: HTMLDivElement,
  lBig: HTMLSpanElement,
  lWord: HTMLSpanElement,
  shakeTarget: () => Element | null,
  dimTarget: () => Element | null,
): Engine {
  const ctx = cv.getContext("2d")!;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const lowEnd = (navigator.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory || 8) <= 4;
  const size = CONFIG.tamano;
  const billSize = CONFIG.tamanoBillete;
  let W = 0, H = 0, DPR = 1, N_STRIPS = 16, BOW_LAYERS = 8, GLYPH_LAYERS = 18;
  let destroyed = false;

  /* ── Texturas ── */
  const tex: { front: C2 | null; back: C2 | null; w: number } = { front: null, back: null, w: 0 };
  let srcF: HTMLImageElement | null = null, srcB: HTMLImageElement | null = null, ratio = 2.353;
  const bake = () => {
    if (!srcF) return;
    const tw = Math.ceil(billSize * 1.2 * DPR), th = Math.ceil(tw / ratio);
    if (tex.w === tw) return;
    tex.w = tw;
    const mk = (img: HTMLImageElement, mirror: boolean) => {
      const c = canvas(tw, th), g = c.getContext("2d")!;
      g.imageSmoothingQuality = "high";
      if (mirror) { g.translate(tw, 0); g.scale(-1, 1); }
      g.drawImage(img, 0, 0, tw, th);
      return c;
    };
    tex.front = mk(srcF, false);
    tex.back = mk(srcB || srcF, true);
  };

  // Regalitos 3D: un lado (listón vertical), la tapa y el fondo (listón en cruz).
  let giftTex: { px: number; side: C2; top: C2; bottom: C2 }[] = [];
  const bakeGift = () => {
    const px = Math.ceil(size * GIFT_K * 1.15 * DPR);
    if (giftTex.length && giftTex[0].px === px) return;
    giftTex = CONFIG.coloresRegalos.map(([boxCol, rib]) => {
      const mk = (top: boolean, bottom = false) => {
        const c = canvas(px, px), g = c.getContext("2d")!, bw = px * 0.2, e = Math.max(1, px * 0.03);
        g.fillStyle = boxCol; g.fillRect(0, 0, px, px);
        g.fillStyle = rib; g.fillRect((px - bw) / 2, 0, bw, px);
        if (top) {
          g.fillRect(0, (px - bw) / 2, px, bw);
          if (bottom) { g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(0, 0, px, px); }
          g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.arc(px / 2, px / 2, bw * 0.75, 0, Math.PI * 2); g.fill();
          g.fillStyle = rib; g.beginPath(); g.arc(px / 2, px / 2, bw * 0.55, 0, Math.PI * 2); g.fill();
        } else {
          g.fillStyle = "rgba(0,0,0,.22)"; g.fillRect(0, 0, px, px * 0.2); // borde de la tapa
          g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(0, 0, px, e * 1.5);
        }
        g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = e; g.strokeRect(e / 2, e / 2, px - e, px - e);
        return c;
      };
      return { px, side: mk(false), top: mk(true), bottom: mk(true, true) };
    });
  };

  // Etiquetas de oferta y símbolos 3D (escena DEALS).
  let dealTex: { th: number; tagF: C2; tagB: C2; tagFD: C2; tagBD: C2; pct: GlyphTex; dol: GlyphTex } | null = null;
  const bakeDeals = () => {
    const th = Math.ceil(size * TAG_H * 1.15 * DPR), tw = Math.ceil(th * TAG_R);
    if (dealTex && dealTex.th === th) return;
    // Etiqueta roja con aro y "DEALS" en amarillo
    const tag = () => {
      const c = canvas(tw, th), g = c.getContext("2d")!;
      const top = th * 0.24, cut = tw * 0.3, hx = tw / 2, hy = top + tw * 0.22;
      g.fillStyle = "#ee1c25";
      g.beginPath(); g.moveTo(cut, top); g.lineTo(tw - cut, top); g.lineTo(tw, top + cut);
      g.lineTo(tw, th); g.lineTo(0, th); g.lineTo(0, top + cut); g.closePath(); g.fill();
      g.globalCompositeOperation = "destination-out";
      g.beginPath(); g.arc(hx, hy, tw * 0.09, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = "source-over";
      g.strokeStyle = "#ee1c25"; g.lineWidth = tw * 0.07;
      g.beginPath(); g.ellipse(hx, top * 0.55, tw * 0.3, top * 0.48, 0, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = "#ffffff"; g.lineWidth = tw * 0.04;
      g.beginPath(); g.arc(hx, hy, tw * 0.11, 0, Math.PI * 2); g.stroke();
      g.save(); g.translate(tw * 0.52, (top + cut + th) / 2 + th * 0.03); g.rotate(-Math.PI / 2);
      g.fillStyle = "#ffe500"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = `italic 900 ${Math.round(tw * 0.62)}px Impact, ${heavyFamily}`;
      g.fillText("DEALS", 0, 0, (th - top - cut) * 0.88); g.restore();
      return c;
    };
    // Reverso también con "DEALS", espejado para que se lea derecho al voltearse.
    const tf = tag(), tb = canvas(tw, th);
    { const g = tb.getContext("2d")!; g.translate(tw, 0); g.scale(-1, 1); g.drawImage(tf, 0, 0); }
    // Símbolos extruidos: cara clara y costado oscuro.
    const gpx = Math.ceil(size * GLYPH_K * 1.15 * DPR);
    const glyph = (ch: string, face1: string, face2: string, side: string): GlyphTex => {
      const mk = (fill: "face" | "side") => {
        const c = canvas(gpx, gpx), g = c.getContext("2d")!;
        g.font = `900 ${Math.round(gpx * 0.9)}px ${heavyFamily}`;
        g.textAlign = "center"; g.textBaseline = "middle";
        if (fill === "face") {
          const gr = g.createLinearGradient(0, 0, 0, gpx); gr.addColorStop(0, face1); gr.addColorStop(1, face2);
          // Trazo primero y relleno encima: así no se ven las líneas internas
          // de las letras hechas de piezas superpuestas (fuentes de Android).
          g.lineWidth = gpx * 0.04; g.strokeStyle = "rgba(255,255,255,.7)"; g.strokeText(ch, gpx / 2, gpx * 0.55);
          g.fillStyle = gr; g.fillText(ch, gpx / 2, gpx * 0.55);
        } else { g.fillStyle = side; g.fillText(ch, gpx / 2, gpx * 0.55); }
        return c;
      };
      const face = mk("face");
      return { face, side: mk("side"), dark: darkOf(face) };
    };
    dealTex = {
      th, tagF: tf, tagB: tb, tagFD: darkOf(tf), tagBD: darkOf(tb),
      pct: glyph("%", "#ff5a4e", "#d40f1a", "#7a0610"),
      dol: glyph("$", "#fff1a8", "#f0b414", "#8a5a00"),
    };
  };

  const resize = () => {
    W = innerWidth; H = innerHeight;
    // Resolución del canvas: a pantalla completa, x2 era el mayor costo en la
    // tablet. 1.25 sigue nítido en movimiento y pinta ~60% menos píxeles.
    DPR = Math.min(devicePixelRatio || 1, lowEnd ? 1 : 1.25);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    N_STRIPS = W < 600 || lowEnd ? 8 : 10;
    BOW_LAYERS = W < 600 || lowEnd ? 5 : 8;
    GLYPH_LAYERS = W < 600 || lowEnd ? 10 : 18;
    bake(); bakeGift(); bakeDeals();
  };

  /* ── Partículas ── */
  let bills: Piece[] = [], sparks: Spark[] = [], rings: Ring[] = [], flashes: Flash[] = [], confs: Conf[] = [];
  let box: Box | null = null;
  let heroes: Hero[] = [];

  /** `noBills`: solo destello, chispas y confeti (el toque del cierre). */
  const explode = (ox: number, oy: number, regalo: boolean, deals: boolean, noBills = false) => {
    const k = CONFIG.fuerza * (W < 600 ? 0.75 : 1);
    const less = (reduceMotion ? 0.4 : 1) * (lowEnd ? 0.7 : 1);
    let nB = noBills ? 0 : Math.round(CONFIG.billetes * (W < 600 ? 0.7 : 1) * less);
    flashes.push({ x: ox, y: oy, t: 0 });
    rings.push({ x: ox, y: oy, t: 0, max: Math.max(W, H) * 0.35 });
    rings.push({ x: ox, y: oy, t: -0.08, max: Math.max(W, H) * 0.22 });
    for (let i = 0; i < CONFIG.chispas; i++) {
      const a = rnd(0, Math.PI * 2), v = rnd(500, 1300) * k;
      sparks.push({ x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.35, 0.8), t: 0, w: rnd(1.5, 3) });
    }
    // En el regalo: regalitos y confeti (sin billetes).
    const nG = regalo ? Math.round(nB * 0.4) : 0;
    if (regalo) nB = nG;
    // En DEALS: sin billetes, solo etiquetas, % y $.
    const extra: Kind[] = [];
    if (deals) {
      const m = (W < 600 ? 0.6 : 1) * (lowEnd ? 0.8 : 1);
      for (let i = 0; i < Math.round(10 * m); i++) extra.push("tag");
      for (let i = 0; i < Math.round(10 * m); i++) extra.push("pct");
      for (let i = 0; i < Math.round(5 * m); i++) extra.push("dol");
      nB = extra.length;
    }
    for (let i = 0; i < nB; i++) {
      const gift = i < nG, kind: Kind = deals && i < extra.length ? extra[i] : null;
      // Más hacia arriba: un estallido que sube y luego llueve.
      const a = -Math.PI / 2 + rnd(-1, 1) * rnd(0.3, 1.7);
      const v = rnd(700, 1700) * k;
      const piece: Piece = {
        x: ox + rnd(-10, 10), y: oy + rnd(-10, 10),
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - rnd(0, 200) * k,
        sc: rnd(0.75, 1.15), p: rnd(0, 6.28),
        drag: rnd(1.4, 2.2), term: rnd(70, 150), swA: rnd(30, 80), swF: rnd(1.2, 2.4),
        rx: rnd(0, 6.28), ry: rnd(0, 6.28), rz: rnd(0, 6.28),
        wx: rnd(6, 16) * sgn(), wy: rnd(6, 16) * sgn(), wz: rnd(3, 10) * sgn(),
        tx: rnd(0.5, 3) * sgn(), ty: rnd(0.3, 2.5) * sgn(), tz: rnd(0.2, 1.5) * sgn(),
        gift, kind, gc: (Math.random() * CONFIG.coloresRegalos.length) | 0,
        curved: !gift && !kind && Math.random() * 100 < CONFIG.curvos,
        bendK: rnd(0.15, 0.45), wave: rnd(0, 6.28), waveS: rnd(2, 4.5), bendF: rnd(0.4, 1),
      };
      if (gift) { piece.drag = rnd(1.1, 1.6); piece.term = rnd(280, 420); } // las cajas pesan más que el papel
      if (kind === "tag") piece.term = rnd(150, 230);
      if (kind === "pct" || kind === "dol") { piece.drag = rnd(1.1, 1.6); piece.term = rnd(260, 380); }
      bills.push(piece);
    }
    const nC = Math.round(CONFIG.confeti * (regalo ? 1.4 : 1) * (W < 600 ? 0.6 : 1) * less);
    for (let i = 0; i < nC; i++) {
      const a = rnd(0, Math.PI * 2), v = rnd(300, 1500) * k;
      const col = CONFIG.coloresConfeti[(Math.random() * CONFIG.coloresConfeti.length) | 0];
      confs.push({
        x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - rnd(100, 400) * k,
        w: rnd(6, 11), h: rnd(3, 6), col, dark: shadeColor(col),
        a: rnd(0, 6.28), wa: rnd(-12, 12), f: rnd(0, 6.28), wf: rnd(6, 14),
        drag: rnd(2.2, 3.4), term: rnd(60, 120), swA: rnd(20, 60), swF: rnd(2, 5), p: rnd(0, 6.28),
      });
    }
    if (bills.length > MAX_BILLS) bills.splice(0, bills.length - MAX_BILLS);
    if (confs.length > MAX_CONF) confs.splice(0, confs.length - MAX_CONF);
    start();
  };

  /* ── Dibujo de cada pieza ── */
  const drawTag = (b: Piece) => {
    if (!dealTex) return;
    const h = size * TAG_H * b.sc, w = h * TAG_R;
    const ex = rot(1, 0, 0, b.rx, b.ry, b.rz), ey = rot(0, 1, 0, b.rx, b.ry, b.rz), nz = rot(0, 0, 1, b.rx, b.ry, b.rz)[2];
    ctx.setTransform(DPR * ex[0], DPR * ex[1], DPR * ey[0], DPR * ey[1], DPR * b.x, DPR * b.y);
    const back = nz < 0;
    ctx.drawImage(back ? dealTex.tagB : dealTex.tagF, -w / 2, -h / 2, w, h);
    const sh = (1 - Math.abs(nz)) * 0.45;
    if (sh > 0.02) { ctx.globalAlpha = sh; ctx.drawImage(back ? dealTex.tagBD : dealTex.tagFD, -w / 2, -h / 2, w, h); ctx.globalAlpha = 1; }
  };

  const drawGlyph = (b: Piece, T: GlyphTex) => {
    const s2 = size * GLYPH_K * b.sc, depth = s2 * 0.22;
    const ex = rot(1, 0, 0, b.rx, b.ry, b.rz), ey = rot(0, 1, 0, b.rx, b.ry, b.rz), N = rot(0, 0, 1, b.rx, b.ry, b.rz);
    // Más capas cuanto más de lado está, para que el costado se vea sólido.
    const n = Math.min(GLYPH_LAYERS, Math.max(4, Math.ceil((depth * Math.hypot(N[0], N[1])) / 1.2) + 2)), front = N[2] > 0;
    for (let j = 0; j < n; j++) {
      const k = front ? j : n - 1 - j; // de atrás hacia adelante
      const d = (k / (n - 1) - 0.5) * depth;
      ctx.setTransform(DPR * ex[0], DPR * ex[1], DPR * ey[0], DPR * ey[1], DPR * (b.x + N[0] * d), DPR * (b.y + N[1] * d));
      const cap = j === n - 1;
      ctx.drawImage(cap ? T.face : T.side, -s2 / 2, -s2 / 2, s2, s2);
      if (cap) {
        const sh = (1 - Math.abs(N[2])) * 0.5;
        if (sh > 0.02) { ctx.globalAlpha = sh; ctx.drawImage(T.dark, -s2 / 2, -s2 / 2, s2, s2); ctx.globalAlpha = 1; }
      }
    }
  };

  // Moño estilo listón: cada lazo es una gota hueca repetida en capas a lo
  // ancho del listón, con las capas de las orillas más oscuras.
  const teardrop = (L: number) => {
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -L / 2);
    ctx.arc(-L / 2, -L / 2, L / 2, 0, Math.PI / 2, true); ctx.closePath();
  };
  const drawBow = (b: Piece, a: number, rib: string, edge: string) => {
    const R = (x: number, y: number, z: number) => rot(x, y, z, b.rx, b.ry, b.rz);
    const Nt = R(0, -1, 0), U = R(1, 0, 0), V = R(0, 0, 1);
    const cx = b.x + Nt[0] * a, cy = b.y + Nt[1] * a;
    const L = a * 0.85, band = a * 0.42, lw = Math.max(1.5, a * 0.075);
    // Puntas del listón sobre la tapa, con corte en V.
    ctx.setTransform(DPR * U[0], DPR * U[1], DPR * V[0], DPR * V[1], DPR * cx, DPR * cy);
    ctx.lineWidth = lw * 0.6; ctx.strokeStyle = edge; ctx.fillStyle = darken(rib, 0.88);
    for (const [dx, dz] of [[1, 0.55], [-1, -0.55]]) {
      ctx.save(); ctx.rotate(Math.atan2(dz, dx));
      const tl = a * 1.0, tw = a * 0.3;
      ctx.beginPath(); ctx.moveTo(0, -tw / 2); ctx.lineTo(tl, -tw / 2); ctx.lineTo(tl - tw * 0.45, 0);
      ctx.lineTo(tl, tw / 2); ctx.lineTo(0, tw / 2); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // Lazos: plano (U, arriba) extruido a lo largo de V.
    const n = BOW_LAYERS, front = V[2] > 0;
    for (let j = 0; j < n; j++) {
      const k = front ? j : n - 1 - j;
      const off = (k / (n - 1) - 0.5) * band;
      const ox = cx + V[0] * off, oy = cy + V[1] * off;
      ctx.setTransform(DPR * U[0], DPR * U[1], -DPR * Nt[0], -DPR * Nt[1], DPR * ox, DPR * oy);
      ctx.strokeStyle = k === 0 || k === n - 1 ? edge : rib;
      ctx.lineWidth = lw;
      for (const sx of [1, -1]) {
        ctx.save(); ctx.scale(sx, 1); ctx.rotate(-0.25); teardrop(L); ctx.stroke(); ctx.restore();
      }
    }
    // Nudo
    ctx.setTransform(DPR, 0, 0, DPR, DPR * (cx + Nt[0] * a * 0.06), DPR * (cy + Nt[1] * a * 0.06));
    ctx.fillStyle = rib; ctx.strokeStyle = edge; ctx.lineWidth = lw * 0.6;
    ctx.beginPath(); ctx.arc(0, 0, a * 0.14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  };

  const drawGift = (b: Piece) => {
    const [boxCol, rib] = CONFIG.coloresRegalos[b.gc];
    const a = (size * GIFT_K * b.sc) / 2, T = giftTex[b.gc], edge = darken(boxCol, 0.4);
    if (!T) return;
    const topUp = rot(0, -1, 0, b.rx, b.ry, b.rz)[2] > 0;
    if (!topUp) drawBow(b, a, rib, edge); // moño detrás de la caja
    for (const [n, u, v, top] of FACES) {
      const N = rot(n[0], n[1], n[2], b.rx, b.ry, b.rz);
      if (N[2] <= 0) continue; // cara de espaldas
      const U = rot(u[0], u[1], u[2], b.rx, b.ry, b.rz), V = rot(v[0], v[1], v[2], b.rx, b.ry, b.rz);
      const ox = b.x + (N[0] - U[0] - V[0]) * a, oy = b.y + (N[1] - U[1] - V[1]) * a;
      ctx.setTransform(DPR * U[0], DPR * U[1], DPR * V[0], DPR * V[1], DPR * ox, DPR * oy);
      ctx.drawImage(top === 1 ? T.top : top === 2 ? T.bottom : T.side, 0, 0, 2 * a + 0.5, 2 * a + 0.5);
      const lit = N[0] * LIGHT[0] + N[1] * LIGHT[1] + N[2] * LIGHT[2];
      const sh = (1 - Math.max(0, lit)) * 0.5;
      if (sh > 0.02) { ctx.fillStyle = "#000"; ctx.globalAlpha = sh; ctx.fillRect(0, 0, 2 * a + 0.5, 2 * a + 0.5); ctx.globalAlpha = 1; }
    }
    if (topUp) drawBow(b, a, rib, edge);
  };

  const drawPiece = (b: Piece, t: number) => {
    if (b.gift) return drawGift(b);
    if (b.kind === "tag") return drawTag(b);
    if (b.kind === "pct") return dealTex && drawGlyph(b, dealTex.pct);
    if (b.kind === "dol") return dealTex && drawGlyph(b, dealTex.dol);
    // Billete
    const w = billSize * b.sc, h = w / ratio;
    const ex = rot(1, 0, 0, b.rx, b.ry, b.rz), ey = rot(0, 1, 0, b.rx, b.ry, b.rz);
    const nz = rot(0, 0, 1, b.rx, b.ry, b.rz)[2];
    const img = nz < 0 ? tex.back : tex.front;
    if (!img) return;
    const shadeBase = (1 - Math.abs(nz)) * 0.35;
    const A = DPR * ex[0], B = DPR * ex[1], C = DPR * ey[0], D = DPR * ey[1], E = DPR * b.x, F = DPR * b.y;
    if (!b.curved) {
      ctx.setTransform(A, B, C, D, E, F);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      if (shadeBase > 0.02) { ctx.fillStyle = "#000"; ctx.globalAlpha = shadeBase; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.globalAlpha = 1; }
      return;
    }
    const bend = h * b.bendK * (0.4 + 0.6 * Math.abs(Math.sin(t * b.bendF + b.p)));
    const n = N_STRIPS, sw = w / n, srcW = img.width / n;
    const off = (u: number) => Math.sin(u * Math.PI * 1.2 + b.wave) * bend * (0.3 + 0.7 * Math.sin(u * Math.PI));
    let y0 = off(0);
    for (let i = 0; i < n; i++) {
      const y1 = off((i + 1) / n), k = (y1 - y0) / sw;
      const tx = -w / 2 + i * sw, ty = y0 - h / 2;
      ctx.setTransform(A + C * k, B + D * k, C, D, A * tx + C * ty + E, B * tx + D * ty + F);
      ctx.drawImage(img, i * srcW, 0, srcW, img.height, 0, 0, sw + 0.6, h);
      const shade = k * 0.7 + shadeBase;
      if (Math.abs(shade) > 0.02) {
        // Mismo sombreado que un rgba() por tira, sin armar un texto de color cada vez.
        ctx.fillStyle = shade > 0 ? "#000" : "#fff";
        ctx.globalAlpha = shade > 0 ? Math.min(shade, 0.6) : Math.min(-shade * 0.6, 0.3);
        ctx.fillRect(0, 0, sw + 0.6, h);
        ctx.globalAlpha = 1;
      }
      y0 = y1;
    }
  };

  /* ── Caja de regalo grande (escena SWEEPSTAKES) ── */
  const drawLid = (S: number) => {
    const lw = S * 1.12, lh = S * 0.24;
    ctx.fillStyle = "#e8394a"; ctx.beginPath(); ctx.roundRect(-lw / 2, -lh, lw, lh, S * 0.04); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect(-lw / 2 + 4, -lh + 4, lw - 8, lh * 0.25);
    ctx.fillStyle = "#ffd54a"; ctx.fillRect(-S * 0.09, -lh, S * 0.18, lh);
    ctx.fillStyle = "#f5b400";
    for (const sx of [-1, 1]) {
      ctx.save(); ctx.translate(sx * S * 0.15, -lh - S * 0.08); ctx.rotate(sx * 0.5);
      ctx.beginPath(); ctx.ellipse(0, 0, S * 0.17, S * 0.09, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#c78a00"; ctx.beginPath(); ctx.ellipse(sx * -S * 0.02, 0, S * 0.08, S * 0.035, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f5b400"; ctx.restore();
    }
    ctx.fillStyle = "#ffd54a"; ctx.beginPath(); ctx.arc(0, -lh - S * 0.05, S * 0.07, 0, Math.PI * 2); ctx.fill();
  };
  const drawBox = (dt: number) => {
    if (!box) return;
    box.t += dt;
    const S = box.S, t = box.t;
    let y = box.ty, rotA = 0, sx = 1, sy = 1, alpha = 1, scale = 1;
    if (t < 0.5) y = -S + (box.ty + S) * bounce(t / 0.5);
    else if (t < box.pop) {
      const k = (t - 0.5) / (box.pop - 0.5);
      rotA = Math.sin(t * 38) * 0.07 * (0.3 + k);
      sx = 1 + Math.sin(t * 30) * 0.03 * k; sy = 1 - Math.sin(t * 30) * 0.03 * k;
    } else {
      const k = Math.min((t - box.pop) / 0.6, 1);
      sx = 1 + Math.sin(k * Math.PI) * 0.12; sy = 1 - Math.sin(k * Math.PI) * 0.1;
      scale = 1 - ease(k) * 0.5; alpha = 1 - ease(k);
    }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.translate(box.x, y); ctx.rotate(rotA); ctx.scale(sx * scale, sy * scale);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#b51f2f"; ctx.beginPath(); ctx.roundRect(-S / 2, -S * 0.8, S, S * 0.8, S * 0.04); ctx.fill();
    ctx.fillStyle = "#d62839"; ctx.fillRect(-S / 2, -S * 0.8, S * 0.62, S * 0.8);
    ctx.fillStyle = "#ffd54a"; ctx.fillRect(-S * 0.09, -S * 0.8, S * 0.18, S * 0.8);
    ctx.fillStyle = "rgba(0,0,0,.12)"; ctx.fillRect(-S / 2, -S * 0.8, S, S * 0.06);
    if (t < box.pop) { ctx.translate(0, -S * 0.8); drawLid(S); }
    ctx.globalAlpha = 1;
    if (t >= box.pop) {
      const L = box.lid;
      if (!L.init) { L.init = true; L.x = box.x; L.y = box.ty - S * 0.8; L.vx = rnd(-200, 200); L.vy = -1300; L.a = 0; L.va = rnd(-9, 9); }
      L.vy += G * 1.3 * dt; L.x += L.vx * dt; L.y += L.vy * dt; L.a += L.va * dt;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.translate(L.x, L.y); ctx.rotate(L.a); drawLid(S);
      if (L.y > H + S * 2 && t > box.pop + 0.6) box = null;
    }
  };

  /* ── Resplandores pintados una sola vez ──
     El degradado radial se dibuja a opacidad 1 en una imagen y después se
     estampa con globalAlpha: da el mismo resultado que crear el degradado con
     esa opacidad en cada cuadro, sin el costo de armarlo cada vez. */
  const glowSprite = (stops: [number, string][]) => {
    const R = 256, c = canvas(R * 2, R * 2), g = c.getContext("2d")!;
    const gr = g.createRadialGradient(R, R, 0, R, R, R);
    for (const [o, col] of stops) gr.addColorStop(o, col);
    g.fillStyle = gr; g.fillRect(0, 0, R * 2, R * 2);
    return c;
  };
  const FLASH_SPRITE = glowSprite([[0, "rgba(255,250,220,1)"], [0.4, "rgba(255,200,80,.6)"], [1, "rgba(255,160,40,0)"]]);
  const HERO_GLOW: Record<string, C2> = {
    $: glowSprite([[0, "rgba(255,210,80,1)"], [1, "rgba(0,0,0,0)"]]),
    "%": glowSprite([[0, "rgba(255,70,50,1)"], [1, "rgba(0,0,0,0)"]]),
  };

  /* ── $ y % gigantes a los lados de "BIG" (escena DEALS) ── */
  let layout = { s1: 100, s2: 140 };
  /* `dirty`: la capa `shine` hay que volver a pintarla (al crearla y en el
     cuadro en que termina el barrido, para borrarlo). Fuera del barrido no se
     toca: así no se sube una textura nueva a la GPU en cada cuadro. */
  const heroCache: Record<string, { face: C2; side: C2; shine: C2; dirty: boolean }> = {};
  const heroTex = (ch: string, px: number) => {
    const key = ch + px;
    if (heroCache[key]) return heroCache[key];
    const pal = ch === "$" ? ["#fff6c4", "#ffd54a", "#e09a00", "#7a4a00"] : ["#ff8a80", "#ff3b30", "#c40812", "#5e0308"];
    const mk = (kind: "face" | "side") => {
      const c = canvas(px, px), g = c.getContext("2d")!;
      g.font = `900 ${Math.round(px * 0.88)}px ${heavyFamily}`;
      g.textAlign = "center"; g.textBaseline = "middle";
      if (kind === "face") {
        const gr = g.createLinearGradient(0, px * 0.1, 0, px * 0.9);
        gr.addColorStop(0, pal[0]); gr.addColorStop(0.45, pal[1]); gr.addColorStop(1, pal[2]);
        // Trazo primero y relleno encima (ver arriba).
        g.lineWidth = px * 0.05; g.strokeStyle = "rgba(255,255,255,.85)"; g.strokeText(ch, px / 2, px * 0.54);
        g.fillStyle = gr; g.fillText(ch, px / 2, px * 0.54);
      } else { g.fillStyle = pal[3]; g.fillText(ch, px / 2, px * 0.54); }
      return c;
    };
    return (heroCache[key] = { face: mk("face"), side: mk("side"), shine: canvas(px, px), dirty: true });
  };
  const spawnHeroes = () => {
    const S = layout.s1 * 1.35;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `900 ${layout.s1}px ${heavyFamily}`;
    const bigW = ctx.measureText("BIG").width * 1.04;
    const total = (layout.s1 + layout.s2) * 0.92;
    const cy = H / 2 - total / 2 + layout.s1 * 0.46;
    const gap = S * 0.62 + bigW / 2;
    heroes = [
      { ch: "$", side: -1, x: W / 2 - gap, y: cy, S, t: -0.25, out: -1 },
      { ch: "%", side: 1, x: W / 2 + gap, y: cy, S, t: -0.4, out: -1 },
    ];
    start();
  };
  const drawHero = (h: Hero, dt: number, now: number) => {
    h.t += dt;
    if (h.t < 0) return;
    if (h.out >= 0) h.out += dt;
    const t = h.t, ENTRY = 0.8;
    let x = h.x, y = h.y, ry: number, rx: number, sc: number, alpha = 1;
    if (t < ENTRY) {
      // Entra volando desde su lado, girando dos vueltas, y frena con rebote.
      const p = t / ENTRY, e = 1 - Math.pow(1 - p, 3);
      x = h.x + h.side * (1 - e) * W * 0.45;
      y = h.y - Math.sin(p * Math.PI) * h.S * 0.5;
      ry = (1 - e) * Math.PI * 4 * h.side; rx = (1 - e) * 0.6;
      sc = 0.25 + 0.75 * backOut(Math.min(p * 1.15, 1));
    } else {
      // Flota balanceándose en 3D.
      const u = t - ENTRY;
      ry = Math.sin(u * 1.7 + (h.side > 0 ? 1.2 : 0)) * 0.6;
      rx = Math.sin(u * 1.2) * 0.18;
      y = h.y + Math.sin(u * 2.2 + h.side) * h.S * 0.05;
      sc = 1 + Math.sin(u * 3.1) * 0.025;
    }
    if (h.out >= 0) { const p = Math.min(h.out / 0.45, 1); sc *= 1 + p * 0.8; alpha = 1 - p; ry += p * 3 * h.side; }
    if (alpha <= 0) return;
    const S = h.S * sc, depth = S * 0.2, px = Math.ceil(h.S * 1.15 * DPR);
    const T = heroTex(h.ch, px);
    const ex = rot(1, 0, 0, rx, ry, 0), ey = rot(0, 1, 0, rx, ry, 0), N = rot(0, 0, 1, rx, ry, 0);
    ctx.globalAlpha = alpha;
    // Resplandor pulsante detrás.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    const pulse = 0.35 + 0.15 * Math.sin((now / 1000) * 4 + h.side), R = S * 0.95 * DPR;
    ctx.globalAlpha = alpha * pulse;
    ctx.drawImage(HERO_GLOW[h.ch], x * DPR - R, y * DPR - R, R * 2, R * 2);
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = "source-over";
    // Destello que barre la cara cada 2.2 s.
    const cyc = ((now / 1000 + (h.side > 0 ? 1.1 : 0)) % 2.2) / 2.2, sweeping = cyc < 0.35;
    if (sweeping || T.dirty) {
      const sg = T.shine.getContext("2d")!;
      sg.globalCompositeOperation = "copy"; sg.drawImage(T.face, 0, 0);
      if (sweeping) {
        const bx = (cyc / 0.35) * px * 1.8 - px * 0.4;
        sg.globalCompositeOperation = "source-atop";
        const lg = sg.createLinearGradient(bx - px * 0.25, 0, bx + px * 0.25, px * 0.4);
        lg.addColorStop(0, "rgba(255,255,255,0)"); lg.addColorStop(0.5, "rgba(255,255,255,.85)"); lg.addColorStop(1, "rgba(255,255,255,0)");
        sg.fillStyle = lg; sg.fillRect(0, 0, px, px);
      }
      sg.globalCompositeOperation = "source-over";
      T.dirty = sweeping;
    }
    // Volumen: capas de atrás hacia adelante.
    const n = Math.min(28, Math.max(6, Math.ceil((depth * Math.hypot(N[0], N[1])) / 1.2) + 3)), front = N[2] > 0;
    for (let j = 0; j < n; j++) {
      const k = front ? j : n - 1 - j, d = (k / (n - 1) - 0.5) * depth;
      ctx.setTransform(DPR * ex[0], DPR * ex[1], DPR * ey[0], DPR * ey[1], DPR * (x + N[0] * d), DPR * (y + N[1] * d));
      ctx.drawImage(j === n - 1 ? T.shine : T.side, -S / 2, -S / 2, S, S);
    }
    ctx.globalAlpha = 1;
  };

  /* ── Bucle: solo corre mientras hay algo en pantalla ── */
  let running = false, last = 0, raf = 0;
  const start = () => {
    if (running || destroyed) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };
  const tick = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.04);
    last = now;
    const t = now / 1000;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);

    if (box) drawBox(dt);
    for (const h of heroes) drawHero(h, dt, now);
    compact(heroes, (h) => h.out < 0.45);

    // Destello
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    for (const f of flashes) {
      f.t += dt;
      const a = Math.max(0, 1 - f.t / 0.3), r = (90 + f.t * 600) * DPR;
      ctx.globalAlpha = a;
      ctx.drawImage(FLASH_SPRITE, f.x * DPR - r, f.y * DPR - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    compact(flashes, (f) => f.t < 0.3);

    // Onda expansiva
    for (const r of rings) {
      r.t += dt;
      if (r.t < 0) continue;
      const p = Math.min(r.t / 0.55, 1), e = 1 - Math.pow(1 - p, 3);
      ctx.beginPath(); ctx.arc(r.x * DPR, r.y * DPR, e * r.max * DPR, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,230,160,${(1 - p) * 0.8})`;
      ctx.lineWidth = (1 - p) * 10 * DPR; ctx.stroke();
    }
    compact(rings, (r) => r.t < 0.55);

    // Chispas
    ctx.lineCap = "round";
    for (const s of sparks) {
      s.t += dt;
      const dr = Math.exp(-3 * dt);
      s.vx *= dr; s.vy = s.vy * dr + 600 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      const a = Math.max(0, 1 - s.t / s.life);
      ctx.strokeStyle = SPARK_COL[(60 * a) | 0];
      ctx.globalAlpha = a;
      ctx.lineWidth = s.w * DPR;
      ctx.beginPath(); ctx.moveTo(s.x * DPR, s.y * DPR);
      ctx.lineTo((s.x - s.vx * 0.035) * DPR, (s.y - s.vy * 0.035) * DPR); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    compact(sparks, (s) => s.t < s.life);
    ctx.globalCompositeOperation = "source-over";

    // Confeti
    for (const c of confs) {
      const dr = Math.exp(-c.drag * dt);
      c.vx *= dr; c.vy = c.vy * dr + G * dt;
      if (c.flush) c.vy += FLUSH_G * dt;
      else if (c.vy > c.term) c.vy += (c.term - c.vy) * Math.min(1, 8 * dt);
      const calm = Math.max(0, 1 - Math.hypot(c.vx, c.vy) / 400);
      c.x += (c.vx + Math.cos(t * c.swF + c.p) * c.swA * calm) * dt;
      c.y += c.vy * dt;
      c.a += c.wa * dt; c.f += c.wf * dt;
      const ca = Math.cos(c.a), sa = Math.sin(c.a), fy = Math.cos(c.f);
      ctx.setTransform(DPR * ca, DPR * sa, -DPR * sa * fy, DPR * ca * fy, DPR * c.x, DPR * c.y);
      ctx.fillStyle = fy < 0 ? c.dark : c.col;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    }
    compact(confs, (c) => c.y < H + 20);

    // Billetes, regalitos, etiquetas y símbolos: salen disparados, el aire los
    // frena y caen aleteando.
    for (const b of bills) {
      const dr = Math.exp(-b.drag * dt);
      b.vx *= dr;
      b.vy = b.vy * dr + G * dt;
      if (b.flush) b.vy += FLUSH_G * dt;
      else if (b.vy > b.term) b.vy += (b.term - b.vy) * Math.min(1, 6 * dt);
      const calm = Math.max(0, 1 - Math.hypot(b.vx, b.vy) / 500);
      b.x += (b.vx + Math.cos(t * b.swF + b.p) * b.swA * calm) * dt;
      b.y += b.vy * dt;
      const sp = Math.exp(-1.4 * dt);
      b.wx = b.tx + (b.wx - b.tx) * sp; b.wy = b.ty + (b.wy - b.ty) * sp; b.wz = b.tz + (b.wz - b.tz) * sp;
      b.rx += b.wx * dt; b.ry += b.wy * dt; b.rz += b.wz * dt;
      b.wave += b.waveS * dt;
      // Fuera de la pantalla (p. ej. arriba, recién disparada) no se dibuja.
      if (b.y > -billSize && b.x > -billSize && b.x < W + billSize) drawPiece(b, t);
    }
    compact(bills, (b) => b.y < H + billSize);

    if (!destroyed && (box || heroes.length || bills.length || confs.length || sparks.length || rings.length || flashes.length)) {
      raf = requestAnimationFrame(tick);
    } else {
      running = false;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
    }
  };

  /* ── Titular 3D ── */
  const fitText = (word: string) => {
    // La palabra larga se achica para que siempre quepa en pantalla.
    const s2 = Math.min(170, (W * 0.88) / (word.length * 0.78));
    const host = head.parentElement as HTMLElement;
    host.style.setProperty("--s2", `${s2}px`);
    host.style.setProperty("--s1", `${Math.min(s2 * 0.75, 120)}px`);
    layout = { s1: Math.min(s2 * 0.75, 120), s2 };
  };
  const shake = () => {
    if (reduceMotion) return;
    const el = shakeTarget() as HTMLElement | null;
    if (!el) return;
    el.classList.remove("kiosk-a-shake");
    void el.offsetWidth;
    el.classList.add("kiosk-a-shake");
  };
  const reveal = (regalo: boolean, oy: number | null, deals: boolean) => {
    head.classList.remove("in", "out");
    void head.offsetWidth;
    head.classList.add("in");
    const r = head.getBoundingClientRect();
    explode(W / 2, oy != null ? oy : r.top + r.height / 2 || H / 2, regalo, deals);
    if (deals) spawnHeroes();
    shake();
  };

  const timers: number[] = [];
  const later = (ms: number, fn: () => void) => { timers.push(window.setTimeout(fn, ms)); };
  const clearTimers = () => { timers.forEach(clearTimeout); timers.length = 0; };

  /** Una escena: titular, explosión y, al final, salida que despeja la pantalla. */
  const show = (index: number) => {
    if (destroyed) return;
    const item = CONFIG.textos[index % CONFIG.textos.length];
    const [a, b] = item.lineas;
    lBig.textContent = a;
    lWord.textContent = b;
    fitText(b);
    head.classList.remove("in", "out");
    if (item.tipo === "regalo") {
      // La caja cae, tiembla, se le va la tapa y de ahí sale el texto.
      const S = Math.min(W, H) * 0.34, pop = 1.3;
      box = { t: 0, S, pop, x: W / 2, ty: H / 2 + S * 0.55, lid: { x: 0, y: 0, vx: 0, vy: 0, a: 0, va: 0 } };
      start();
      later(pop * 1000, () => reveal(true, H / 2 + S * 0.55 - S * 0.8, false));
    } else reveal(false, null, item.tipo === "deals");
    later(CONFIG.intervalo - 600, () => {
      head.classList.remove("in");
      head.classList.add("out");
      heroes.forEach((h) => { if (h.out < 0) h.out = 0; });
      // Lo que quedó cayendo se acelera para despejar antes de la siguiente escena.
      bills.forEach((p) => { p.flush = true; });
      confs.forEach((c) => { c.flush = true; });
    });
  };

  let ready = false, pending = false;
  /** Las tres escenas seguidas: DEALS → SWEEPSTAKES → SAVING. */
  const playAll = () => {
    if (destroyed) return;
    if (!ready) { pending = true; return; } // las texturas todavía cargan
    clearTimers();
    // El velo oscuro entra con la primera escena. No se apaga acá: sigue
    // durante el cierre "TAP & REGISTER" y lo apaga KioskCta al desvanecerse.
    dimTarget()?.classList.add("on");
    CONFIG.textos.forEach((_, i) => later(i * CONFIG.intervalo, () => show(i)));
  };

  /* Cierre (KioskCta): la mano toca "FOR FREE!" → estalla confeti (sin
     billetes) desde ese punto; al desvanecerse, lo que quedó cae rápido. */
  const onBurst = (ev: Event) => {
    if (destroyed || !ready) return;
    const d = (ev as CustomEvent<{ x: number; y: number }>).detail;
    explode(d.x, d.y, false, false, true);
    shake();
    start();
  };
  const onClear = () => {
    bills.forEach((p) => { p.flush = true; });
    confs.forEach((c) => { c.flush = true; });
  };
  addEventListener("kiosk-cta-burst", onBurst);
  addEventListener("kiosk-cta-clear", onClear);

  const onResize = () => {
    resize();
    if (lWord.textContent) fitText(lWord.textContent);
  };
  addEventListener("resize", onResize);
  resolveHeavyFamily();
  resize();

  Promise.all([loadImg(BILL_FRONT), loadImg(BILL_BACK)]).then(([f, b]) => {
    if (destroyed) return;
    if (f) {
      ratio = f.naturalWidth / f.naturalHeight;
      srcF = f;
      srcB = b || f;
      tex.w = 0;
      bake();
    }
    ready = true;
    if (pending) { pending = false; playAll(); }
  });

  return {
    playAll,
    destroy: () => {
      destroyed = true;
      clearTimers();
      dimTarget()?.classList.remove("on");
      cancelAnimationFrame(raf);
      removeEventListener("resize", onResize);
      removeEventListener("kiosk-cta-burst", onBurst);
      removeEventListener("kiosk-cta-clear", onClear);
    },
  };
}

/**
 * `fire`: número de vuelta de la demo cuando la mano terminó de marcar (null
 * el resto del tiempo). Cada valor nuevo arranca las tres escenas seguidas.
 * `visible`: false desvanece todo (al tocar la pantalla); el layout lo
 * desmonta al terminar la salida y ahí se libera el motor.
 */
export default function KioskBigDeals({ fire, visible }: { fire: number | null; visible: boolean }) {
  const cvRef = useRef<HTMLCanvasElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const bigRef = useRef<HTMLSpanElement>(null);
  const wordRef = useRef<HTMLSpanElement>(null);
  const engine = useRef<Engine | null>(null);

  useEffect(() => {
    if (!cvRef.current || !headRef.current || !bigRef.current || !wordRef.current) return;
    const e = createEngine(
      cvRef.current, headRef.current, bigRef.current, wordRef.current,
      () => document.querySelector(".kiosk-a-content"),
      // El velo vive en el marco (ver JackpotMarquee): tapa la pantalla, no los focos.
      () => document.querySelector(".kiosk-m-dim"),
    );
    engine.current = e;
    return () => {
      e.destroy();
      engine.current = null;
    };
  }, []);

  useEffect(() => {
    if (fire != null) engine.current?.playAll();
  }, [fire]);

  return (
    <div className="kbd-root" data-hidden={!visible} aria-hidden>
      <style>{CSS}</style>
      <canvas ref={cvRef} className="kbd-canvas" />
      <div className="kbd-head">
        <div ref={headRef} className="kbd-wrap">
          <span ref={bigRef} className="kbd-line kbd-big" />
          <span ref={wordRef} className="kbd-line kbd-word" />
        </div>
      </div>
    </div>
  );
}
