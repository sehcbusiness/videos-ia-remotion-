
import React from "react";
import {
  AbsoluteFill,
  Audio,
  Composition,
  Easing,
  Sequence,
  interpolate,
  registerRoot,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { CalculateMetadataFunction } from "remotion";

const FPS = 30;
const W = 1080;
const H = 1920;
const INK = "#0B0B0F";
const GOLD = "#FFD400";
const RED = "#FF4D5E";
const BLUE = "#2EC5FF";
const GREEN = "#3DDC84";
const PURPLE = "#7B4DFF";
const PINK = "#FF7AC6";
const CREAM = "#FFF4DC";
const ORANGE = "#FF9F1C";
const FONT = "'Arial Black', 'Montserrat', 'Liberation Sans', Arial, sans-serif";

/* ───────────────────────── Datos de captions.json ───────────────────────── */

type RawRecord = Record<string, unknown>;

type Captions = {
  duration?: number;
  scenes?: unknown;
  cues?: unknown;
  pages?: unknown;
  sfx?: unknown;
};

type Word = { text: string; start: number; end: number };
type Page = { start: number; end: number; words: Word[] };

type CueId =
  | "cuarta_vez"
  | "comida_nueva"
  | "cerebro_gancho"
  | "dopamina"
  | "senal_falsa"
  | "circuito"
  | "notificaciones"
  | "equipo_nevera"
  | "equipo_celular"
  | "comenta"
  | "sigueme";

type SceneId = "nevera" | "cerebro" | "celular" | "cierre";

const CUE_ORDER: CueId[] = [
  "cuarta_vez",
  "comida_nueva",
  "cerebro_gancho",
  "dopamina",
  "senal_falsa",
  "circuito",
  "notificaciones",
  "equipo_nevera",
  "equipo_celular",
  "comenta",
  "sigueme",
];

const SCENE_OF: Record<CueId, SceneId> = {
  cuarta_vez: "nevera",
  comida_nueva: "nevera",
  cerebro_gancho: "nevera",
  dopamina: "cerebro",
  senal_falsa: "cerebro",
  circuito: "celular",
  notificaciones: "celular",
  equipo_nevera: "cierre",
  equipo_celular: "cierre",
  comenta: "cierre",
  sigueme: "cierre",
};

/* Proporción de cada cue sobre el total, usada si falta captions.json */
const DEFAULT_AT: Record<CueId, number> = {
  cuarta_vez: 0,
  comida_nueva: 0.1,
  cerebro_gancho: 0.18,
  dopamina: 0.27,
  senal_falsa: 0.39,
  circuito: 0.5,
  notificaciones: 0.61,
  equipo_nevera: 0.73,
  equipo_celular: 0.8,
  comenta: 0.87,
  sigueme: 0.94,
};

const FALLBACK_DURATION = 34;

const isRecord = (v: unknown): v is RawRecord =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

const timeOf = (v: unknown): number | null => {
  if (num(v) !== null) return num(v);
  if (!isRecord(v)) return null;
  return num(v.start) ?? num(v.time) ?? num(v.t) ?? num(v.at);
};

/* Acepta { nombre: tiempo | {start} } o [ {id|name|key|cue, start|time} ] */
const toTimeMap = (raw: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (Array.isArray(raw)) {
    raw.forEach((item) => {
      if (!isRecord(item)) return;
      const id = item.id ?? item.name ?? item.key ?? item.cue ?? item.scene;
      const t = timeOf(item);
      if (typeof id === "string" && t !== null) out[id] = t;
    });
  } else if (isRecord(raw)) {
    Object.keys(raw).forEach((k) => {
      const t = timeOf(raw[k]);
      if (t !== null) out[k] = t;
    });
  }
  return out;
};

const getDuration = (c: Captions | null) => {
  const d = num(c?.duration);
  return d !== null && d > 0 ? d : FALLBACK_DURATION;
};

const getCueTimes = (c: Captions | null): Record<CueId, number> => {
  const duration = getDuration(c);
  const cues = toTimeMap(c?.cues);
  const scenes = toTimeMap(c?.scenes);
  const known: (number | null)[] = CUE_ORDER.map((id, i) => {
    if (i === 0) return 0;
    if (cues[id] !== undefined) return cues[id];
    const scene = SCENE_OF[id];
    const isFirst = SCENE_OF[CUE_ORDER[i - 1]] !== scene;
    if (isFirst && scenes[scene] !== undefined) return scenes[scene];
    return null;
  });

  const result = {} as Record<CueId, number>;
  let prev = 0;
  CUE_ORDER.forEach((id, i) => {
    let t = known[i];
    if (t === null) {
      let j = i + 1;
      while (j < CUE_ORDER.length && known[j] === null) j++;
      const nextT = j < CUE_ORDER.length ? (known[j] as number) : duration;
      const a = DEFAULT_AT[CUE_ORDER[i - 1]];
      const b = j < CUE_ORDER.length ? DEFAULT_AT[CUE_ORDER[j]] : 1;
      t = prev + ((DEFAULT_AT[id] - a) / (b - a)) * (nextT - prev);
    }
    t = Math.min(Math.max(t, prev), duration);
    result[id] = t;
    prev = t;
  });
  return result;
};

const getPages = (c: Captions | null): Page[] => {
  if (!c || !Array.isArray(c.pages)) return [];
  const pages: Page[] = [];
  c.pages.forEach((p) => {
    if (!isRecord(p) || !Array.isArray(p.words)) return;
    const words: Word[] = [];
    p.words.forEach((w) => {
      if (!isRecord(w)) return;
      const text = String(w.text ?? w.word ?? "").trim();
      const start = num(w.start);
      const end = num(w.end);
      if (text && start !== null && end !== null) words.push({ text, start, end });
    });
    if (!words.length) return;
    pages.push({
      start: num(p.start) ?? words[0].start,
      end: num(p.end) ?? words[words.length - 1].end,
      words,
    });
  });
  return pages;
};

/* ───────────────────────── Planos (máx. 2.6 s cada uno) ─────────────────── */

type Shot = {
  cue: CueId;
  scene: SceneId;
  sub: number;
  from: number;
  to: number;
  cueFrom: number;
};

const MAX_SHOT = Math.round(2.6 * FPS);
const MIN_CUE = Math.round(0.6 * FPS);

const buildShots = (c: Captions | null): Shot[] => {
  const times = getCueTimes(c);
  const total = Math.ceil(getDuration(c) * FPS);
  const marks: { cue: CueId; from: number }[] = [];
  CUE_ORDER.forEach((cue) => {
    const from = Math.round(times[cue] * FPS);
    const last = marks[marks.length - 1];
    if (from >= total) return;
    /* Un cue casi simultáneo reemplaza al anterior para no crear parpadeos */
    if (last && from - last.from < MIN_CUE) {
      marks[marks.length - 1] = { cue, from: last.from };
    } else {
      marks.push({ cue, from });
    }
  });

  const shots: Shot[] = [];
  marks.forEach((m, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].from : total;
    const len = end - m.from;
    const n = Math.max(1, Math.ceil(len / MAX_SHOT));
    for (let k = 0; k < n; k++) {
      shots.push({
        cue: m.cue,
        scene: SCENE_OF[m.cue],
        sub: k,
        from: m.from + Math.round((len * k) / n),
        to: m.from + Math.round((len * (k + 1)) / n),
        cueFrom: m.from,
      });
    }
  });
  return shots;
};

/* ───────────────────────────── Cámara viva ──────────────────────────────── */

type Cam = [number, number, number]; /* foco x, foco y, zoom */
type Move = [Cam, Cam];

const CAMS: Record<CueId, Move[]> = {
  cuarta_vez: [
    [[540, 900, 1.0], [560, 880, 1.12]],
    [[430, 720, 1.32], [450, 710, 1.42]],
    [[740, 850, 1.3], [700, 900, 1.15]],
  ],
  comida_nueva: [
    [[600, 850, 1.12], [610, 870, 1.2]],
    [[360, 720, 1.5], [360, 730, 1.4]],
    [[560, 900, 1.15], [540, 900, 1.0]],
  ],
  cerebro_gancho: [
    [[450, 700, 1.2], [480, 660, 1.08]],
    [[540, 880, 0.98], [540, 860, 1.08]],
  ],
  dopamina: [
    [[540, 700, 1.05], [540, 680, 1.22]],
    [[430, 650, 1.7], [620, 670, 1.6]],
    [[540, 900, 1.25], [540, 880, 0.98]],
  ],
  senal_falsa: [
    [[540, 500, 1.55], [540, 540, 1.35]],
    [[640, 1140, 1.35], [620, 1130, 1.25]],
    [[540, 880, 1.25], [540, 890, 0.94]],
  ],
  circuito: [
    [[540, 880, 0.96], [540, 860, 1.08]],
    [[300, 1100, 1.5], [780, 1100, 1.5]],
    [[540, 620, 1.35], [540, 880, 1.0]],
  ],
  notificaciones: [
    [[540, 900, 1.05], [540, 820, 1.25]],
    [[640, 660, 1.55], [610, 760, 1.4]],
    [[330, 1000, 1.5], [360, 950, 1.35]],
    [[540, 880, 1.15], [540, 900, 0.97]],
  ],
  equipo_nevera: [
    [[500, 900, 1.06], [520, 900, 1.0]],
    [[360, 980, 1.14], [420, 950, 1.06]],
  ],
  equipo_celular: [
    [[580, 900, 1.06], [560, 900, 1.0]],
    [[720, 980, 1.14], [660, 950, 1.06]],
  ],
  comenta: [
    [[540, 900, 0.98], [540, 900, 1.04]],
    [[540, 880, 1.06], [540, 890, 1.0]],
  ],
  sigueme: [
    [[540, 890, 1.04], [540, 900, 0.98]],
    [[540, 900, 0.98], [540, 900, 1.02]],
  ],
};

/* 0.35 al arrancar, 1 en el tramo central, 0.3 en el cierre */
const energyAt = (frame: number, closingFrom: number) => {
  const intro = interpolate(frame, [0, 3 * FPS], [0.35, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const outro = interpolate(frame, [closingFrom - FPS, closingFrom + FPS], [1, 0.3], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  return Math.min(intro, outro);
};

const cameraTransform = (frame: number, shot: Shot, isFirst: boolean, energy: number) => {
  const list = CAMS[shot.cue];
  const [a, b] = list[shot.sub % list.length];
  const local = frame - shot.from;
  const soft = isFirst || shot.scene === "cierre";
  const p = interpolate(local, [0, Math.max(1, shot.to - shot.from)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: soft ? Easing.inOut(Easing.cubic) : Easing.out(Easing.quad),
  });
  const punch = soft
    ? 0
    : (1 - spring({ frame: local, fps: FPS, config: { damping: 11, stiffness: 160 } })) * 0.14;
  const x = a[0] + (b[0] - a[0]) * p + Math.sin(frame / 23) * 7;
  const y = a[1] + (b[1] - a[1]) * p + Math.cos(frame / 29) * 7;
  const s = a[2] + (b[2] - a[2]) * p + punch + Math.sin(frame / 41) * 0.008;
  const shake = soft ? 0 : interpolate(local, [0, 9], [16 * energy, 0], { extrapolateRight: "clamp" });
  const sx = Math.sin(frame * 2.3) * shake;
  const sy = Math.cos(frame * 2.9) * shake;
  return `translate(${540 + sx} ${880 + sy}) scale(${s}) translate(${-x} ${-y})`;
};

/* ─────────────────────────────── Personajes ─────────────────────────────── */

type Mood = "hope" | "surprise" | "sad" | "bored" | "tired" | "happy" | "think";
type Pose = "idle" | "reach" | "up" | "phone" | "think" | "point";

const line = {
  stroke: INK,
  strokeWidth: 12,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const Limb: React.FC<{ d: string; color: string; width?: number }> = ({ d, color, width = 46 }) => (
  <>
    <path d={d} fill="none" stroke={INK} strokeWidth={width + 22} strokeLinecap="round" strokeLinejoin="round" />
    <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
  </>
);

const Eyes: React.FC<{ mood: Mood; gap: number; r: number; look?: number }> = ({ mood, gap, r, look = 0 }) => {
  const frame = useCurrentFrame();
  const blink = frame % 83 < 4;
  const lids = mood === "bored" || mood === "tired";
  const big = mood === "surprise" ? 1.25 : mood === "hope" ? 1.12 : 1;
  return (
    <g>
      {[-gap, gap].map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          {blink || mood === "happy" ? (
            <path d={`M ${-r} 4 Q 0 ${-r} ${r} 4`} fill="none" {...line} />
          ) : (
            <>
              <ellipse rx={r * big} ry={r * big * 1.1} fill="white" {...line} strokeWidth={8} />
              <circle cx={look + Math.sin(frame / 17) * 3} cy={lids ? 8 : 2} r={r * 0.48} fill={INK} />
              <circle cx={look + Math.sin(frame / 17) * 3 + 5} cy={lids ? 3 : -5} r={r * 0.15} fill="white" />
              {lids ? <path d={`M ${-r - 4} -4 L ${r + 4} -4`} fill="none" {...line} /> : null}
            </>
          )}
        </g>
      ))}
    </g>
  );
};

const Mouth: React.FC<{ mood: Mood }> = ({ mood }) => {
  const frame = useCurrentFrame();
  const wob = Math.sin(frame / 5) * 4;
  if (mood === "surprise") return <ellipse rx={28} ry={38 + wob} fill="#6B1024" {...line} />;
  if (mood === "hope") return <path d={`M -48 -8 Q 0 ${62 + wob} 48 -8 Z`} fill="#6B1024" {...line} />;
  if (mood === "happy") return <path d={`M -55 -10 Q 0 ${70 + wob} 55 -10 Z`} fill="#6B1024" {...line} />;
  if (mood === "sad") return <path d={`M -42 22 Q 0 ${-22 + wob} 42 22`} fill="none" {...line} />;
  if (mood === "tired") return <ellipse rx={24} ry={12 + Math.abs(wob) * 2} fill="#6B1024" {...line} />;
  if (mood === "think") return <path d={`M -30 10 Q 5 ${wob} 38 -8`} fill="none" {...line} />;
  return <path d={`M -36 8 L 36 ${8 + wob}`} fill="none" {...line} />;
};

const Person: React.FC<{ x: number; y: number; scale?: number; mood: Mood; pose: Pose; shirt?: string }> = ({
  x,
  y,
  scale = 1,
  mood,
  pose,
  shirt = PURPLE,
}) => {
  const frame = useCurrentFrame();
  const breathe = Math.sin(frame / 9) * 7;
  const sway = Math.sin(frame / 19) * 2;
  const swing = Math.sin(frame / 8) * 14;
  const skin = "#FFB68A";
  const arms: Record<Pose, [string, string]> = {
    idle: [`M -100 -390 Q -175 -300 ${-150 + swing} -215`, `M 100 -390 Q 175 -300 ${150 - swing} -215`],
    reach: [`M -100 -390 Q -165 -300 -145 -220`, `M 100 -390 Q 200 -380 ${285 + swing} -400`],
    up: [`M -100 -390 Q -220 -430 ${-205 - swing} -560`, `M 100 -390 Q 220 -430 ${205 + swing} -560`],
    phone: [`M -100 -390 Q -150 -270 -30 -310`, `M 100 -390 Q 150 -270 40 -320`],
    think: [`M -100 -390 Q -165 -280 -20 -290`, `M 100 -390 Q 175 -300 ${65 + swing / 3} -460`],
    point: [`M -100 -390 Q -175 -300 -150 -215`, `M 100 -390 Q 200 -420 ${260 + swing} -500`],
  };
  const front = pose === "think";

  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse cx={0} cy={6} rx={170} ry={28} fill={INK} opacity={0.25} />
      <Limb d="M -48 -210 L -62 -35" color="#243B6B" width={58} />
      <Limb d="M 48 -210 L 62 -35" color="#243B6B" width={58} />
      <ellipse cx={-80} cy={-18} rx={62} ry={30} fill={RED} {...line} />
      <ellipse cx={80} cy={-18} rx={62} ry={30} fill={RED} {...line} />
      <g transform={`rotate(${sway} 0 -200)`}>
        {!front ? (
          <>
            <Limb d={arms[pose][0]} color={skin} />
            <Limb d={arms[pose][1]} color={skin} />
          </>
        ) : null}
        <path
          d={`M -118 -395 Q 0 ${-470 - breathe} 118 -395 L 105 -195 Q 0 -165 -105 -195 Z`}
          fill={shirt}
          {...line}
        />
        <path d="M -40 -425 Q 0 -380 40 -425" fill="none" {...line} />
        <g transform={`translate(0 ${-585 - breathe}) rotate(${sway * 2.5})`}>
          <circle cx={-158} cy={5} r={35} fill={skin} {...line} />
          <circle cx={158} cy={5} r={35} fill={skin} {...line} />
          <circle r={162} fill={skin} {...line} />
          <path
            d="M -165 -20 Q -185 -190 -20 -190 Q 20 -235 65 -185 Q 185 -175 165 -15 Q 105 -110 35 -95 Q -60 -60 -125 -105 Q -140 -55 -165 -20 Z"
            fill="#3A1F14"
            {...line}
          />
          <g transform="translate(0 -5)">
            <Eyes mood={mood} gap={60} r={34} />
            <path
              d={mood === "sad" || mood === "tired" ? "M -100 -45 L -30 -68 M 30 -68 L 100 -45" : mood === "surprise" || mood === "hope" ? "M -100 -68 Q -65 -95 -30 -68 M 30 -68 Q 65 -95 100 -68" : "M -95 -55 L -30 -58 M 30 -58 L 95 -55"}
              fill="none"
              {...line}
            />
          </g>
          <ellipse cx={-105} cy={55} rx={28} ry={17} fill={PINK} opacity={0.8} />
          <ellipse cx={105} cy={55} rx={28} ry={17} fill={PINK} opacity={0.8} />
          <g transform="translate(0 82)">
            <Mouth mood={mood} />
          </g>
          {mood === "surprise" || mood === "sad" ? (
            <path
              d={`M 128 ${-80 + ((frame * 3) % 50)} q 28 40 0 54 q -28 -14 0 -54 Z`}
              fill={BLUE}
              {...line}
              strokeWidth={8}
            />
          ) : null}
        </g>
        {front ? (
          <>
            <Limb d={arms[pose][0]} color={skin} />
            <Limb d={arms[pose][1]} color={skin} />
          </>
        ) : null}
        {pose === "phone" ? (
          <g transform={`translate(5 ${-340 + Math.sin(frame / 6) * 6}) rotate(${sway * 3})`}>
            <rect x={-55} y={-85} width={110} height={170} rx={18} fill={INK} />
            <rect x={-42} y={-70} width={84} height={136} rx={8} fill={BLUE} />
          </g>
        ) : null}
      </g>
    </g>
  );
};

const Brain: React.FC<{ x: number; y: number; scale?: number; mood: Mood }> = ({ x, y, scale = 1, mood }) => {
  const frame = useCurrentFrame();
  const pulse = 1 + Math.sin(frame / 7) * 0.035;
  return (
    <g transform={`translate(${x} ${y + Math.sin(frame / 13) * 14}) scale(${scale * pulse}) rotate(${Math.sin(frame / 21) * 3})`}>
      <path
        d="M 0 -215 C 70 -270 190 -235 210 -160 C 295 -140 315 -30 260 25 C 300 110 225 200 135 180 C 100 240 20 235 0 195 C -20 235 -100 240 -135 180 C -225 200 -300 110 -260 25 C -315 -30 -295 -140 -210 -160 C -190 -235 -70 -270 0 -215 Z"
        fill={PINK}
        {...line}
        strokeWidth={14}
      />
      <path
        d="M 0 -205 L 0 -115 M -200 -70 q 70 -55 100 10 q -5 45 -55 35 M 200 -70 q -70 -55 -100 10 q 5 45 55 35 M -130 -165 q 55 5 45 60 M 130 -165 q -55 5 -45 60 M -215 85 q 55 -20 75 35 M 215 85 q -55 -20 -75 35"
        fill="none"
        {...line}
        strokeWidth={9}
        opacity={0.75}
      />
      <g transform="translate(0 30)">
        <Eyes mood={mood} gap={72} r={40} />
      </g>
      <g transform="translate(0 122)">
        <Mouth mood={mood} />
      </g>
    </g>
  );
};

/* ───────────────────────────── Objetos y fondos ─────────────────────────── */

const Food: React.FC<{ x: number; y: number; kind: number; delay: number }> = ({ x, y, kind, delay }) => {
  const frame = useCurrentFrame();
  const hop = Math.abs(Math.sin((frame + delay) / 11)) * -9;
  return (
    <g transform={`translate(${x} ${y + hop}) rotate(${Math.sin((frame + delay) / 14) * 6})`}>
      {kind === 0 ? <ellipse rx={35} ry={44} fill="white" {...line} strokeWidth={8} /> : null}
      {kind === 1 ? <rect x={-34} y={-62} width={68} height={106} rx={14} fill={BLUE} {...line} strokeWidth={8} /> : null}
      {kind === 2 ? <path d="M -50 40 L 55 40 L 55 -15 L -50 -45 Z" fill={GOLD} {...line} strokeWidth={8} /> : null}
      <circle cx={-12} cy={0} r={5} fill={INK} />
      <circle cx={14} cy={0} r={5} fill={INK} />
      <path d="M -10 22 Q 1 12 12 22" fill="none" {...line} strokeWidth={5} />
    </g>
  );
};

const Fridge: React.FC<{ x: number; y: number; open: number; scale?: number }> = ({ x, y, open, scale = 1 }) => {
  const frame = useCurrentFrame();
  /* Borde libre de la puerta respecto a la bisagra: cerrada -340, abierta +150 */
  const doorX = -340 + open * 490;
  const lift = Math.max(0, doorX / 150);
  return (
    <g transform={`translate(${x} ${y}) scale(${scale}) rotate(${Math.sin(frame / 27) * 0.6})`}>
      <ellipse cx={0} cy={8} rx={220} ry={30} fill={INK} opacity={0.25} />
      <rect x={-170} y={-850} width={340} height={840} rx={40} fill="#E9F7FF" {...line} strokeWidth={14} />
      <rect x={-135} y={-815} width={270} height={765} rx={18} fill="#BDF0FF" {...line} />
      <ellipse cx={0} cy={-620} rx={130} ry={210} fill="#FFF9C9" opacity={0.55 + Math.sin(frame / 6) * 0.12} />
      <path d="M -135 -570 L 135 -570 M -135 -340 L 135 -340 M -135 -170 L 135 -170" {...line} />
      <Food x={-55} y={-620} kind={0} delay={0} />
      <Food x={60} y={-634} kind={1} delay={12} />
      <Food x={10} y={-385} kind={2} delay={24} />
      <g transform={`translate(${Math.sin(frame / 20) * 50} -260)`}>
        <path d="M -40 30 L 40 30 M -20 30 L -20 -10 M 20 30 L 20 -10" fill="none" {...line} strokeWidth={7} opacity={0.5} />
      </g>
      <g transform="translate(170 0)">
        <path
          d={`M 0 -850 L ${doorX} ${-850 - lift * 55} L ${doorX} ${-10 + lift * 35} L 0 -10 Z`}
          fill="#5FD3F3"
          {...line}
          strokeWidth={14}
        />
        <path d={`M ${doorX * 0.88} -540 L ${doorX * 0.88} -390`} fill="none" {...line} strokeWidth={26} />
      </g>
    </g>
  );
};

const Clock: React.FC<{ x: number; y: number; scale?: number }> = ({ x, y, scale = 1 }) => {
  const frame = useCurrentFrame();
  return (
    <g transform={`translate(${x} ${y}) scale(${scale}) rotate(${Math.sin(frame / 3) * 5})`}>
      <circle cx={-75} cy={-85} r={36} fill={RED} {...line} />
      <circle cx={75} cy={-85} r={36} fill={RED} {...line} />
      <circle r={112} fill="white" {...line} strokeWidth={18} />
      <line x1={0} y1={0} x2={0} y2={-75} {...line} transform={`rotate(${frame * 18})`} />
      <line x1={0} y1={0} x2={0} y2={-48} {...line} strokeWidth={18} transform={`rotate(${frame * 3})`} />
      <circle r={13} fill={RED} {...line} strokeWidth={6} />
    </g>
  );
};

const Phone: React.FC<{ x: number; y: number; scale?: number; count: number }> = ({ x, y, scale = 1, count }) => {
  const frame = useCurrentFrame();
  const buzz = frame % 22 < 7 ? Math.sin(frame * 2.6) * 7 : Math.sin(frame / 15) * 2;
  return (
    <g transform={`translate(${x} ${y + Math.sin(frame / 12) * 10}) scale(${scale}) rotate(${buzz})`}>
      <rect x={-190} y={-350} width={380} height={700} rx={55} fill={INK} stroke="white" strokeWidth={8} />
      <rect x={-162} y={-315} width={324} height={630} rx={30} fill="#4B2BD6" />
      <rect x={-60} y={-338} width={120} height={18} rx={9} fill="#33333D" />
      {[0, 1, 2, 3].slice(0, count).map((i) => {
        const enter = spring({ frame: Math.max(0, (frame % 120) - i * 7), fps: FPS, config: { damping: 11 } });
        return (
          <g key={i} transform={`translate(0 ${-230 + i * 140}) scale(${0.7 + enter * 0.3})`}>
            <rect x={-145} y={-52} width={290} height={108} rx={26} fill={CREAM} {...line} strokeWidth={8} />
            <circle cx={-95} cy={2} r={30} fill={[RED, GREEN, ORANGE, BLUE][i]} {...line} strokeWidth={7} />
            <path d="M -45 -14 L 110 -14 M -45 22 L 65 22" fill="none" {...line} strokeWidth={13} />
          </g>
        );
      })}
      <circle cx={170} cy={-335} r={54 + Math.sin(frame / 4) * 6} fill={RED} {...line} />
      <text x={170} y={-313} textAnchor="middle" fontSize={62} fontFamily={FONT} fontWeight={900} fill="white">
        {count}
      </text>
    </g>
  );
};

const SCENE_COLORS: Record<SceneId, [string, string, string]> = {
  nevera: ["#FFB703", "#FFC93C", "#E85D3F"],
  cerebro: ["#5A2FD1", "#6C40E8", "#2B1670"],
  celular: ["#00A6A6", "#0FC2C0", "#075E72"],
  cierre: ["#FF5D8F", "#FF77A2", "#8E2463"],
};

const Background: React.FC<{ scene: SceneId }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const [base, ray, floor] = SCENE_COLORS[scene];
  return (
    <g>
      <rect x={-700} y={-800} width={2500} height={3500} fill={base} />
      <g transform={`translate(540 800) rotate(${frame * 0.22})`}>
        {Array.from({ length: 12 }).map((_, i) => (
          <path key={i} d="M 0 0 L 1900 -230 L 1900 230 Z" fill={ray} transform={`rotate(${i * 30})`} />
        ))}
      </g>
      {Array.from({ length: 22 }).map((_, i) => {
        const x = ((i * 277) % 1300) - 110;
        const y = (((i * 431 - frame * (1.2 + (i % 4) * 0.6)) % 2100) + 2100) % 2100 - 100;
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${frame * 2 + i * 40})`}>
            {i % 2 === 0 ? (
              <circle r={14 + (i % 3) * 7} fill={i % 4 === 0 ? GOLD : CREAM} {...line} strokeWidth={7} />
            ) : (
              <path d="M 0 -28 L 8 -8 L 28 0 L 8 8 L 0 28 L -8 8 L -28 0 L -8 -8 Z" fill={CREAM} {...line} strokeWidth={6} />
            )}
          </g>
        );
      })}
      <path d="M -700 1390 Q 540 1340 1800 1390 L 1800 2700 L -700 2700 Z" fill={floor} {...line} strokeWidth={16} />
      {[-400, -100, 200, 500, 800, 1100, 1400].map((x) => (
        <path key={x} d={`M ${x} 1375 L ${(x - 540) * 1.9 + 540} 2300`} fill="none" stroke={INK} strokeWidth={7} opacity={0.35} />
      ))}
    </g>
  );
};

const Tag: React.FC<{
  x: number;
  y: number;
  text: string;
  fill?: string;
  size?: number;
  width?: number;
  rotate?: number;
}> = ({ x, y, text, fill = CREAM, size = 58, width, rotate = 0 }) => {
  const frame = useCurrentFrame();
  const w = width ?? text.length * size * 0.72 + 70;
  return (
    <g transform={`translate(${x} ${y + Math.sin((frame + x) / 10) * 8}) rotate(${rotate + Math.sin((frame + y) / 16) * 2})`}>
      <rect x={-w / 2 + 10} y={-size + 12} width={w} height={size * 1.9} rx={28} fill={INK} />
      <rect x={-w / 2} y={-size} width={w} height={size * 1.9} rx={28} fill={fill} {...line} />
      <text y={size * 0.31} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={size} fill={INK}>
        {text}
      </text>
    </g>
  );
};

/* ──────────────────────────────── Escenas ───────────────────────────────── */

type SceneProps = { shot: Shot; local: number; cueLocal: number };

const pop = (frame: number, delay = 0) =>
  spring({ frame: Math.max(0, frame - delay), fps: FPS, config: { damping: 10, stiffness: 150 } });

const NeveraScene: React.FC<SceneProps> = ({ shot, local, cueLocal }) => {
  const frame = useCurrentFrame();

  if (shot.cue === "cuarta_vez") {
    const visit = shot.sub === 0 ? Math.min(4, 1 + Math.floor(cueLocal / 14)) : 4;
    const open = interpolate(cueLocal % 42, [0, 12, 32, 41], [0.15, 1, 1, 0.15], {
      easing: Easing.inOut(Easing.cubic),
    });
    return (
      <g>
        <Fridge x={750} y={1400} open={open} />
        <Person x={330} y={1400} mood={shot.sub === 1 ? "think" : "hope"} pose="reach" />
        <Clock x={230} y={420} />
        <Tag x={620} y={440} text={`VEZ #${visit}`} fill={GOLD} size={66} rotate={5} />
      </g>
    );
  }

  if (shot.cue === "comida_nueva") {
    const surprised = shot.sub === 0 && local < 24;
    return (
      <g>
        <Fridge x={750} y={1400} open={1} />
        <Person x={330} y={1400} mood={surprised ? "surprise" : "sad"} pose={surprised ? "up" : "idle"} />
        <g transform={`translate(750 830) scale(${pop(cueLocal, 5)}) rotate(-12)`}>
          <Tag x={0} y={0} text="LO MISMO" fill={RED} size={62} />
        </g>
        <g transform={`translate(420 430) scale(${pop(cueLocal, 10)})`}>
          <Tag x={0} y={0} text="¿Y LA COMIDA?" size={46} rotate={-5} />
        </g>
      </g>
    );
  }

  return (
    <g>
      <Fridge x={780} y={1400} open={0.7 + Math.sin(frame / 10) * 0.25} />
      <Person x={330} y={1400} mood="think" pose="think" />
      <circle cx={420} cy={600} r={22} fill="white" {...line} />
      <circle cx={470} cy={535} r={36} fill="white" {...line} />
      <g transform={`translate(580 370) scale(${pop(cueLocal)})`}>
        <ellipse rx={230} ry={170} fill="white" {...line} />
        <Brain x={0} y={0} scale={0.48} mood="think" />
      </g>
      <g transform={`translate(690 560) scale(${pop(cueLocal, 8)})`}>
        <Tag x={0} y={0} text="¿POR QUÉ?" fill={GOLD} size={56} rotate={8} />
      </g>
    </g>
  );
};

const CerebroScene: React.FC<SceneProps> = ({ shot, cueLocal }) => {
  const frame = useCurrentFrame();

  if (shot.cue === "dopamina") {
    const mood: Mood = shot.sub === 0 ? (cueLocal < 35 ? "bored" : "tired") : "hope";
    return (
      <g>
        <Brain x={540} y={660} scale={1.15} mood={mood} />
        {Array.from({ length: 7 }).map((_, i) => {
          const a = frame / 22 + (i * Math.PI * 2) / 7;
          return (
            <g key={i} transform={`translate(${540 + Math.cos(a) * 400} ${660 + Math.sin(a) * 310})`}>
              <circle r={34} fill={GOLD} {...line} strokeWidth={9} />
              <path d="M 6 -22 L -12 4 L 2 4 L -6 22 L 14 -6 L 0 -6 Z" fill="white" {...line} strokeWidth={5} />
            </g>
          );
        })}
        <Tag x={230} y={960} text="ABURRIDO" fill={BLUE} size={48} rotate={-7} />
        <Tag x={850} y={960} text="CANSADO" fill={ORANGE} size={48} rotate={7} />
        <g transform={`translate(540 1060) scale(${pop(cueLocal, 12)})`}>
          <Tag x={0} y={0} text="¡DOPAMINA YA!" fill={GOLD} size={62} />
        </g>
      </g>
    );
  }

  const travel = (cueLocal % 34) / 34;
  const checked = shot.sub % 3 === 1;
  return (
    <g>
      <Brain x={310} y={900} scale={0.78} mood={checked ? "surprise" : "hope"} />
      <path d="M 330 700 Q 600 420 770 680 L 780 960" fill="none" stroke={INK} strokeWidth={42} strokeLinecap="round" />
      <path
        d="M 330 700 Q 600 420 770 680 L 780 960"
        fill="none"
        stroke={GOLD}
        strokeWidth={20}
        strokeLinecap="round"
        strokeDasharray="36 38"
        strokeDashoffset={-frame * 8}
      />
      <circle cx={330 + travel * 450} cy={700 - Math.sin(travel * Math.PI) * 190 + travel * 150} r={34} fill="white" {...line} />
      <g transform={`translate(540 420) scale(${pop(cueLocal)}) rotate(${Math.sin(frame / 4) * 4})`}>
        <path d="M -330 -90 L 330 -90 L 330 70 L 40 70 L 0 145 L -40 70 L -330 70 Z" fill={RED} {...line} strokeWidth={14} />
        <text y={16} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={66} fill="white" stroke={INK} strokeWidth={10} paintOrder="stroke">
          ¡VE A REVISAR!
        </text>
      </g>
      <g transform="translate(780 1200)">
        <rect x={-150} y={-100} width={300} height={220} rx={20} fill={BLUE} {...line} />
        <path d="M 0 -100 L 0 120" stroke={GOLD} strokeWidth={42} />
        <g transform={`translate(0 ${-110 - (checked ? pop(cueLocal % 60) * 90 : Math.sin(frame / 8) * 10)}) rotate(${checked ? -12 : 0})`}>
          <rect x={-170} y={-32} width={340} height={70} rx={18} fill={PINK} {...line} />
        </g>
        <text y={40} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={110} fill="white" stroke={INK} strokeWidth={14} paintOrder="stroke">
          {checked ? "0" : "?"}
        </text>
      </g>
      <Tag x={340} y={1220} text={checked ? "NADA..." : "PREMIO FÁCIL"} size={48} rotate={-5} />
      {shot.sub % 3 === 2 ? <Tag x={540} y={210} text="SEÑAL FALSA" fill={GOLD} size={66} /> : null}
    </g>
  );
};

const CelularScene: React.FC<SceneProps> = ({ shot, cueLocal }) => {
  const frame = useCurrentFrame();

  if (shot.cue === "circuito") {
    return (
      <g>
        <path d="M 540 560 C 150 560 80 950 250 1110 C 400 1260 690 1260 830 1110 C 1000 950 930 560 540 560 Z" fill="none" stroke={INK} strokeWidth={50} />
        <path
          d="M 540 560 C 150 560 80 950 250 1110 C 400 1260 690 1260 830 1110 C 1000 950 930 560 540 560 Z"
          fill="none"
          stroke={GOLD}
          strokeWidth={26}
          strokeDasharray="55 45"
          strokeDashoffset={-frame * 11}
          strokeLinecap="round"
        />
        <Brain x={540} y={530} scale={0.8} mood={shot.sub % 2 === 0 ? "hope" : "surprise"} />
        <Fridge x={260} y={1330} open={0.6 + Math.sin(frame / 9) * 0.35} scale={0.48} />
        <Phone x={820} y={1110} scale={0.6} count={2} />
        <g transform={`translate(540 960) scale(${pop(cueLocal, 7)})`}>
          <Tag x={0} y={0} text="MISMO" fill={GOLD} size={54} />
          <Tag x={0} y={112} text="CIRCUITO" fill={GOLD} size={54} />
        </g>
      </g>
    );
  }

  const count = Math.min(4, 1 + Math.floor(cueLocal / 13));
  const surprised = shot.sub % 2 === 1;
  return (
    <g>
      <Phone x={730} y={820} scale={1.05} count={count} />
      <Person x={310} y={1400} scale={0.88} mood={surprised ? "surprise" : "hope"} pose={shot.sub % 3 === 2 ? "point" : "phone"} shirt={ORANGE} />
      {[0, 1, 2].map((i) => {
        const p = ((frame + i * 17) % 51) / 51;
        return (
          <g key={i} transform={`translate(${590 - p * 330} ${600 - Math.sin(p * Math.PI) * 220 + p * 60}) scale(${0.6 + Math.sin(p * Math.PI) * 0.5}) rotate(${Math.sin(frame / 3 + i) * 18})`}>
            <path d="M -48 35 Q -28 20 -28 -12 Q -28 -48 0 -48 Q 28 -48 28 -12 Q 28 20 48 35 Z" fill={GOLD} {...line} />
            <circle cy={52} r={13} fill={GOLD} {...line} strokeWidth={8} />
          </g>
        );
      })}
      <Clock x={210} y={340} scale={0.8} />
      <Tag x={690} y={440} text="CADA 2 MIN" fill={RED} size={58} rotate={5} />
    </g>
  );
};

const Card: React.FC<{ x: number; n: string; label: string; color: string; active: boolean; enter: number; children: React.ReactNode }> = ({
  x,
  n,
  label,
  color,
  active,
  enter,
  children,
}) => {
  const frame = useCurrentFrame();
  const s = enter * (active ? 1.06 + Math.sin(frame / 10) * 0.015 : 0.98);
  return (
    <g transform={`translate(${x} ${1070 + Math.sin((frame + x) / 18) * 9}) scale(${s}) rotate(${Math.sin((frame + x) / 31) * 1.5})`}>
      <rect x={-215} y={-255} width={450} height={560} rx={46} fill={INK} />
      <rect x={-225} y={-270} width={450} height={560} rx={46} fill={active ? GOLD : color} {...line} strokeWidth={15} />
      {children}
      <circle cx={-160} cy={-215} r={58} fill="white" {...line} />
      <text x={-160} y={-190} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={74} fill={INK}>
        {n}
      </text>
      <text textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={48} fill={INK}>
        <tspan x={0} y={175}>
          {`${n}. ${label.split("|")[0]}`}
        </tspan>
        <tspan x={0} y={238}>
          {label.split("|")[1]}
        </tspan>
      </text>
    </g>
  );
};

const CierreScene: React.FC<SceneProps & { sinceClose: number }> = ({ shot, cueLocal, sinceClose }) => {
  const frame = useCurrentFrame();
  const soft = (delay: number) =>
    interpolate(sinceClose, [delay, delay + 20], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    });
  const both = shot.cue === "comenta" || shot.cue === "sigueme";
  const turn = Math.floor(frame / 30) % 2;

  return (
    <g>
      <Person x={540} y={800} scale={0.68} mood={shot.cue === "sigueme" ? "happy" : "hope"} pose={shot.cue === "sigueme" ? "up" : "idle"} />
      <Card x={285} n="1" label="REVISO|LA NEVERA" color="#BDF0FF" active={shot.cue === "equipo_nevera" || (both && turn === 0)} enter={soft(0)}>
        <Fridge x={0} y={105} open={0.5 + Math.sin(frame / 14) * 0.4} scale={0.38} />
      </Card>
      <Card x={795} n="2" label="MIRO|EL CELULAR" color="#D7C8FF" active={shot.cue === "equipo_celular" || (both && turn === 1)} enter={soft(6)}>
        <Phone x={0} y={-60} scale={0.44} count={3} />
      </Card>
      {shot.cue === "comenta" ? (
        <g transform={`translate(540 250) scale(${pop(cueLocal)})`}>
          <Tag x={0} y={0} text="COMENTA 1 O 2" fill="white" size={68} />
        </g>
      ) : null}
      {shot.cue === "sigueme" ? (
        <g transform={`translate(540 250) scale(${pop(cueLocal) * (1 + Math.sin(frame / 8) * 0.03)})`}>
          <Tag x={0} y={0} text="SÍGUEME  +" fill={GOLD} size={80} />
        </g>
      ) : null}
    </g>
  );
};

/* ───────────────────── HUD, transiciones y subtítulos ───────────────────── */

const TITLES: Partial<Record<CueId, string>> = {
  cuarta_vez: "4 VECES EN 10 MINUTOS",
  comida_nueva: "NADA NUEVO",
  cerebro_gancho: "AL FINAL TE LO EXPLICO",
  dopamina: "TU CEREBRO",
  senal_falsa: "RECOMPENSA FÁCIL",
  circuito: "NEVERA = CELULAR",
  notificaciones: "NOTIFICACIONES",
  equipo_nevera: "¿DE QUÉ EQUIPO ERES?",
  equipo_celular: "¿DE QUÉ EQUIPO ERES?",
};

const Title: React.FC<{ shot: Shot }> = ({ shot }) => {
  const frame = useCurrentFrame();
  const text = TITLES[shot.cue];
  if (!text) return null;
  /* Arranca visible desde el frame 0: es el gancho */
  const enter = shot.cueFrom === 0 ? 1 : pop(frame - shot.cueFrom);
  return (
    <div
      style={{
        position: "absolute",
        top: 90,
        width: "100%",
        display: "flex",
        justifyContent: "center",
        transform: `scale(${0.6 + enter * 0.4}) rotate(${Math.sin(frame / 20) * 1.2}deg)`,
      }}
    >
      <div
        style={{
          background: INK,
          color: "white",
          border: `8px solid ${GOLD}`,
          borderRadius: 34,
          padding: "20px 34px",
          fontFamily: FONT,
          fontWeight: 900,
          fontSize: text.length > 18 ? 52 : 66,
          whiteSpace: "nowrap",
          boxShadow: `10px 12px 0 ${INK}`,
        }}
      >
        {text}
      </div>
    </div>
  );
};

const Wipe: React.FC<{ cuts: { at: number; color: string }[] }> = ({ cuts }) => {
  const frame = useCurrentFrame();
  const cut = cuts.find((c) => frame >= c.at - 6 && frame <= c.at + 6);
  if (!cut) return null;
  const x = interpolate(frame, [cut.at - 6, cut.at, cut.at + 6], [-2100, -350, 1400], {
    easing: Easing.inOut(Easing.cubic),
  });
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute" }}>
      <path d={`M ${x} -50 L ${x + 2000} -50 L ${x + 1600} 1970 L ${x - 400} 1970 Z`} fill={cut.color} {...line} strokeWidth={28} />
    </svg>
  );
};

const Subtitles: React.FC<{ pages: Page[] }> = ({ pages }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentTime = frame / fps;
  const page = pages.find((p) => currentTime >= p.start && currentTime <= p.end);
  if (!page) return null;
  const enter = spring({ frame: Math.max(0, frame - Math.round(page.start * fps)), fps, config: { damping: 14 } });

  return (
    <div
      style={{
        position: "absolute",
        left: 60,
        right: 60,
        top: 1510,
        textAlign: "center",
        fontFamily: FONT,
        fontWeight: 900,
        fontSize: 70,
        lineHeight: 1.25,
        textTransform: "uppercase",
        transform: `scale(${0.9 + enter * 0.1})`,
      }}
    >
      {page.words.map((word, i) => {
        const active = currentTime >= word.start && currentTime <= word.end;
        return (
          <React.Fragment key={`${word.start}-${i}`}>
            <span
              style={{
                display: "inline-block",
                color: active ? GOLD : "white",
                WebkitTextStroke: `14px ${INK}`,
                paintOrder: "stroke fill",
                transform: active ? "translateY(-7px) rotate(-2deg)" : "none",
              }}
            >
              {word.text.trim()}
            </span>{" "}
          </React.Fragment>
        );
      })}
    </div>
  );
};

/* ───────────────────────────────── Audio ────────────────────────────────── */

type SfxEvent = { file: string; at: number; volume: number };

const buildSfx = (c: Captions | null, shots: Shot[]): SfxEvent[] => {
  if (!c) return [];
  const raw: unknown[] = Array.isArray(c.sfx)
    ? c.sfx
    : isRecord(c.sfx)
      ? Object.entries(c.sfx).map(([file, at]) => ({ file, at }))
      : [];
  const cues = getCueTimes(c);
  const timed: SfxEvent[] = [];
  const loose: string[] = [];

  raw.forEach((item) => {
    if (typeof item === "string") {
      loose.push(item);
      return;
    }
    if (!isRecord(item)) return;
    const file = item.file ?? item.name ?? item.src;
    if (typeof file !== "string") return;
    const cueName = typeof item.cue === "string" ? (item.cue as CueId) : null;
    const t = timeOf(item) ?? (cueName ? cues[cueName] ?? null : null);
    if (t === null) {
      loose.push(file);
      return;
    }
    timed.push({ file, at: Math.max(0, Math.round(t * FPS)), volume: num(item.volume) ?? 0.35 });
  });

  /* Archivos sin tiempo: se reparten según su nombre */
  loose.forEach((file) => {
    const n = file.toLowerCase();
    let targets: Shot[];
    if (/whoosh|swoosh|swish|trans/.test(n)) {
      targets = shots.filter((s, i) => i > 0 && s.scene !== shots[i - 1].scene);
    } else if (/notif|ding|bell|campan/.test(n)) {
      targets = shots.filter((s) => s.cue === "notificaciones");
    } else if (/tick|clock|reloj/.test(n)) {
      targets = shots.filter((s) => s.cue === "cuarta_vez" && s.sub === 0);
    } else if (/pop|boing|click/.test(n)) {
      targets = shots.filter((s) => s.sub === 0 && s.from > 0);
    } else {
      targets = shots.filter((s) => s.cue === "comida_nueva" && s.sub === 0);
    }
    targets.forEach((s) => timed.push({ file, at: s.from, volume: 0.25 }));
  });
  return timed;
};

const safeSfx = (name: string): string | null => {
  const clean = name.replace(/^\/+/, "").replace(/^(public\/)?(sfx\/)?/, "");
  return clean && !clean.includes("..") ? staticFile("sfx/" + clean) : null;
};

const SoundTrack: React.FC<{ captions: Captions | null; shots: Shot[] }> = ({ captions, shots }) => {
  const { durationInFrames } = useVideoConfig();
const SoundTrack: React.FC<{ captions: Captions | null; shots: Shot[] }> = ({ captions, shots }) => {
  const { durationInFrames } = useVideoConfig();
  return (
    <>
      <Audio src={staticFile("voz.wav")} />
      {captions
        ? buildSfx(captions, shots)
            .filter((e) => e.at < durationInFrames)
            .map((e, i) => {
              const src = safeSfx(e.file);
              if (!src) return null;
              return (
                <Sequence key={`${e.file}-${e.at}-${i}`} from={e.at} durationInFrames={2 * FPS}>
                  <Audio src={src} volume={e.volume} />
                </Sequence>
              );
            })
        : null}
    </>
  );
};


/* ───────────────────────────── Composición ──────────────────────────────── */

type Props = { captions: Captions | null };

const ReelVideo: React.FC<Props> = ({ captions }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const shots = React.useMemo(() => buildShots(captions), [captions]);
  const pages = React.useMemo(() => getPages(captions), [captions]);

  let index = 0;
  for (let i = 0; i < shots.length; i++) {
    if (frame >= shots[i].from) index = i;
  }
  const shot = shots[index];
  const closingFrom = shots.find((s) => s.scene === "cierre")?.from ?? durationInFrames;
  const energy = energyAt(frame, closingFrom);
  const local = frame - shot.from;
  const cueLocal = frame - shot.cueFrom;
  const sceneProps = { shot, local, cueLocal };

  const cuts = shots
    .filter((s, i) => i > 0 && s.scene !== shots[i - 1].scene)
    .map((s) => ({ at: s.from, color: SCENE_COLORS[s.scene][0] }));

  /* Destello breve en los cortes internos del tramo enérgico */
  const flash =
    index > 0 && shot.scene !== "cierre"
      ? interpolate(local, [0, 4], [0.35 * energy, 0], { extrapolateRight: "clamp" })
      : 0;
  const fadeOut = interpolate(frame, [durationInFrames - 12, durationInFrames - 1], [0, 0.55], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <g transform={cameraTransform(frame, shot, index === 0, energy)}>
          <Background scene={shot.scene} />
          {shot.scene === "nevera" ? <NeveraScene {...sceneProps} /> : null}
          {shot.scene === "cerebro" ? <CerebroScene {...sceneProps} /> : null}
          {shot.scene === "celular" ? <CelularScene {...sceneProps} /> : null}
          {shot.scene === "cierre" ? <CierreScene {...sceneProps} sinceClose={frame - closingFrom} /> : null}
        </g>
      </svg>
      <AbsoluteFill style={{ backgroundColor: "white", opacity: flash }} />
      <Title shot={shot} />
      <Wipe cuts={cuts} />
      <Subtitles pages={pages} />
      <AbsoluteFill style={{ backgroundColor: INK, opacity: fadeOut }} />
      <SoundTrack captions={captions} shots={shots} />
    </AbsoluteFill>
  );
};

const calculateMetadata: CalculateMetadataFunction<Props> = async ({ props, abortSignal }) => {
  let captions: Captions | null = null;
  try {
    const res = await fetch(staticFile("captions.json"), { signal: abortSignal });
    if (res.ok) captions = (await res.json()) as Captions;
  } catch {
    captions = null;
  }
  return {
    durationInFrames: Math.max(1, Math.ceil(getDuration(captions) * FPS)),
    props: { ...props, captions },
  };
};

const Root: React.FC = () => (
  <Composition
    id="ReelVideo"
    component={ReelVideo}
    width={W}
    height={H}
    fps={FPS}
    durationInFrames={FALLBACK_DURATION * FPS}
    defaultProps={{ captions: null }}
    calculateMetadata={calculateMetadata}
  />
);

registerRoot(Root);
