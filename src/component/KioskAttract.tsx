"use client";

/* ══ Modo atracción del kiosco 2026 ══════════════════════════════════════════
   Después de un rato sin que nadie toque la pantalla, el kiosco se convierte
   en una tragamonedas para llamar la atención de quien pasa:

   1. La pantalla se achica y queda DENTRO de un marco de casino laqueado en
      rojo y dorado con 75 focos que hacen una coreografía (marquesina,
      zigzag, cometas, llenado, arcoíris, ondas, ping-pong, chispas,
      explosión). Ver `JackpotMarquee`.
   2. El teclado se marca solo: las teclas se iluminan, el número de demo
      aparece en el visor, se aprieta SEND y sale "¡Ya participas!".
   3. En ese momento los focos hacen el patrón de PREMIO y explota la
      pantalla: billetes, confeti y un titular 3D (BIG DEALS / BIG
      SWEEPSTAKES / BIG SAVING). Ver `KioskBigDeals.tsx`.
   4. Cierre: "TAP & REGISTER FOR FREE!"; la mano entra, lo toca y brilla.
      Ver `KioskCta`.
   5. Se desvanece y la mano baja al teclado: vuelve a empezar.

   Al tocar: el primer toque SOLO despierta el kiosco (no aprieta la tecla que
   haya debajo), el marco se desvanece y la pantalla vuelve a su tamaño.
   Recién el segundo toque usa la pantalla. */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BIG_DEALS_TOTAL_MS } from "./KioskBigDeals";

const PINK = "#E6007E";

/** Tiempo sin actividad hasta que arranca. Se puede cambiar con `?idle=<segundos>`. */
export const ATTRACT_IDLE_MS = 30_000;
/** Lo que dura la salida (marco desvaneciéndose, pantalla volviendo a su tamaño). */
const LEAVE_MS = 800;

/** Ancho de la banda del marco, en px del lienzo nativo. */
export const MARQUEE_BAND = 46;

/** Número que se "marca" en la demo. 555 es el prefijo de ficción de EE.UU. */
export const DEMO_NUMBER = "5551234567";

/** Ritmo de la demo, en ms. La mano robótica lo usa para llegar a cada tecla a tiempo. */
export const DEMO_TIMING = {
  /** Respiro con el visor vacío antes del primer dígito. */
  start: 1200,
  /** Entre un dígito y el siguiente. */
  key: 430,
  /** Pausa extra entre el último dígito y SEND. */
  beforeSend: 450,
  /** Lo que queda iluminada cada tecla. */
  press: 230,
} as const;

export type AttractPhase = "off" | "on" | "leaving";

/**
 * Detecta inactividad y maneja las fases.
 *
 * `paused`: con un diálogo abierto o un registro en curso no arranca nunca
 * (y si estaba encendido, se apaga). `onStart` corre al encender: ahí el
 * layout limpia el número que haya quedado a medio escribir.
 */
export function useAttractMode({
  idleMs,
  paused,
  onStart,
}: {
  idleMs: number;
  paused: boolean;
  onStart?: () => void;
}) {
  const [phase, setPhase] = useState<AttractPhase>("off");
  const startRef = useRef(onStart);
  startRef.current = onStart;
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (paused) {
      setPhase((p) => (p === "on" ? "off" : p));
      return;
    }
    if (phase !== "off" || idleMs <= 0) return;

    let timer = setTimeout(fire, idleMs);
    function fire() {
      startRef.current?.();
      setPhase("on");
    }
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(fire, idleMs);
    };
    const opts = { capture: true, passive: true } as const;
    window.addEventListener("pointerdown", reset, opts);
    window.addEventListener("keydown", reset, opts);
    window.addEventListener("touchstart", reset, opts);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", reset, opts);
      window.removeEventListener("keydown", reset, opts);
      window.removeEventListener("touchstart", reset, opts);
    };
  }, [phase, paused, idleMs]);

  useEffect(() => () => clearTimeout(leaveTimer.current), []);

  const wake = useCallback(() => {
    setPhase((p) => (p === "on" ? "leaving" : p));
    clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => setPhase("off"), LEAVE_MS);
  }, []);

  return { phase, wake };
}

/** Lee `?attract=0` (apagado) e `?idle=<segundos>` (para probar sin esperar). */
export function attractIdleFromParams(params: { get(name: string): string | null }): number {
  if (params.get("attract") === "0") return 0;
  const s = Number(params.get("idle"));
  return Number.isFinite(s) && s > 0 ? s * 1000 : ATTRACT_IDLE_MS;
}

export interface DemoState {
  /** Dígitos "marcados" hasta ahora. */
  typed: string;
  /** Tecla iluminada en este instante: un dígito, "send" o null. */
  pressed: string | null;
  /** Terminó el número: confirmación en el visor y explosión en pantalla. */
  done: boolean;
  /** Vuelta de la demo (0, 1, 2…): elige el titular de la explosión. */
  cycle: number;
  /** Cierre de la vuelta, después de la explosión: "TAP & REGISTER FOR FREE!".
      show = entra el texto y la mano viene a tocarlo · tap = la mano lo toca y
      brilla · fade = se desvanece todo y la mano baja al teclado. */
  cta: CtaStage | null;
}

export type CtaStage = "show" | "tap" | "fade";

/** Ritmo del cierre, en ms (la mano lo usa para tocar el texto a tiempo). */
export const CTA_TIMING = {
  /** Desde que aparece el texto hasta que la mano lo toca. */
  tap: 1500,
  /** Lo que dura el brillo después del toque. */
  glow: 1300,
  /** Desvanecimiento antes de volver a marcar. */
  fade: 700,
} as const;

const IDLE_DEMO: DemoState = { typed: "", pressed: null, done: false, cycle: 0, cta: null };

/**
 * La demo del teclado: marca el número tecla por tecla, aprieta SEND, muestra
 * la confirmación (y ahí explota la pantalla: DEALS, SWEEPSTAKES, SAVING),
 * cierra con "TAP & REGISTER FOR FREE!" y vuelve a empezar.
 * Corre solo mientras `active`.
 */
export function useKeypadDemo(active: boolean): DemoState {
  const [state, setState] = useState<DemoState>(IDLE_DEMO);

  useEffect(() => {
    if (!active) {
      setState(IDLE_DEMO);
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));

    const KEY = DEMO_TIMING.key;
    const PRESS = DEMO_TIMING.press;

    const cycle = (n: number) => {
      let t = DEMO_TIMING.start; // respiro inicial con el visor vacío
      at(0, () => setState({ ...IDLE_DEMO, cycle: n }));
      DEMO_NUMBER.split("").forEach((d, i) => {
        at(t, () => setState({ typed: DEMO_NUMBER.slice(0, i + 1), pressed: d, done: false, cycle: n, cta: null }));
        at(t + PRESS, () => setState((s) => ({ ...s, pressed: null })));
        t += KEY;
      });
      t += DEMO_TIMING.beforeSend;
      at(t, () => setState((s) => ({ ...s, pressed: "send" })));
      t += 550;
      at(t, () => setState({ typed: DEMO_NUMBER, pressed: null, done: true, cycle: n, cta: null }));
      // Las tres escenas de la explosión y, al terminar, el cierre.
      t += BIG_DEALS_TOTAL_MS;
      const stage = (cta: CtaStage) => () => setState((s) => ({ ...s, cta }));
      at(t, stage("show"));
      t += CTA_TIMING.tap;
      at(t, stage("tap"));
      t += CTA_TIMING.glow;
      at(t, stage("fade"));
      t += CTA_TIMING.fade;
      at(t, () => cycle(n + 1));
    };
    cycle(0);
    return () => timers.forEach(clearTimeout);
  }, [active]);

  return state;
}

/* ── Estilos ──────────────────────────────────────────────────────────────────
   Van como string porque el layout ya trabaja así (ver SCAN_CSS). Las clases
   `kiosk-a-*` las pone el layout en sus propias piezas; `kiosk-attract-on`
   la pone el Frame en el lienzo. */
export const ATTRACT_CSS = `
  /* La pantalla entra al marco: se achica hasta caber en el hueco central.
     --kfit lo calcula el Frame según la orientación. */
  .kiosk-a-content{transition:transform ${LEAVE_MS}ms cubic-bezier(.2,.8,.2,1);transform-origin:50% 50%}
  .kiosk-attract-on .kiosk-a-content{transform:scale(var(--kfit,1));transition:transform 1s cubic-bezier(.2,.8,.2,1)}

  /* Zoom lento del arte: con transition (no keyframes) para que al tocar
     vuelva suave a su tamaño en vez de saltar. */
  .kiosk-a-kb{transform:scale(1);transition:transform .9s cubic-bezier(.2,.7,.2,1);transform-origin:50% 40%;will-change:transform}
  .kiosk-attract-on .kiosk-a-kb{transform:scale(1.09);transition:transform 18s cubic-bezier(.25,.1,.25,1)}
  .kiosk-a-kb-soft{transform:scale(1);transition:transform .9s cubic-bezier(.2,.7,.2,1);will-change:transform}
  .kiosk-attract-on .kiosk-a-kb-soft{transform:scale(1.04);transition:transform 18s cubic-bezier(.25,.1,.25,1)}

  /* Brillo que cruza una pieza (titular, arte del sorteo). */
  .kiosk-a-shine{position:absolute;inset:0;overflow:hidden;pointer-events:none;border-radius:inherit;opacity:0;transition:opacity .5s}
  .kiosk-a-shine::before{content:"";position:absolute;top:-20%;bottom:-20%;left:0;width:38%;
    background:linear-gradient(100deg,transparent 0%,rgba(255,255,255,0) 20%,rgba(255,255,255,.75) 50%,rgba(255,255,255,0) 80%,transparent 100%);
    transform:translateX(-120%) skewX(-18deg)}
  .kiosk-attract-on .kiosk-a-shine{opacity:1}
  .kiosk-attract-on .kiosk-a-shine::before{animation:kioskShine 4.2s ease-in-out infinite}
  @keyframes kioskShine{0%{transform:translateX(-120%) skewX(-18deg)}55%,100%{transform:translateX(320%) skewX(-18deg)}}

  /* El regalo del titular se sacude cada tanto. */
  .kiosk-attract-on .kiosk-a-gift{animation:kioskGift 2.8s ease-in-out infinite}
  @keyframes kioskGift{0%,62%,100%{transform:rotate(0) scale(1)}68%{transform:rotate(-12deg) scale(1.12)}74%{transform:rotate(10deg) scale(1.12)}80%{transform:rotate(-6deg) scale(1.06)}86%{transform:rotate(0) scale(1)}}

  /* Teclas de la demo. */
  .kiosk-a-key{transition:transform .18s ease,background-color .18s ease,color .18s ease,box-shadow .18s ease}
  .kiosk-a-key[data-pressed="true"]{transform:scale(.93);background:${PINK} !important;color:#fff !important;box-shadow:0 0 0 4px rgba(230,0,126,.22),0 0 22px rgba(230,0,126,.55)}
  .kiosk-a-send[data-pressed="true"]{transform:scale(.93);box-shadow:0 0 0 6px rgba(230,0,126,.25),0 0 30px rgba(230,0,126,.8)}
  .kiosk-a-caret{display:inline-block;width:2px;height:1.05em;margin-left:3px;vertical-align:-3px;background:${PINK};animation:kioskCaret 1s steps(1) infinite}
  @keyframes kioskCaret{50%{opacity:0}}
  .kiosk-a-done{display:inline-flex;align-items:center;gap:8px;color:${PINK};font-weight:800;animation:kioskPop .45s cubic-bezier(.2,1.6,.4,1)}
  @keyframes kioskPop{0%{transform:scale(.6);opacity:0}100%{transform:scale(1);opacity:1}}

  /* Sacudón de la explosión. Con la propiedad \`translate\` (no transform)
     para sumarse al scale de --kfit en vez de pisarlo. */
  .kiosk-a-shake{animation:kioskShake .35s linear}
  @keyframes kioskShake{0%,100%{translate:0 0}20%{translate:-6px 3px}40%{translate:5px -4px}60%{translate:-3px 2px}80%{translate:2px -1px}}

  /* ── Bloque del teclado mientras la mano marca ──
     Solo en modo atracción (clase kiosk-attract-on en el lienzo):
     · "Enter your phone number." en negrita.
     · El círculo del teléfono "suena": ondas que salen y un leve meneo.
     · El visor se enciende en rosa.
     · Visor + teclado quedan dentro de un borde de neón rosa con dos luces que
       giran alrededor, más un resplandor que respira. */
  .kiosk-a-prompt{transition:font-weight .3s}
  .kiosk-attract-on .kiosk-a-prompt{font-weight:800}

  .kiosk-a-phone{position:relative}
  .kiosk-attract-on .kiosk-a-phone{animation:kioskRing 2.4s ease-in-out infinite}
  .kiosk-attract-on .kiosk-a-phone::before,.kiosk-attract-on .kiosk-a-phone::after{content:"";position:absolute;inset:0;border-radius:50%;
    border:2px solid ${PINK};animation:kioskWave 1.6s ease-out infinite;pointer-events:none}
  .kiosk-attract-on .kiosk-a-phone::after{animation-delay:.8s}
  @keyframes kioskWave{0%{transform:scale(1);opacity:.8}100%{transform:scale(1.9);opacity:0}}
  @keyframes kioskRing{0%,60%,100%{transform:rotate(0)}64%{transform:rotate(-14deg)}68%{transform:rotate(12deg)}72%{transform:rotate(-10deg)}76%{transform:rotate(8deg)}80%{transform:rotate(0)}}

  .kiosk-a-display{transition:border-color .4s,box-shadow .4s,background-color .4s}
  .kiosk-attract-on .kiosk-a-display{border-color:${PINK} !important;background:#fff4fa !important;
    box-shadow:0 0 0 3px rgba(230,0,126,.15),inset 0 0 12px rgba(230,0,126,.08)}

  .kiosk-a-pad{position:relative}
  .kiosk-a-padglow,.kiosk-a-padring{display:none}
  .kiosk-attract-on .kiosk-a-padglow,.kiosk-attract-on .kiosk-a-padring{display:block}
  /* Resplandor rosa que respira (se anima solo la opacidad). */
  .kiosk-a-padglow{position:absolute;inset:-10px;border-radius:20px;pointer-events:none;
    box-shadow:0 0 34px 8px rgba(230,0,126,.4),0 0 0 2px rgba(230,0,126,.35);
    animation:kioskPadIn .6s ease both,kioskBreath 1.8s ease-in-out .6s infinite}
  /* Borde de neón: un anillo de 4px recortado con máscara; adentro gira un
     degradado cónico con dos luces (rosa y blanca) que corren alrededor. */
  .kiosk-a-padring{position:absolute;inset:-10px;border-radius:20px;padding:4px;overflow:hidden;pointer-events:none;
    -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;
    mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);
    background:rgba(230,0,126,.35);animation:kioskPadIn .6s ease both}
  .kiosk-a-padring::before{content:"";position:absolute;left:50%;top:50%;width:160%;aspect-ratio:1;translate:-50% -50%;
    background:conic-gradient(from 0deg,transparent 0deg 20deg,#ff5cb8 60deg,#fff 80deg,${PINK} 100deg,transparent 150deg 200deg,#ff5cb8 240deg,#fff 260deg,${PINK} 280deg,transparent 330deg 360deg);
    animation:kioskSpin 2.8s linear infinite}
  @keyframes kioskSpin{to{transform:rotate(360deg)}}
  @keyframes kioskBreath{0%,100%{opacity:.55}50%{opacity:1}}
  @keyframes kioskPadIn{from{opacity:0}to{opacity:1}}

  /* ── Marco de casino con focos (fuera de la pantalla achicada) ── */
  .kiosk-m{position:absolute;inset:0;z-index:60;cursor:pointer;
    animation:kioskMIn .9s cubic-bezier(.2,.8,.2,1) both;transition:opacity ${LEAVE_MS}ms ease,transform ${LEAVE_MS}ms ease}
  .kiosk-m[data-leaving="true"]{opacity:0;transform:scale(1.04)}
  @keyframes kioskMIn{from{opacity:0;transform:scale(1.06)}to{opacity:1;transform:scale(1)}}
  /* Laca roja con filetes dorados. El centro se recorta con máscara: queda
     hueco y se ve la pantalla del kiosco a través. */
  .kiosk-m-lacquer{position:absolute;inset:0;border-radius:18px;padding:${MARQUEE_BAND}px;box-sizing:border-box;
    background:linear-gradient(160deg,#9a0018,#5a000d 45%,#7a0012);
    box-shadow:inset 0 0 0 3px #ffcf5a,inset 0 0 0 6px #7a4a00,inset 0 0 0 8px #e9b23a;
    -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;
    mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)}
  /* Velo oscuro de la explosión BIG DEALS: cubre solo el hueco de la pantalla
     (no la banda de focos) y entra y sale con un desvanecimiento suave. Lo
     prende y apaga KioskBigDeals mientras corren las escenas. */
  .kiosk-m-dim{position:absolute;inset:${MARQUEE_BAND}px;border-radius:8px;pointer-events:none;
    background:radial-gradient(ellipse at 50% 45%,rgba(8,2,6,.5) 0%,rgba(8,2,6,.68) 100%);
    opacity:0;transition:opacity .9s ease}
  .kiosk-m-dim.on{opacity:1}
  /* Filete dorado alrededor del hueco, como el bisel de la pantalla. */
  .kiosk-m-bezel{position:absolute;inset:${MARQUEE_BAND}px;border-radius:8px;pointer-events:none;
    box-shadow:0 0 0 3px #e9b23a,0 0 0 6px #6b3f00,0 0 0 8px #ffcf5a,inset 0 0 26px rgba(0,0,0,.55)}
  .kiosk-m-bulb{position:absolute;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;
    background:radial-gradient(circle at 40% 35%,rgba(255,240,200,.35),rgba(80,50,20,.6) 55%,#1a0d04 100%);
    box-shadow:0 0 0 3px #b07a10,0 0 0 4px #ffd36a,0 0 0 6px #4a2a00,0 2px 6px 5px rgba(0,0,0,.6)}
  .kiosk-m-bulb i{position:absolute;inset:0;border-radius:50%;opacity:var(--a,0);will-change:opacity;
    background:radial-gradient(circle at 42% 38%,#fff 0 30%,hsl(var(--h,44) var(--s,100%) 66%) 68%,hsl(var(--h,44) var(--s,100%) 46%) 100%);
    box-shadow:0 0 10px 3px hsl(var(--h,44) var(--s,100%) 60%),0 0 36px 13px hsl(var(--h,44) var(--s,100%) 50% / .5)}

  @media (prefers-reduced-motion: reduce){
    .kiosk-attract-on .kiosk-a-kb,.kiosk-attract-on .kiosk-a-kb-soft{transform:none}
    .kiosk-a-shine::before,.kiosk-a-padring::before,.kiosk-a-padglow,.kiosk-a-phone,.kiosk-a-phone::before,.kiosk-a-phone::after,
    .kiosk-attract-on .kiosk-a-gift,.kiosk-a-shake{animation:none !important}
  }
`;

/* ══ Marco de casino ═════════════════════════════════════════════════════════
   Adaptación del "Marco Jackpot": 75 focos sobre la banda del marco, movidos
   por una coreografía en JS. Cada patrón devuelve, para cada foco, un brillo
   (0..1) y un color; solo se escribe en el DOM cuando el valor cambia. */

const BULB_COUNT = 75;

type Bulb = { idx: number; u: number; x: number; y: number; r: number; left: number; top: number };
type Hs = [number, number];
type Pick = [number, number | Hs];

/** Paleta "Dorado Vegas": dorado, blanco cálido y rojo. [tono, saturación] */
const PAL: Hs[] = [[44, 100], [40, 30], [355, 95]];

const hash = (a: number, b: number) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const cdist = (a: number, b: number) => {
  const d = Math.abs(a - b) % 1;
  return Math.min(d, 1 - d);
};

type Phase = { n: string; d: number; f: (b: Bulb, t: number, p: number, uTop: number) => Pick };

const PHASES: Phase[] = [
  { n: "Marquesina", d: 3200, f: (b, t) => { const m = (b.idx + Math.floor(t / 85)) % 3; return m === 0 ? [1, 0] : m === 1 ? [0.3, 2] : [0, 0]; } },
  { n: "Zigzag", d: 2400, f: (b, t) => { const s = Math.floor(t / 150) % 2; return b.idx % 2 === s ? [1, 0] : [0.15, 2]; } },
  { n: "Cometas", d: 3600, f: (b, t, p, uTop) => {
    const q = (p * 2) % 1, pass = Math.floor(p * 2), hd = q * 0.5, d = cdist(b.u, uTop), df = hd - d;
    return df >= 0 && df < 0.09 ? [1 - df / 0.09, pass % 2 ? 2 : 0] : df >= 0.09 ? [0.12, 1] : [0, 0];
  } },
  { n: "Llenado", d: 3800, f: (b, t, p) => {
    const th = p * 1.3;
    if (p > 0.78) return [Math.floor(t / 75) % 2 ? 1 : 0.1, Math.floor(t / 150) % 2 ? 0 : 1];
    return b.u < th ? (th - b.u < 0.025 ? [1, 1] : [1, 0]) : [0, 0];
  } },
  { n: "Arcoíris", d: 4200, f: (b, t) => {
    const w = 0.55 + 0.45 * Math.sin(b.u * Math.PI * 16 - t * 0.012);
    return [w, [PAL[0][0] + 12 * Math.sin(b.u * 30 + t * 0.01), 100]];
  } },
  { n: "Ondas", d: 3600, f: (b, t) => {
    const v = 0.5 + 0.5 * Math.cos(b.r * 16 - t * 0.011);
    const ring = Math.floor((b.r * 16 - t * 0.011) / (2 * Math.PI));
    return [v * v * v, ((ring % 3) + 3) % 3];
  } },
  { n: "Ping-pong", d: 3200, f: (b, t, p) => {
    const pos = 0.5 - 0.5 * Math.cos(p * Math.PI * 4), v = Math.max(0, 1 - Math.abs(b.x - pos) / 0.1);
    return v > 0 ? [v, 0] : [0.08, 2];
  } },
  { n: "Chispas", d: 3000, f: (b, t) => {
    const r = hash(b.idx, Math.floor(t / 55));
    return r < 0.22 ? [1, 0] : r < 0.32 ? [1, 1] : r < 0.4 ? [0.5, 2] : [0, 0];
  } },
  { n: "Explosión", d: 3400, f: (b, t, p) => {
    if (p > 0.85) return [1, 0];
    const st = Math.floor(t / 65);
    const ring = 0.5 + 0.5 * Math.cos(b.r * 22 - t * 0.03);
    return st % 2 ? [1, st % 3] : [ring > 0.7 ? 1 : 0.05, 1];
  } },
];

/** Patrón de PREMIO: ondas, luego arcoíris alternado, luego estrobo dorado. */
const WIN: Phase = { n: "Premio", d: 4200, f: (b, t, p) => {
  const st = Math.floor(t / 60);
  if (p < 0.35) { const v = 0.5 + 0.5 * Math.cos(b.r * 22 - t * 0.035); return [v > 0.6 ? 1 : 0.05, st % 3]; }
  if (p < 0.75) return [(b.idx + st) % 2 ? 1 : 0.1, [(b.u * 360 + t * 0.6) % 360, 100]];
  return [st % 2 ? 1 : 0.2, 0];
} };

const CYCLE_MS = PHASES.reduce((a, p) => a + p.d, 0);

/** 75 focos repartidos parejo sobre el centro de la banda, en sentido horario. */
function layoutBulbs(W: number, H: number): { bulbs: Bulb[]; uTop: number } {
  const IN = MARQUEE_BAND / 2;
  const w = W - IN * 2, h = H - IN * 2, P = 2 * (w + h), s = P / BULB_COUNT;
  const bulbs: Bulb[] = [];
  for (let k = 0; k < BULB_COUNT; k++) {
    let d = k * s, x: number, y: number;
    if (d < w) { x = IN + d; y = IN; }
    else if ((d -= w) < h) { x = W - IN; y = IN + d; }
    else if ((d -= h) < w) { x = W - IN - d; y = H - IN; }
    else { d -= w; x = IN; y = H - IN - d; }
    const nx = x / W, ny = y / H;
    bulbs.push({ idx: k, u: k / BULB_COUNT, x: nx, y: ny, r: Math.hypot((nx - 0.5) * 1.4, ny - 0.5), left: x, top: y });
  }
  return { bulbs, uTop: w / 2 / P };
}

/**
 * El marco con sus focos. Ocupa todo el lienzo y además es la superficie
 * táctil: está por encima de la pantalla achicada, así que cualquier toque
 * (en el marco o en la pantalla) despierta el kiosco y no llega a los botones.
 *
 * `win`: al pasar a true arranca el patrón de premio (4.2 s).
 */
export function JackpotMarquee({
  phase,
  base,
  win,
  onWake,
}: {
  phase: AttractPhase;
  base: { w: number; h: number };
  win: boolean;
  onWake: () => void;
}) {
  const { bulbs, uTop } = useMemo(() => layoutBulbs(base.w, base.h), [base.w, base.h]);
  const refs = useRef<(HTMLElement | null)[]>([]);
  const winRef = useRef(win);
  const winAt = useRef(-1);
  const vtRef = useRef(0);

  // Flanco de subida de `win`: el patrón de premio arranca ya.
  useEffect(() => {
    if (win && !winRef.current) winAt.current = vtRef.current;
    winRef.current = win;
  }, [win]);

  const mounted = phase !== "off";
  useEffect(() => {
    if (!mounted) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Último valor pintado de cada foco (brillo en centésimas, tono, saturación):
    // se comparan números, sin armar un texto por foco en cada cuadro.
    const lastA = new Int16Array(bulbs.length).fill(-1);
    const lastH = new Int16Array(bulbs.length).fill(-1);
    const lastS = new Int16Array(bulbs.length).fill(-1);
    let raf = 0;
    let prev = performance.now();

    const paint = (b: Bulb, a: number, hs: Hs) => {
      const el = refs.current[b.idx];
      if (!el) return;
      const ai = Math.round(a * 100), h = Math.round(hs[0]), s = hs[1], i = b.idx;
      if (ai !== lastA[i]) { lastA[i] = ai; el.style.setProperty("--a", String(ai / 100)); }
      if (h !== lastH[i]) { lastH[i] = h; el.style.setProperty("--h", String(h)); }
      if (s !== lastS[i]) { lastS[i] = s; el.style.setProperty("--s", `${s}%`); }
    };

    if (reduce) {
      bulbs.forEach((b) => paint(b, b.idx % 2 ? 1 : 0.35, PAL[0]));
      return;
    }

    // 30 cuadros por segundo alcanzan para los focos (los patrones cambian
    // cada 55–150 ms) y dejan la mitad del tiempo libre para la explosión.
    let lastPaint = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - lastPaint < 32) return;
      lastPaint = now;
      vtRef.current += Math.min(50, now - prev);
      prev = now;
      const vt = vtRef.current;
      let ph: Phase, t: number;
      if (winAt.current >= 0 && vt - winAt.current < WIN.d) {
        ph = WIN;
        t = vt - winAt.current;
      } else {
        winAt.current = -1;
        let c = vt % CYCLE_MS, i = 0;
        while (c >= PHASES[i].d) { c -= PHASES[i].d; i++; }
        ph = PHASES[i];
        t = c;
      }
      const p = t / ph.d;
      for (const b of bulbs) {
        const [a, c] = ph.f(b, t, p, uTop);
        paint(b, Math.max(0, Math.min(1, a)), Array.isArray(c) ? c : PAL[c % 3]);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mounted, bulbs, uTop]);

  if (!mounted) return null;

  return (
    <div
      className="kiosk-m"
      data-leaving={phase === "leaving"}
      role="button"
      aria-label="Toca la pantalla para empezar"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onWake();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="kiosk-m-dim" />
      <div className="kiosk-m-lacquer" />
      <div className="kiosk-m-bezel" />
      {bulbs.map((b) => (
        <span key={b.idx} className="kiosk-m-bulb" style={{ left: b.left, top: b.top }}>
          <i ref={(el) => { refs.current[b.idx] = el; }} />
        </span>
      ))}
    </div>
  );
}

/* ══ Cierre: "TAP & REGISTER FOR FREE!" ══════════════════════════════════════
   Sale cuando termina la explosión, sobre el mismo velo oscuro. La mano entra
   y toca la píldora rosa: la píldora rebota, todo brilla (halo, rayos, ondas)
   y estalla confeti desde el punto del toque (lo dibuja KioskBigDeals, que
   escucha el evento `kiosk-cta-burst`). Después se desvanece todo, se apaga
   el velo y la mano baja al teclado para la siguiente vuelta.
   Fixed sobre la ventana, debajo de la mano (2050) y de la explosión (2100). */

/** Elemento que toca la mano (KioskTapHand lo busca por este atributo). */
export const CTA_TARGET = "[data-cta-target]";

const CTA_CSS = `
  .kcta{position:fixed;inset:0;z-index:2040;pointer-events:none;display:flex;align-items:center;justify-content:center;
    perspective:900px;transition:opacity ${CTA_TIMING.fade - 100}ms ease}
  .kcta[data-stage="fade"]{opacity:0}
  .kcta-zoom{transition:transform ${CTA_TIMING.fade}ms ease-in}
  .kcta[data-stage="fade"] .kcta-zoom{transform:scale(1.12)}
  .kcta-wrap{position:relative;text-align:center;transform-style:preserve-3d;will-change:transform,opacity;
    animation:kctaIn .75s cubic-bezier(.2,1.5,.4,1) both,kctaFloat 2.2s ease-in-out .75s infinite alternate}
  .kcta-line{position:relative;display:block;font-family:"Arial Black",var(--font-archivo),"Impact",sans-serif;font-weight:900;
    font-size:min(7.2vw,12vmin);line-height:.95;letter-spacing:.02em;color:#ffd54a;white-space:nowrap;
    text-shadow:2px 0 0 #fff6cf,-2px 0 0 #fff6cf,0 -2px 0 #fff6cf,1.4px 1.4px 0 #fff6cf,-1.4px 1.4px 0 #fff6cf,1.4px -1.4px 0 #fff6cf,-1.4px -1.4px 0 #fff6cf,
      0 1px 0 #e9b322,0 2px 0 #dca516,0 3px 0 #cf970c,0 4px 0 #c28a05,0 5px 0 #b57e02,0 6px 0 #a87200,0 7px 0 #9a6700,0 8px 0 #8c5c00,
      0 14px 18px rgba(0,0,0,.55),0 0 40px rgba(255,200,60,.35)}
  .kcta-pill{position:relative;display:inline-block;margin-top:.32em;padding:.16em .75em .2em;border-radius:999px;
    font-family:"Arial Black",var(--font-archivo),"Impact",sans-serif;font-weight:900;font-size:min(6vw,10vmin);line-height:1;
    letter-spacing:.03em;color:#fff;white-space:nowrap;text-shadow:0 3px 0 #8a0049,0 6px 12px rgba(0,0,0,.35);
    background:linear-gradient(180deg,#ff5cb8 0%,${PINK} 52%,#b0005f 100%);
    box-shadow:0 7px 0 #7a0042,0 16px 28px rgba(0,0,0,.5),inset 0 3px 0 rgba(255,255,255,.45),0 0 0 4px #ffd54a,0 0 0 7px #8c5c00;
    animation:kctaBeat 1s ease-in-out .75s infinite}
  /* Brillo de la píldora: una capa blanca encima que solo cambia de opacidad. */
  .kcta-pill::after{content:"";position:absolute;inset:-8px;border-radius:inherit;opacity:0;will-change:opacity;
    box-shadow:0 0 26px 10px #fff,0 0 80px 34px rgba(255,92,184,.9);background:rgba(255,255,255,.35)}
  /* Halo, rayos y ondas: ocultos hasta el toque. */
  .kcta-halo{position:absolute;left:-30%;right:-30%;top:-45%;bottom:-45%;opacity:0;pointer-events:none;will-change:transform,opacity;
    background:radial-gradient(closest-side,rgba(255,236,150,.75),rgba(255,180,60,.35) 45%,transparent 75%)}
  .kcta-rays{position:absolute;left:50%;top:50%;width:min(120vw,200vmin);aspect-ratio:1;translate:-50% -50%;opacity:0;pointer-events:none;will-change:transform,opacity;
    background:repeating-conic-gradient(from 0deg,rgba(255,220,120,.32) 0deg 7deg,transparent 7deg 20deg);
    -webkit-mask:radial-gradient(closest-side,#000 10%,transparent 70%);mask:radial-gradient(closest-side,#000 10%,transparent 70%)}
  .kcta-ring{position:absolute;left:50%;top:50%;width:100%;aspect-ratio:1;translate:-50% -50%;border-radius:50%;opacity:0;pointer-events:none;
    border:6px solid #fff;box-shadow:0 0 24px 6px rgba(255,92,184,.9),inset 0 0 24px 6px rgba(255,92,184,.7)}

  .kcta[data-stage="tap"] .kcta-pill,.kcta[data-stage="fade"] .kcta-pill{animation:kctaHit .55s cubic-bezier(.3,1.6,.4,1) both}
  .kcta[data-stage="tap"] .kcta-pill::after,.kcta[data-stage="fade"] .kcta-pill::after{animation:kctaFlash ${CTA_TIMING.glow}ms ease-out both}
  .kcta[data-stage="tap"] .kcta-halo,.kcta[data-stage="fade"] .kcta-halo{animation:kctaHalo ${CTA_TIMING.glow}ms ease-out both}
  .kcta[data-stage="tap"] .kcta-rays,.kcta[data-stage="fade"] .kcta-rays{animation:kctaRaysIn .5s ease-out both,kctaSpin 9s linear infinite}
  .kcta[data-stage="tap"] .kcta-ring,.kcta[data-stage="fade"] .kcta-ring{animation:kctaRing .9s cubic-bezier(.1,.7,.3,1) both}
  .kcta[data-stage="tap"] .kcta-ring.r2,.kcta[data-stage="fade"] .kcta-ring.r2{animation-delay:.18s}
  .kcta[data-stage="tap"] .kcta-line,.kcta[data-stage="fade"] .kcta-line{animation:kctaLine .6s ease-out both}

  @keyframes kctaIn{0%{opacity:0;transform:translateZ(-600px) rotateX(70deg) scale(.3)}60%{opacity:1}100%{opacity:1;transform:none}}
  @keyframes kctaFloat{0%{transform:rotateY(-8deg) rotateX(5deg)}100%{transform:rotateY(8deg) rotateX(-3deg)}}
  @keyframes kctaBeat{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
  @keyframes kctaHit{0%{transform:scale(1)}18%{transform:scale(.88)}55%{transform:scale(1.2)}100%{transform:scale(1.08)}}
  @keyframes kctaFlash{0%{opacity:0}12%{opacity:1}30%{opacity:.45}45%{opacity:.95}70%{opacity:.55}100%{opacity:.75}}
  @keyframes kctaHalo{0%{opacity:0;transform:scale(.6)}25%{opacity:1;transform:scale(1.1)}100%{opacity:.8;transform:scale(1)}}
  @keyframes kctaRaysIn{from{opacity:0}to{opacity:1}}
  @keyframes kctaSpin{to{rotate:360deg}}
  @keyframes kctaRing{0%{opacity:1;transform:scale(.4)}100%{opacity:0;transform:scale(2.6)}}
  @keyframes kctaLine{0%{transform:scale(1)}30%{transform:scale(1.07)}100%{transform:scale(1)}}

  @media (prefers-reduced-motion: reduce){
    .kcta-wrap,.kcta-pill,.kcta-rays,.kcta-ring,.kcta-line{animation:none !important}
  }
`;

export function KioskCta({ stage }: { stage: CtaStage | null }) {
  const pill = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const dim = document.querySelector(".kiosk-m-dim");
    if (stage === "show") dim?.classList.add("on");
    if (stage === "fade") {
      // Se apaga el velo y lo que quedó del confeti cae rápido.
      dim?.classList.remove("on");
      window.dispatchEvent(new Event("kiosk-cta-clear"));
    }
    if (stage === "tap" && pill.current) {
      const r = pill.current.getBoundingClientRect();
      window.dispatchEvent(
        new CustomEvent("kiosk-cta-burst", { detail: { x: r.left + r.width / 2, y: r.top + r.height / 2 } }),
      );
    }
  }, [stage]);

  if (!stage) return null;
  return (
    <div className="kcta" data-stage={stage} aria-hidden>
      <style>{CTA_CSS}</style>
      <div className="kcta-zoom">
        <div className="kcta-wrap">
          <span className="kcta-rays" />
          <span className="kcta-halo" />
          <span className="kcta-line">TAP &amp; REGISTER</span>
          <span ref={pill} className="kcta-pill" data-cta-target>
            <span className="kcta-ring" />
            <span className="kcta-ring r2" />
            FOR FREE!
          </span>
        </div>
      </div>
    </div>
  );
}

/* ══ Luces del bloque del teclado ════════════════════════════════════════════
   Siempre en el DOM y ocultas por CSS: solo se ven con el kiosco en modo
   atracción. Va como primer hijo de `.kiosk-a-pad` (visor + teclado). */
export function PadLights() {
  return (
    <>
      <span className="kiosk-a-padglow" aria-hidden />
      <span className="kiosk-a-padring" aria-hidden />
    </>
  );
}
