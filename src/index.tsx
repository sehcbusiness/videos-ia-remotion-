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
