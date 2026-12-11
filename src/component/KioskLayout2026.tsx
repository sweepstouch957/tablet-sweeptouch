"use client";

// Kiosco 2026 — piloto. Réplica del diseño entregado (Interfaz de kiosco), en
// sus dos orientaciones.
//
// CÓMO SE MANTIENE IDÉNTICO Y RESPONSIVE A LA VEZ
// El diseño viene con medidas absolutas: 1280×768 apaisado y 768×1280 vertical.
// En lugar de volver a derivar cada número a %, vw o breakpoints — que es donde
// un "casi igual" se cuela — se dibuja al tamaño nativo y se escala entero con
// un `transform: scale()`. La proporción queda exacta en cualquier tablet, y
// cambiar el diseño después es cambiar los mismos números que trae el archivo.
//
// La orientación se elige por la relación de aspecto real de la ventana, no por
// un breakpoint de ancho: una tablet de 800px de ancho puede estar en horizontal
// o en vertical y el layout tiene que seguirla.

import React, { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { Store } from "@/services/store.service";
import { useActiveSweepstake } from "@/hooks/useActiveSwepake";
import { createSweepstake } from "@/services/sweepstake.service";
import { ThankYouModal } from "./success-dialog";
import { ExperienceSurveyModal } from "./ExperienceSurveyModal";
import { submitPrercsSurvey } from "@/services/mms.service";
import { findSurveyCustomerId } from "@/services/survey-customer.service";
import PrivacyDialog from "./pannel";
import LoginDialogCashiers from "./login-dialog-cashiers";
import CashierDrawer from "./cahierDrawer";
import ScanListDialog from "./ScanListDialog";
import SupportModal from "./support/SupportModal";
import { useSupportSession } from "@/hooks/useSupportSession";
import { useAuth } from "@/context/auth-context";
import { usePromos } from "@/hooks/usePromos";
import { printTicketWithImage, printTicketWithQRCodeOnly } from "@/libs/utils/rawBt";
import {
  ATTRACT_CSS,
  PadLights,
  JackpotMarquee,
  KioskCta,
  MARQUEE_BAND,
  attractIdleFromParams,
  useAttractMode,
  useKeypadDemo,
  type AttractPhase,
  type DemoState,
} from "./KioskAttract";
import KioskBigDeals from "./KioskBigDeals";
import KioskTapHand from "./KioskTapHand";

/** Tiendas donde corre el modo atracción (piloto). El resto no lo ve. */
const ATTRACT_PILOT_STORES = ["merchant-r-street-lar-azul-55-barueri-sp"];

/* ── Medidas nativas del diseño ─────────────────────────────────────────── */
/* ── Barra superior ────────────────────────────────────────────────────────
   Réplica en CSS del SVG entregado ("barra superior.svg", 1339.65 × 131.81):
   panel blanco inclinado con las cuatro puntas redondeadas. El SVG de fondo se
   probó y se descartó: como imagen conserva su proporción (`preserveAspectRatio`)
   y en vez de estirarse a la barra se centraba más angosto, con el titular
   saliéndose del blanco.

   Ángulo: 59.88px de corrimiento en 131.81 de alto → 24.4°.

   El panel NO tiene ancho fijo: se ajusta al titular con padding y se centra
   entre el logo y el reloj. Así el texto nunca se sale del blanco, mida lo
   que mida. Un ancho fijo copiado del SVG era exacto para ese SVG y nada más. */
const SKEW = 24.4;

const LAND = { w: 1280, h: 768 };
const PORT = { w: 768, h: 1280 };

/* ── Arte de demo ────────────────────────────────────────────────────────────
   Sale del propio archivo de diseño (sus huecos venían con las imágenes
   embebidas). Es el respaldo mientras la tienda no tenga promos cargadas: sin
   esto el kiosco del piloto se ve con recuadros punteados en sala.

   El logo de la tienda tiene dos versiones porque el hueco no tiene la misma
   forma en cada diseño: apaisado es 104×62 y vertical 104×52. Un solo archivo
   largo se achica de más en uno de los dos. */
const DEMO = {
  logoH: "/kiosk2026/logo-horizontal.webp",
  logoV: "/kiosk2026/logo-vertical.webp",
} as const;

/* ── Arte del opt-in (WIN A FREE TV) ─────────────────────────────────────────
   Vienen las dos orientaciones porque los huecos son opuestos: en apaisado el
   panel es alto y angosto (343×500) y en vertical el hero es una franja ancha
   (768×232). Cada orientación usa su propia pieza navideña para conservar
   la composición y el titular de la promoción. */
/* Arte al pie del ticket impreso — el mismo que usaba el flujo viejo. */
const TICKET_ART =
  "https://res.cloudinary.com/dg9gzic4s/image/upload/v1751982268/chiquitoy_ioyhpp.jpg";

const OPTIN_V = "/kiosk2026/christmas-tv-vertical.jpeg";
const OPTIN_H = "/kiosk2026/christmas-tv-horizontal.jpeg";
const GENERIC_OPTIN_V = "/kiosk2026/christmas-vip-deals-vertical.png";
const GENERIC_OPTIN_H = "/kiosk2026/christmas-vip-deals-horizontal.png";
const PROMO_LANDSCAPE = "/kiosk2026/discounts-tablet-landscape.png";
const PROMO_PORTRAIT = "/kiosk2026/discounts-tablet-portrait.png";

/* ── Colores del diseño ─────────────────────────────────────────────────── */
const PINK = "#E6007E";
const PINK_DK = "#c40068";
const INK = "#16182f";
const FONT = "var(--font-archivo), Archivo, 'Segoe UI', sans-serif";

const LEGAL =
  "By checking this box, you agree to receive recurring promotional text messages from Sweepstouch, including sales, coupons, and promotional offers. Message frequency varies. Message and data rates may apply. Reply STOP to opt out and HELP for help. View our Terms and Conditions and Privacy Policy.";

const NEW_YORK_TIME_ZONE = "America/New_York";

/** Formato del diseño: (555) 555-5555, construido a medida que se teclea. */
function formatDigits(d: string) {
  if (!d.length) return "";
  if (d.length <= 3) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

/**
 * Escala el lienzo nativo para que entre completo en la ventana.
 *
 * `Math.min` de las dos razones: nunca recorta ni deforma, sólo deja franjas
 * negras si la tablet no comparte la proporción del diseño — que es lo correcto
 * cuando el pedido es "idéntico".
 */
function useFitScale(base: { w: number; h: number }) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () =>
      setScale(Math.min(window.innerWidth / base.w, window.innerHeight / base.h));
    fit();
    window.addEventListener("resize", fit);
    window.addEventListener("orientationchange", fit);
    return () => {
      window.removeEventListener("resize", fit);
      window.removeEventListener("orientationchange", fit);
    };
  }, [base.w, base.h]);
  return scale;
}

/**
 * Qué diseño se muestra.
 *
 * Manda `?orientation=` cuando viene en la URL: la tablet queda clavada en el
 * diseño que el local necesita y no depende de girarla ni de que el navegador
 * reporte bien la pantalla — en un kiosco montado en pared eso no se puede
 * andar probando. Sin el parametro cae al automatico por relacion de aspecto.
 *
 * Acepta vertical|v|portrait y horizontal|h|landscape.
 */
function useIsPortrait(forced?: string | null) {
  const [autoPortrait, setAutoPortrait] = useState(false);
  useEffect(() => {
    const read = () => setAutoPortrait(window.innerHeight > window.innerWidth);
    read();
    window.addEventListener("resize", read);
    window.addEventListener("orientationchange", read);
    return () => {
      window.removeEventListener("resize", read);
      window.removeEventListener("orientationchange", read);
    };
  }, []);

  const f = (forced || "").trim().toLowerCase();
  if (f === "vertical" || f === "v" || f === "portrait") return true;
  if (f === "horizontal" || f === "h" || f === "landscape") return false;
  return autoPortrait;
}

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  // null hasta el primer efecto: el server no puede renderizar una hora.
  if (!now) return { dateShort: "", timeShort: "" };
  return {
    dateShort: now.toLocaleDateString("en-US", {
      timeZone: NEW_YORK_TIME_ZONE,
      month: "short",
      day: "numeric",
      year: "numeric",
    }),
    timeShort: now.toLocaleTimeString("en-US", {
      timeZone: NEW_YORK_TIME_ZONE,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }),
  };
}

/* ── Piezas compartidas entre las dos orientaciones ─────────────────────── */

const IconGift = ({ size = 38 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={PINK} strokeWidth="1.8">
    <rect x="3" y="9" width="18" height="12" rx="1" />
    <path d="M3 9 h18 M12 9 v12 M12 9 c-4 0 -6 -2 -5 -4 c1 -2 4 -1 5 4 c1 -5 4 -6 5 -4 c1 2 -1 4 -5 4" />
  </svg>
);

const IconPhone = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="#fff">
    <path d="M6.6 10.8a15.9 15.9 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1 11.4 11.4 0 0 0 .57 3.6 1 1 0 0 1-.25 1z" />
  </svg>
);

/**
 * QR con la línea de escaneo recorriéndolo.
 *
 * Va a la altura exacta del botón y pegado a su borde izquierdo, así el bloque
 * se lee como una sola pieza. El contenedor recorta con `overflow: hidden`, que
 * es lo que mantiene la línea dentro del cuadro mientras baja y sube.
 */
const QrScan = ({ size, onClick }: { size: number; onClick?: () => void }) => (
  <span
    role={onClick ? "button" : undefined}
    aria-label={onClick ? "Escanear código QR" : undefined}
    onClick={onClick}
    style={{
      position: "relative",
      width: size,
      height: size,
      flex: "0 0 auto",
      overflow: "hidden",
      display: "block",
      borderRadius: 12,
      cursor: onClick ? "pointer" : undefined,
      boxShadow: "0 2px 6px rgba(0,0,0,0.18)",
    }}
  >
    <svg viewBox="0 0 100 100" width={size} height={size} style={{ display: "block" }}>
      <rect width="100" height="100" fill="#fff" />
      <g fill="#111">
        <rect x="10" y="10" width="24" height="24" />
        <rect x="16" y="16" width="12" height="12" fill="#fff" />
        <rect x="66" y="10" width="24" height="24" />
        <rect x="72" y="16" width="12" height="12" fill="#fff" />
        <rect x="10" y="66" width="24" height="24" />
        <rect x="16" y="72" width="12" height="12" fill="#fff" />
        <rect x="42" y="14" width="6" height="6" />
        <rect x="54" y="14" width="6" height="6" />
        <rect x="42" y="42" width="6" height="6" />
        <rect x="54" y="48" width="6" height="6" />
        <rect x="66" y="42" width="6" height="6" />
        <rect x="78" y="48" width="6" height="6" />
        <rect x="42" y="66" width="6" height="6" />
        <rect x="54" y="72" width="6" height="6" />
        <rect x="66" y="66" width="6" height="6" />
        <rect x="78" y="78" width="6" height="6" />
        <rect x="42" y="78" width="6" height="6" />
        <rect x="66" y="78" width="6" height="6" />
      </g>
    </svg>
    <span className="kiosk-scan-line" />
  </span>
);

const IconBackspace = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={PINK}>
    <path d="M8.4 5 h12 a1.6 1.6 0 0 1 1.6 1.6 v10.8 a1.6 1.6 0 0 1-1.6 1.6 h-12 L2 12z" />
    <path d="M11.5 9.5 l5 5 M16.5 9.5 l-5 5" stroke="#fff" strokeWidth="1.8" />
  </svg>
);

const IconSend = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="#fff">
    <path d="M2 21 L23 12 L2 3 L2 10 L17 12 L2 14 Z" />
  </svg>
);

const IconCheck = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="3.4">
    <path d="M4 13 l5 5 L20 6" />
  </svg>
);

/** Relleno de un hueco de imagen: la foto real si existe, si no el placeholder. */
/** ¿Es un video? Cloudinary lo entrega bajo /video/upload/; también por extensión. */
const isVideoSrc = (src?: string) =>
  !!src && (/\/video\/upload\//.test(src) || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(src));

function Slot({
  src,
  label,
  fit = "cover",
  radius = 0,
  bg,
  position,
  onEnded,
}: {
  src?: string;
  label: string;
  fit?: "cover" | "contain";
  radius?: number;
  /** Relleno detrás de un `contain`, para que las bandas no canten. */
  bg?: string;
  /** Qué parte se conserva cuando `cover` recorta. */
  position?: string;
  /** Sólo video: terminó de reproducirse (el carrusel pasa al siguiente). */
  onEnded?: () => void;
}) {
  if (src && isVideoSrc(src)) {
    return (
      <video
        key={src}
        src={src}
        autoPlay
        muted
        playsInline
        loop={!onEnded}
        onEnded={onEnded}
        aria-label={label}
        style={{
          width: "100%",
          height: "100%",
          objectFit: fit,
          objectPosition: position,
          display: "block",
          borderRadius: radius,
          background: bg || "#000",
        }}
      />
    );
  }
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={label}
        style={{
          width: "100%",
          height: "100%",
          objectFit: fit,
          objectPosition: position,
          display: "block",
          borderRadius: radius,
          background: bg,
        }}
      />
    );
  }
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        borderRadius: radius,
        background: "#211018",
        border: "1px dashed rgba(255,255,255,.28)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "rgba(255,255,255,.55)",
        fontSize: 13,
        textAlign: "center",
        padding: 12,
        boxSizing: "border-box",
      }}
    >
      {label}
    </div>
  );
}

interface KeypadProps {
  onDigit: (n: string) => void;
  onBackspace: () => void;
  onSend: () => void;
  /** Alto de cada tecla; es lo único que cambia entre orientaciones. */
  keyH: number;
  gap: number;
  /** El apaisado apila icono y palabra en DELETE/SEND; el vertical los alinea. */
  stacked: boolean;
  sending: boolean;
  /** Modo atracción: tecla que la demo tiene "apretada" (dígito o "send"). */
  demoPressed?: string | null;
}

function Keypad({ onDigit, onBackspace, onSend, keyH, gap, stacked, sending, demoPressed }: KeypadProps) {
  const key: React.CSSProperties = {
    height: keyH,
    background: "#fff",
    border: "1px solid #d9d9d9",
    borderRadius: 10,
    // Más grandes: es un kiosco, se toca de pie y a un brazo de distancia.
    fontSize: 38,
    fontWeight: stacked ? 500 : 700,
    fontFamily: FONT,
    color: INK,
    cursor: "pointer",
    padding: 0,
  };
  const action: React.CSSProperties = {
    ...key,
    display: "flex",
    flexDirection: stacked ? "column" : "row",
    alignItems: "center",
    justifyContent: "center",
    gap: stacked ? 2 : 8,
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap, width: "100%" }}>
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => (
        <button key={n} type="button" className="kiosk-a-key" data-key={n} data-pressed={demoPressed === n} style={key} onClick={() => onDigit(n)}>
          {n}
        </button>
      ))}
      <button type="button" style={action} onClick={onBackspace} aria-label="Borrar">
        <IconBackspace size={stacked ? 26 : 30} />
        {stacked && (
          <span style={{ color: PINK, fontSize: 14, fontWeight: 800, letterSpacing: 1, fontFamily: FONT }}>
            DELETE
          </span>
        )}
      </button>
      <button type="button" className="kiosk-a-key" data-key="0" data-pressed={demoPressed === "0"} style={key} onClick={() => onDigit("0")}>
        0
      </button>
      <button
        type="button"
        onClick={onSend}
        disabled={sending}
        className="kiosk-a-key kiosk-a-send"
        data-key="send"
        data-pressed={demoPressed === "send"}
        style={{
          ...action,
          background: sending ? PINK_DK : PINK,
          border: "none",
          cursor: sending ? "default" : "pointer",
        }}
      >
        <IconSend size={stacked ? 26 : 24} />
        <span style={{ color: "#fff", fontSize: stacked ? 14 : 18, fontWeight: 800, letterSpacing: 0, whiteSpace: "nowrap", fontFamily: FONT }}>
          ENVIAR/SEND
        </span>
      </button>
    </div>
  );
}

function Display({ digits, height, demo }: { digits: string; height: number; demo?: DemoState | null }) {
  return (
    <div
      className="kiosk-a-display"
      style={{
        width: "100%",
        height,
        minHeight: height,
        background: "#efefef",
        border: "1px solid #d9d9d9",
        borderRadius: 10,
        display: "flex",
        alignItems: "center",
        padding: "0 20px",
        fontSize: 24,
        letterSpacing: 1,
        overflow: "hidden",
        whiteSpace: "nowrap",
        boxSizing: "border-box",
      }}
    >
      {demo ? (
        // Modo atracción: el número de demo se va escribiendo, y al final la confirmación.
        demo.done ? (
          <span className="kiosk-a-done">
            <IconCheck size={22} /> You&apos;re in! · ¡Ya participas!
          </span>
        ) : (
          <span style={{ color: INK }}>
            {formatDigits(demo.typed)}
            <span className="kiosk-a-caret" />
          </span>
        )
      ) : (
        <span style={{ color: digits ? INK : "#b0b3b8" }}>
          {digits ? formatDigits(digits) : "(555) 5555-5555"}
        </span>
      )}
    </div>
  );
}

function Consent({
  checked,
  onToggle,
  align,
  width,
  onLegal,
}: {
  checked: boolean;
  onToggle: () => void;
  align: "left" | "center";
  width?: number;
  onLegal: () => void;
}) {
  return (
    // Gap chico y texto alineado a la izquierda: el legal arranca pegado a la
    // casilla. Antes iba alineado a la derecha con ancho fijo, así que entre el
    // cuadrito y la primera palabra quedaba un hueco de casi cien píxeles y no
    // se leía como una sola cosa.
    <div style={{ display: "flex", gap: 7, alignItems: "flex-start" }}>
      <div
        role="checkbox"
        aria-checked={checked}
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") onToggle();
        }}
        style={{
          // Es un objetivo táctil, no un adorno: a 17px había que apuntarle.
          width: 24,
          height: 24,
          border: "2px solid #9aa0a6",
          borderRadius: 5,
          background: "#fff",
          flex: "0 0 auto",
          marginTop: 2,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
        }}
      >
        {checked && <IconCheck size={18} />}
      </div>
      <div
        onClick={onLegal}
        style={{
          fontSize: 10.5,
          color: "#8a8f98",
          lineHeight: 1.3,
          textAlign: align === "center" ? "center" : "left",
          width,
          cursor: "pointer",
        }}
      >
        {LEGAL}
      </div>
    </div>
  );
}

function LegalLinks({ centered, onOpen }: { centered: boolean; onOpen: () => void }) {
  const a: React.CSSProperties = centered
    ? { color: INK, fontWeight: 700, textDecoration: "none", cursor: "pointer" }
    : { color: "#6b7280", textDecoration: "underline", cursor: "pointer" };
  return (
    <div
      style={{
        display: "flex",
        gap: 14,
        alignItems: "center",
        justifyContent: centered ? "center" : "flex-start",
        marginTop: centered ? 6 : 4,
        fontSize: 13,
      }}
    >
      <span style={a} onClick={onOpen}>
        Terms and Conditions
      </span>
      <span style={{ color: "#9aa0a6" }}>|</span>
      <span style={a} onClick={onOpen}>
        Privacy Policy
      </span>
    </div>
  );
}

function BottomIcons({
  height,
  iconH,
  onCashier,
  onSupport,
  rounded,
}: {
  height: number;
  /** 26px en apaisado, 28px en vertical: los diseños no coinciden. */
  iconH: number;
  onCashier: () => void;
  onSupport: () => void;
  rounded: boolean;
}) {
  const half: React.CSSProperties = {
    flex: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#000",
    border: "none",
    cursor: "pointer",
    padding: 0,
  };
  return (
    <div style={{ height, flex: "0 0 auto", background: "#000", display: "flex" }}>
      <button
        type="button"
        onClick={onCashier}
        aria-label="Cajero"
        style={{ ...half, borderRadius: rounded ? "0 14px 0 0" : 0 }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/kiosk2026/cashier-icon.svg" alt="Cajero" style={{ height: iconH, width: "auto", display: "block" }} />
      </button>
      <div style={{ width: 2, background: "#fff", margin: rounded ? 0 : "8px 0" }} />
      <button
        type="button"
        onClick={onSupport}
        aria-label="Soporte técnico"
        style={{ ...half, borderRadius: rounded ? "14px 0 0 0" : 0 }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/kiosk2026/tec-support-icon.svg" alt="Soporte técnico" style={{ height: iconH, width: "auto", display: "block" }} />
      </button>
    </div>
  );
}

/* ── Marco: centra y escala el lienzo nativo ───────────────────────────────
   A NIVEL DE MÓDULO a propósito. Declarado dentro del componente, su identidad
   cambiaba en cada render y React desmontaba y volvía a montar todo lo de
   adentro: la animación del QR arrancaba de cero con cada tecla, y la cámara
   del modal se reiniciaba igual. */
const SCAN_CSS = `
  .kiosk-scan-line{
    position:absolute; left:0; right:0; top:0; height:3px;
    background:${PINK};
    box-shadow:0 0 8px 2px rgba(230,0,126,.8);
    animation:kioskScan 3.6s ease-in-out infinite;
  }
  /* Recorre el cuadro entero: de borde a borde, descontando su propio grosor. */
  @keyframes kioskScan{0%{top:0}50%{top:calc(100% - 3px)}100%{top:0}}
  @media (prefers-reduced-motion: reduce){
    .kiosk-scan-line{animation:none; top:48%}
  }
`;

function Frame({
  base,
  scale,
  children,
  attract = "off",
  around,
}: {
  base: { w: number; h: number };
  scale: number;
  children: React.ReactNode;
  /** Fase del modo atracción: pone la clase que anima las piezas del lienzo. */
  attract?: AttractPhase;
  /** Lo que va alrededor de la pantalla y NO se achica con ella (el marco de focos). */
  around?: React.ReactNode;
}) {
  /* En modo atracción la pantalla se achica para caber en el hueco del marco:
     la banda ocupa MARQUEE_BAND de cada lado y se deja un aire de 4px. */
  const fit = Math.min((base.w - 2 * (MARQUEE_BAND + 4)) / base.w, (base.h - 2 * (MARQUEE_BAND + 4)) / base.h);
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "#000",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <style>{SCAN_CSS + ATTRACT_CSS}</style>
      <div
        className={attract === "on" ? "kiosk-attract-on" : undefined}
        style={{
          width: base.w,
          height: base.h,
          flex: "0 0 auto",
          transform: `scale(${scale})`,
          transformOrigin: "center center",
          background: "#000",
          position: "relative",
          overflow: "hidden",
          fontFamily: FONT,
          ["--kfit" as string]: fit,
        }}
      >
        {/* La pantalla en sí. Va en su propia caja para poder achicarla entera
            cuando entra al marco del modo atracción. */}
        <div
          className="kiosk-a-content"
          style={{ position: "relative", width: "100%", height: "100%", display: "flex", flexDirection: "column" }}
        >
          {children}
        </div>
        {around}
      </div>
    </div>
  );
}

// La franja del pie vuelve, ahora como el punto de canje: el cliente termina la
// encuesta en su telefono, se queda con un QR de premio (RW-) y en caja lo pasa
// por aca. El mismo visor lee las listas del Pre-RCS (SL-), asi que la cajera
// tiene un solo lugar donde escanear.

/**
 * Promos de la tienda rotando en el hueco de ofertas.
 *
 * Es el mismo feed que ya mostraba el carrusel viejo (`/promos/active/:store`,
 * type=tablet). El kiosco 2026 se habia quedado con el arte fijo, asi que las
 * tiendas con especiales cargados igual mostraban el banner generico.
 *
 * Devuelve `undefined` si la tienda no tiene promos: ahi manda el arte de
 * respaldo del diseno, que es lo que se ve hoy.
 */
function useStorePromoArt(storeId: string | undefined, portrait: boolean, intervalMs = 6000, paused = false) {
  const { data } = usePromos("tablet", storeId);
  // Imágenes y videos: el Slot pinta <video> cuando corresponde. Un video dura lo que dura
  // (pasa al siguiente al terminar); una imagen, `intervalMs`.
  const list = (data ?? [])
    .map((p) => portrait ? (p.imageMobile || p.imageDesktop) : (p.imageDesktop || p.imageMobile))
    .filter((src): src is string => !!src);
  const key = list.join("|");

  const [i, setI] = useState(0);
  const n = key ? key.split("|").length : 0;
  const current = list[i] || list[0];
  const next = useCallback(() => setI((p) => (n ? (p + 1) % n : 0)), [n]);
  useEffect(() => {
    setI(0);
  }, [key]);
  useEffect(() => {
    if (paused || n < 2 || isVideoSrc(current)) return;
    const t = window.setInterval(next, intervalMs);
    return () => window.clearInterval(t);
  }, [key, intervalMs, n, current, next, paused]);

  return { src: current, next: n > 1 ? next : undefined };
}

/* ── Componente ─────────────────────────────────────────────────────────── */

function PromoScreensaver({ src, paused }: { src: string; paused: boolean }) {
  const [visible, setVisible] = useState(true);
  const [fade, setFade] = useState(false);

  useEffect(() => {
    if (paused) return;
    let timer: ReturnType<typeof setTimeout>;
    const restart = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setFade(true);
        setVisible((current) => !current);
      }, 10000);
    };
    restart();
    document.addEventListener("pointerdown", restart, true);
    document.addEventListener("keydown", restart, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerdown", restart, true);
      document.removeEventListener("keydown", restart, true);
    };
  }, [visible, paused]);

  const shown = visible && !paused;
  return (
    <button
      type="button"
      tabIndex={shown ? 0 : -1}
      aria-hidden={!shown}
      aria-label="Cerrar protector de pantalla y registrar tu número"
      onClick={(event) => {
        event.stopPropagation();
        setFade(false);
        setVisible(false);
      }}
      style={{
        position: "fixed", inset: 0, zIndex: 2000,
        width: "100%", height: "100%", margin: 0, padding: 0,
        border: 0, background: "#000", cursor: "pointer",
        opacity: shown ? 1 : 0,
        visibility: shown ? "visible" : "hidden",
        pointerEvents: shown ? "auto" : "none",
        transition: fade && !paused
          ? `opacity 1200ms ease-in-out, visibility 0s ${shown ? "0s" : "1200ms"}`
          : "none",
      }}
    >
      <span style={{ display: "block", width: "100%", height: "100%", pointerEvents: "none" }}>
        <Slot src={src} label="Promociones de la tienda" fit="contain" />
      </span>
    </button>
  );
}

interface Props {
  store?: Store;
}

export default function KioskLayout2026({ store }: Props) {
  const showScanBanner = store?.slug === "key-food-supermarket-885-gerard-ave-bronx-ny-10452";
  const router = useRouter();
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const portrait = useIsPortrait(searchParams.get("orientation"));
  const base = portrait ? PORT : LAND;
  const scale = useFitScale(base);
  const { dateShort, timeShort } = useClock();

  const { data: sweepstake } = useActiveSweepstake(store?._id);

  /* Especiales de la tienda para el hueco de ofertas; si no hay, el arte fijo. */
  /* Soporte tecnico. El modal se monta fuera del `Frame` (ver `dialogs`); la
     pantalla /control-soporte sigue existiendo pero ya no se entra por ahi.
     Va declarado ACA ARRIBA porque `useStorePromoArt` lo necesita para pausarse:
     con el modal encima nadie ve la rotacion y el intervalo solo competiria con
     la camara por el hilo. */
  const support = useSupportSession();
  const [supportOpen, setSupportOpen] = useState(false);

  const { src: promoArt, next: nextPromo } = useStorePromoArt(store?._id, portrait, 6000, supportOpen);

  /* Generic Opt-In usa siempre las piezas de Get VIP deals.
     En los demás opt-ins manda lo que Marketing cargue en el sorteo desde el panel
     (Sweepstakes → crear/editar). Los archivos estáticos quedan de respaldo:
     una tablet sin sorteo activo, o un sorteo al que todavía no le subieron el
     arte, no puede quedarse con el hueco vacío en sala.
     Ojo con los nombres: el banner "landscape" es el que se ve con la tablet
     acostada, y ahí el hueco es un panel ALTO y angosto. */
  const isGenericOptin = String(sweepstake?.optinType ?? "").trim().toLowerCase() === "generic";
  const optinLandscape = isGenericOptin
    ? GENERIC_OPTIN_V
    : sweepstake?.kioskBannerLandscape || OPTIN_V;
  const optinPortrait = isGenericOptin
    ? GENERIC_OPTIN_H
    : sweepstake?.kioskBannerPortrait || OPTIN_H;

  const [digits, setDigits] = useState("");
  const [consent, setConsent] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [thanksOpen, setThanksOpen] = useState(false);
  const [surveyOpen, setSurveyOpen] = useState(false);
  const [surveyCustomerId, setSurveyCustomerId] = useState("");
  const [surveyRegistration, setSurveyRegistration] = useState<{
    phone: string;
    storeId: string;
    storeSlug: string;
  } | null>(null);
  const [error, setError] = useState("");


  const addDigit = useCallback((n: string) => {
    setError("");
    setDigits((d) => {
      if (d.length >= 10) return d;
      const next = d + n;
      // Al ingresar el quinto dígito se marca la casilla sola, para que el
      // cliente no tenga que buscarla antes de tocar SEND.
      //
      // OJO — esto es una decisión de negocio, no técnica: bajo TCPA el opt-in
      // para SMS de marketing pide un acto afirmativo sobre el consentimiento
      // en sí, y marcarlo por él es lo mismo que traerlo premarcado. Si algún
      // día hay que defender un registro, lo que queda guardado no lo prueba.
      // Se puede destildar, y el texto legal sigue a la vista.
      if (next.length === 5) setConsent(true);
      return next;
    });
  }, []);

  /* Ticket de RawBT.
     El kiosco 2026 se habia quedado sin impresion: el flujo viejo imprimia
     dentro de inputModal.tsx, que este layout ya no usa (tiene su propio
     teclado). Mismas dos variantes de siempre: con QR si el sorteo lo pide,
     si no el ticket con el arte al pie. Los optin genericos no imprimen. */
  const printTicket = useCallback(
    (coupon?: string) => {
      const optin = String(sweepstake?.optinType ?? "").trim().toLowerCase();
      // printTicket lo define el panel; sin definir, lo de siempre.
      const print = sweepstake?.printTicket ?? optin !== "generic";
      if (!print) return;
      const opts = { template: sweepstake?.ticketTemplate, copies: sweepstake?.ticketCopies };
      const common = {
        storeName: store?.name || "",
        phone: digits,
        couponCode: coupon || "XXXXXX",
        sweepstakeName: sweepstake?.name || "",
      };
      if (sweepstake?.hasQr) {
        printTicketWithQRCodeOnly({ ...common, name: "" }, opts);
      } else {
        printTicketWithImage(TICKET_ART, common, opts);
      }
    },
    [sweepstake, store?.name, digits]
  );

  const { mutate: register, isPending } = useMutation({
    mutationFn: () =>
      createSweepstake({
        sweepstakeId: sweepstake?._id || "",
        storeId: store?._id || "",
        customerPhone: digits,
        customerName: "",
        method: "tablet",
        createdBy: user?._id || "",
      }),
    onSuccess: (resp) => {
      // Keep the customer identity after the keypad is cleared.
      setSurveyCustomerId(typeof resp?.customerId === "string" ? resp.customerId : "");
      setSurveyRegistration({ phone: digits, storeId: store?._id || "", storeSlug: store?.slug || "" });
      setSurveyOpen(true);
      // El ticket sale con el numero que se acaba de registrar, antes de
      // limpiar el teclado: `digits` se vacia dos lineas mas abajo.
      printTicket(resp?.coupon);
      setDigits("");
      setConsent(false);
    },
    onError: (e: unknown) => setError(typeof e === "string" ? e : "No se pudo registrar. Intenta de nuevo."),
  });

  const send = useCallback(() => {
    // El consentimiento se pide ANTES de mandar, no después: sin marca expresa
    // no hay opt-in valido bajo TCPA, y el registro no debe salir.
    if (digits.length !== 10) {
      setError("Ingresa los 10 dígitos de tu número.");
      return;
    }
    if (!consent) {
      setError("Marca la casilla para aceptar recibir mensajes.");
      return;
    }
    register();
  }, [digits, consent, register]);

  const openCashier = () => (user ? setDrawerOpen(true) : setLoginOpen(true));
  const openSupport = () => setSupportOpen(true);

  /* Modo atracción: 30 s sin tocar la pantalla y el kiosco se anima solo
     (ver KioskAttract.tsx). No arranca con un diálogo abierto ni mientras se
     registra, ni en la tienda que ya tiene su protector de promos. Al
     encender limpia el número a medio escribir: si el cliente se fue, el
     siguiente no tiene por qué ver su teléfono. */
  const hasPromoScreensaver = store?.slug === "c-town-supermarket-442-main-street-hartford-ct-united-states--06118" && !!promoArt;
  // Por ahora en piloto: solo corre en estas tiendas. Para sumar otra, agregar su slug.
  const attractEnabled = !!store?.slug && ATTRACT_PILOT_STORES.includes(store.slug);
  const attractIdleMs = !attractEnabled || hasPromoScreensaver ? 0 : attractIdleFromParams(searchParams);
  const { phase: attract, wake } = useAttractMode({
    idleMs: attractIdleMs,
    paused: privacyOpen || scanOpen || loginOpen || drawerOpen || thanksOpen || surveyOpen || supportOpen || isPending,
    onStart: () => {
      setDigits("");
      setConsent(false);
      setError("");
    },
  });
  const demo = useKeypadDemo(attract === "on");
  const demoState = attract === "on" ? demo : null;

  /* Marco de casino alrededor de la pantalla (y superficie táctil para
     despertar). Al terminar de marcar la demo, sus focos hacen el patrón de
     premio y explota BIG DEALS. */
  const marquee = <JackpotMarquee phase={attract} base={base} win={attract === "on" && demo.done} onWake={wake} />;
  /* La mano que pulsa las teclas de la demo, y la explosión. */
  const bigDeals =
    attract !== "off" ? (
      <>
        <KioskCta stage={attract === "on" ? demo.cta : null} />
        <KioskTapHand demo={demo} visible={attract === "on"} />
        <KioskBigDeals fire={attract === "on" && demo.done ? demo.cycle : null} visible={attract === "on"} />
      </>
    ) : null;

  /* El marco ahora vive fuera del componente (ver `Frame` arriba): definido
     acá adentro, cada tecla creaba un tipo de componente nuevo y React
     remontaba el árbol entero — por eso la animación del QR se reiniciaba
     con cada dígito. */

  const dialogs = (
    <>
      {/* Soporte tecnico. Va con los dialogos a proposito: todo esto se
          renderiza fuera del `Frame`, que esta escalado con `transform` y
          encogeria cualquier cosa montada adentro. */}
      <SupportModal
        open={supportOpen}
        storeSlug={store?.slug || ""}
        storeName={store?.name || store?.slug || ""}
        session={support.session}
        elapsedMs={support.elapsedMs}
        onStart={support.start}
        onPatch={support.patch}
        onGoTo={support.goTo}
        onEnd={() => {
          support.end();
          setSupportOpen(false);
        }}
        firstQuestionStep={support.firstQuestionStep}
        buildReport={support.buildReport}
        onMinimize={() => setSupportOpen(false)}
        onDismiss={() => setSupportOpen(false)}
      />
      <ScanListDialog
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        storeSlug={store?.slug}
        storeId={store?._id}
        onNeedsLogin={() => setLoginOpen(true)}
      />
      <PrivacyDialog open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      {surveyOpen && (
        <ExperienceSurveyModal onSubmit={async (rating) => {
          if (!surveyRegistration?.storeSlug) throw new Error("The store is missing its survey configuration. Please contact staff.");
          const customerId = surveyCustomerId || await findSurveyCustomerId(
            surveyRegistration.storeId,
            surveyRegistration.phone,
          );
          setSurveyCustomerId(customerId);
          const result = await submitPrercsSurvey({
            customerId,
            storeSlug: surveyRegistration.storeSlug,
            kind: "quick",
            answers: [{ question: "Calificación de la experiencia (1-5)", answer: String(rating) }],
          });
          if (!result.ok) throw new Error("Survey was not saved");
        }} onComplete={(rating) => {
          setSurveyOpen(false);
          setSurveyCustomerId("");
          setSurveyRegistration(null);
          setThanksOpen(rating !== null);
        }} />
      )}
      <ThankYouModal open={thanksOpen} onClose={() => setThanksOpen(false)} imageSrc="/kiosk2026/survey/thankyou-pink-v2.png" pinkCard />
      <LoginDialogCashiers open={loginOpen} onClose={() => setLoginOpen(false)} storeId={store?._id} />
      <CashierDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} storeId={store?._id} />
    </>
  );

  const screensaver = store?.slug === "c-town-supermarket-442-main-street-hartford-ct-united-states--06118" && promoArt ? (
    <PromoScreensaver
      key={store._id}
      src={promoArt}
      paused={privacyOpen || scanOpen || loginOpen || drawerOpen || thanksOpen || surveyOpen || supportOpen || isPending}
    />
  ) : null;

  const errorLine = error ? (
    <div style={{ color: PINK, fontSize: 13, fontWeight: 700, marginTop: 6 }}>{error}</div>
  ) : null;


  /* ══ VERTICAL ══════════════════════════════════════════════════════════ */
  if (portrait) {
    return (
      <>
        <Frame base={base} scale={scale} attract={attract} around={marquee}>
          {/* TOP BAR */}
          <div
            style={{
              height: 64,
              flex: "0 0 auto",
              background: "#000",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 24px",
            }}
          >
            <div style={{ width: 170, height: 54 }}>
              <Slot src={store?.image || DEMO.logoV} label={store?.name || "LOGO TIENDA"} fit="contain" />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/kiosk2026/sweepstouch-logo.png"
                alt="sweepsTOUCH"
                style={{ width: 112, height: "auto", display: "block", flex: "0 0 auto" }}
              />
              <div style={{ width: 1, height: 40, background: "rgba(255,255,255,0.35)" }} />
              <div style={{ color: "#fff", fontSize: 17, lineHeight: 1.3, whiteSpace: "nowrap" }}>
                {dateShort}
                <br />
                {timeShort}
              </div>
            </div>
          </div>

          {/* HERO */}
          <div style={{ height: 232, flex: "0 0 auto", position: "relative", overflow: "hidden", background: "#000" }}>
            {/* Mostrar el arte completo y rellenar el espacio restante con su fondo. */}
            <div className="kiosk-a-kb" style={{ position: "absolute", inset: 0 }}>
              <Slot src={optinPortrait} label="Promoción del sorteo" fit="contain" bg="#000" />
            </div>
          </div>

          {/* BANNER QR */}
          {showScanBanner && (
          <div
            style={{
              flex: "0 0 auto",
              margin: "14px 20px 0",
              background: PINK,
              borderRadius: 18,
              display: "flex",
              alignItems: "center",
              gap: 18,
              padding: "13px 24px",
            }}
          >
            <div
              style={{
                width: 78,
                height: 56,
                borderRadius: 12,
                background: "rgba(255,255,255,0.35)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flex: "0 0 auto",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/kiosk2026/list-icon.png" alt="Lista de compras" style={{ width: 54, height: "auto", display: "block" }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: "#fff", fontSize: 23, fontWeight: 900, fontStyle: "italic", lineHeight: 1, textShadow: "0 1px 2px rgba(0,0,0,0.15)" }}>
                GOT A REWARD OR LIST?
              </div>
              <div style={{ color: "#f2f2f2", fontSize: 14.5, lineHeight: 1.15, marginTop: 2 }}>
                Canjea tu cupón, tu premio o tu lista acá
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 9, flex: "0 0 auto" }}>
            <QrScan size={56} onClick={() => setScanOpen(true)} />

            <button
              type="button"
              onClick={() => setScanOpen(true)}
              style={{
                flex: "0 0 auto",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "#f1f1f1",
                border: "1px solid #dcdcdc",
                borderRadius: 14,
                height: 56,
                padding: "0 14px",
                cursor: "pointer",
                boxShadow: "0 2px 6px rgba(0,0,0,0.18)",
              }}
            >
              <span style={{ color: PINK, fontSize: 14, fontWeight: 900, fontStyle: "italic", letterSpacing: 0.5, whiteSpace: "nowrap" }}>
                SCAN & REDEEM
              </span>
            </button>
            </div>
          </div>

          )}

          {/* TARJETA DE REGISTRO */}
          <div
            style={{
              flex: "0 0 auto",
              margin: "16px 20px 0",
              background: "#fff",
              borderRadius: "18px 18px 0 0",
              borderTop: `6px solid ${PINK}`,
              position: "relative",
              padding: "18px 30px 14px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14 }}>
              <div
                className="kiosk-a-gift"
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  border: "2px solid #f7b8d9",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flex: "0 0 auto",
                }}
              >
                <IconGift size={24} />
              </div>
              <div style={{ fontSize: 34, fontWeight: 900, fontStyle: "italic", letterSpacing: "-0.5px", whiteSpace: "nowrap" }}>
                <span style={{ color: INK }}>REGISTER </span>
                <span style={{ color: PINK }}>AND WIN!</span>
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "center" }}>
              <div
                style={{
                  width: 0,
                  height: 0,
                  borderLeft: "22px solid transparent",
                  borderRight: "22px solid transparent",
                  borderTop: `16px solid ${PINK}`,
                  marginTop: 10,
                }}
              />
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 10 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: "50%",
                  background: PINK,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flex: "0 0 auto",
                }}
                className="kiosk-a-phone"
              >
                <IconPhone size={20} />
              </div>
              {/* En modo atracción pasa a negrita (ver KioskAttract). */}
              <span className="kiosk-a-prompt" style={{ fontSize: 23, color: INK }}>Enter your phone number.</span>
            </div>

            {/* Visor + teclado juntos: en modo atracción los rodea un borde de neón
                con una luz que gira y un resplandor (ver PadLights). */}
            <div className="kiosk-a-pad" style={{ marginTop: 12 }}>
              <PadLights />
              <Display digits={digits} height={56} demo={demoState} />
            <div style={{ marginTop: 14 }}>
              <Keypad
                onDigit={addDigit}
                onBackspace={() => setDigits((d) => d.slice(0, -1))}
                onSend={send}
                keyH={62}
                gap={12}
                stacked={false}
                sending={isPending}
                demoPressed={demoState?.pressed}
              />
            </div>
            </div>
            {errorLine}

            <div style={{ marginTop: 12 }}>
              <Consent checked={consent} onToggle={() => setConsent((c) => !c)} align="center" onLegal={() => setPrivacyOpen(true)} />
            </div>
            <LegalLinks centered onOpen={() => setPrivacyOpen(true)} />
          </div>

          {/* PROMO INFERIOR */}
          <div style={{ flex: 1, minHeight: 0, margin: "0 20px", position: "relative", overflow: "hidden", background: "#fff" }}>
            <div className="kiosk-a-kb-soft" style={{ position: "absolute", inset: 0 }}>
              <Slot src={promoArt || PROMO_PORTRAIT} label="Descuentos exclusivos" fit="contain" bg="#fff" onEnded={nextPromo} />
            </div>
          </div>

          <div style={{ marginTop: 12 }}>
            <BottomIcons height={52} iconH={28} onCashier={openCashier} onSupport={openSupport} rounded={false} />
          </div>
        </Frame>
        {dialogs}
        {bigDeals}
        {screensaver}
      </>
    );
  }

  /* ══ APAISADO ══════════════════════════════════════════════════════════ */
  return (
    <>
      <Frame base={base} scale={scale} attract={attract} around={marquee}>
        {/* TOP BAR */}
        <div
          style={{
            height: 88,
            background: "#000",
            display: "flex",
            alignItems: "stretch",
            position: "relative",
            flex: "0 0 auto",
          }}
        >
          <div
            style={{
              width: 280,
              flex: "0 0 auto",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              justifyContent: "center",
              paddingLeft: 30,
            }}
          >
            {/* La tienda va primero: es la marca que el cliente reconoce al
                entrar, y Sweepstouch queda como el "powered by" del otro extremo. */}
            <div style={{ width: 210, height: 66 }}>
              <Slot src={store?.image || DEMO.logoH} label={store?.name || "LOGO TIENDA"} fit="contain" />
            </div>
          </div>

          {/*
            Panel blanco inclinado. `skewX` sobre una caja rectangular +
            `border-radius`: la diagonal sale del skew y las puntas romas del
            radio (un `clip-path: polygon()` no admite radio). El contenido va
            en un hijo con el skew inverso para que el texto no salga torcido.

            Padding lateral de 44: al inclinar, cada borde se corre ±20px entre
            el centro y las puntas, así que con menos aire la diagonal se comía
            la primera o la última letra.
          */}
          <div
            style={{
              flex: "0 0 auto",
              margin: "0 auto",
              background: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              // Las puntas del SVG redondean unos 14px.
              borderRadius: 14,
              transform: `skewX(-${SKEW}deg)`,
              // Para el brillo del modo atracción, que no se salga del panel.
              position: "relative",
              overflow: "hidden",
            }}
          >
            <span className="kiosk-a-shine" />
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                padding: "0 44px",
                transform: `skewX(${SKEW}deg)`,
              }}
            >
            <div
              className="kiosk-a-gift"
              style={{
                width: 56,
                height: 56,
                borderRadius: "50%",
                border: "2px solid #f7b8d9",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flex: "0 0 auto",
              }}
            >
              <IconGift size={34} />
            </div>
            {/* Sin bajada: "Enter your phone number" ya está sobre el teclado,
                justo donde se necesita. Repetirla acá arriba era decir dos veces
                lo mismo en la misma pantalla. Con un solo renglón, el
                `align-items: center` del panel lo centra vertical solo. */}
            <div style={{ fontSize: 30, fontWeight: 900, fontStyle: "italic", letterSpacing: "-0.5px", lineHeight: 1, whiteSpace: "nowrap" }}>
              <span style={{ color: INK }}>GET DEALS </span>
              <span style={{ color: PINK }}>ON YOUR PHONE</span>
            </div>
            </div>
          </div>

          {/* logo tienda + fecha */}
          <div style={{ width: 270, flex: "0 0 auto", display: "flex", alignItems: "center", justifyContent: "center", gap: 16, paddingRight: 10 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/kiosk2026/sweepstouch-logo.png"
              alt="sweepsTOUCH"
              style={{ width: 132, height: "auto", display: "block", flex: "0 0 auto" }}
            />
            <div style={{ width: 1, height: 48, background: "rgba(255,255,255,0.35)" }} />
            <div style={{ color: "#fff", fontSize: 17, lineHeight: 1.3, whiteSpace: "nowrap" }}>
              {dateShort}
              <br />
              {timeShort}
            </div>
          </div>
        </div>

        {/* CUERPO */}
        <div style={{ flex: 1, display: "flex", minHeight: 0, background: "#000", padding: "10px 12px 12px", boxSizing: "border-box" }}>
          <div style={{ flex: 1, display: "flex", minHeight: 0, borderRadius: 18, overflow: "hidden" }}>
            {/* IZQUIERDA */}
            <div style={{ width: 326, flex: "0 0 auto", position: "relative", overflow: "hidden", background: "#1a0a12", display: "flex", flexDirection: "column" }}>
              <div className="kiosk-a-kb" style={{ position: "absolute", inset: 0 }}>
                {/* Siempre el arte del opt-in, nunca una promo de la tienda: este panel
                    es la pieza que invita a registrarse, y es la que está pegada al
                    teclado. Antes tomaba `art[0]` y si la tienda tenía una promo
                    cargada, entraba ahí recortada y desplazaba al opt-in. */}
                <Slot src={optinLandscape} label="Promoción del sorteo" />
              </div>
              <div style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
                <BottomIcons height={42} iconH={26} onCashier={openCashier} onSupport={openSupport} rounded />
              </div>
            </div>

            {/* CENTRO: teclado */}
            {/* Centrado vertical: el bloque de registro tiene alto fijo y la columna
                sobra, asi que anclado arriba dejaba un hueco blanco abajo — mas
                todavia desde que la franja del pie esta apagada. `safe center` y no
                `center` a secas: si algun dia el contenido crece mas que la columna,
                se ancla arriba en vez de cortar el "Enter your phone number". */}
            <div style={{ flex: 1, background: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "safe center", padding: "20px 24px 20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14, alignSelf: "flex-start", marginLeft: 6 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: "50%",
                    background: PINK,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flex: "0 0 auto",
                  }}
                  className="kiosk-a-phone"
                >
                  <IconPhone size={22} />
                </div>
                {/* En un renglón sí o sí: partido en dos se leía como dos frases y
                    empujaba el teclado hacia abajo. El centro se ensanchó de 425
                    a 484px sacándole ancho a los dos paneles de arte. */}
                {/* En modo atracción pasa a negrita (ver KioskAttract). */}
                <span className="kiosk-a-prompt" style={{ fontSize: 26, color: INK, whiteSpace: "nowrap" }}>Enter your phone number.</span>
              </div>

              {/* Visor + teclado juntos: en modo atracción los rodea un borde de neón
                  con una luz que gira y un resplandor (ver PadLights). */}
              <div className="kiosk-a-pad" style={{ width: "100%", maxWidth: 396, marginTop: 10 }}>
                <PadLights />
                <Display digits={digits} height={54} demo={demoState} />
              <div style={{ width: "100%", marginTop: 10 }}>
                <Keypad
                  onDigit={addDigit}
                  onBackspace={() => setDigits((d) => d.slice(0, -1))}
                  onSend={send}
                  keyH={54}
                  gap={10}
                  stacked
                  sending={isPending}
                  demoPressed={demoState?.pressed}
                />
              </div>
              </div>
              {errorLine}

              {/* Bien separado de la fila DELETE/0/SEND: el legal queda justo
                  bajo las teclas y con el dedo marcando se tildaba solo. */}
              <div style={{ marginTop: 26, width: "100%", maxWidth: 396 }}>
                <Consent checked={consent} onToggle={() => setConsent((c) => !c)} align="left" onLegal={() => setPrivacyOpen(true)} />
              </div>
              {/* Separado del teclado a propósito: pegado al 0 y al SEND, el
                  dedo lo abría solo mientras se marcaba el número. */}
              <div style={{ alignSelf: "flex-start", marginTop: 14 }}>
                <LegalLinks centered={false} onOpen={() => setPrivacyOpen(true)} />
              </div>
            </div>

            {/* DERECHA */}
            <div style={{ width: 470, flex: "0 0 auto", position: "relative", background: "#fff", overflow: "hidden" }}>
              <div className="kiosk-a-kb-soft" style={{ position: "absolute", inset: 0 }}>
                {/* Las promos cargadas (imagen o video) tienen prioridad; sin promos se usa el respaldo horizontal. */}
                <div style={{ width: "100%", height: "100%", transform: promoArt ? undefined : "scale(1.3)" }}>
                  <Slot src={promoArt || PROMO_LANDSCAPE} label="Descuentos exclusivos" fit="contain" bg="#fff" onEnded={nextPromo} />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* La franja va al PIE, no debajo de la barra superior como venia en
            el archivo: arriba partia en dos la lectura del kiosco — logo,
            franja, y recien el teclado. Abajo cierra la pantalla y queda a la
            altura de la mano, que es donde el cliente busca el boton. */}
        {showScanBanner && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              width: "100%",
              height: 84,
              flex: "0 0 auto",
              padding: "0 20px",
              boxSizing: "border-box",
              background: PINK,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/kiosk2026/referral-coupon.png"
              alt="Cupón de $10 OFF"
              style={{ display: "block", width: 156, height: 78, objectFit: "contain", flex: "0 0 auto" }}
            />
            <div style={{ flex: 1, minWidth: 0, display: "flex", justifyContent: "flex-start" }}>
              <div style={{ textAlign: "left" }}>
              <div style={{ color: "#fff", fontSize: 32, fontWeight: 900, lineHeight: 1.1, whiteSpace: "nowrap" }}>
                THANKS FOR REFERRING! GET $10 OFF
              </div>
              <div style={{ color: "#000", fontSize: 26, fontWeight: 800, lineHeight: 1.2, marginTop: 2, whiteSpace: "nowrap" }}>
                Escanea aquí el QR que recibiste por referir.
              </div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flex: "0 0 auto" }}>
              <QrScan size={58} onClick={() => setScanOpen(true)} />
              <button
                type="button"
                onClick={() => setScanOpen(true)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  height: 58,
                  width: 220,
                  background: "#f1f1f1",
                  border: "1px solid #dcdcdc",
                  borderRadius: 16,
                  cursor: "pointer",
                  boxShadow: "0 2px 6px rgba(0,0,0,0.18)",
                }}
              >
                <span style={{ color: PINK, fontSize: 18, fontWeight: 900, fontStyle: "italic", letterSpacing: 0.5, whiteSpace: "nowrap" }}>
                  SCAN & REDEEM
                </span>
              </button>
            </div>
          </div>
        )}

      </Frame>
      {dialogs}
      {bigDeals}
      {screensaver}
    </>
  );
}
