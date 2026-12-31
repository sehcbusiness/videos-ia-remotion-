import React from "react";
import {
  AbsoluteFill,
  Audio,
  CalculateMetadataFunction,
  Composition,
  Easing,
  Sequence,
  continueRender,
  delayRender,
  interpolate,
  registerRoot,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

/* ───────────────────────── Tipos ───────────────────────── */

type Word = { text: string; start: number; end: number; highlight: boolean };
type SceneId = "gancho" | "animo" | "celular" | "venezuela" | "cta";
type Page = { scene: SceneId; start: number; end: number; words: Word[] };
type SceneTime = { id: SceneId; start: number; end: number };
type Captions = {
  duration: number;
  scenes: SceneTime[];
  cues: Record<string, number>;
  pages: Page[];
};
type Sfx = { whoosh: boolean; pop: boolean };
type ReelProps = { data: Captions | null; sfx: Sfx };

/* ───────────────────────── Estilo ───────────────────────── */

const FPS = 30;
const COLA_SEGUNDOS = 0.4;
const SOLAPE = 12; // frames que la escena anterior queda debajo durante la transición

const C = {
  noche: "#0E0B2B",
  violeta: "#4B2BD9",
  verde: "#19E28A",
  amarillo: "#FFD21F",
  coral: "#FF4D5E",
  cian: "#3EE6FF",
  azulVe: "#00247D",
  rojoVe: "#CF142B",
  blanco: "#FFFFFF",
};

const TITULO = "'Anton', 'Oswald', Impact, sans-serif";
const CURSIVA = "'Instrument Serif', Georgia, serif";
const TEXTO = "'Inter', Helvetica, Arial, sans-serif";

/* Carga de fuentes sin paquetes extra. Si Google Fonts falla, usa las de respaldo. */
const fuentesHandle = delayRender("Cargando fuentes");
let fuentesListas = false;
const terminarFuentes = () => {
  if (!fuentesListas) {
    fuentesListas = true;
    continueRender(fuentesHandle);
  }
};
const hoja = document.createElement("link");
hoja.rel = "stylesheet";
hoja.href =
  "https://fonts.googleapis.com/css2?family=Anton&family=Instrument+Serif:ital@1&family=Inter:wght@600;800&display=swap";
hoja.onload = () => {
  Promise.all([
    document.fonts.load("400 100px Anton"),
    document.fonts.load("italic 400 100px 'Instrument Serif'"),
    document.fonts.load("600 40px Inter"),
    document.fonts.load("800 40px Inter"),
  ]).then(terminarFuentes, terminarFuentes);
};
hoja.onerror = terminarFuentes;
document.head.appendChild(hoja);
setTimeout(terminarFuentes, 10000);

/* ───────────────────────── Animación ───────────────────────── */

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const useSpring = (delay = 0, damping = 13) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping, stiffness: 170, mass: 0.7 } });
};

/** Entrada con resorte en el frame `at` (relativo a la escena). */
const Pop: React.FC<{
  at: number;
  x?: number;
  y?: number;
  rotate?: number;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ at, x = 0, y = 90, rotate = 0, style, children }) => {
  const p = useSpring(at);
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        position: "absolute",
        ...style,
        opacity: interpolate(frame, [at, at + 5], [0, 1], clamp),
        transform: `translate(${(1 - p) * x}px, ${(1 - p) * y}px) scale(${0.6 + 0.4 * p}) rotate(${rotate}deg)`,
      }}
    >
      {children}
    </div>
  );
};

const flotar = (frame: number, fase = 0, amplitud = 12) => Math.sin(frame / 14 + fase) * amplitud;

const Titulo: React.FC<{
  at: number;
  top: number;
  size: number;
  color?: string;
  cursiva?: boolean;
  children: React.ReactNode;
}> = ({ at, top, size, color = C.blanco, cursiva = false, children }) => (
  <Pop at={at} style={{ top, left: 0, width: 1080, textAlign: "center" }}>
    <div
      style={{
        fontFamily: cursiva ? CURSIVA : TITULO,
        fontStyle: cursiva ? "italic" : "normal",
        fontSize: size,
        lineHeight: 1.02,
        color,
        textTransform: cursiva ? "none" : "uppercase",
        textShadow: "0 8px 30px rgba(0,0,0,.45)",
      }}
    >
      {children}
    </div>
  </Pop>
);

/* ───────────────────────── Ilustraciones SVG ───────────────────────── */

type IconName =
  | "dolar" | "chip" | "play" | "libro" | "formas" | "regalo" | "tijeras"
  | "micro" | "chispa" | "movil" | "cambio" | "enlace" | "cohete" | "check" | "enviar";

const Icon: React.FC<{ name: IconName; size?: number; color?: string }> = ({
  name,
  size = 100,
  color = C.blanco,
}) => {
  const trazo = {
    stroke: color,
    strokeWidth: 7,
    fill: "none",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  const formas: Record<IconName, React.ReactNode> = {
    dolar: <path {...trazo} d="M50 10v80M68 27C62 20 33 17 33 35s36 12 36 30-30 18-39 7" />,
    chip: (
      <g {...trazo}>
        <rect x="24" y="24" width="52" height="52" rx="10" />
        <path d="M38 24V8M62 24V8M38 92V76M62 92V76M24 38H8M24 62H8M92 38H76M92 62H76" />
        <circle cx="50" cy="50" r="10" fill={color} />
      </g>
    ),
    play: (
      <g {...trazo}>
        <rect x="8" y="18" width="84" height="64" rx="14" />
        <path d="M42 35l24 15-24 15z" fill={color} />
      </g>
    ),
    libro: (
      <path {...trazo} d="M50 24C38 14 22 14 10 18v62c12-4 28-4 40 6 12-10 28-10 40-6V18c-12-4-28-4-40 6zm0 0v62" />
    ),
    formas: (
      <g {...trazo}>
        <circle cx="30" cy="30" r="18" />
        <rect x="56" y="14" width="32" height="32" rx="5" />
        <path d="M50 56l24 34H26z" />
      </g>
    ),
    regalo: (
      <path {...trazo} d="M14 42h72v16H14zM20 58v30h60V58M50 42v46M50 42C30 40 24 14 38 14s12 28 12 28 -2-28 12-28 8 26-12 28" />
    ),
    tijeras: (
      <g {...trazo}>
        <circle cx="24" cy="74" r="13" />
        <circle cx="76" cy="74" r="13" />
        <path d="M32 64L72 12M68 64L28 12" />
      </g>
    ),
    micro: (
      <g {...trazo}>
        <rect x="36" y="8" width="28" height="50" rx="14" />
        <path d="M22 44c0 38 56 38 56 0M50 73v19M34 92h32" />
      </g>
    ),
    chispa: <path {...trazo} d="M44 10l9 29 29 9-29 9-9 29-9-29-29-9 29-9zM78 66l4 12 12 4-12 4-4 12-4-12-12-4 12-4z" />,
    movil: (
      <g {...trazo}>
        <rect x="26" y="6" width="48" height="88" rx="11" />
        <path d="M44 80h12M38 40h24M54 32l8 8-8 8" />
      </g>
    ),
    cambio: <path {...trazo} d="M14 34h68M66 18l16 16-16 16M86 68H18M34 52L18 68l16 16" />,
    enlace: (
      <path {...trazo} d="M42 58l16-16M46 28l9-9c18-18 44 8 26 26l-9 9M54 72l-9 9c-18 18-44-8-26-26l9-9" />
    ),
    cohete: (
      <path {...trazo} d="M50 6c22 16 24 40 14 60H36C26 46 28 22 50 6zM36 50L18 66v18l20-14M64 50l18 16v18L62 70M44 78l6 16 6-16M50 30a7 7 0 1 0 .1 0" />
    ),
    check: <path {...trazo} strokeWidth={12} d="M16 54l22 22 46-50" />,
    enviar: <path {...trazo} d="M10 50l80-38-24 78-18-28zM48 62l42-50" />,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ display: "block" }}>
      {formas[name]}
    </svg>
  );
};

const Moneda: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 100 100">
    <circle cx="50" cy="50" r="48" fill={C.amarillo} />
    <circle cx="50" cy="50" r="38" fill="none" stroke="#B88A00" strokeWidth="4" />
    <path d="M50 22v56M62 35C55 28 38 30 39 40s23 8 23 20-18 13-26 5" fill="none" stroke="#7A5900" strokeWidth="7" strokeLinecap="round" />
  </svg>
);

const LluviaMonedas: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      {new Array(12).fill(0).map((_, i) => {
        const x = (i * 263) % 1000;
        const y = ((i * 347 + frame * (11 + (i % 4) * 3)) % 2200) - 180;
        return (
          <div key={i} style={{ position: "absolute", left: x, top: y, opacity: 0.55, transform: `rotate(${frame * 4 + i * 30}deg)` }}>
            <Moneda size={60 + (i % 3) * 24} />
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

const Fondo: React.FC<{ a: string; b: string; luz: string }> = ({ a, b, luz }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: `linear-gradient(170deg, ${a}, ${b})`, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at ${50 + Math.sin(frame / 35) * 30}% 34%, ${luz}66, transparent 55%)`,
        }}
      />
      <svg width="1080" height="1920" style={{ position: "absolute", opacity: 0.09 }}>
        {new Array(16).fill(0).map((_, i) => {
          const y = ((i * 160 + frame * 5) % 2560) - 320;
          return <line key={i} x1="-100" y1={y + 260} x2="1180" y2={y - 260} stroke={C.blanco} strokeWidth="3" />;
        })}
      </svg>
    </AbsoluteFill>
  );
};

/* ───────────────────────── Escenas ───────────────────────── */

type At = (cue: string) => number;

const tarjeta: React.CSSProperties = {
  borderRadius: 40,
  background: "rgba(255,255,255,.12)",
  border: "3px solid rgba(255,255,255,.25)",
  boxShadow: "0 30px 60px rgba(0,0,0,.35)",
  color: C.blanco,
  fontFamily: TEXTO,
  boxSizing: "border-box",
};

const Ficha: React.FC<{ icon: IconName; label: string; color: string; width?: number }> = ({
  icon,
  label,
  color,
  width = 300,
}) => (
  <div style={{ ...tarjeta, width, height: 250, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14 }}>
    <Icon name={icon} size={112} color={color} />
    <div style={{ fontSize: 36, fontWeight: 800, textAlign: "center" }}>{label}</div>
  </div>
);

const Gancho: React.FC<{ at: At }> = ({ at }) => {
  const frame = useCurrentFrame();
  const golpe = useSpring(0, 9);
  const contraste = at("tu");
  const salida = interpolate(frame, [contraste - 6, contraste + 2], [1, 0], clamp);
  const linea = interpolate(frame, [contraste + 4, contraste + 30], [0, 1], clamp);
  const sacudida = frame < 10 ? Math.sin(frame * 3) * (10 - frame) * 2 : 0;
  return (
    <AbsoluteFill>
      <Fondo a="#1B0F5C" b={C.noche} luz={C.verde} />
      <LluviaMonedas />
      {/* Visible desde el primer frame */}
      <div
        style={{
          position: "absolute", top: 150, width: 1080, textAlign: "center",
          transform: `translateX(${sacudida}px) scale(${1.25 - 0.25 * golpe})`,
          textShadow: "0 10px 40px rgba(0,0,0,.6)",
        }}
      >
        <div style={{ fontFamily: TITULO, fontSize: 210, lineHeight: 1, color: C.verde }}>MILES DE</div>
        <div style={{ fontFamily: TITULO, fontSize: 210, lineHeight: 1.05, color: C.blanco }}>DÓLARES</div>
        <div style={{ fontFamily: CURSIVA, fontStyle: "italic", fontSize: 92, color: C.amarillo }}>creando videos con IA</div>
      </div>

      <AbsoluteFill style={{ opacity: salida }}>
        <Pop at={-5} x={-300} style={{ left: 100, top: 720 }} rotate={-6}>
          <div style={{ transform: `translateY(${flotar(frame)}px)` }}>
            <Ficha icon="dolar" label="Ganancias" color={C.verde} width={400} />
          </div>
        </Pop>
        <Pop at={at("ia")} x={300} style={{ right: 100, top: 800 }} rotate={6}>
          <div style={{ transform: `translateY(${flotar(frame, 2)}px)` }}>
            <Ficha icon="chip" label="Inteligencia artificial" color={C.cian} width={400} />
          </div>
        </Pop>
        <Pop at={-3} style={{ left: 390, top: 1040 }}>
          <Icon name="play" size={300} color={C.amarillo} />
        </Pop>
      </AbsoluteFill>

      <Pop at={contraste} x={-500} y={0} style={{ left: 70, top: 750 }}>
        <div style={{ ...tarjeta, width: 450, height: 500, padding: 36, background: "rgba(25,226,138,.18)" }}>
          <div style={{ fontSize: 48, fontWeight: 800 }}>Otros</div>
          <svg width="370" height="300" viewBox="0 0 370 300">
            <path d="M10 270L100 210L170 235L260 110L355 25" fill="none" stroke={C.verde} strokeWidth="18" strokeLinecap="round" strokeDasharray="520" strokeDashoffset={520 * (1 - linea)} />
          </svg>
          <div style={{ fontSize: 36, fontWeight: 600 }}>ya crean videos</div>
        </div>
      </Pop>
      <Pop at={contraste + 4} x={500} y={0} style={{ right: 70, top: 750 }}>
        <div style={{ ...tarjeta, width: 450, height: 500, padding: 36, background: "rgba(255,77,94,.2)" }}>
          <div style={{ fontSize: 48, fontWeight: 800 }}>Tú</div>
          <svg width="370" height="300" viewBox="0 0 370 300">
            <path d="M10 250H355" fill="none" stroke={C.coral} strokeWidth="18" strokeLinecap="round" strokeDasharray="6 34" />
            <g transform={`translate(185 135) scale(${1 + Math.sin(frame / 5) * 0.05})`}>
              <circle r="80" fill="none" stroke={C.coral} strokeWidth="14" />
              <path d="M-24 -28v56M24 -28v56" stroke={C.coral} strokeWidth="20" strokeLinecap="round" />
            </g>
          </svg>
          <div style={{ fontSize: 36, fontWeight: 600, opacity: frame >= at("ninguno") ? 1 : 0.25 }}>todavía ninguno</div>
        </div>
      </Pop>
    </AbsoluteFill>
  );
};

const Animo: React.FC<{ at: At }> = ({ at }) => {
  const frame = useCurrentFrame();
  const guia = at("guia");
  const sube = interpolate(frame, [0, 25], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const antes = interpolate(frame, [guia - 6, guia + 2], [1, 0], clamp);
  return (
    <AbsoluteFill>
      <Fondo a={C.violeta} b="#170B4A" luz={C.amarillo} />
      <Titulo at={0} top={140} size={190}>No pierdas</Titulo>
      <Titulo at={5} top={325} size={150} cursiva color={C.amarillo}>las ganas</Titulo>

      {/* Del estancamiento al avance */}
      <AbsoluteFill style={{ opacity: antes }}>
        <svg width="1080" height="1920">
          {[0, 1, 2, 3].map((i) => (
            <rect key={i} x={120 + i * 220} y={1250 - (i + 1) * 130 * sube} width="180" height={(i + 1) * 130 * sube} rx="24" fill={C.verde} opacity={0.35 + i * 0.2} />
          ))}
        </svg>
        <div style={{ position: "absolute", left: 130 + sube * 640, top: 1000 - sube * 520, transform: "rotate(45deg)" }}>
          <Icon name="cohete" size={230} color={C.amarillo} />
        </div>
      </AbsoluteFill>

      <Pop at={guia} y={400} style={{ left: 250, top: 520 }} rotate={-4}>
        <div style={{ width: 580, height: 580, borderRadius: "24px 48px 48px 24px", background: C.amarillo, borderLeft: `36px solid ${C.coral}`, boxShadow: "0 40px 80px rgba(0,0,0,.45)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: C.noche }}>
          <Icon name="libro" size={200} color={C.noche} />
          <div style={{ fontFamily: TITULO, fontSize: 200, lineHeight: 1.15 }}>GUÍA</div>
          <div style={{ fontFamily: CURSIVA, fontStyle: "italic", fontSize: 60 }}>para crear tus videos</div>
        </div>
      </Pop>
      <Pop at={at("explicativa")} x={200} style={{ right: 90, top: 500 }} rotate={10}>
        <div style={{ background: C.verde, color: C.noche, borderRadius: 100, padding: "22px 44px", fontFamily: TITULO, fontSize: 62, textAlign: "center" }}>
          100% EXPLICATIVA
        </div>
      </Pop>

      <Pop at={at("videos")} style={{ left: 60, top: 1180 - 60 }}>
        <Ficha icon="play" label="Tus videos" color={C.coral} />
      </Pop>
      <Pop at={at("ia2")} style={{ left: 390, top: 1180 - 60 }}>
        <Ficha icon="chip" label="Con IA" color={C.cian} />
      </Pop>
      <Pop at={at("animaciones")} style={{ left: 720, top: 1180 - 60 }}>
        <div style={{ transform: `rotate(${flotar(frame, 0, 7)}deg)` }}>
          <Ficha icon="formas" label="Animaciones" color={C.amarillo} />
        </div>
      </Pop>
      <Pop at={at("gratuitas")} style={{ right: 55, top: 1070 }} rotate={14}>
        <div style={{ background: C.coral, color: C.blanco, borderRadius: 24, padding: "10px 30px", fontFamily: TITULO, fontSize: 58 }}>GRATIS</div>
      </Pop>
    </AbsoluteFill>
  );
};

const Celular: React.FC<{ at: At }> = ({ at }) => {
  const frame = useCurrentFrame();
  const unico = at("unico");
  const encoge = interpolate(frame, [unico - 6, unico + 10], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const herramientas: { icon: IconName; color: string }[] = [
    { icon: "tijeras", color: C.coral },
    { icon: "micro", color: C.cian },
    { icon: "chispa", color: C.amarillo },
    { icon: "formas", color: C.verde },
  ];
  return (
    <AbsoluteFill>
      <Fondo a="#06695A" b="#071E2E" luz={C.cian} />
      <Titulo at={0} top={120} size={130}>Todo desde</Titulo>
      <Titulo at={4} top={255} size={150} cursiva color={C.cian}>tu celular</Titulo>

      <div style={{ position: "absolute", left: 270, top: 460, transformOrigin: "50% 0%", transform: `translateX(${-270 * encoge}px) scale(${1 - 0.3 * encoge})` }}>
        <Pop at={Math.max(at("celular") - 8, 0)} y={600} style={{ position: "relative" }}>
          <div style={{ width: 540, height: 840, borderRadius: 80, border: "18px solid #05070D", background: "linear-gradient(160deg,#243B6B,#0D1330)", boxShadow: "0 40px 90px rgba(0,0,0,.55)", position: "relative", boxSizing: "border-box" }}>
            <div style={{ position: "absolute", top: 20, left: 162, width: 180, height: 40, borderRadius: 30, background: "#05070D" }} />
            {herramientas.map((h, i) => (
              <Pop key={h.icon} at={at("herramientas") + i * 4} style={{ left: 44 + (i % 2) * 226, top: 110 + Math.floor(i / 2) * 270 }}>
                <div style={{ ...tarjeta, width: 190, height: 230, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 18 }}>
                  <Icon name={h.icon} size={100} color={h.color} />
                  <div style={{ fontSize: 30, fontWeight: 800, color: C.verde }}>GRATIS</div>
                </div>
              </Pop>
            ))}
            <Pop at={at("herramientas") + 18} style={{ left: 100, top: 690 }}>
              <Icon name="play" size={100} color={C.blanco} />
            </Pop>
          </div>
        </Pop>
      </div>

      <Pop at={unico} x={500} y={0} style={{ left: 500, top: 540 }}>
        <div style={{ width: 520, borderRadius: 40, background: C.blanco, color: C.noche, padding: 40, boxSizing: "border-box", fontFamily: TEXTO, boxShadow: "0 40px 80px rgba(0,0,0,.45)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 38, fontWeight: 800 }}>
            <Icon name="check" size={56} color="#0A9D5C" /> Herramientas gratis
          </div>
          <div style={{ borderTop: "5px dashed #C9CAD8", margin: "34px 0" }} />
          <div style={{ fontFamily: CURSIVA, fontStyle: "italic", fontSize: 66, textAlign: "center" }}>tu único gasto:</div>
          <div style={{ fontFamily: TITULO, fontSize: 130, textAlign: "center", color: C.coral, opacity: frame >= at("comprarGuia") - 8 ? 1 : 0.2 }}>LA GUÍA</div>
        </div>
      </Pop>
    </AbsoluteFill>
  );
};

const estrella = (cx: number, cy: number, r: number) =>
  new Array(10)
    .fill(0)
    .map((_, i) => {
      const ang = (Math.PI / 5) * i - Math.PI / 2;
      const radio = i % 2 === 0 ? r : r * 0.4;
      return `${cx + Math.cos(ang) * radio},${cy + Math.sin(ang) * radio}`;
    })
    .join(" ");

const Bandera: React.FC = () => (
  <svg width="570" height="380" viewBox="0 0 660 440" style={{ display: "block", borderRadius: 30, boxShadow: "0 30px 70px rgba(0,0,0,.5)" }}>
    <rect width="660" height="147" fill={C.amarillo} />
    <rect y="146" width="660" height="148" fill={C.azulVe} />
    <rect y="293" width="660" height="147" fill={C.rojoVe} />
    {new Array(8).fill(0).map((_, i) => {
      const ang = Math.PI + (Math.PI / 180) * (20 + i * 20);
      return <polygon key={i} points={estrella(330 + Math.cos(ang) * 150, 292 + Math.sin(ang) * 112, 17)} fill={C.blanco} />;
    })}
  </svg>
);

const Pago: React.FC<{ icon: IconName; monto: string; metodo: string; color: string }> = ({ icon, monto, metodo, color }) => (
  <div style={{ width: 900, height: 220, borderRadius: 44, background: C.blanco, display: "flex", alignItems: "center", gap: 40, padding: "0 48px", boxSizing: "border-box", boxShadow: "0 30px 60px rgba(0,0,0,.45)" }}>
    <div style={{ width: 160, height: 160, borderRadius: 100, background: color, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Icon name={icon} size={108} />
    </div>
    <div style={{ color: C.noche }}>
      <div style={{ fontFamily: TITULO, fontSize: 118, lineHeight: 1.1 }}>{monto}</div>
      <div style={{ fontFamily: TEXTO, fontWeight: 800, fontSize: 40 }}>{metodo}</div>
    </div>
  </div>
);

const Venezuela: React.FC<{ at: At }> = ({ at }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Fondo a="#0A2E8F" b="#050B2B" luz={C.amarillo} />
      <div style={{ position: "absolute", bottom: 0, width: 1080, height: 260, background: `linear-gradient(transparent, ${C.rojoVe})` }} />
      <Titulo at={0} top={100} size={110} cursiva color={C.amarillo}>y lo mejor, si estás en</Titulo>
      <Titulo at={Math.max(at("venezuela") - 6, 0)} top={225} size={190}>Venezuela</Titulo>
      <Pop at={6} style={{ left: 255, top: 455 }}>
        <div style={{ transform: `rotate(${Math.sin(frame / 18) * 2}deg) skewY(${Math.sin(frame / 12) * 1.5}deg)` }}>
          <Bandera />
        </div>
      </Pop>
      <Pop at={at("bolivares")} x={-700} y={0} style={{ left: 90, top: 870 }}>
        <Pago icon="movil" monto="3.000 Bs" metodo="por Pago Móvil" color={C.azulVe} />
      </Pop>
      <Pop at={at("usdt")} x={700} y={0} style={{ left: 90, top: 1115 }}>
        <Pago icon="cambio" monto="3 USDT" metodo="por Binance" color="#0A9D5C" />
      </Pop>
    </AbsoluteFill>
  );
};

const Cta: React.FC<{ at: At }> = ({ at }) => {
  const frame = useCurrentFrame();
  const comenta = at("comenta");
  const letras = "GUÍA".slice(0, Math.max(0, Math.floor((frame - comenta - 6) / 4)));
  const pulso = 1 + Math.sin(frame / 5) * 0.035;
  return (
    <AbsoluteFill>
      <Fondo a="#D9204A" b="#2A0838" luz={C.amarillo} />
      <Titulo at={0} top={130} size={120} cursiva>comenta la palabra</Titulo>
      <Titulo at={Math.max(comenta - 4, 0)} top={270} size={360} color={C.amarillo}>Guía</Titulo>

      <Pop at={comenta} style={{ left: 80, top: 730 }}>
        <div style={{ width: 920, height: 170, borderRadius: 100, background: C.blanco, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 28px 0 60px", boxSizing: "border-box", boxShadow: "0 30px 60px rgba(0,0,0,.4)" }}>
          <div style={{ fontFamily: TEXTO, fontWeight: 800, fontSize: 68, color: C.noche }}>
            {letras}
            <span style={{ opacity: Math.floor(frame / 10) % 2 ? 0 : 1, color: C.coral }}>|</span>
          </div>
          <div style={{ width: 124, height: 124, borderRadius: 80, background: C.coral, display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${pulso})` }}>
            <Icon name="enviar" size={72} />
          </div>
        </div>
      </Pop>

      <Pop at={at("enlace")} x={-600} y={0} style={{ left: 80, top: 945 }}>
        <div style={{ ...tarjeta, width: 920, height: 160, display: "flex", alignItems: "center", gap: 36, padding: "0 48px" }}>
          <Icon name="enlace" size={96} color={C.amarillo} />
          <div style={{ fontSize: 46, fontWeight: 800 }}>o revisa el enlace de mi perfil</div>
        </div>
      </Pop>

      <Pop at={at("arranca")} y={300} style={{ left: 190, top: 1145 }}>
        <div style={{ width: 700, height: 180, borderRadius: 100, background: C.verde, color: C.noche, display: "flex", alignItems: "center", justifyContent: "center", gap: 30, fontFamily: TITULO, fontSize: 76, transform: `scale(${pulso})` }}>
          <Icon name="cohete" size={100} color={C.noche} /> ARRANCA HOY
        </div>
      </Pop>
    </AbsoluteFill>
  );
};

const ESCENAS: Record<SceneId, React.FC<{ at: At }>> = {
  gancho: Gancho,
  animo: Animo,
  celular: Celular,
  venezuela: Venezuela,
  cta: Cta,
};

/* ───────────────────────── Transiciones ───────────────────────── */

const Transicion: React.FC<{ tipo: SceneId; children: React.ReactNode }> = ({ tipo, children }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [0, SOLAPE], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const estilos: Record<SceneId, React.CSSProperties> = {
    gancho: {},
    animo: { transform: `translateX(${(1 - p) * 100}%)` },
    celular: { clipPath: `circle(${p * 125}% at 50% 60%)` },
    venezuela: { transform: `translateY(${(1 - p) * 100}%)` },
    cta: { opacity: p, transform: `scale(${1.35 - 0.35 * p})` },
  };
  return <AbsoluteFill style={estilos[tipo]}>{children}</AbsoluteFill>;
};

/* ───────────────────────── Subtítulos ───────────────────────── */

const Subtitulo: React.FC<{ page: Page; inicio: number }> = ({ page, inicio }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = (inicio + frame) / fps;
  const entrada = spring({ frame, fps, config: { damping: 14, stiffness: 220, mass: 0.5 } });
  return (
    <div
      style={{
        position: "absolute", left: 70, width: 940, top: 1400, height: 280,
        display: "flex", flexWrap: "wrap", alignContent: "center", justifyContent: "center", alignItems: "baseline",
        columnGap: 24, rowGap: 0,
        transform: `translateY(${(1 - entrada) * 40}px) scale(${0.92 + 0.08 * entrada})`,
      }}
    >
      {page.words.map((w, i) => {
        const dicha = t >= w.start - 0.05;
        return (
          <span
            key={i}
            style={{
              fontFamily: w.highlight ? CURSIVA : TITULO,
              fontStyle: w.highlight ? "italic" : "normal",
              fontSize: w.highlight ? 128 : 94,
              lineHeight: 1.08,
              textTransform: w.highlight ? "none" : "uppercase",
              color: w.highlight && dicha ? C.amarillo : C.blanco,
              opacity: dicha ? 1 : 0.35,
              textShadow: "0 0 8px rgba(0,0,0,.9), 0 6px 24px rgba(0,0,0,.85), 0 3px 3px #000",
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
};

/* ───────────────────────── Video ───────────────────────── */

const Efecto: React.FC<{ frame: number; archivo: string; volumen: number }> = ({ frame, archivo, volumen }) => (
  <Sequence from={Math.max(frame, 0)} durationInFrames={FPS}>
    <Audio src={staticFile(archivo)} volume={volumen} />
  </Sequence>
);

const ReelVideo: React.FC<ReelProps> = ({ data, sfx }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  if (!data) {
    return <AbsoluteFill style={{ background: C.noche }} />;
  }
  const aFrame = (segundos: number) => Math.round(segundos * fps);

  return (
    <AbsoluteFill style={{ background: C.noche }}>
      {data.scenes.map((s, i) => {
        const desde = aFrame(s.start);
        const hasta = i === data.scenes.length - 1 ? durationInFrames : aFrame(data.scenes[i + 1].start) + SOLAPE;
        const Escena = ESCENAS[s.id];
        const at: At = (cue) => Math.max(aFrame(data.cues[cue] ?? s.start) - desde - 3, 0);
        return (
          <Sequence key={s.id} from={desde} durationInFrames={Math.max(hasta - desde, 1)}>
            <Transicion tipo={s.id}>
              <Escena at={at} />
            </Transicion>
          </Sequence>
        );
      })}

      {data.pages.map((page, i) => {
        const desde = aFrame(page.start);
        const siguiente = data.pages[i + 1];
        const hasta = Math.min(aFrame(page.end), siguiente ? aFrame(siguiente.start) : durationInFrames);
        return (
          <Sequence key={i} from={desde} durationInFrames={Math.max(hasta - desde, 1)}>
            <Subtitulo page={page} inicio={desde} />
          </Sequence>
        );
      })}

      {/* Barra de avance */}
      <div style={{ position: "absolute", top: 0, left: 0, height: 12, width: (1080 * frame) / durationInFrames, background: C.amarillo }} />

      <Audio src={staticFile("voz.wav")} />

      {sfx.whoosh &&
        data.scenes.slice(1).map((s) => (
          <Efecto key={s.id} frame={aFrame(s.start)} archivo="sfx/whoosh.wav" volumen={0.22} />
        ))}
      {sfx.pop &&
        [0, ...["ia", "tu", "guia", "videos", "animaciones", "unico", "bolivares", "usdt", "comenta", "enlace", "arranca"].map((c) => aFrame(data.cues[c] ?? 0) - 3)].map(
          (f, i) => <Efecto key={i} frame={f} archivo="sfx/pop.wav" volumen={0.18} />,
        )}
    </AbsoluteFill>
  );
};

/* ───────────────────────── Composición ───────────────────────── */

const existe = async (archivo: string): Promise<boolean> => {
  try {
    const res = await fetch(staticFile(archivo));
    return res.ok && !(res.headers.get("content-type") ?? "").includes("text/html");
  } catch {
    return false;
  }
};

const calculateMetadata: CalculateMetadataFunction<ReelProps> = async ({ props }) => {
  const res = await fetch(staticFile("captions.json"));
  if (!res.ok) {
    throw new Error("Falta public/captions.json. Ejecuta antes: python generar_voz.py");
  }
  const data = (await res.json()) as Captions;
  const [whoosh, pop] = await Promise.all([existe("sfx/whoosh.wav"), existe("sfx/pop.wav")]);
  return {
    durationInFrames: Math.ceil((data.duration + COLA_SEGUNDOS) * FPS),
    props: { ...props, data, sfx: { whoosh, pop } },
  };
};

const propsIniciales: ReelProps = { data: null, sfx: { whoosh: false, pop: false } };

const Root: React.FC = () => (
  <Composition
    id="ReelVideo"
    component={ReelVideo}
    width={1080}
    height={1920}
    fps={FPS}
    durationInFrames={300}
    defaultProps={propsIniciales}
    calculateMetadata={calculateMetadata}
  />
);

registerRoot(Root);
