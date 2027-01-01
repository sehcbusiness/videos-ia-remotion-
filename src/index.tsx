import React from 'react';
import {
  AbsoluteFill,
  Audio,
  CalculateMetadataFunction,
  Composition,
  Easing,
  Sequence,
  continueRender,
  delayRender,
  getStaticFiles,
  interpolate,
  random,
  registerRoot,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

const FPS = 30;
const W = 1080;
const H = 1920;

const C = {
  noche: '#163a40',
  noche2: '#0e262c',
  punto: '#2c5a60',
  crema: '#f6e7c9',
  arena: '#e8cc9b',
  azul: '#0c1a45',
  azul2: '#1d3f86',
  madera: '#8a5a36',
  madera2: '#6d4428',
  piel: '#c88a60',
  pielSombra: '#ac6f49',
  pelo: '#241a20',
  peloLuz: '#463340',
  ropa: '#de6a43',
  ropaSombra: '#bd512e',
  pantalon: '#2b3558',
  tinta: '#172033',
  gris: '#8a93a8',
  rojo: '#ff4d4f',
  verde: '#3ddc84',
  amarillo: '#ffd43b',
  cielo: '#5db7ff',
};

const FUENTE = "Montserrat, Poppins, 'DejaVu Sans', Arial, sans-serif";

/* ───────────────────────── Fuente (con respaldo seguro) ───────────────────────── */

if (typeof document !== 'undefined') {
  const espera = delayRender('fuente');
  let listo = false;
  const terminar = () => {
    if (listo) return;
    listo = true;
    continueRender(espera);
  };
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Montserrat:wght@600;800;900&display=block';
  link.onload = () => {
    Promise.all([
      document.fonts.load('600 40px Montserrat'),
      document.fonts.load('800 40px Montserrat'),
      document.fonts.load('900 40px Montserrat'),
    ]).then(terminar, terminar);
  };
  link.onerror = terminar;
  document.head.appendChild(link);
  setTimeout(terminar, 8000);
}

/* ───────────────────────────── Datos de captions ───────────────────────────── */

type Palabra = {text: string; start: number; end: number; highlight: boolean};
type Pagina = {words: Palabra[]; start: number; end: number};
type Datos = {duracion: number; paginas: Pagina[]; escenas: number[]};
type Props = {datos: Datos};

const VACIO: Datos = {duracion: 48, paginas: [], escenas: []};

const num = (...v: unknown[]): number | undefined =>
  v.find((x) => typeof x === 'number' && Number.isFinite(x)) as number | undefined;

const limpiar = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ]/g, '');

const normalizar = (json: any): Datos => {
  const crudas: any[] = Array.isArray(json?.pages) ? json.pages : [];
  const leidas: Palabra[][] = crudas.map((p: any) => {
    const lista: any[] = Array.isArray(p) ? p : p?.words ?? p?.tokens ?? [];
    return lista
      .map((w: any) => {
        const ms = num(w.startMs, w.fromMs);
        const msFin = num(w.endMs, w.toMs);
        const start = ms !== undefined ? ms / 1000 : num(w.start) ?? 0;
        const end = msFin !== undefined ? msFin / 1000 : num(w.end) ?? start + 0.3;
        return {
          text: String(w.text ?? w.word ?? '').trim(),
          start,
          end,
          highlight: Boolean(w.highlight),
        };
      })
      .filter((w) => w.text.length > 0);
  });

  const ultimo = Math.max(0, ...leidas.flat().map((w) => w.end));
  let duracion = num(json?.duration) ?? (num(json?.durationMs) ?? 0) / 1000;
  if (!duracion) duracion = ultimo || 48;
  duracion = Math.max(duracion, ultimo);

  // Páginas largas se parten en bloques de 4 palabras como máximo
  const bloques: Palabra[][] = [];
  leidas.forEach((ws) => {
    const n = Math.ceil(ws.length / 4);
    const tam = n ? Math.ceil(ws.length / n) : 0;
    for (let i = 0; i < n; i++) bloques.push(ws.slice(i * tam, (i + 1) * tam));
  });
  const paginas: Pagina[] = bloques.map((ws, i) => {
    const sig = bloques[i + 1];
    const fin = ws[ws.length - 1].end + 0.45;
    return {words: ws, start: ws[0].start, end: sig ? Math.min(sig[0].start, fin) : fin};
  });

  return {duracion, paginas, escenas: calcularEscenas(json, leidas.flat(), duracion)};
};

/**
 * Inicio (en segundos) de las 8 escenas de la historia.
 * 1) captions.scenes con 8 elementos  2) palabras clave del audio  3) proporción.
 */
const calcularEscenas = (json: any, palabras: Palabra[], dur: number): number[] => {
  const propias: any[] = Array.isArray(json?.scenes) ? json.scenes : [];
  if (propias.length === 8) {
    const t = propias.map((s) => {
      const ms = num(s?.startMs);
      return ms !== undefined ? ms / 1000 : num(s?.start, s?.time);
    });
    if (t.every((x, i) => x !== undefined && (i === 0 || x > (t[i - 1] as number)) && x < dur)) {
      return [0, ...(t.slice(1) as number[])];
    }
  }

  const base = [0, 0.13, 0.25, 0.37, 0.48, 0.62, 0.74, 0.86];
  const claves: string[][] = [
    [],
    ['frustr', 'rendir', 'rendi', 'tirar', 'cansad'],
    ['noche', 'telefono', 'celular', 'encontre'],
    ['magia', 'promet'],
    ['aplic', 'paso', 'desde'],
    ['empece', 'sacar', 'video'],
    ['dias', 'vistas'],
    ['comenta', 'escribe', 'enlace', 'perfil'],
  ];
  const salida = [0];
  for (let i = 1; i < 8; i++) {
    const esperado = base[i] * dur;
    const candidatas = palabras.filter(
      (w) =>
        claves[i].some((k) => limpiar(w.text).startsWith(k)) &&
        Math.abs(w.start - esperado) < dur * 0.09 &&
        w.start > salida[i - 1] + 2.5,
    );
    candidatas.sort((a, b) => Math.abs(a.start - esperado) - Math.abs(b.start - esperado));
    const t = candidatas.length ? candidatas[0].start - 0.2 : esperado;
    salida.push(Math.max(t, salida[i - 1] + 2));
  }
  return salida;
};

const calcularMetadata: CalculateMetadataFunction<Props> = async () => {
  const res = await fetch(staticFile('captions.json'));
  if (!res.ok) throw new Error('No se pudo leer public/captions.json');
  const datos = normalizar(await res.json());
  return {durationInFrames: Math.ceil((datos.duracion + 0.5) * FPS), props: {datos}};
};

const existe = (ruta: string) => getStaticFiles().some((f) => f.name === ruta);

/* ─────────────────────────────── Utilidades ─────────────────────────────── */

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

const usePop = (delay = 0) => {
  const f = useCurrentFrame();
  return spring({frame: f - delay, fps: FPS, config: {damping: 14, stiffness: 150, mass: 0.7}});
};

const onda = (f: number, periodo: number, amp: number) => Math.sin((f / periodo) * Math.PI * 2) * amp;

const Lienzo: React.FC<{children: React.ReactNode}> = ({children}) => (
  <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{position: 'absolute', inset: 0}}>
    {children}
  </svg>
);

/** Cámara: golpe de zoom al cortar + acercamiento lento continuo */
const Camara: React.FC<{
  dur: number;
  z?: [number, number];
  dx?: number;
  origen?: string;
  children: React.ReactNode;
}> = ({dur, z = [1.02, 1.09], dx = 0, origen = '50% 48%', children}) => {
  const f = useCurrentFrame();
  const golpe = interpolate(f, [0, 8], [0.06, 0], {...clamp, easing: Easing.out(Easing.cubic)});
  const escala = interpolate(f, [0, dur], z, clamp) + golpe;
  const x = interpolate(f, [0, dur], [-dx, dx], clamp);
  return (
    <AbsoluteFill style={{transform: `translateX(${x}px) scale(${escala})`, transformOrigin: origen}}>
      {children}
    </AbsoluteFill>
  );
};

/* ──────────────────────────────── Fondos ──────────────────────────────── */

const Ventana: React.FC<{x: number; y: number; w: number; h: number; modo: 'noche' | 'tarde' | 'dia'}> = ({
  x,
  y,
  w,
  h,
  modo,
}) => {
  const f = useCurrentFrame();
  const cielo = {noche: ['#0b1538', '#2b3f78'], tarde: ['#33306b', '#f29a64'], dia: ['#9fd8ff', '#e6f6ff']}[modo];
  const id = `cielo-${modo}`;
  return (
    <g>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={cielo[0]} />
          <stop offset="1" stopColor={cielo[1]} />
        </linearGradient>
      </defs>
      <rect x={x - 22} y={y - 22} width={w + 44} height={h + 44} rx={22} fill={C.madera} />
      <rect x={x} y={y} width={w} height={h} rx={8} fill={`url(#${id})`} />
      {modo !== 'dia' &&
        Array.from({length: 34}).map((_, i) => (
          <circle
            key={i}
            cx={x + 14 + random(`sx${i}`) * (w - 28)}
            cy={y + 14 + random(`sy${i}`) * h * 0.65}
            r={2 + random(`sr${i}`) * 3}
            fill="#fff8d8"
            opacity={0.45 + 0.5 * Math.abs(Math.sin(f / 12 + i))}
          />
        ))}
      {modo === 'dia' ? (
        [0, 1].map((i) => {
          const cx = x + 90 + i * (w * 0.4) + ((f * (0.5 + i * 0.3)) % 70);
          const cy = y + 90 + i * 110;
          return (
            <g key={i} fill="#fff">
              <ellipse cx={cx} cy={cy} rx={62} ry={28} />
              <circle cx={cx - 14} cy={cy - 20} r={30} />
              <circle cx={cx + 24} cy={cy - 10} r={22} />
            </g>
          );
        })
      ) : (
        <g>
          <circle cx={x + w * 0.74} cy={y + h * 0.22} r={52} fill="#fff1bd" />
          <circle cx={x + w * 0.74 + 24} cy={y + h * 0.22 - 14} r={44} fill={cielo[0]} />
        </g>
      )}
      {Array.from({length: 7}).map((_, i) => {
        const bw = w / 7;
        const bh = 70 + random(`e${i}`) * 140;
        return (
          <rect key={i} x={x + i * bw} y={y + h - bh} width={bw + 1} height={bh} fill={modo === 'dia' ? '#a9bfd6' : '#101a3c'} />
        );
      })}
      <rect x={x + w / 2 - 9} y={y} width={18} height={h} fill={C.madera} />
      <rect x={x} y={y + h * 0.52} width={w} height={18} fill={C.madera} />
      <rect x={x - 40} y={y + h + 18} width={w + 80} height={28} rx={10} fill={C.madera2} />
    </g>
  );
};

const Lampara: React.FC<{x: number}> = ({x}) => {
  const f = useCurrentFrame();
  return (
    <g>
      <defs>
        <radialGradient id="halo">
          <stop offset="0" stopColor="#ffd58a" stopOpacity="0.75" />
          <stop offset="0.5" stopColor="#ffb45c" stopOpacity="0.22" />
          <stop offset="1" stopColor="#ffb45c" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={x} cy={720} r={430 + onda(f, 70, 14)} fill="url(#halo)" />
      <rect x={x - 8} y={690} width={16} height={860} fill="#3b2d2a" />
      <path d={`M ${x - 70} 590 L ${x + 70} 590 L ${x + 112} 720 L ${x - 112} 720 Z`} fill="#f4b860" />
      <path d={`M ${x - 20} 590 L ${x + 70} 590 L ${x + 112} 720 L ${x + 10} 720 Z`} fill="#e29a45" />
      <ellipse cx={x} cy={720} rx={112} ry={14} fill="#fff0c2" />
      <ellipse cx={x} cy={1550} rx={80} ry={18} fill="#3b2d2a" />
    </g>
  );
};

const FondoNoche: React.FC<{ventana?: 'noche' | 'tarde'; lampara?: boolean}> = ({ventana = 'noche', lampara = true}) => (
  <>
    <defs>
      <pattern id="puntos" width="56" height="56" patternUnits="userSpaceOnUse">
        <circle cx="10" cy="10" r="4" fill={C.punto} opacity="0.55" />
        <circle cx="38" cy="38" r="2.5" fill={C.punto} opacity="0.4" />
      </pattern>
      <linearGradient id="pared" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={C.noche} />
        <stop offset="1" stopColor={C.noche2} />
      </linearGradient>
    </defs>
    <rect x={-100} y={-100} width={W + 200} height={H + 200} fill="url(#pared)" />
    <rect x={-100} y={-100} width={W + 200} height={H + 200} fill="url(#puntos)" />
    <Ventana x={570} y={360} w={400} h={520} modo={ventana} />
    {lampara && <Lampara x={130} />}
    <rect x={-100} y={1550} width={W + 200} height={470} fill="#2a2023" />
  </>
);

const FondoDia: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <>
      <defs>
        <linearGradient id="dia" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.crema} />
          <stop offset="1" stopColor={C.arena} />
        </linearGradient>
      </defs>
      <rect x={-100} y={-100} width={W + 200} height={H + 200} fill="url(#dia)" />
      <Ventana x={90} y={330} w={380} h={470} modo="dia" />
      <rect x={640} y={700} width={360} height={24} rx={8} fill={C.madera} />
      {['#de6a43', '#3a7ca5', '#f2b84b', '#5b8c5a'].map((c, i) => (
        <rect key={c} x={670 + i * 46} y={590 + (i % 2) * 20} width={36} height={110 - (i % 2) * 20} rx={6} fill={c} />
      ))}
      <g transform={`translate(930 700) rotate(${onda(f, 90, 2.5)})`}>
        {[-55, -20, 20, 55].map((a) => (
          <ellipse key={a} cx={0} cy={-90} rx={24} ry={66} fill="#4f8f5b" transform={`rotate(${a} 0 -30)`} />
        ))}
        <path d="M -40 -50 L 40 -50 L 28 0 L -28 0 Z" fill="#b9603f" />
      </g>
      <rect x={-100} y={1550} width={W + 200} height={470} fill="#c9a26f" />
    </>
  );
};

const FondoPanel: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <>
      <defs>
        <linearGradient id="panel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={C.azul2} />
          <stop offset="1" stopColor={C.azul} />
        </linearGradient>
        <radialGradient id="brillo">
          <stop offset="0" stopColor="#5b8dff" stopOpacity="0.45" />
          <stop offset="1" stopColor="#5b8dff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x={-100} y={-100} width={W + 200} height={H + 200} fill="url(#panel)" />
      <circle cx={180 + onda(f, 160, 80)} cy={420} r={420} fill="url(#brillo)" />
      <circle cx={920} cy={1350 + onda(f, 190, 90)} r={500} fill="url(#brillo)" />
      {Array.from({length: 26}).map((_, i) => (
        <circle
          key={i}
          cx={random(`px${i}`) * W}
          cy={H - ((random(`py${i}`) * H + f * (1 + random(`pv${i}`) * 2)) % H)}
          r={3 + random(`pr${i}`) * 5}
          fill="#b9ccff"
          opacity={0.3}
        />
      ))}
    </>
  );
};

const Escritorio: React.FC<{y: number}> = ({y}) => (
  <g>
    <rect x={-60} y={y} width={W + 120} height={48} rx={14} fill={C.madera} />
    <rect x={-60} y={y + 40} width={W + 120} height={H - y} fill={C.madera2} />
    {[90, 170, 260].map((d) => (
      <rect key={d} x={-60} y={y + d} width={W + 120} height={5} fill="#5b3720" opacity={0.6} />
    ))}
  </g>
);

/** Línea de tiempo animada para monitores */
const Timeline: React.FC<{x: number; y: number; w: number; h: number}> = ({x, y, w, h}) => {
  const f = useCurrentFrame();
  const cabezal = x + 20 + ((f * 5) % (w - 40));
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#101a33" />
      <rect x={x + 20} y={y + 18} width={w - 40} height={h * 0.45} rx={10} fill="#274a8f" />
      <path d={`M ${x + w / 2 - 22} ${y + h * 0.16} l 54 32 l -54 32 z`} fill="#fff" />
      {[C.ropa, C.verde, C.amarillo].map((c, fila) => (
        <g key={c}>
          {[0, 1, 2].map((i) => (
            <rect
              key={i}
              x={x + 20 + i * ((w - 40) / 3) + fila * 12}
              y={y + h * 0.59 + fila * h * 0.12}
              width={(w - 40) / 3 - 30}
              height={h * 0.08}
              rx={6}
              fill={c}
            />
          ))}
        </g>
      ))}
      <rect x={cabezal} y={y + h * 0.55} width={5} height={h * 0.42} fill="#fff" />
    </g>
  );
};

/* ─────────────────────────────── Personaje ─────────────────────────────── */

type Expr = 'cansado' | 'frustrado' | 'triste' | 'asombro' | 'confiado' | 'neutro';
type Pose = 'reposo' | 'cabeza' | 'ojos' | 'telefono' | 'senalar' | 'celebrar';

const Rizos: React.FC<{puntos: number[][]; color?: string}> = ({puntos, color = C.pelo}) => (
  <g>
    {puntos.map(([x, y, r], i) => (
      <g key={i}>
        <circle cx={x} cy={y} r={r} fill={color} />
        <path
          d={`M ${x - r * 0.5} ${y - r * 0.1} a ${r * 0.5} ${r * 0.5} 0 0 1 ${r * 0.8} ${-r * 0.35}`}
          stroke={C.peloLuz}
          strokeWidth={7}
          strokeLinecap="round"
          fill="none"
        />
      </g>
    ))}
  </g>
);

const Cara: React.FC<{expr: Expr; ojosTapados?: boolean}> = ({expr, ojosTapados}) => {
  const f = useCurrentFrame();
  const parpadeo = f % 84 < 4;
  const parpado = parpadeo ? 1 : {cansado: 0.48, frustrado: 0.28, triste: 0.34, asombro: 0, confiado: 0.14, neutro: 0.08}[expr];
  const ceja = {cansado: -6, frustrado: 17, triste: -15, asombro: 0, confiado: 5, neutro: 0}[expr];
  const cejaY = expr === 'asombro' ? -62 : -48;
  const ry = expr === 'asombro' ? 27 : 21;
  const mirada = onda(f, 100, 4);
  return (
    <g>
      {!ojosTapados &&
        [-48, 48].map((x) => (
          <g key={x}>
            <ellipse cx={x} cy={-6} rx={25} ry={ry} fill="#fff" />
            <circle cx={x + mirada} cy={-4} r={12} fill="#3a231a" />
            <circle cx={x + mirada + 4} cy={-9} r={4} fill="#fff" />
            <rect x={x - 28} y={-7 - ry - 2} width={56} height={(ry * 2 + 4) * parpado} fill={C.piel} />
            <path
              d={`M ${x - 26} ${-7 - ry + (ry * 2) * parpado} q 26 -7 52 0`}
              stroke={C.pelo}
              strokeWidth={6}
              fill="none"
              strokeLinecap="round"
            />
          </g>
        ))}
      {expr === 'cansado' &&
        [-48, 48].map((x) => (
          <path key={x} d={`M ${x - 22} 25 q 22 10 44 0`} stroke="#8d5a52" strokeWidth={5} fill="none" opacity={0.6} />
        ))}
      <path d={`M -76 ${cejaY} q 27 -14 54 0`} stroke={C.pelo} strokeWidth={13} strokeLinecap="round" fill="none" transform={`rotate(${ceja} -49 ${cejaY})`} />
      <path d={`M 22 ${cejaY} q 27 -14 54 0`} stroke={C.pelo} strokeWidth={13} strokeLinecap="round" fill="none" transform={`rotate(${-ceja} 49 ${cejaY})`} />
      <path d="M 2 4 q -6 30 -14 40 q 12 10 28 2" stroke={C.pielSombra} strokeWidth={8} fill="none" strokeLinecap="round" />
      {expr === 'asombro' && <ellipse cx={0} cy={88} rx={24} ry={30 + onda(f, 20, 3)} fill="#6e2f2c" />}
      {expr === 'confiado' && (
        <g>
          <path d="M -48 74 Q 0 136 48 74 Z" fill="#6e2f2c" />
          <path d="M -38 77 L 38 77 L 30 90 L -30 90 Z" fill="#fff" />
        </g>
      )}
      {(expr === 'triste' || expr === 'frustrado') && (
        <path d="M -38 96 Q 0 66 38 96" stroke="#6e2f2c" strokeWidth={11} fill="none" strokeLinecap="round" />
      )}
      {(expr === 'cansado' || expr === 'neutro') && (
        <path d={`M -32 86 Q 0 ${expr === 'neutro' ? 100 : 82} 32 86`} stroke="#6e2f2c" strokeWidth={11} fill="none" strokeLinecap="round" />
      )}
    </g>
  );
};

const Brazo: React.FC<{d: string; mano: [number, number]}> = ({d, mano}) => (
  <g>
    <path d={d} stroke={C.ropaSombra} strokeWidth={86} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx={mano[0]} cy={mano[1]} r={42} fill={C.piel} />
    <path d={`M ${mano[0] - 22} ${mano[1] - 14} q 22 -12 44 0`} stroke={C.pielSombra} strokeWidth={7} fill="none" strokeLinecap="round" />
  </g>
);

/** Personaje de frente. (x, y) = centro de la cabeza */
const Frente: React.FC<{x: number; y: number; s?: number; expr: Expr; pose?: Pose}> = ({x, y, s = 1, expr, pose = 'reposo'}) => {
  const f = useCurrentFrame();
  const respira = onda(f, 80, 5);
  const frote = onda(f, 16, 14);
  const ladeo = expr === 'cansado' || expr === 'triste' ? -4 + onda(f, 100, 2) : onda(f, 120, 2);
  return (
    <g transform={`translate(${x} ${y + respira}) scale(${s})`}>
      <path d="M -250 900 C -250 300 -190 190 -70 165 L 70 165 C 190 190 250 300 250 900 Z" fill={C.ropa} />
      <path d="M 70 165 C 190 190 250 300 250 900 L 150 900 C 165 390 140 250 70 165 Z" fill={C.ropaSombra} />
      <path d="M -120 180 Q 0 285 120 180 Q 70 140 0 140 Q -70 140 -120 180 Z" fill={C.ropaSombra} />
      <path d="M -34 240 q -12 70 -4 120 M 34 240 q 12 70 4 120" stroke="#f8dcc4" strokeWidth={10} fill="none" strokeLinecap="round" />
      <rect x={-45} y={95} width={90} height={100} rx={36} fill={C.pielSombra} />
      <g transform={`rotate(${ladeo} 0 120)`}>
        <Rizos puntos={[[-118, -50, 58], [-136, 20, 42], [118, -50, 58], [136, 20, 42], [-70, -126, 66], [20, -146, 74], [90, -112, 60]]} />
        <circle cx={-124} cy={20} r={30} fill={C.piel} />
        <circle cx={124} cy={20} r={30} fill={C.piel} />
        <path d="M -122 -30 C -122 -125 122 -125 122 -30 L 118 45 C 105 120 45 152 0 152 C -45 152 -105 120 -118 45 Z" fill={C.piel} />
        <ellipse cx={-76} cy={52} rx={28} ry={17} fill="#d9775c" opacity={0.35} />
        <ellipse cx={76} cy={52} rx={28} ry={17} fill="#d9775c" opacity={0.35} />
        <Cara expr={expr} ojosTapados={pose === 'ojos'} />
        <Rizos puntos={[[-98, -92, 40], [-48, -116, 45], [10, -118, 48], [66, -108, 43], [104, -80, 34]]} />
      </g>
      {pose === 'reposo' && (
        <>
          <Brazo d="M -200 270 Q -255 470 -110 500" mano={[-80, 505]} />
          <Brazo d="M 200 270 Q 255 470 110 500" mano={[80, 505]} />
        </>
      )}
      {pose === 'cabeza' && (
        <>
          <Brazo d="M -200 270 Q -255 470 -100 500" mano={[-70, 505]} />
          <Brazo d={`M 200 280 Q 330 220 ${140 + frote} -70`} mano={[128 + frote, -92]} />
        </>
      )}
      {pose === 'ojos' && (
        <>
          <Brazo d={`M -200 290 Q -250 240 ${-70 + frote * 0.5} 28`} mano={[-52 + frote * 0.5, -2]} />
          <Brazo d={`M 200 290 Q 250 240 ${70 - frote * 0.5} 28`} mano={[52 - frote * 0.5, -2]} />
        </>
      )}
      {pose === 'telefono' && (
        <>
          <rect x={-68} y={255} width={136} height={230} rx={24} fill="#0d1326" />
          <rect x={-56} y={270} width={112} height={198} rx={12} fill={C.cielo} opacity={0.55} />
          <Brazo d="M -200 280 Q -240 470 -100 420" mano={[-70, 405]} />
          <Brazo d="M 200 280 Q 240 470 100 420" mano={[70, 405 + onda(f, 22, 10)]} />
        </>
      )}
      {pose === 'senalar' && (
        <>
          <Brazo d="M -200 270 Q -255 470 -110 500" mano={[-80, 505]} />
          <Brazo d={`M 200 280 Q 330 270 ${285 + onda(f, 24, 10)} 70`} mano={[290 + onda(f, 24, 10), 45]} />
          <path d={`M ${292 + onda(f, 24, 10)} 30 l 0 -62`} stroke={C.piel} strokeWidth={28} strokeLinecap="round" />
        </>
      )}
      {pose === 'celebrar' && (
        <>
          <Brazo d={`M -200 270 Q -330 190 -290 ${-20 + frote}`} mano={[-290, -52 + frote]} />
          <Brazo d={`M 200 270 Q 330 190 290 ${-20 - frote}`} mano={[290, -52 - frote]} />
        </>
      )}
    </g>
  );
};

/** Plano lateral: sentado frente al monitor (mira a la derecha) */
const Lateral: React.FC<{expr: Expr}> = ({expr}) => {
  const f = useCurrentFrame();
  const tecla = onda(f, 9, 9);
  const feliz = expr === 'confiado';
  return (
    <g transform={`translate(0 ${onda(f, 80, 4)})`}>
      <rect x={105} y={960} width={62} height={520} rx={30} fill="#33272b" />
      <rect x={120} y={1330} width={320} height={56} rx={26} fill="#33272b" />
      <path d="M 300 1330 L 520 1340 L 540 1540" stroke={C.pantalon} strokeWidth={110} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 180 1330 C 160 1120 210 1010 330 1000 C 430 1000 450 1120 420 1330 Z" fill={C.ropa} />
      <path d="M 180 1330 C 160 1120 210 1010 290 1002 C 240 1100 245 1220 262 1330 Z" fill={C.ropaSombra} />
      <rect x={300} y={955} width={70} height={80} rx={28} fill={C.pielSombra} />
      <g transform={`translate(345 890) rotate(${feliz ? onda(f, 70, 3) : 7 + onda(f, 90, 2)})`}>
        <Rizos puntos={[[-82, -20, 58], [-80, 45, 40], [-40, -82, 62], [35, -90, 56]]} />
        <path d="M -76 -20 C -70 -100 85 -100 88 -5 L 122 35 L 90 46 C 90 110 40 128 -5 118 C -55 105 -80 50 -76 -20 Z" fill={C.piel} />
        <circle cx={-28} cy={12} r={24} fill={C.pielSombra} />
        <ellipse cx={50} cy={-6} rx={16} ry={feliz ? 15 : 10} fill="#fff" />
        <circle cx={56} cy={-5} r={8} fill="#3a231a" />
        <path d={`M 30 ${feliz ? -40 : -32} q 24 -12 48 ${expr === 'frustrado' ? 14 : 2}`} stroke={C.pelo} strokeWidth={11} fill="none" strokeLinecap="round" />
        <path d={feliz ? 'M 52 70 Q 74 96 92 66' : 'M 54 82 Q 74 70 92 76'} stroke="#6e2f2c" strokeWidth={9} fill="none" strokeLinecap="round" />
        <Rizos puntos={[[-45, -62, 42], [8, -78, 40], [55, -66, 32]]} />
      </g>
      <path d={`M 300 1070 Q 340 1235 ${545 + tecla} 1232`} stroke={C.ropaSombra} strokeWidth={80} fill="none" strokeLinecap="round" />
      <circle cx={575 + tecla} cy={1232} r={36} fill={C.piel} />
    </g>
  );
};

/** Vista desde atrás / sobre el hombro */
const Espalda: React.FC<{x: number; y: number; s?: number}> = ({x, y, s = 1}) => {
  const f = useCurrentFrame();
  return (
    <g transform={`translate(${x} ${y + onda(f, 85, 5)}) scale(${s})`}>
      <path d="M -300 1000 C -300 310 -210 175 0 165 C 210 175 300 310 300 1000 Z" fill={C.ropa} />
      <path d="M 40 167 C 220 190 300 320 300 1000 L 170 1000 C 190 430 150 250 40 167 Z" fill={C.ropaSombra} />
      <rect x={-48} y={80} width={96} height={110} rx={30} fill={C.pielSombra} />
      <path d="M -135 185 Q 0 370 135 185 Q 70 150 0 150 Q -70 150 -135 185 Z" fill={C.ropaSombra} />
      <g transform={`rotate(${onda(f, 110, 3)} 0 100)`}>
        <circle cx={-128} cy={20} r={30} fill={C.piel} />
        <circle cx={128} cy={20} r={30} fill={C.piel} />
        <ellipse cx={0} cy={-5} rx={122} ry={132} fill={C.pelo} />
        <Rizos puntos={[[-96, -50, 52], [-40, -108, 58], [40, -108, 58], [98, -48, 52], [-100, 32, 44], [100, 32, 44], [-40, -30, 56], [44, -24, 56], [-52, 58, 46], [46, 62, 46], [0, 22, 52]]} />
      </g>
    </g>
  );
};

/* ───────────────────────── Ventanas de interfaz ───────────────────────── */

const Tarjeta: React.FC<{
  x?: number;
  y: number;
  w?: number;
  titulo?: string;
  delay?: number;
  giro?: number;
  children: React.ReactNode;
}> = ({x = 110, y, w = 860, titulo, delay = 3, giro = 0, children}) => {
  const f = useCurrentFrame();
  const p = usePop(delay);
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y + onda(f, 100, 8) + (1 - p) * 90,
        width: w,
        opacity: Math.min(1, p * 1.5),
        transform: `scale(${0.85 + p * 0.15}) rotate(${giro}deg)`,
        background: '#fff',
        borderRadius: 38,
        overflow: 'hidden',
        boxShadow: '0 30px 70px rgba(5,10,30,0.38)',
        fontFamily: FUENTE,
        color: C.tinta,
      }}
    >
      {titulo && (
        <div style={{display: 'flex', alignItems: 'center', gap: 12, padding: '20px 30px', background: '#eef1f8'}}>
          {[C.rojo, C.amarillo, C.verde].map((c) => (
            <div key={c} style={{width: 20, height: 20, borderRadius: 10, background: c}} />
          ))}
          <div style={{marginLeft: 14, fontSize: 32, fontWeight: 800}}>{titulo}</div>
        </div>
      )}
      <div style={{padding: 32}}>{children}</div>
    </div>
  );
};

const Marca: React.FC<{ok: boolean; delay: number}> = ({ok, delay}) => {
  const p = usePop(delay);
  return (
    <svg width={56} height={56} viewBox="0 0 56 56" style={{flexShrink: 0}}>
      <circle cx="28" cy="28" r="26" fill="#e4e8f2" />
      <g transform={`translate(28 28) scale(${p}) translate(-28 -28)`}>
        <circle cx="28" cy="28" r="27" fill={ok ? C.verde : C.rojo} />
        <path d={ok ? 'M15 29 l9 9 l18 -19' : 'M19 19 L37 37 M37 19 L19 37'} stroke="#fff" strokeWidth="7" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
};

const Lista: React.FC<{items: string[]; ok: boolean; dur: number}> = ({items, ok, dur}) => (
  <div style={{display: 'flex', flexDirection: 'column', gap: 24}}>
    {items.map((t, i) => (
      <div key={t} style={{display: 'flex', alignItems: 'center', gap: 24, fontSize: 40, fontWeight: 800}}>
        <Marca ok={ok} delay={Math.round(((i + 0.6) / (items.length + 0.6)) * dur * 0.8)} />
        {t}
      </div>
    ))}
  </div>
);

const Curva: React.FC<{sube: boolean; dur: number}> = ({sube, dur}) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [6, dur * 0.8], [0, 1], clamp);
  const alturas = sube ? [22, 30, 27, 48, 62, 100, 150, 215] : [215, 170, 185, 130, 100, 112, 55, 16];
  return (
    <svg width={796} height={250}>
      {alturas.map((h, i) => {
        const v = interpolate(p, [i / 10, i / 10 + 0.3], [0, 1], clamp);
        return (
          <rect key={i} x={i * 100 + 12} y={240 - h * v} width={72} height={h * v} rx={14} fill={sube ? C.verde : C.rojo} opacity={0.45 + i * 0.07} />
        );
      })}
      <rect x={0} y={242} width={796} height={6} rx={3} fill="#d5dae8" />
    </svg>
  );
};

const Escribiendo: React.FC<{texto: string; dur: number}> = ({texto, dur}) => {
  const f = useCurrentFrame();
  const n = Math.floor(interpolate(f, [8, dur * 0.6], [0, texto.length], clamp));
  return (
    <span>
      {texto.slice(0, n)}
      <span style={{opacity: f % 20 < 10 ? 1 : 0, color: C.azul2}}>|</span>
    </span>
  );
};

const Burbuja: React.FC<{texto?: string; mia?: boolean; delay: number}> = ({texto, mia, delay}) => {
  const f = useCurrentFrame();
  const p = usePop(delay);
  return (
    <div style={{display: 'flex', justifyContent: mia ? 'flex-end' : 'flex-start', marginTop: 20, transform: `scale(${p})`}}>
      <div style={{padding: '24px 34px', borderRadius: 34, background: mia ? C.azul2 : '#e9edf6', color: mia ? '#fff' : C.tinta, fontSize: 38, fontWeight: 800}}>
        {texto ?? (
          <div style={{display: 'flex', gap: 14, height: 40, alignItems: 'center'}}>
            {[0, 1, 2].map((i) => (
              <div key={i} style={{width: 20, height: 20, borderRadius: 10, background: C.gris, transform: `translateY(${onda(f - i * 4, 18, 9)}px)`}} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const MiniReel: React.FC<{i: number; delay: number}> = ({i, delay}) => {
  const f = useCurrentFrame();
  const p = usePop(delay);
  const tonos = [['#ff8a65', '#b23a6f'], ['#4fc3f7', '#283593'], ['#81c784', '#00695c'], ['#ffd54f', '#ef6c00'], ['#ba68c8', '#311b92'], ['#f06292', '#4a148c']][i];
  return (
    <div
      style={{
        width: 244,
        height: 270,
        borderRadius: 28,
        background: `linear-gradient(160deg, ${tonos[0]}, ${tonos[1]})`,
        transform: `scale(${p}) rotate(${onda(f + i * 20, 90, 1.5)}deg)`,
        position: 'relative',
        boxShadow: '0 16px 36px rgba(0,0,0,0.35)',
      }}
    >
      <svg width={244} height={270}>
        <circle cx={122} cy={115} r={52} fill="#fff" opacity={0.92} />
        <path d="M108 88 L150 115 L108 142 Z" fill={tonos[1]} />
        <rect x={24} y={214} width={196} height={12} rx={6} fill="#fff" opacity={0.45} />
        <rect x={24} y={214} width={196 * interpolate(f - delay, [0, 45], [0, 1], clamp)} height={12} rx={6} fill="#fff" />
        <rect x={24} y={238} width={120} height={10} rx={5} fill="#fff" opacity={0.6} />
      </svg>
    </div>
  );
};

const Corazones: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <Lienzo>
      {Array.from({length: 12}).map((_, i) => {
        const t = ((f + i * 11) % 70) / 70;
        const x = 720 + random(`cx${i}`) * 220 + Math.sin(t * 6 + i) * 30;
        return (
          <path
            key={i}
            d="M0 14 C-34 -8 -18 -36 0 -18 C18 -36 34 -8 0 14 Z"
            transform={`translate(${x} ${1230 - t * 520}) scale(${1 + random(`cs${i}`)})`}
            fill={i % 3 ? '#ff5d7a' : C.amarillo}
            opacity={1 - t}
          />
        );
      })}
    </Lienzo>
  );
};

const Pildora: React.FC<{y: number; texto: string; fondo: string; color?: string; tam?: number; delay?: number}> = ({
  y,
  texto,
  fondo,
  color = '#fff',
  tam = 46,
  delay = 4,
}) => {
  const f = useCurrentFrame();
  const p = usePop(delay);
  return (
    <div style={{position: 'absolute', top: y, left: 0, right: 0, display: 'flex', justifyContent: 'center'}}>
      <div
        style={{
          background: fondo,
          color,
          fontFamily: FUENTE,
          fontWeight: 900,
          fontSize: tam,
          padding: '22px 46px',
          borderRadius: 100,
          transform: `scale(${p * (1 + onda(f, 30, 0.02))})`,
          boxShadow: '0 18px 44px rgba(0,0,0,0.3)',
        }}
      >
        {texto}
      </div>
    </div>
  );
};

/* ──────────────────────────────── Planos ──────────────────────────────── */

type Plano = React.FC<{dur: number}>;

const Monitor: React.FC = () => (
  <g>
    <rect x={640} y={900} width={390} height={300} rx={22} fill="#222a3d" />
    <Timeline x={656} y={916} w={358} h={268} />
    <rect x={810} y={1200} width={50} height={80} fill="#222a3d" />
    <rect x={750} y={1270} width={170} height={20} rx={10} fill="#222a3d" />
  </g>
);

const LateralEscritorio: React.FC<{expr: Expr; ventana?: 'noche' | 'tarde'}> = ({expr, ventana}) => (
  <Lienzo>
    <FondoNoche ventana={ventana} />
    <Lateral expr={expr} />
    <Escritorio y={1270} />
    <rect x={490} y={1250} width={220} height={24} rx={10} fill="#d9dfee" />
    <Monitor />
  </Lienzo>
);

const P1a: Plano = ({dur}) => (
  <Camara dur={dur} dx={14}>
    <LateralEscritorio expr="cansado" ventana="tarde" />
    <Tarjeta y={220} x={90} w={860} titulo="Mi proyecto">
      <Curva sube={false} dur={dur} />
    </Tarjeta>
  </Camara>
);

const P1b: Plano = ({dur}) => (
  <Camara dur={dur} z={[1.08, 1.01]}>
    <Lienzo>
      <FondoNoche />
      <Frente x={540} y={910} s={0.92} expr="frustrado" pose="cabeza" />
      <Escritorio y={1370} />
    </Lienzo>
    <Tarjeta y={220} titulo="Lo que intenté" giro={-1.5}>
      <Lista ok={false} dur={dur} items={['Intentos fallidos', 'Malas decisiones', 'Gastos que no volvieron']} />
    </Tarjeta>
  </Camara>
);

const P2a: Plano = ({dur}) => (
  <Camara dur={dur} z={[1.0, 1.14]} origen="50% 46%">
    <Lienzo>
      <FondoNoche lampara={false} />
      <rect width={W} height={H} fill="#06101c" opacity={0.35} />
      <Frente x={540} y={780} s={1.45} expr="cansado" pose="ojos" />
    </Lienzo>
    <Pildora y={310} texto="En cero" fondo={C.rojo} tam={62} />
  </Camara>
);

const P2b: Plano = ({dur}) => (
  <Camara dur={dur} dx={-18}>
    <Lienzo>
      <FondoNoche lampara={false} />
      <Ventana x={140} y={330} w={800} h={800} modo="noche" />
      <Espalda x={420} y={1040} s={0.92} />
    </Lienzo>
    <Tarjeta y={230} x={460} w={500} delay={8} giro={2}>
      <Burbuja texto="¿Y si me rindo?" mia delay={10} />
      <Burbuja delay={24} />
    </Tarjeta>
  </Camara>
);

const P3a: Plano = ({dur}) => (
  <Camara dur={dur} z={[1.03, 1.11]}>
    <Lienzo>
      <FondoNoche />
      <circle cx={540} cy={1180} r={380} fill={C.cielo} opacity={0.14} />
      <Frente x={540} y={830} s={0.95} expr="neutro" pose="telefono" />
      <Escritorio y={1420} />
    </Lienzo>
    <Tarjeta y={250} titulo="Buscar">
      <div style={{fontSize: 40, fontWeight: 800, background: '#eef1f8', borderRadius: 60, padding: '26px 36px', minHeight: 50}}>
        <Escribiendo texto="crear videos con IA gratis" dur={dur} />
      </div>
    </Tarjeta>
  </Camara>
);

const TarjetaGuia: React.FC<{y: number; delay?: number}> = ({y, delay = 4}) => {
  const f = useCurrentFrame();
  return (
    <Tarjeta y={y} x={150} w={780} delay={delay} giro={onda(f, 110, 1.5)}>
      <div style={{display: 'flex', gap: 32, alignItems: 'center'}}>
        <svg width={190} height={240} style={{flexShrink: 0}}>
          <rect width={190} height={240} rx={22} fill={C.azul2} />
          <rect x={16} width={8} height={240} fill="#fff" opacity={0.35} />
          <circle cx={105} cy={95} r={48} fill={C.amarillo} />
          <path d="M92 70 L132 95 L92 120 Z" fill={C.azul} />
          <rect x={50} y={170} width={110} height={14} rx={7} fill="#fff" />
          <rect x={65} y={196} width={80} height={14} rx={7} fill="#fff" opacity={0.6} />
        </svg>
        <div>
          <div style={{fontSize: 52, fontWeight: 900, lineHeight: 1.1}}>Guía: videos con IA</div>
          <div style={{fontSize: 38, fontWeight: 800, color: '#128a4b', marginTop: 18}}>Gratis e ilimitados</div>
        </div>
      </div>
    </Tarjeta>
  );
};

const P3b: Plano = ({dur}) => (
  <Camara dur={dur} z={[1.1, 1.03]}>
    <Lienzo>
      <FondoNoche ventana="noche" />
      <Espalda x={390} y={1060} s={1} />
      <rect x={640} y={900} width={270} height={470} rx={40} fill="#0d1326" />
      <rect x={658} y={925} width={234} height={420} rx={22} fill="#dfe8ff" />
      {[970, 1040, 1110, 1180].map((y, i) => (
        <rect key={y} x={685} y={y} width={180 - i * 22} height={34} rx={17} fill={i ? '#b7c5ea' : C.azul2} />
      ))}
      <circle cx={700} cy={1365} r={52} fill={C.piel} />
    </Lienzo>
    <TarjetaGuia y={280} delay={10} />
  </Camara>
);

const P4a: Plano = ({dur}) => (
  <Camara dur={dur} dx={14}>
    <Lienzo>
      <FondoDia />
      <Frente x={540} y={930} s={0.95} expr="neutro" />
      <Escritorio y={1390} />
    </Lienzo>
    <Tarjeta y={230} x={90} w={420} delay={4} giro={-3}>
      <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20, fontSize: 40, fontWeight: 900}}>
        <Marca ok={false} delay={14} />
        Magia
      </div>
    </Tarjeta>
    <Tarjeta y={230} x={570} w={420} delay={Math.round(dur * 0.4)} giro={3}>
      <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20, fontSize: 40, fontWeight: 900}}>
        <Marca ok delay={Math.round(dur * 0.4) + 10} />
        Paso a paso
      </div>
    </Tarjeta>
  </Camara>
);

const P4b: Plano = ({dur}) => (
  <Camara dur={dur} z={[1.01, 1.1]}>
    <Lienzo>
      <FondoDia />
      <Frente x={540} y={930} s={0.95} expr="asombro" />
      <Escritorio y={1390} />
    </Lienzo>
    <TarjetaGuia y={260} />
  </Camara>
);

const P5a: Plano = ({dur}) => (
  <Camara dur={dur}>
    <Lienzo>
      <FondoPanel />
    </Lienzo>
    <Tarjeta y={380} titulo="Desde cero">
      <Lista ok dur={dur} items={['1. Elegir la idea', '2. Crear las imágenes', '3. Poner la voz', '4. Montar y publicar']} />
    </Tarjeta>
  </Camara>
);

const P5b: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [6, dur - 8], [0, 100], clamp);
  return (
    <Camara dur={dur} z={[1.09, 1.02]}>
      <Lienzo>
        <FondoNoche lampara={false} />
        <rect x={150} y={640} width={780} height={600} rx={30} fill="#222a3d" />
        <Timeline x={174} y={664} w={732} h={552} />
        <Escritorio y={1370} />
        <Espalda x={300} y={1220} s={0.85} />
      </Lienzo>
      <Tarjeta y={280}>
        <div style={{fontSize: 42, fontWeight: 900, marginBottom: 22}}>{p < 100 ? 'Creando tu video…' : '¡Video listo!'}</div>
        <div style={{height: 38, borderRadius: 19, background: '#e4e8f2', overflow: 'hidden'}}>
          <div style={{height: '100%', width: `${p}%`, background: C.verde, borderRadius: 19}} />
        </div>
      </Tarjeta>
    </Camara>
  );
};

const P6a: Plano = ({dur}) => (
  <Camara dur={dur} z={[1.0, 1.06]}>
    <Lienzo>
      <FondoPanel />
    </Lienzo>
    <div style={{position: 'absolute', left: 140, top: 360, width: 800, display: 'flex', flexWrap: 'wrap', gap: 34}}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <MiniReel key={i} i={i} delay={3 + Math.round((i * dur * 0.6) / 6)} />
      ))}
    </div>
    <Pildora y={1040} texto="Video tras video" fondo={C.amarillo} color={C.tinta} delay={14} />
  </Camara>
);

const P6b: Plano = ({dur}) => (
  <Camara dur={dur} dx={-14}>
    <LateralEscritorio expr="confiado" />
    <Tarjeta y={260} x={170} w={740} titulo="Publicados">
      <Lista ok dur={dur} items={['Video nuevo', 'Otro más', 'Sin gastar de más']} />
    </Tarjeta>
  </Camara>
);

const P7a: Plano = ({dur}) => (
  <Camara dur={dur}>
    <Lienzo>
      <FondoPanel />
    </Lienzo>
    <Tarjeta y={330} titulo="Vistas">
      <Curva sube dur={dur} />
    </Tarjeta>
    <Tarjeta y={800} x={180} w={720} delay={Math.round(dur * 0.35)} giro={-2}>
      <div style={{display: 'flex', alignItems: 'center', gap: 24, fontSize: 40, fontWeight: 800}}>
        <Marca ok delay={Math.round(dur * 0.35) + 8} />
        Tu video está creciendo
      </div>
    </Tarjeta>
  </Camara>
);

const P7b: Plano = ({dur}) => (
  <Camara dur={dur} z={[1.02, 1.12]}>
    <Lienzo>
      <FondoDia />
      <Frente x={540} y={890} s={0.98} expr="confiado" pose="celebrar" />
      <Escritorio y={1390} />
    </Lienzo>
    <Corazones />
    <Pildora y={310} texto="Proyecto en marcha" fondo="#128a4b" tam={52} />
  </Camara>
);

const P8a: Plano = ({dur}) => (
  <Camara dur={dur}>
    <Lienzo>
      <FondoDia />
      <Frente x={540} y={930} s={0.95} expr="confiado" pose="senalar" />
      <Escritorio y={1400} />
    </Lienzo>
    <Tarjeta y={240} titulo="Comentarios">
      <Burbuja texto="¿Cómo lo hiciste?" delay={6} />
      <div style={{marginTop: 26, border: `5px solid ${C.azul2}`, borderRadius: 60, padding: '22px 36px', fontSize: 52, fontWeight: 900}}>
        <Escribiendo texto="GUÍA" dur={Math.min(dur, 60)} />
      </div>
    </Tarjeta>
  </Camara>
);

const P8b: Plano = ({dur}) => (
  <Camara dur={dur} z={[1.0, 1.05]}>
    <Lienzo>
      <FondoPanel />
      <Frente x={540} y={910} s={0.86} expr="confiado" pose="celebrar" />
    </Lienzo>
    <Pildora y={230} texto="Comenta GUÍA" fondo={C.amarillo} color={C.tinta} tam={82} delay={2} />
    <Pildora y={420} texto="o entra al enlace de mi perfil" fondo="#fff" color={C.tinta} tam={42} delay={10} />
    <Pildora y={560} texto="Empieza hoy" fondo="#128a4b" tam={52} delay={18} />
  </Camara>
);

/** Planos de cada una de las 8 escenas: [componente, peso de duración] */
const ESCENAS: [Plano, number][][] = [
  [[P1a, 1], [P1b, 1]],
  [[P2a, 1], [P2b, 1]],
  [[P3a, 1], [P3b, 1]],
  [[P4a, 1], [P4b, 1]],
  [[P5a, 1.3], [P5b, 1]],
  [[P6a, 1], [P6b, 1]],
  [[P7a, 1], [P7b, 1]],
  [[P8a, 1], [P8b, 1.2]],
];

/** En planos largos cambia a un encuadre más cerrado a mitad del plano */
const Encuadre: React.FC<{dur: number; children: React.ReactNode}> = ({dur, children}) => {
  const f = useCurrentFrame();
  const cerrado = dur > 3.5 * FPS && f >= dur / 2;
  return (
    <AbsoluteFill style={{transform: cerrado ? 'scale(1.12)' : 'none', transformOrigin: '50% 38%'}}>{children}</AbsoluteFill>
  );
};

/* ─────────────────────────────── Subtítulos ─────────────────────────────── */

const colorClave = (w: Palabra): string | null => {
  const t = limpiar(w.text);
  if (/^(perdi|perdid|cero|fall|frustr|rendi|mal|error|deuda|caida|magia|gast|nada)/.test(t)) return C.rojo;
  if (/^(gratis|ilimitad|guia|vistas|levant|recuper|video)/.test(t)) return C.verde;
  if (/^(ia|paso|hoy|comenta|perfil|enlace|empie)/.test(t) || w.highlight) return C.amarillo;
  return null;
};

const Subtitulos: React.FC<{paginas: Pagina[]}> = ({paginas}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  const pagina = paginas.find((p) => t >= p.start && t < p.end);
  if (!pagina) return null;
  const entra = spring({frame: frame - Math.round(pagina.start * fps), fps, config: {damping: 15, stiffness: 190}});
  return (
    <div
      style={{
        position: 'absolute',
        left: 130,
        width: 820,
        top: 1330,
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignContent: 'flex-start',
        columnGap: 32,
        rowGap: 6,
        transform: `translateY(${(1 - entra) * 30}px) scale(${0.92 + entra * 0.08})`,
        fontFamily: FUENTE,
        fontWeight: 900,
        fontSize: 72,
        lineHeight: 1.15,
        textTransform: 'uppercase',
      }}
    >
      {pagina.words.map((w, i) => {
        const dicha = t >= w.start;
        const activa = dicha && t < (pagina.words[i + 1]?.start ?? pagina.end);
        const color = colorClave(w);
        return (
          <span
            key={`${w.start}-${i}`}
            style={{
              display: 'inline-block',
              color: dicha ? color ?? '#fff' : '#fff',
              opacity: dicha ? 1 : 0.55,
              transform: `scale(${activa ? 1.1 : 1})`,
              WebkitTextStroke: '12px #101626',
              paintOrder: 'stroke fill',
              textShadow: '0 8px 18px rgba(0,0,0,0.45)',
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
};

/* ──────────────────────────────── Montaje ──────────────────────────────── */

// SFX opcionales: solo suenan si el archivo existe en public/sfx/
const SFX: Record<string, string> = {corte: 'sfx/whoosh.mp3', pop: 'sfx/pop.mp3', final: 'sfx/success.mp3'};

const Efecto: React.FC<{tipo: string; desde: number; volumen: number}> = ({tipo, desde, volumen}) =>
  existe(SFX[tipo]) ? (
    <Sequence from={desde} durationInFrames={45}>
      <Audio src={staticFile(SFX[tipo])} volume={volumen} />
    </Sequence>
  ) : null;

const ReelVideo: React.FC<Props> = ({datos}) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const inicios = datos.escenas.length === 8 ? datos.escenas : [0, 0.13, 0.25, 0.37, 0.48, 0.62, 0.74, 0.86].map((p) => p * datos.duracion);

  const planos: {Comp: Plano; desde: number; dur: number}[] = [];
  ESCENAS.forEach((lista, i) => {
    const ini = Math.round(inicios[i] * FPS);
    const fin = i < 7 ? Math.round(inicios[i + 1] * FPS) : durationInFrames;
    const total = lista.reduce((a, [, p]) => a + p, 0);
    let acumulado = 0;
    lista.forEach(([Comp, peso]) => {
      const desde = ini + Math.round(((fin - ini) * acumulado) / total);
      acumulado += peso;
      const hasta = ini + Math.round(((fin - ini) * acumulado) / total);
      planos.push({Comp, desde, dur: Math.max(1, hasta - desde)});
    });
  });

  return (
    <AbsoluteFill style={{backgroundColor: C.noche2, overflow: 'hidden'}}>
      {planos.map(({Comp, desde, dur}, i) => (
        <Sequence key={i} from={desde} durationInFrames={dur}>
          <Encuadre dur={dur}>
            <Comp dur={dur} />
          </Encuadre>
        </Sequence>
      ))}

      <Subtitulos paginas={datos.paginas} />

      {/* Barra de avance */}
      <div style={{position: 'absolute', left: 0, top: 0, height: 12, width: `${(frame / durationInFrames) * 100}%`, background: C.amarillo}} />

      <Audio src={staticFile('voz.wav')} />
      {planos.slice(1).map(({desde}, i) => (
        <Efecto key={`c${i}`} tipo="corte" desde={desde} volumen={0.22} />
      ))}
      {planos.map(({desde}, i) => (
        <Efecto key={`p${i}`} tipo="pop" desde={desde + 5} volumen={0.18} />
      ))}
      <Efecto tipo="final" desde={planos[planos.length - 1].desde} volumen={0.35} />
    </AbsoluteFill>
  );
};

const Root: React.FC = () => (
  <Composition
    id="ReelVideo"
    component={ReelVideo}
    width={W}
    height={H}
    fps={FPS}
    durationInFrames={48 * FPS}
    defaultProps={{datos: VACIO}}
    calculateMetadata={calcularMetadata}
  />
);

registerRoot(Root);
