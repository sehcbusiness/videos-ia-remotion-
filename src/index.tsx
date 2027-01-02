import React from "react";
import {
  AbsoluteFill,
  Audio,
  CalculateMetadataFunction,
  Composition,
  Easing,
  getRemotionEnvironment,
  interpolate,
  registerRoot,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

/* ───────────────────────── Tipos y datos ───────────────────────── */

type SceneId = "adn" | "eiffel" | "tiburones" | "cierre";

type CueKey =
  | "adn"
  | "banana"
  | "eiffel"
  | "verano"
  | "hierro"
  | "tiburones"
  | "arboles"
  | "dinosaurios"
  | "comenta"
  | "sigueme";

type Cues = Partial<Record<CueKey, number>>;
type SceneTiming = { id: SceneId; start: number; end: number };
type Word = { text: string; start: number; end: number; highlight: boolean };
type Page = { start: number; end: number; words: Word[] };
type Captions = {
  duration: number;
  scenes: SceneTiming[];
  cues: Cues;
  pages: Page[];
};
type ReelProps = { captions: Captions };

// Solo se usa en Studio/Player cuando todavía no existe captions.json.
const FALLBACK: Captions = {
  duration: 24,
  scenes: [
    { id: "adn", start: 0, end: 6 },
    { id: "eiffel", start: 6, end: 12 },
    { id: "tiburones", start: 12, end: 18 },
    { id: "cierre", start: 18, end: 24 },
  ],
  cues: {
    adn: 1,
    banana: 2.5,
    eiffel: 7,
    verano: 8.5,
    hierro: 10,
    tiburones: 13,
    arboles: 14.5,
    dinosaurios: 16,
    comenta: 19.5,
    sigueme: 21.5,
  },
  pages: [],
};

const parseCaptions = (raw: unknown): Captions => {
  const data = raw as Partial<Captions> | null;
  if (
    !data ||
    typeof data.duration !== "number" ||
    !Number.isFinite(data.duration) ||
    !Array.isArray(data.scenes) ||
    !Array.isArray(data.pages)
  ) {
    throw new Error("public/captions.json no tiene la estructura esperada");
  }
  return {
    duration: data.duration,
    scenes: data.scenes,
    cues: data.cues ?? {},
    pages: data.pages.filter((p) => p && Array.isArray(p.words)),
  };
};

const calculateMetadata: CalculateMetadataFunction<ReelProps> = async ({
  props,
  abortSignal,
}) => {
  let captions = props.captions;
  try {
    const res = await fetch(staticFile("captions.json"), {
      signal: abortSignal,
    });
    if (!res.ok) {
      throw new Error(`No se pudo leer captions.json (HTTP ${res.status})`);
    }
    captions = parseCaptions(await res.json());
  } catch (err) {
    const env = getRemotionEnvironment();
    // En un render real es mejor fallar que publicar un video desincronizado.
    if (!env.isStudio && !env.isPlayer) {
      throw err;
    }
  }
  return {
    durationInFrames: Math.max(1, Math.round(captions.duration * 30)),
    props: { captions },
  };
};

/* ───────────────────────── Utilidades ───────────────────────── */

const INK = "#0B0B0F";
const GOLD = "#FFD400";
const FONT =
  "'Montserrat', 'Arial Black', 'Liberation Sans', 'DejaVu Sans', Arial, sans-serif";

const ink = (width = 10) => ({
  stroke: INK,
  strokeWidth: width,
  strokeLinejoin: "round" as const,
  strokeLinecap: "round" as const,
});

type SceneProps = { from: number; end: number; cues: Cues };

const ease = Easing.inOut(Easing.cubic);
const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

// Curva de ritmo: arranca suave, acelera en el desarrollo y frena al final.
// Se acumula cuadro a cuadro para que los cambios de velocidad no den saltos.
const buildMotion = (total: number, fps: number) => {
  const out: number[] = [0];
  const ramp = fps * 2.5;
  for (let f = 1; f <= total + fps; f++) {
    const up = ease(clamp(f / ramp, 0, 1));
    const down = ease(clamp((total - f) / ramp, 0, 1));
    out.push(out[f - 1] + 0.45 + 0.85 * Math.min(up, down));
  }
  return out;
};

const MotionContext = React.createContext<number[]>([]);

// Tiempo global: dentro de <Sequence> el frame es relativo a la escena.
const useClock = (from: number) => {
  const local = useCurrentFrame();
  const { fps } = useVideoConfig();
  const motion = React.useContext(MotionContext);
  const real = local + from;
  const t = real / fps;
  // `frame` es el reloj de los movimientos continuos (con la curva de ritmo).
  const frame = motion[real] ?? real;

  // 0 antes del cue y 1 al aparecer, con rebote.
  const enter = (cue: number | undefined) => {
    const start = typeof cue === "number" ? Math.round(cue * fps) : from;
    if (real < start) return 0;
    return spring({
      frame: real - start,
      fps,
      config: { damping: 9, stiffness: 170, mass: 0.7 },
    });
  };

  // Micro-rebote amortiguado justo en el momento del cue.
  const bump = (cue: number | undefined) => {
    if (typeof cue !== "number" || t < cue) return 0;
    const dt = t - cue;
    return Math.exp(-5 * dt) * Math.sin(dt * 22);
  };

  const during = (cue: number | undefined, seconds: number) =>
    typeof cue === "number" && t >= cue && t <= cue + seconds;

  return { local, frame, t, fps, enter, bump, during };
};

const Pop: React.FC<{
  x: number;
  y: number;
  s?: number;
  r?: number;
  children: React.ReactNode;
}> = ({ x, y, s = 1, r = 0, children }) => (
  <g
    transform={`translate(${x} ${y}) rotate(${r}) scale(${s}) translate(${-x} ${-y})`}
  >
    {children}
  </g>
);

type Shot = { t: number; x: number; y: number; z: number };

const shot = (t: number, x: number, y: number, z: number): Shot => ({ t, x, y, z });
const wide = (t: number, z = 1) => shot(t, 540, 800, z);

// Cámara viva: interpola entre planos y nunca muestra fuera del lienzo.
const Camera: React.FC<{
  t: number;
  frame: number;
  shots: Shot[];
  children: React.ReactNode;
}> = ({ t, frame, shots, children }) => {
  // Fuerza tiempos crecientes aunque dos cues vengan muy juntos.
  const times: number[] = [];
  shots.forEach((k, i) => {
    times.push(i === 0 ? k.t : Math.max(k.t, times[i - 1] + 1 / 30));
  });
  const at = (key: "x" | "y" | "z") =>
    interpolate(
      t,
      times,
      shots.map((k) => k[key]),
      { easing: ease, extrapolateLeft: "clamp", extrapolateRight: "clamp" },
    );
  const z = at("z") * (1.012 + 0.008 * Math.sin(frame / 23));
  const x = clamp(at("x") + Math.sin(frame / 31) * 6, 540 / z, 1080 - 540 / z);
  const y = clamp(at("y") + Math.cos(frame / 27) * 6, 800 / z, 1920 - 1120 / z);
  return (
    <g transform={`translate(540 800) scale(${z}) translate(${-x} ${-y})`}>
      {children}
    </g>
  );
};

const starPoints = (
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  spikes: number,
) =>
  Array.from({ length: spikes * 2 }, (_, i) => {
    const radius = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / spikes - Math.PI / 2;
    return `${cx + Math.cos(a) * radius},${cy + Math.sin(a) * radius}`;
  }).join(" ");

const Impact: React.FC<{
  cue: number | undefined;
  t: number;
  x: number;
  y: number;
  size?: number;
}> = ({ cue, t, x, y, size = 220 }) => {
  if (typeof cue !== "number" || t < cue || t > cue + 0.6) return null;
  const p = (t - cue) / 0.6;
  return (
    <g opacity={1 - p}>
      <polygon
        points={starPoints(x, y, size * (0.5 + p), size * (0.25 + p * 0.5), 12)}
        fill="#FFFFFF"
        {...ink(9)}
      />
    </g>
  );
};

const Sparkles: React.FC<{ frame: number; color?: string }> = ({
  frame,
  color = "#FFFFFF",
}) => (
  <g>
    {[
      [110, 180],
      [940, 240],
      [90, 760],
      [990, 820],
      [130, 1240],
      [960, 1290],
      [540, 130],
    ].map(([x, y], i) => {
      const s = 0.65 + 0.35 * Math.sin(frame / 7 + i * 1.7);
      return (
        <Pop key={i} x={x} y={y} s={s} r={frame * 1.5 + i * 20}>
          <polygon points={starPoints(x, y, 34, 11, 4)} fill={color} {...ink(6)} />
        </Pop>
      );
    })}
  </g>
);

const Rays: React.FC<{ frame: number; cx: number; cy: number }> = ({
  frame,
  cx,
  cy,
}) => (
  <g transform={`rotate(${frame * 0.35} ${cx} ${cy})`} opacity={0.13}>
    {Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2;
      const b = a + Math.PI / 14;
      return (
        <polygon
          key={i}
          points={`${cx},${cy} ${cx + Math.cos(a) * 1900},${cy + Math.sin(a) * 1900} ${cx + Math.cos(b) * 1900},${cy + Math.sin(b) * 1900}`}
          fill="#FFFFFF"
        />
      );
    })}
  </g>
);

const Label: React.FC<{
  x: number;
  y: number;
  size: number;
  children: string;
  fill?: string;
  width?: number;
  stroke?: number;
}> = ({ x, y, size, children, fill = "#FFFFFF", width, stroke = 12 }) => (
  <text
    x={x}
    y={y}
    textAnchor="middle"
    dominantBaseline="central"
    fontFamily={FONT}
    fontWeight={900}
    fontSize={size}
    fill={fill}
    textLength={width}
    lengthAdjust={width ? "spacingAndGlyphs" : undefined}
    stroke={INK}
    strokeWidth={stroke}
    strokeLinejoin="round"
    paintOrder="stroke"
  >
    {children}
  </text>
);

const Stage: React.FC<{
  id: string;
  top: string;
  bottom: string;
  children: React.ReactNode;
}> = ({ id, top, bottom, children }) => (
  <AbsoluteFill>
    <svg width="100%" height="100%" viewBox="0 0 1080 1920">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={top} />
          <stop offset="100%" stopColor={bottom} />
        </linearGradient>
      </defs>
      <rect width="1080" height="1920" fill={`url(#${id})`} />
      {children}
    </svg>
  </AbsoluteFill>
);

/* ───────────────────────── Personaje ───────────────────────── */

type Mood = "happy" | "shock" | "squint";

const Eye: React.FC<{ x: number; y: number; frame: number }> = ({
  x,
  y,
  frame,
}) => {
  const blink = frame % 75 > 71;
  if (blink) {
    return <path d={`M${x - 38} ${y} Q${x} ${y + 24} ${x + 38} ${y}`} fill="none" {...ink(11)} />;
  }
  return (
    <g>
      <ellipse cx={x} cy={y} rx={46} ry={56} fill="#FFFFFF" {...ink(10)} />
      <circle cx={x + Math.sin(frame / 14) * 9} cy={y + 6} r={22} fill={INK} />
      <circle cx={x + Math.sin(frame / 14) * 9 + 8} cy={y - 3} r={8} fill="#FFFFFF" />
    </g>
  );
};

const Character: React.FC<{
  x: number;
  y: number;
  frame: number;
  mood: Mood;
  shirt: string;
}> = ({ x, y, frame, mood, shirt }) => {
  const bob = Math.sin(frame / 8) * 10;
  const wave = Math.sin(frame / 5) * 22;
  return (
    <g
      transform={`translate(${x} ${y + bob}) rotate(${Math.sin(frame / 17) * 2.5}) scale(${1 + Math.sin(frame / 11) * 0.015})`}
    >
      <path d="M-70 300 L-85 420 M70 300 L85 420" fill="none" {...ink(40)} />
      <path d="M-130 150 Q-210 190 -215 270" fill="none" {...ink(36)} />
      <g transform={`rotate(${wave} 125 150)`}>
        <path d="M125 150 Q215 120 225 20" fill="none" {...ink(36)} />
        <circle cx={225} cy={15} r={34} fill="#FFC59A" {...ink(10)} />
      </g>
      <circle cx={-215} cy={275} r={34} fill="#FFC59A" {...ink(10)} />
      <path d="M-135 330 Q-150 130 0 125 Q150 130 135 330 Z" fill={shirt} {...ink(12)} />
      <circle cx={0} cy={0} r={165} fill="#FFC59A" {...ink(12)} />
      <path
        d="M-165 -20 Q-180 -200 10 -185 Q70 -235 95 -165 Q185 -140 165 -10 Q90 -110 -20 -95 Q-100 -90 -165 -20 Z"
        fill="#4A2A18"
        {...ink(12)}
      />
      {mood === "squint" ? (
        <g fill="none" {...ink(16)}>
          <path d="M-100 -35 L-40 0 L-100 35" />
          <path d="M100 -35 L40 0 L100 35" />
        </g>
      ) : (
        <g>
          <Eye x={-60} y={0} frame={frame} />
          <Eye x={60} y={0} frame={frame} />
        </g>
      )}
      {mood === "shock" ? (
        <ellipse cx={0} cy={100} rx={38} ry={48 + Math.sin(frame / 4) * 5} fill="#7A1020" {...ink(10)} />
      ) : (
        <path d="M-60 80 Q0 160 60 80 Z" fill="#7A1020" {...ink(10)} />
      )}
      <circle cx={-118} cy={68} r={22} fill="#FF7B8A" opacity={0.75} />
      <circle cx={118} cy={68} r={22} fill="#FF7B8A" opacity={0.75} />
    </g>
  );
};

/* ───────────────────────── Escena ADN ───────────────────────── */

const Helix: React.FC<{ frame: number }> = ({ frame }) => (
  <g>
    {Array.from({ length: 13 }, (_, i) => {
      const x = 240 + i * 50;
      const phase = frame / 7 + i * 0.6;
      const y1 = 500 + Math.sin(phase) * 70;
      const y2 = 500 - Math.sin(phase) * 70;
      return (
        <g key={i}>
          <line x1={x} y1={y1} x2={x} y2={y2} {...ink(9)} />
          <circle cx={x} cy={y1} r={21} fill="#36E0FF" {...ink(7)} />
          <circle cx={x} cy={y2} r={21} fill="#FF4FA3" {...ink(7)} />
        </g>
      );
    })}
  </g>
);

const AdnScene: React.FC<SceneProps & { hookEnd: number }> = ({
  from,
  end,
  cues,
  hookEnd,
}) => {
  const { local, frame, t, fps, enter, bump, during } = useClock(from);
  const card = enter(cues.adn);
  const banana = enter(cues.banana);
  const mood: Mood = during(cues.banana, 0.9)
    ? "squint"
    : during(cues.adn, 1.2)
      ? "shock"
      : typeof cues.banana === "number" && t > cues.banana
        ? "shock"
        : "happy";

  const start = from / fps;
  const adnAt = cues.adn ?? start + 1.6;
  const bananaAt = cues.banana ?? adnAt + 1.5;
  const outAt = clamp(bananaAt + 1.3, bananaAt + 0.45, Math.max(bananaAt + 0.45, end - 1.2));
  const shots: Shot[] = [
    wide(start, 1.12),
    wide(Math.min(hookEnd, adnAt - 0.15)),
    wide(adnAt - 0.1, 1.04),
    shot(adnAt + 0.45, 540, 470, 1.33),
    shot(bananaAt - 0.1, 540, 470, 1.39),
    shot(bananaAt + 0.45, 760, 960, 1.48),
    shot(outAt, 760, 960, 1.55),
    wide(Math.min(outAt + 0.75, end - 0.15)),
    wide(end, 1.04),
  ];

  // Gancho: el personaje entra cuando el título ya golpeó la pantalla.
  const enterAt = Math.round(hookEnd * 0.45 * fps);
  const arrive = spring({
    frame: Math.max(0, local - enterAt),
    fps,
    config: { damping: 10, stiffness: 150 },
  });
  const title = spring({
    frame: local + 2,
    fps,
    config: { damping: 9, stiffness: 190, mass: 0.7 },
  });
  const leave = ease(clamp((t - hookEnd) / 0.4, 0, 1));
  const shake = Math.exp(-7 * t) * Math.sin(t * 60) * 22;

  return (
    <Stage id="bg-adn" top="#6A2CF5" bottom="#FF5E7E">
      <Camera t={t} frame={frame} shots={shots}>
      <Rays frame={frame} cx={540} cy={920} />
      <Sparkles frame={frame} color={GOLD} />
      <ellipse cx={540} cy={1330} rx={620} ry={110} fill="#3D1791" {...ink(12)} />

      <Impact cue={cues.adn} t={t} x={540} y={450} size={330} />
      <Pop x={540} y={450} s={card * (1 + 0.12 * bump(cues.adn))} r={Math.sin(frame / 16) * 2}>
        <rect x={150} y={260} width={780} height={400} rx={48} fill="#FFFFFF" {...ink(14)} />
        <Label x={540} y={345} size={100} fill={GOLD} stroke={18}>
          60% ADN
        </Label>
        <Helix frame={frame} />
      </Pop>

      <g transform={`translate(${(1 - arrive) * -620} ${(1 - arrive) * 260})`}>
        <Pop x={320} y={1270} s={1 + 0.09 * bump(cues.adn) + 0.09 * bump(cues.banana)}>
          <Character
            x={320}
            y={890}
            frame={frame}
            mood={t < hookEnd + 0.4 ? "shock" : mood}
            shirt="#21C7A8"
          />
        </Pop>
      </g>

      <Impact cue={cues.banana} t={t} x={780} y={980} size={300} />
      <Pop
        x={780}
        y={1240}
        s={banana * (1 + 0.16 * bump(cues.banana))}
        r={Math.sin(frame / 9) * 5}
      >
        <path
          d="M800 720 Q1030 940 880 1160 Q780 1300 590 1250 Q560 1210 610 1195 Q790 1160 810 990 Q825 860 750 760 Z"
          fill="#FFDF2B"
          {...ink(14)}
        />
        <path d="M750 760 L765 700 L805 695 L800 720 Z" fill="#7A5A12" {...ink(12)} />
        <path d="M840 800 Q950 990 830 1140" fill="none" stroke="#FFF59D" strokeWidth={22} strokeLinecap="round" />
        <circle cx={808} cy={1055} r={30} fill="#FFFFFF" {...ink(8)} />
        <circle cx={875} cy={1030} r={30} fill="#FFFFFF" {...ink(8)} />
        <circle cx={802} cy={1060} r={13} fill={INK} />
        <circle cx={869} cy={1035} r={13} fill={INK} />
        <path d="M815 1120 Q870 1145 895 1090" fill="none" {...ink(10)} />
      </Pop>
      </Camera>

      {leave < 1 && (
        <g transform={`translate(${shake} ${-leave * 1100})`}>
          <Pop x={540} y={540} s={1.22 - 0.22 * title} r={-5 + Math.sin(frame / 5) * 2}>
            <polygon
              points={starPoints(540, 540, 570, 400, 18)}
              fill="#FF2D55"
              {...ink(16)}
              transform={`rotate(${frame * 1.4} 540 540)`}
            />
            <Label x={540} y={440} size={170} stroke={34} width={760}>
              ¿SABÍAS
            </Label>
            <Label x={540} y={640} size={220} fill={GOLD} stroke={38} width={700}>
              QUÉ?
            </Label>
          </Pop>
        </g>
      )}
    </Stage>
  );
};

/* ───────────────────────── Escena Eiffel ───────────────────────── */

const EiffelScene: React.FC<SceneProps> = ({ from, end, cues }) => {
  const { frame, t, fps, enter, bump } = useClock(from);
  const heat = enter(cues.verano);
  const iron = enter(cues.hierro);
  const badge = enter(cues.eiffel);
  const start = from / fps;
  const eiffelAt = cues.eiffel ?? start + 0.6;
  const summerAt = cues.verano ?? eiffelAt + 1.3;
  const ironAt = cues.hierro ?? summerAt + 1.3;
  const outAt = clamp(ironAt + 1, ironAt + 0.45, Math.max(ironAt + 0.45, end - 1.2));
  const shots: Shot[] = [
    wide(start, 1.08),
    wide(eiffelAt - 0.15),
    shot(eiffelAt + 0.5, 480, 690, 1.26),
    shot(summerAt + 0.4, 480, 620, 1.3),
    shot(ironAt + 0.4, 460, 680, 1.24),
    shot(outAt, 460, 640, 1.28),
    wide(Math.min(outAt + 0.8, end - 0.15)),
    wide(end, 1.05),
  ];
  // Estiramiento visible: un poco al nombrarla y el resto con el calor.
  const stretch =
    0.04 * ease(clamp((t - eiffelAt) / 0.8, 0, 1)) +
    0.1 * ease(clamp((t - summerAt) / Math.max(0.5, ironAt - summerAt + 0.6), 0, 1));
  const grow = 1 + stretch + 0.025 * bump(cues.eiffel) + 0.025 * bump(cues.hierro);
  const topY = 1260 - 960 * grow;
  const mercury = 180 + 300 * Math.min(1.08, heat);
  const cloudX = (base: number, speed: number) =>
    ((base + frame * speed) % 1500) - 200;

  return (
    <Stage id="bg-eiffel" top="#1EA7FF" bottom="#FFE3A3">
      <Camera t={t} frame={frame} shots={shots}>
      <Rays frame={frame} cx={200} cy={300} />

      <Pop x={200} y={300} s={1 + 0.2 * bump(cues.verano) + 0.03 * Math.sin(frame / 6)}>
        <polygon
          points={starPoints(200, 300, 170, 120, 14)}
          fill="#FF9F1C"
          {...ink(10)}
          transform={`rotate(${frame} 200 300)`}
        />
        <circle cx={200} cy={300} r={108} fill={GOLD} {...ink(10)} />
        <path d="M145 275 L185 292 L145 308 M255 275 L215 292 L255 308" fill="none" {...ink(11)} />
        <path d="M160 335 Q200 385 240 335 Z" fill="#7A1020" {...ink(9)} />
      </Pop>

      {[
        [500, 200, 1.6],
        [1200, 640, 1.1],
      ].map(([base, y, speed], i) => {
        const x = cloudX(base, speed);
        return (
          <path
            key={i}
            d={`M${x} ${y} q10 -60 75 -45 q35 -75 115 -30 q75 -20 75 45 q45 45 -30 55 L${x + 20} ${y + 25} q-60 -5 -20 -25 Z`}
            fill="#FFFFFF"
            {...ink(9)}
          />
        );
      })}

      <path d="M0 1270 Q270 1180 540 1250 Q800 1320 1080 1220 L1080 1920 L0 1920 Z" fill="#46C95B" {...ink(14)} />

      <Impact cue={cues.eiffel} t={t} x={450} y={600} size={320} />
      <g
        transform={`translate(450 1260) rotate(${Math.sin(frame / 20) * 0.8}) scale(1 ${grow}) translate(-450 -1260)`}
      >
        <path
          d="M150 1260 Q345 1030 405 640 L428 420 L472 420 L495 640 Q555 1030 750 1260 L610 1260 Q560 1090 450 1090 Q340 1090 290 1260 Z"
          fill="#B66A45"
          {...ink(15)}
        />
        <path
          d="M318 1010 L545 870 M355 870 L582 1010 M383 820 L510 700 M390 700 L517 820 M408 610 L480 520 M420 520 L492 610"
          fill="none"
          {...ink(9)}
        />
        <rect x={270} y={1000} width={360} height={52} rx={10} fill="#D98B5F" {...ink(12)} />
        <rect x={354} y={655} width={192} height={42} rx={9} fill="#D98B5F" {...ink(12)} />
        <rect x={400} y={385} width={100} height={42} rx={9} fill="#D98B5F" {...ink(12)} />
        <path d="M450 385 L450 300" fill="none" {...ink(14)} />
        <path d={`M450 302 L525 ${318 + Math.sin(frame / 4) * 8} L450 345 Z`} fill="#FF3B4E" {...ink(9)} />
      </g>

      {/* Altura original frente a la nueva */}
      <line x1={470} y1={300} x2={720} y2={300} {...ink(8)} strokeDasharray="20 22" />
      {stretch > 0.015 && (
        <g>
          <path d={`M690 300 L690 ${topY}`} fill="none" {...ink(30)} />
          <path d={`M690 300 L690 ${topY}`} fill="none" stroke={GOLD} strokeWidth={14} />
          <polygon points={`690,${topY - 32} 655,${topY + 20} 725,${topY + 20}`} fill={GOLD} {...ink(9)} />
        </g>
      )}

      {/* Ondas de calor */}
      {heat > 0 &&
        [180, 300, 600, 720].map((x, i) => {
          const y = 1180 - ((frame * 4 + i * 97) % 420);
          return (
            <path
              key={x}
              d={`M${x} ${y} q35 -40 0 -80 q-35 -40 0 -80`}
              fill="none"
              stroke="#FF6A1A"
              strokeWidth={15}
              strokeLinecap="round"
              opacity={0.75 * Math.min(1, heat)}
            />
          );
        })}

      {/* Termómetro */}
      <Pop x={880} y={1100} s={1 + 0.1 * bump(cues.verano)}>
        <rect x={838} y={550} width={84} height={560} rx={42} fill="#FFFFFF" {...ink(13)} />
        <circle cx={880} cy={1120} r={82} fill="#FF3B4E" {...ink(13)} />
        <rect x={858} y={1090 - mercury} width={44} height={mercury} rx={22} fill="#FF3B4E" />
        {[620, 700, 780, 860, 940].map((y) => (
          <line key={y} x1={922} y1={y} x2={958} y2={y} {...ink(9)} />
        ))}
      </Pop>

      <Pop x={680} y={450} s={badge * (1 + 0.15 * bump(cues.eiffel) + 0.15 * bump(cues.hierro))} r={-6}>
        <rect x={520} y={385} width={320} height={130} rx={36} fill={GOLD} {...ink(13)} />
        <Label x={680} y={452} size={76} width={260}>
          +15 CM
        </Label>
      </Pop>

      <Impact cue={cues.hierro} t={t} x={190} y={850} size={190} />
      <Pop x={190} y={850} s={iron * (1 + 0.14 * bump(cues.hierro))} r={Math.sin(frame / 10) * 5}>
        <circle cx={190} cy={850} r={135} fill="#DDE7F2" {...ink(13)} />
        {[0, 1, 2, 3].map((i) => (
          <circle
            key={i}
            cx={150 + (i % 2) * 80 + Math.sin(frame * 1.4 + i) * 7}
            cy={790 + Math.floor(i / 2) * 70 + Math.cos(frame * 1.2 + i) * 7}
            r={28}
            fill="#8796AA"
            {...ink(8)}
          />
        ))}
        <Label x={190} y={930} size={48}>
          HIERRO
        </Label>
      </Pop>

      <Sparkles frame={frame} />
      </Camera>
    </Stage>
  );
};

/* ─────────────────────── Escena tiburones ─────────────────────── */

const Shark: React.FC<{ frame: number; squint: boolean }> = ({
  frame,
  squint,
}) => {
  // Onda que recorre el cuerpo: casi nula en la cabeza y amplia en la cola.
  const w = (x: number) =>
    Math.sin(frame / 5 + x / 150) * 38 * clamp((820 - x) / 620, 0, 1);
  const p = (x: number, y: number) => `${x} ${y + w(x)}`;
  const tail = Math.sin(frame / 5 + 1) * 16;
  const jaw = 1 + Math.sin(frame / 6) * 0.08;
  return (
    <g>
      <g transform={`translate(0 ${w(240)}) rotate(${tail} 250 560)`}>
        <path d="M285 560 L90 390 Q150 560 105 720 Z" fill="#5D7C99" {...ink(14)} />
      </g>
      <path d={`M${p(500, 430)} L${p(610, 250)} Q${p(640, 360)} ${p(700, 440)} Z`} fill="#5D7C99" {...ink(14)} />
      <path d={`M${p(220, 560)} Q${p(450, 320)} ${p(780, 430)} Q980 500 990 580 Q900 760 ${p(620, 750)} Q${p(390, 730)} ${p(220, 560)} Z`} fill="#7FA6C4" {...ink(15)} />
      <path d={`M${p(390, 665)} Q${p(620, 680)} 975 600 Q890 750 ${p(630, 745)} Q${p(490, 735)} ${p(390, 665)} Z`} fill="#F2F7FA" {...ink(10)} />
      <g transform={`translate(690 610) scale(1 ${jaw}) translate(-690 -610)`}>
        <path d="M690 610 Q820 650 940 585 Q900 715 790 710 Q720 695 690 610 Z" fill="#8C1730" {...ink(12)} />
        <path d="M710 622 L735 665 L760 636 L790 678 L820 641 L850 670 L875 625 L900 645 L922 598" fill="#FFFFFF" {...ink(8)} />
      </g>
      {squint ? (
        <path d="M745 465 L815 500 L745 535" fill="none" {...ink(17)} />
      ) : (
        <g>
          <circle cx={790} cy={500} r={58} fill="#FFFFFF" {...ink(11)} />
          <circle cx={805 + Math.sin(frame / 12) * 7} cy={505} r={24} fill={INK} />
          <circle cx={815} cy={494} r={8} fill="#FFFFFF" />
        </g>
      )}
      <path d="M725 420 L850 455" fill="none" {...ink(17)} />
      <g transform={`translate(0 ${w(500)}) rotate(${Math.sin(frame / 5) * 14} 500 670)`}>
        <path d="M530 680 Q520 820 400 870 Q430 750 440 665 Z" fill="#5D7C99" {...ink(13)} />
      </g>
      <path d="M590 540 Q560 600 590 650 M640 545 Q610 605 640 655" fill="none" {...ink(9)} />
    </g>
  );
};

const TimelineNode: React.FC<{
  x: number;
  s: number;
  color: string;
  years: string;
  name: string;
  children: React.ReactNode;
  frame: number;
}> = ({ x, s, color, years, name, children, frame }) => (
  <Pop x={x} y={1050 + Math.sin(frame / 9 + x) * 7} s={s} r={Math.sin(frame / 13 + x) * 2}>
    <circle cx={x} cy={1050} r={118} fill={color} {...ink(14)} />
    {children}
    <Label x={x} y={912} size={44} fill={GOLD}>
      {years}
    </Label>
    <Label x={x} y={1212} size={42} width={300}>
      {name}
    </Label>
  </Pop>
);

const SharksScene: React.FC<SceneProps> = ({ from, end, cues }) => {
  const { frame, t, fps, enter, bump, during } = useClock(from);
  const first = enter(cues.tiburones);
  const second = enter(cues.arboles);
  const third = enter(cues.dinosaurios);

  const start = from / fps;
  const sharkAt = cues.tiburones ?? start + 0.6;
  const treeAt = cues.arboles ?? sharkAt + 1.4;
  const dinoAt = cues.dinosaurios ?? treeAt + 1.4;
  const shots: Shot[] = [
    wide(start, 1.08),
    wide(sharkAt - 0.15),
    shot(sharkAt + 0.45, 570, 720, 1.1),
    shot(treeAt - 0.1, 510, 720, 1.11),
    shot(treeAt + 0.4, 540, 900, 1.22),
    shot(dinoAt - 0.1, 540, 900, 1.24),
    shot(dinoAt + 0.35, 760, 940, 1.3),
    shot(dinoAt + 0.7, 760, 940, 1.32),
    // Plano general final: los tres puestos quedan a la vista.
    wide(Math.min(dinoAt + 1.3, end - 0.2)),
    wide(end, 1.02),
  ];

  return (
    <Stage id="bg-sea" top="#12C6D8" bottom="#062A6B">
      <Camera t={t} frame={frame} shots={shots}>
      <g opacity={0.14}>
        {[100, 400, 730].map((x, i) => (
          <polygon
            key={x}
            points={`${x},0 ${x + 130},0 ${x + 330 + Math.sin(frame / 25 + i) * 90},1400 ${x + 60 + Math.sin(frame / 25 + i) * 90},1400`}
            fill="#FFFFFF"
          />
        ))}
      </g>

      {Array.from({ length: 16 }, (_, i) => {
        const y = 1800 - ((frame * (3 + (i % 4)) + i * 173) % 1800);
        const x = ((i * 229) % 1040) + 20 + Math.sin(frame / 10 + i) * 16;
        return (
          <circle key={i} cx={x} cy={y} r={10 + (i % 3) * 8} fill="#BFF4FF" fillOpacity={0.35} {...ink(5)} />
        );
      })}

      <path d="M0 1670 Q260 1590 540 1660 Q820 1730 1080 1620 L1080 1920 L0 1920 Z" fill="#E9B95B" {...ink(14)} />
      {[70, 180, 920, 1010].map((x, i) => {
        const sway = Math.sin(frame / 13 + i) * 45;
        return (
          <g key={x} fill="none" strokeLinecap="round">
            <path d={`M${x} 1700 Q${x - sway} 1560 ${x + sway} 1420`} stroke={INK} strokeWidth={48} />
            <path d={`M${x} 1700 Q${x - sway} 1560 ${x + sway} 1420`} stroke="#2FBF71" strokeWidth={28} />
          </g>
        );
      })}

      <Impact cue={cues.tiburones} t={t} x={600} y={540} size={380} />
      <g transform={`translate(${Math.sin(frame / 18) * 35} ${Math.sin(frame / 10) * 18})`}>
        <Pop x={540} y={560} s={1 + 0.13 * bump(cues.tiburones) + 0.06 * bump(cues.dinosaurios)}>
          <Shark frame={frame} squint={during(cues.tiburones, 0.8) || during(cues.dinosaurios, 0.8)} />
        </Pop>
      </g>

      <line x1={180} y1={1050} x2={900} y2={1050} stroke={INK} strokeWidth={34} strokeLinecap="round" />
      <line x1={180} y1={1050} x2={900} y2={1050} stroke="#FFFFFF" strokeWidth={14} strokeLinecap="round" />

      <TimelineNode frame={frame} x={180} s={first * (1 + 0.15 * bump(cues.tiburones))} color="#39B8FF" years="~450 M" name="1. TIBURONES">
        <path d="M95 1075 Q170 990 275 1060 Q200 1110 95 1075 Z M165 1030 L200 970 L220 1035 Z M110 1072 L80 1025 L85 1115 Z" fill="#7FA6C4" {...ink(9)} />
        <circle cx={235} cy={1052} r={9} fill={INK} />
      </TimelineNode>

      <Impact cue={cues.arboles} t={t} x={540} y={1050} size={170} />
      <TimelineNode frame={frame} x={540} s={second * (1 + 0.18 * bump(cues.arboles))} color="#FFF0B8" years="~385 M" name="2. ÁRBOLES">
        <rect x={522} y={1060} width={36} height={85} fill="#8A5A2B" {...ink(9)} />
        <path d="M470 1080 Q430 1020 495 1010 Q490 945 545 960 Q610 945 590 1010 Q650 1030 605 1080 Q540 1110 470 1080 Z" fill="#2FBF4F" {...ink(10)} />
      </TimelineNode>

      <Impact cue={cues.dinosaurios} t={t} x={900} y={1050} size={170} />
      <TimelineNode frame={frame} x={900} s={third * (1 + 0.18 * bump(cues.dinosaurios))} color="#FF9A76" years="~230 M" name="3. DINOSAURIOS">
        <path d="M815 1090 Q865 1075 880 1035 L905 985 Q955 965 975 1000 L965 1030 L930 1032 L945 1070 L935 1130 L915 1130 L910 1095 L885 1095 L875 1130 L855 1130 L858 1085 Z" fill="#54C64A" {...ink(9)} />
        <circle cx={942} cy={1000} r={8} fill={INK} />
      </TimelineNode>

      <Sparkles frame={frame} />
      </Camera>

      <Pop x={540} y={190} s={1 + 0.025 * Math.sin(frame / 8)}>
        <Label x={540} y={190} size={68} fill={GOLD} stroke={16} width={800}>
          ¿QUIÉN LLEGÓ PRIMERO?
        </Label>
      </Pop>
    </Stage>
  );
};

/* ───────────────────────── Escena cierre ───────────────────────── */

const ClosingScene: React.FC<SceneProps> = ({ from, end, cues }) => {
  const { local, frame, t, enter, bump, during } = useClock(from);
  const { fps } = useVideoConfig();
  const start = from / fps;
  const commentAt = cues.comenta ?? start + 1.5;
  const followAt = cues.sigueme ?? commentAt + 1.5;
  const shots: Shot[] = [
    wide(start, 1.1),
    wide(start + 0.8),
    shot(commentAt - 0.2, 540, 760, 1.04),
    shot(commentAt + 0.5, 540, 860, 1.08),
    shot(followAt + 0.5, 540, 900, 1.07),
    wide(end),
  ];
  const intro = spring({ frame: local, fps, config: { damping: 11, stiffness: 160 } });
  const comment = enter(cues.comenta);
  const follow = enter(cues.sigueme);
  const mood: Mood =
    during(cues.comenta, 0.7) || during(cues.sigueme, 0.9) ? "squint" : "happy";

  return (
    <Stage id="bg-end" top="#FF7A1A" bottom="#8B1EC9">
      <Camera t={t} frame={frame} shots={shots}>
      <Rays frame={frame} cx={540} cy={520} />
      <Sparkles frame={frame} color={GOLD} />

      <Pop x={540} y={700} s={0.9 * intro * (1 + 0.1 * bump(cues.comenta) + 0.1 * bump(cues.sigueme))}>
        <Character x={540} y={390} frame={frame} mood={mood} shirt="#2D7CFF" />
      </Pop>

      {[1, 2, 3].map((n, i) => {
        const x = i === 0 ? 150 : i === 1 ? 930 : 895;
        const y = i === 0 ? 420 : i === 1 ? 360 : 650;
        const dy = Math.sin(frame / 8 + i * 2) * 20;
        return (
          <Pop key={n} x={x} y={y + dy} s={intro * (1 + 0.2 * bump(cues.comenta))} r={Math.sin(frame / 11 + i) * 9}>
            <circle cx={x} cy={y + dy} r={78} fill={["#21C7A8", "#FF3B7F", "#39B8FF"][i]} {...ink(12)} />
            <Label x={x} y={y + dy} size={84}>
              {String(n)}
            </Label>
          </Pop>
        );
      })}

      <Pop x={540} y={900} s={intro} r={Math.sin(frame / 15) * 1.5}>
        <rect x={90} y={800} width={900} height={210} rx={44} fill="#FFFFFF" {...ink(14)} />
        <Label x={540} y={862} size={70} width={700} fill="#2A1260" stroke={0}>
          ¿CUÁL TE
        </Label>
        <Label x={540} y={950} size={74} fill={GOLD} stroke={16} width={800}>
          SORPRENDIÓ MÁS?
        </Label>
      </Pop>

      <Impact cue={cues.comenta} t={t} x={540} y={1090} size={330} />
      <Pop x={540} y={1090} s={comment * (1 + 0.1 * bump(cues.comenta))}>
        <rect x={130} y={1035} width={820} height={120} rx={60} fill={GOLD} {...ink(13)} />
        <Label x={540} y={1096} size={60} width={700}>
          COMENTA EL NÚMERO
        </Label>
      </Pop>

      <Impact cue={cues.sigueme} t={t} x={540} y={1235} size={330} />
      <Pop x={540} y={1235} s={follow * (1 + 0.12 * bump(cues.sigueme) + 0.02 * Math.sin(frame / 4))}>
        <rect x={100} y={1180} width={880} height={120} rx={60} fill="#FF2D55" {...ink(13)} />
        <Label x={540} y={1241} size={56} width={760}>
          SÍGUEME PARA MÁS DATOS
        </Label>
      </Pop>
      </Camera>
    </Stage>
  );
};

/* ───────────────────────── Subtítulos ───────────────────────── */

const Subtitles: React.FC<{ pages: Page[] }> = ({ pages }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentTime = frame / fps;

  // Si dos páginas comparten un borde, gana la que empieza más tarde.
  let page: Page | undefined;
  for (const p of pages) {
    if (currentTime >= p.start && currentTime <= p.end) {
      if (!page || p.start >= page.start) page = p;
    }
  }
  if (!page) return null;

  return (
    <div
      style={{
        position: "absolute",
        left: 80,
        right: 80,
        top: 1350,
        height: 250,
        display: "flex",
        flexWrap: "wrap",
        alignContent: "center",
        justifyContent: "center",
        columnGap: 40,
        rowGap: 14,
      }}
    >
      {page.words.map((word, i) => {
        const text = word.text.trim();
        if (!text) return null;
        const active = currentTime >= word.start && currentTime <= word.end;
        const progress = active
          ? spring({
              frame: Math.max(0, frame - Math.ceil(word.start * fps)),
              fps,
              config: { damping: 12, stiffness: 240, mass: 0.5 },
              durationInFrames: 6,
            })
          : 0;
        // El crecimiento se limita según el largo para no invadir la palabra vecina.
        const boost = Math.min(word.highlight ? 0.13 : 0.09, 30 / (text.length * 55));
        const fontSize = Math.min(76, Math.floor(1300 / Math.max(1, text.length)));
        return (
          <span
            key={`${word.start}-${i}`}
            style={{
              display: "inline-block",
              fontFamily: FONT,
              fontWeight: 900,
              fontSize,
              lineHeight: 1.15,
              textTransform: "uppercase",
              color: active ? GOLD : "#FFFFFF",
              WebkitTextStroke: `16px ${INK}`,
              paintOrder: "stroke fill",
              textShadow: "0 9px 0 rgba(11,11,15,0.55)",
              transform: `translateY(${-8 * progress}px) scale(${1 + boost * progress})`,
            }}
          >
            {text}
          </span>
        );
      })}
    </div>
  );
};

/* ───────────────────────── Composición ───────────────────────── */

const TRANSITION = 9; // cuadros de fundido circular entre escenas
const DINO_HOLD = 2.2; // segundos mínimos con "3. DINOSAURIOS" en pantalla

// Retrasa el paso a "cierre" solo si cortaría el punto de los dinosaurios.
// El audio y los subtítulos no se mueven.
const adjustScenes = ({ scenes, cues }: Captions): SceneTiming[] => {
  const out = scenes.map((s) => ({ ...s }));
  const sharks = out.find((s) => s.id === "tiburones");
  const closing = out.find((s) => s.id === "cierre");
  if (!sharks || !closing || cues.dinosaurios === undefined) return out;
  const wanted = Math.min(
    cues.dinosaurios + DINO_HOLD,
    (cues.comenta ?? closing.end - 1.5) - 0.1,
    closing.end - 1.5,
  );
  if (wanted > sharks.end) {
    sharks.end = wanted;
    closing.start = Math.max(closing.start, wanted);
  }
  return out;
};

// El gancho termina justo después de "¿Sabías que?" según los subtítulos.
const findHookEnd = ({ pages, cues }: Captions) => {
  const words = pages.flatMap((p) => p.words).filter((w) => w.start < 4);
  const clean = (v: string) =>
    v.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "");
  const i = words.findIndex((w) => clean(w.text) === "sabias");
  const last =
    i >= 0 && words[i + 1] && clean(words[i + 1].text) === "que"
      ? words[i + 1]
      : words[i];
  const end = last ? last.end + 0.25 : 1.3;
  return clamp(Math.min(end, (cues.adn ?? 10) - 0.15), 0.6, 2.5);
};

const Reel: React.FC<ReelProps> = ({ captions }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames: total } = useVideoConfig();
  const motion = React.useMemo(() => buildMotion(total, fps), [total, fps]);
  const scenes = adjustScenes(captions);
  const hookEnd = findHookEnd(captions);

  return (
    <MotionContext.Provider value={motion}>
      <AbsoluteFill style={{ backgroundColor: "#2A1260" }}>
        <Audio src={staticFile("voz.wav")} />
        {scenes.map((scene, i) => {
          const from = Math.round(scene.start * fps);
          const length = Math.max(1, Math.round((scene.end - scene.start) * fps));
          // La escena saliente se queda debajo mientras entra la siguiente.
          const tail = i < scenes.length - 1 ? TRANSITION : 0;
          const radius =
            i === 0
              ? 130
              : interpolate(frame - from, [0, TRANSITION], [0, 130], {
                  easing: ease,
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                });
          const props = { from, end: scene.end, cues: captions.cues };
          return (
            <Sequence key={`${scene.id}-${i}`} from={from} durationInFrames={length + tail}>
              <AbsoluteFill style={{ clipPath: `circle(${radius}% at 50% 42%)` }}>
                {scene.id === "adn" && <AdnScene {...props} hookEnd={hookEnd} />}
                {scene.id === "eiffel" && <EiffelScene {...props} />}
                {scene.id === "tiburones" && <SharksScene {...props} />}
                {scene.id === "cierre" && <ClosingScene {...props} />}
              </AbsoluteFill>
            </Sequence>
          );
        })}
        <Subtitles pages={captions.pages} />
      </AbsoluteFill>
    </MotionContext.Provider>
  );
};

const Root: React.FC = () => (
  <Composition
    id="ReelVideo"
    component={Reel}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={Math.round(FALLBACK.duration * 30)}
    defaultProps={{ captions: FALLBACK }}
    calculateMetadata={calculateMetadata}
  />
);

registerRoot(Root);
