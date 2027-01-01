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

/* ──────────────── Anclas: cada cosa nace de una palabra del guion ──────────────── */

type Palabra = {text: string; start: number; end: number; highlight: boolean};
type Pagina = {words: Palabra[]; start: number; end: number};

/**
 * [nombre, palabra o frase del guion]. Van en el MISMO orden en que se dicen.
 * El tiempo del ancla es el inicio de la primera palabra de la frase.
 */
const GUION = [
  // 1. Gancho
  ['lo', 'Lo'], ['perdio', 'perdió'], ['todo', 'todo'],
  // 2. Caída
  ['intentos', 'Intentos'], ['fallidos', 'fallidos'], ['malas', 'malas'], ['decisiones', 'decisiones'],
  ['gastos', 'gastos'], ['nunca', 'nunca'], ['volvieron', 'volvieron'], ['dejaron', 'lo dejaron'], ['cero', 'cero'],
  // 3. Rendirse
  ['frustrado', 'Frustrado'], ['sin', 'sin'], ['saber', 'saber'], ['que', 'qué'], ['hacer', 'hacer'],
  ['penso', 'pensó'], ['rendirse', 'rendirse'],
  // 4. Teléfono
  ['hasta', 'Hasta'], ['noche', 'noche'], ['navegando', 'navegando'], ['telefono', 'teléfono'],
  ['encontro', 'encontró'], ['guia', 'guía'], ['diferente', 'diferente'],
  // 5. La guía
  ['no', 'No'], ['prometia', 'prometía'], ['magia', 'magia'], ['ensenaba', 'le enseñaba'], ['crear', 'crear'],
  ['inteligencia', 'inteligencia'], ['completamente', 'completamente'], ['gratis', 'gratis'], ['ilimitados', 'ilimitados'],
  // 6. Acción
  ['decidio', 'Decidió'], ['conseguirla', 'conseguirla'], ['aplico', 'aplicó'], ['paso1', 'paso'], ['paso2', 'a'],
  ['paso3', 'paso'], ['desde', 'desde'], ['cero2', 'cero'], ['empezo', 'y empezó'], ['sacar', 'sacar'],
  ['video1', 'video'], ['tras', 'tras'], ['video2', 'video'], ['sinGastar', 'sin gastar'], ['gastar', 'gastar'],
  // 7. Resultados
  ['enPocos', 'En pocos'], ['pocos', 'pocos'], ['dias', 'días'], ['ganando', 'ganando'], ['vistas', 'vistas'],
  ['recuperando', 'recuperando'], ['terreno', 'terreno'], ['levantando', 'levantando'], ['proyecto', 'proyecto'],
  // 8. Llamado a la acción
  ['si', 'Si'], ['tiempo', 'tiempo'], ['dinero', 'dinero'], ['comenta', 'comenta'], ['palabraGuia', 'guía'],
  ['oEntra', 'o entra'], ['enlace', 'enlace'], ['perfil', 'perfil'], ['empieza', 'empieza'], ['hoy', 'hoy'],
] as const;

type Ancla = (typeof GUION)[number][0];
type Marcas = Record<Ancla, {t: number; finAnterior: number}>;
type Datos = {duracion: number; paginas: Pagina[]; marcas: Marcas};
type Props = {datos: Datos | null};

const limpiar = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');

const leerDatos = (json: any): Datos => {
  const paginas: Pagina[] = Array.isArray(json?.pages) ? json.pages : [];
  const palabras = paginas.flatMap((p) => p.words ?? []);
  if (!palabras.length) throw new Error('captions.json no tiene pages[].words. Ejecuta generar_voz.py');

  const normales = palabras.map((w) => limpiar(w.text));
  const marcas = {} as Marcas;
  let cursor = 0;
  for (const [nombre, frase] of GUION) {
    const objetivo = frase.split(' ').map(limpiar);
    let i = cursor;
    while (i < normales.length && !objetivo.every((o, k) => normales[i + k] === o)) i++;
    // Mejor fallar que adivinar: adivinar es lo que adelantaba las escenas
    if (i >= normales.length) throw new Error(`No encuentro «${frase}» (${nombre}) en captions.json`);
    marcas[nombre] = {t: palabras[i].start, finAnterior: i ? palabras[i - 1].end : 0};
    cursor = i + 1;
  }

  const duracion = Math.max(Number(json.duration) || 0, palabras[palabras.length - 1].end);
  return {duracion, paginas, marcas};
};

const calcularMetadata: CalculateMetadataFunction<Props> = async () => {
  const res = await fetch(staticFile('captions.json'));
  if (!res.ok) throw new Error('No se pudo leer public/captions.json');
  const datos = leerDatos(await res.json());
  return {durationInFrames: Math.ceil((datos.duracion + 0.5) * FPS), props: {datos}};
};

const existe = (ruta: string) => getStaticFiles().some((f) => f.name === ruta);

/** Marcas del guion + fotograma en que empieza el plano actual */
const Reloj = React.createContext<{marcas: Marcas; desde: number} | null>(null);

/** Fotograma (dentro del plano) en el que se dice una palabra. Nunca antes. */
const useAt = () => {
  const {marcas, desde} = React.useContext(Reloj)!;
  return (a: Ancla) => Math.ceil(marcas[a].t * FPS - 0.001) - desde;
};

/** Devuelve el último valor cuyo momento ya llegó */
function segun<T>(f: number, inicial: T, ...cambios: [number, T][]): T {
  return cambios.reduce<T>((actual, [desde, valor]) => (f >= desde ? valor : actual), inicial);
}

/** "Ya estaba en pantalla": sin animación de entrada */
const YA = -60;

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

type Expr = 'cansado' | 'frustrado' | 'triste' | 'asombro' | 'confiado' | 'neutro' | 'duda' | 'decidido';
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
  const parpado = parpadeo ? 1 : {cansado: 0.48, frustrado: 0.28, triste: 0.34, asombro: 0, confiado: 0.14, neutro: 0.08, duda: 0.18, decidido: 0.2}[expr];
  const ceja = {cansado: -6, frustrado: 17, triste: -15, asombro: 0, confiado: 5, neutro: 0, duda: -4, decidido: 12}[expr];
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
      <path d={`M 22 ${cejaY} q 27 -14 54 0`} stroke={C.pelo} strokeWidth={13} strokeLinecap="round" fill="none" transform={`translate(0 ${expr === 'duda' ? -18 : 0}) rotate(${-ceja} 49 ${cejaY})`} />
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
      {expr === 'duda' && <path d="M -32 90 q 16 -14 32 0 t 32 -4" stroke="#6e2f2c" strokeWidth={10} fill="none" strokeLinecap="round" />}
      {expr === 'decidido' && <path d="M -36 82 Q 2 104 38 76" stroke="#6e2f2c" strokeWidth={11} fill="none" strokeLinecap="round" />}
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
        <path d={feliz ? 'M 52 70 Q 74 96 92 66' : expr === 'asombro' ? 'M 68 72 q 16 -6 16 10 q -2 16 -16 8 z' : 'M 54 82 Q 74 70 92 76'} stroke="#6e2f2c" strokeWidth={9} fill="none" strokeLinecap="round" />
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
          whiteSpace: 'nowrap',
          boxShadow: '0 18px 44px rgba(0,0,0,0.3)',
        }}
      >
        {texto}
      </div>
    </div>
  );
};

/* ──────────────────────────────── Planos ──────────────────────────────── */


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

/** Aparece justo en el fotograma indicado (antes ocupa su sitio, pero no se ve) */
const Aparece: React.FC<{delay: number; style?: React.CSSProperties; children: React.ReactNode}> = ({delay, style, children}) => {
  const f = useCurrentFrame();
  const p = usePop(delay);
  return (
    <div style={{...style, opacity: f >= delay ? Math.min(1, p * 1.6) : 0, transform: `translateY(${(1 - p) * 26}px)`}}>
      {children}
    </div>
  );
};

/** Barras del proyecto: caen (pérdida) o se levantan, empezando en `desde` */
const Nivel: React.FC<{sube: boolean; desde: number; hasta: number}> = ({sube, desde, hasta}) => {
  const f = useCurrentFrame();
  const llenas = [120, 138, 132, 165, 158, 190, 205, 225];
  const dur = Math.max(8, hasta - desde);
  return (
    <svg width={796} height={250}>
      {llenas.map((h, i) => {
        const a = desde + (i / 8) * dur * 0.5;
        const v = interpolate(f, [a, a + dur * 0.5], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
        const alto = sube ? interpolate(v, [0, 1], [16, h]) : interpolate(v, [0, 1], [h, 16]);
        const color = sube ? (v > 0.05 ? C.verde : C.gris) : v > 0.05 ? C.rojo : C.verde;
        return <rect key={i} x={i * 100 + 12} y={240 - alto} width={72} height={alto} rx={14} fill={color} />;
      })}
      <rect x={0} y={242} width={796} height={6} rx={3} fill="#d5dae8" />
    </svg>
  );
};

/** Batería del proyecto (sin cifras): `carga` va de 0 a 5 */
const Bateria: React.FC<{carga: number; w: number; h: number}> = ({carga, w, h}) => {
  const f = useCurrentFrame();
  const color = carga > 3 ? C.verde : carga > 1 ? '#ffb020' : C.rojo;
  const celda = (w - 30 - 16) / 5;
  return (
    <svg width={w} height={h} style={{flexShrink: 0}}>
      <rect x={4} y={4} width={w - 30} height={h - 8} rx={22} fill="#eef1f8" stroke={carga ? '#c7cfe2' : C.rojo} strokeWidth={8} />
      <rect x={w - 22} y={h * 0.3} width={20} height={h * 0.4} rx={7} fill={carga ? '#c7cfe2' : C.rojo} />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect
          key={i}
          x={16 + i * celda}
          y={17}
          width={celda - 9}
          height={h - 34}
          rx={10}
          fill={i < carga ? color : '#dfe4f0'}
          opacity={i < carga && carga === 1 ? 0.6 + 0.4 * Math.abs(Math.sin(f / 5)) : 1}
        />
      ))}
    </svg>
  );
};

/** Monedas que se van volando y no regresan (sin símbolos ni cifras) */
const Monedas: React.FC<{desde: number}> = ({desde}) => {
  const f = useCurrentFrame();
  return (
    <Lienzo>
      {Array.from({length: 9}).map((_, i) => {
        const t = interpolate(f - desde - i * 3, [0, 34], [0, 1], clamp);
        if (t <= 0 || t >= 1) return null;
        const x = 520 + t * (260 + random(`mx${i}`) * 300);
        const y = 450 - Math.sin(t * 2.2) * (180 + random(`my${i}`) * 220);
        return (
          <g key={i} transform={`translate(${x} ${y}) scale(${Math.abs(Math.cos(t * 9 + i)) * 0.6 + 0.4} 1)`} opacity={1 - t * t}>
            <circle r={34} fill={C.amarillo} />
            <circle r={22} fill="none" stroke="#e0a100" strokeWidth={7} />
          </g>
        );
      })}
    </Lienzo>
  );
};

const Resplandor: React.FC<{x: number; y: number; r: number; delay: number; color?: string}> = ({x, y, r, delay, color = C.cielo}) => {
  const p = usePop(delay);
  return (
    <Lienzo>
      <circle cx={x} cy={y} r={r * p} fill={color} opacity={0.18} />
      <circle cx={x} cy={y} r={r * 0.65 * p} fill={color} opacity={0.18} />
    </Lienzo>
  );
};

const Chispas: React.FC<{delay: number; y: number}> = ({delay, y}) => {
  const f = useCurrentFrame();
  if (f < delay) return null;
  return (
    <Lienzo>
      {Array.from({length: 14}).map((_, i) => {
        const a = (i / 14) * Math.PI * 2;
        const d = interpolate(f - delay, [0, 18], [120, 420 + random(`d${i}`) * 120], {...clamp, easing: Easing.out(Easing.cubic)});
        return (
          <path
            key={i}
            d="M0 -26 L7 -7 L26 0 L7 7 L0 26 L-7 7 L-26 0 L-7 -7 Z"
            transform={`translate(${540 + Math.cos(a) * d} ${y + Math.sin(a) * d * 0.6}) scale(${0.6 + random(`s${i}`)})`}
            fill={i % 2 ? C.amarillo : '#fff'}
            opacity={interpolate(f - delay, [8, 30], [1, 0], clamp)}
          />
        );
      })}
    </Lienzo>
  );
};

const Portada: React.FC<{w: number; h: number; conIA?: boolean}> = ({w, h, conIA = false}) => (
  <svg width={w} height={h} viewBox="0 0 190 240" style={{flexShrink: 0}}>
    <rect width={190} height={240} rx={22} fill={C.azul2} />
    <rect x={16} width={8} height={240} fill="#fff" opacity={0.35} />
    <circle cx={105} cy={95} r={48} fill={C.amarillo} />
    {conIA ? (
      <path d="M92 70 L132 95 L92 120 Z" fill={C.azul} />
    ) : (
      <path d="M105 64 L113 86 L137 87 L118 101 L125 124 L105 111 L85 124 L92 101 L73 87 L97 86 Z" fill={C.azul} />
    )}
    <rect x={50} y={170} width={110} height={14} rx={7} fill="#fff" />
    <rect x={65} y={196} width={80} height={14} rx={7} fill="#fff" opacity={0.6} />
  </svg>
);

const Sombra: React.FC<{opacidad: number}> = ({opacidad}) => (
  <rect x={-100} y={-100} width={W + 200} height={H + 200} fill="#06101c" opacity={opacidad} />
);

/* ──────────────────────────────── Planos ──────────────────────────────── */

type Plano = React.FC<{dur: number}>;

/* 1 · "Lo perdió todo." */
const Gancho: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const expr = segun<Expr>(f, 'neutro', [at('perdio'), 'asombro'], [at('todo'), 'triste']);
  const golpe = f >= at('todo') ? onda(f - at('todo'), 5, Math.max(0, 16 - (f - at('todo')) * 1.6)) : 0;
  return (
    <Camara dur={dur} dx={14}>
      <LateralEscritorio expr={expr} ventana="tarde" />
      <div style={{transform: `translateX(${golpe}px)`}}>
        <Tarjeta y={220} x={90} w={860} titulo="Mi proyecto" delay={YA}>
          <Nivel sube={false} desde={at('perdio')} hasta={at('todo') + 8} />
        </Tarjeta>
      </div>
    </Camara>
  );
};

/* 2a · "Intentos fallidos, malas decisiones y gastos que nunca volvieron..." */
const Fila: React.FC<{entra: number; marca: number; children: React.ReactNode}> = ({entra, marca, children}) => (
  <Aparece delay={entra} style={{display: 'flex', alignItems: 'center', gap: 24, fontSize: 40, fontWeight: 800, minHeight: 56}}>
    <Marca ok={false} delay={marca} />
    {children}
  </Aparece>
);

const Caida: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const carga = segun(f, 5, [at('fallidos'), 4], [at('decisiones'), 3], [at('gastos'), 2], [at('volvieron'), 1]);
  const expr = segun<Expr>(f, 'neutro', [at('fallidos'), 'triste'], [at('malas'), 'duda'], [at('gastos'), 'frustrado']);
  return (
    <Camara dur={dur} z={[1.06, 1.0]}>
      <Lienzo>
        <FondoNoche />
        <Frente x={540} y={975} s={0.9} expr={expr} pose={f >= at('malas') ? 'cabeza' : 'reposo'} />
        <Escritorio y={1420} />
      </Lienzo>
      <Tarjeta y={170} titulo="Lo que pasó" giro={-1} delay={at('intentos')}>
        <div style={{display: 'flex', flexDirection: 'column', gap: 22}}>
          <Fila entra={at('intentos')} marca={at('fallidos')}>Intentos fallidos</Fila>
          <Fila entra={at('malas')} marca={at('decisiones')}>Malas decisiones</Fila>
          <Fila entra={at('gastos')} marca={at('volvieron')}>
            <span>Gastos</span>
            <Aparece delay={at('nunca')}>sin retorno</Aparece>
          </Fila>
        </div>
      </Tarjeta>
      <Tarjeta y={600} x={230} w={620} delay={at('intentos')}>
        <div style={{display: 'flex', justifyContent: 'center', margin: -10}}>
          <Bateria carga={carga} w={500} h={92} />
        </div>
      </Tarjeta>
      <Monedas desde={at('gastos')} />
    </Camara>
  );
};

/* 2b · "...lo dejaron en cero." */
const EnCero: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const vacio = f >= at('cero');
  return (
    <Camara dur={dur} z={[1.0, 1.09]}>
      <Lienzo>
        <FondoNoche lampara={false} />
        <Sombra opacidad={vacio ? 0.4 : 0.2} />
        <Frente x={540} y={1000} s={1} expr={vacio ? 'cansado' : 'triste'} pose={vacio ? 'ojos' : 'reposo'} />
      </Lienzo>
      <Tarjeta y={230} x={140} w={800} titulo="Mi proyecto" delay={YA}>
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18}}>
          <Bateria carga={vacio ? 0 : 1} w={660} h={170} />
          <Aparece delay={at('cero')} style={{fontSize: 96, fontWeight: 900, color: C.rojo, lineHeight: 1.1}}>
            EN CERO
          </Aparece>
        </div>
      </Tarjeta>
    </Camara>
  );
};

/* 3a · "Frustrado y sin saber qué hacer..." */
const Duda: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const expr = segun<Expr>(f, 'frustrado', [at('sin'), 'duda'], [at('hacer'), 'triste']);
  const preguntas: [number, number, number, number][] = [
    [at('sin'), 150, 520, -14],
    [at('saber'), 930, 450, 12],
    [at('que'), 170, 960, 10],
    [at('hacer'), 910, 900, -10],
  ];
  return (
    <Camara dur={dur} z={[1.0, 1.1]} origen="50% 44%">
      <Lienzo>
        <FondoNoche lampara={false} />
        <Sombra opacidad={0.3} />
        <Frente x={540} y={850} s={1.35} expr={expr} pose={f >= at('hacer') ? 'cabeza' : 'reposo'} />
      </Lienzo>
      {preguntas.map(([delay, x, y, giro]) => (
        <Aparece key={x} delay={delay} style={{position: 'absolute', left: x - 50, top: y, width: 100, textAlign: 'center'}}>
          <div style={{fontFamily: FUENTE, fontWeight: 900, fontSize: 150, color: C.amarillo, transform: `rotate(${giro + onda(f, 40, 6)}deg)`}}>?</div>
        </Aparece>
      ))}
      <Pildora y={260} texto="Frustrado" fondo={C.rojo} tam={62} delay={at('frustrado')} />
    </Camara>
  );
};

/* 3b · "...pensó en rendirse." */
const Rendirse: Plano = ({dur}) => {
  const at = useAt();
  return (
    <Camara dur={dur} dx={-18}>
      <Lienzo>
        <FondoNoche lampara={false} />
        <Ventana x={140} y={330} w={800} h={800} modo="noche" />
        <Espalda x={420} y={1040} s={0.92} />
      </Lienzo>
      <Tarjeta y={220} x={420} w={540} delay={at('penso')} giro={2}>
        <Burbuja delay={at('penso')} />
        <Burbuja texto="¿Me rindo?" mia delay={at('rendirse')} />
      </Tarjeta>
    </Camara>
  );
};

/* 4a · "Hasta que una noche, navegando en su teléfono..." */
const Noche: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const conTelefono = f >= at('navegando');
  const zoom = interpolate(f, [at('telefono'), at('telefono') + 20], [1, 1.14], clamp);
  return (
    <Camara dur={dur} z={[1.02, 1.07]}>
      <AbsoluteFill style={{transform: `scale(${zoom})`, transformOrigin: '50% 62%'}}>
        <Lienzo>
          <FondoNoche />
        </Lienzo>
        <Resplandor x={540} y={1160} r={420} delay={at('navegando')} />
        <Lienzo>
          <Frente x={540} y={850} s={0.95} expr={conTelefono ? 'neutro' : 'cansado'} pose={conTelefono ? 'telefono' : 'reposo'} />
          <Escritorio y={1420} />
        </Lienzo>
      </AbsoluteFill>
      <Pildora y={240} texto="Una noche…" fondo={C.azul2} delay={at('noche')} />
    </Camara>
  );
};

/* 4b · "...encontró una guía diferente." (vista en primera persona) */
const Hallazgo: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const desliza = Math.min(f, at('guia')) * 11;
  return (
    <Camara dur={dur} z={[1.0, 1.07]}>
      <Lienzo>
        <FondoNoche />
        <Sombra opacidad={0.45} />
      </Lienzo>
      <Resplandor x={540} y={700} r={600} delay={at('diferente')} color={C.amarillo} />
      <Lienzo>
        <defs>
          <clipPath id="pantalla">
            <rect x={268} y={218} width={544} height={944} rx={48} />
          </clipPath>
        </defs>
        <rect x={240} y={190} width={600} height={1000} rx={72} fill="#0d1326" />
        <rect x={268} y={218} width={544} height={944} rx={48} fill="#dfe8ff" />
        <g clipPath="url(#pantalla)">
          {Array.from({length: 12}).map((_, i) => {
            const y = 260 + i * 250 - desliza;
            return (
              <g key={i}>
                <rect x={300} y={y} width={480} height={170} rx={26} fill="#fff" />
                <circle cx={360} cy={y + 85} r={38} fill="#b7c5ea" />
                <rect x={420} y={y + 52} width={300} height={24} rx={12} fill="#b7c5ea" />
                <rect x={420} y={y + 98} width={220} height={24} rx={12} fill="#d3dcf5" />
              </g>
            );
          })}
        </g>
        <rect x={440} y={236} width={200} height={32} rx={16} fill="#0d1326" />
        <path d="M 150 1920 C 150 1500 170 1160 262 1080 C 330 1060 350 1170 330 1300 L 380 1920 Z" fill={C.piel} />
        <path d="M 930 1920 C 930 1500 910 1060 818 980 C 750 960 730 1070 750 1200 L 700 1920 Z" fill={C.piel} />
      </Lienzo>
      <Tarjeta y={420} x={300} w={480} delay={at('guia')} giro={onda(f, 110, 1.5)}>
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24}}>
          <Portada w={260} h={328} />
          <div style={{fontSize: 56, fontWeight: 900}}>Una guía</div>
        </div>
      </Tarjeta>
      <Pildora y={1010} texto="Diferente" fondo={C.amarillo} color={C.tinta} tam={60} delay={at('diferente')} />
    </Camara>
  );
};

/* 5a · "No le prometía magia..." */
const SinMagia: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const expr = segun<Expr>(f, 'neutro', [at('prometia'), 'duda']);
  return (
    <Camara dur={dur} dx={14}>
      <Lienzo>
        <FondoDia />
        <Frente x={540} y={940} s={0.95} expr={expr} />
        <Escritorio y={1390} />
      </Lienzo>
      <Tarjeta y={230} x={300} w={480} delay={at('magia')} giro={-3}>
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, fontSize: 56, fontWeight: 900}}>
          <svg width={180} height={150}>
            <path d="M25 135 L125 35" stroke={C.tinta} strokeWidth={18} strokeLinecap="round" />
            <path d="M136 4 l9 22 l23 9 l-23 9 l-9 22 l-9 -22 l-23 -9 l23 -9 Z" fill={C.amarillo} />
          </svg>
          Magia
          <Marca ok={false} delay={at('magia') + 3} />
        </div>
      </Tarjeta>
    </Camara>
  );
};

/* 5b · "...le enseñaba a crear videos con inteligencia artificial" */
const CrearIA: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const expr = segun<Expr>(f, 'neutro', [at('crear'), 'confiado'], [at('inteligencia'), 'asombro']);
  return (
    <Camara dur={dur} z={[1.01, 1.07]}>
      <Lienzo>
        <FondoPanel />
        <Frente x={540} y={1000} s={0.88} expr={expr} />
      </Lienzo>
      <Tarjeta y={200} titulo="Crear videos" delay={at('crear')}>
        <svg width={796} height={270} style={{borderRadius: 22}}>
          <Timeline x={0} y={0} w={796} h={270} />
        </svg>
        <Aparece delay={at('inteligencia')} style={{marginTop: 22, textAlign: 'center', fontSize: 44, fontWeight: 900, color: C.azul2}}>
          con Inteligencia Artificial
        </Aparece>
      </Tarjeta>
    </Camara>
  );
};

/* 5c · "completamente gratis e ilimitados." */
const Gratis: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const expr = segun<Expr>(f, 'duda', [at('gratis'), 'asombro'], [at('ilimitados'), 'confiado']);
  const infinito = usePop(at('ilimitados'));
  return (
    <Camara dur={dur} z={[1.0, 1.08]}>
      <Lienzo>
        <FondoPanel />
        <Frente x={540} y={1030} s={0.84} expr={expr} pose={f >= at('ilimitados') ? 'celebrar' : 'reposo'} />
      </Lienzo>
      <Chispas delay={at('gratis')} y={330} />
      <Pildora y={240} texto="GRATIS" fondo="#128a4b" tam={130} delay={at('gratis')} />
      <Pildora y={500} texto="E ILIMITADOS" fondo={C.amarillo} color={C.tinta} tam={78} delay={at('ilimitados')} />
      <Lienzo>
        <g transform={`translate(540 705) scale(${infinito})`}>
          <path d="M0 0 C40 -60 120 -60 120 0 C120 60 40 60 0 0 C-40 -60 -120 -60 -120 0 C-120 60 -40 60 0 0 Z" stroke="#fff" strokeWidth={24} fill="none" />
        </g>
      </Lienzo>
    </Camara>
  );
};

/* 6a · "Decidió conseguirla..." */
const Decide: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const lista = f >= at('conseguirla') + 6;
  const pulsa = usePop(at('conseguirla'));
  return (
    <Camara dur={dur} z={[1.07, 1.01]}>
      <Lienzo>
        <FondoNoche />
        <Frente x={540} y={960} s={0.93} expr={f >= at('conseguirla') ? 'confiado' : 'decidido'} />
        <Escritorio y={1420} />
      </Lienzo>
      <Tarjeta y={210} x={150} w={780} delay={at('decidio')}>
        <div style={{display: 'flex', gap: 32, alignItems: 'center'}}>
          <Portada w={190} h={240} conIA />
          <div style={{fontSize: 52, fontWeight: 900, lineHeight: 1.15}}>Guía: videos con IA</div>
        </div>
        <div
          style={{
            marginTop: 28,
            padding: '24px 0',
            borderRadius: 60,
            textAlign: 'center',
            fontSize: 44,
            fontWeight: 900,
            color: '#fff',
            background: lista ? '#128a4b' : C.azul2,
            transform: `scale(${f >= at('conseguirla') ? 0.9 + pulsa * 0.1 : 1})`,
          }}
        >
          {lista ? '✓ Conseguida' : 'Conseguir'}
        </div>
      </Tarjeta>
    </Camara>
  );
};

/* 6b · "...aplicó el paso a paso desde cero" */
const PasoAPaso: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const avance = interpolate(f, [at('cero2'), at('empezo')], [0, 100], clamp);
  return (
    <Camara dur={dur} z={[1.0, 1.06]}>
      <Lienzo>
        <FondoPanel />
        <Espalda x={540} y={1200} s={0.72} />
      </Lienzo>
      <Tarjeta y={260} titulo="Paso a paso" delay={at('paso1')}>
        <div style={{display: 'flex', flexDirection: 'column', gap: 26}}>
          {(['paso1', 'paso2', 'paso3'] as const).map((a, i) => (
            <Aparece key={a} delay={at(a)} style={{display: 'flex', alignItems: 'center', gap: 24, fontSize: 40, fontWeight: 900}}>
              <Marca ok delay={at(a) + 4} />
              Paso {i + 1}
              <div style={{flex: 1, height: 22, borderRadius: 11, background: '#e4e8f2'}} />
            </Aparece>
          ))}
          <Aparece delay={at('desde')}>
            <div style={{fontSize: 38, fontWeight: 800, marginBottom: 14}}>Desde cero</div>
            <div style={{height: 34, borderRadius: 17, background: '#e4e8f2', overflow: 'hidden'}}>
              <div style={{height: '100%', width: `${avance}%`, background: C.verde, borderRadius: 17}} />
            </div>
          </Aparece>
        </div>
      </Tarjeta>
    </Camara>
  );
};

/* 6c · "y empezó a sacar video tras video" */
const VideoTrasVideo: Plano = ({dur}) => {
  const at = useAt();
  const entradas = [at('sacar'), at('video1'), at('tras'), at('video2'), at('video2') + 5, at('video2') + 10];
  return (
    <Camara dur={dur} z={[1.0, 1.06]}>
      <Lienzo>
        <FondoPanel />
        <Frente x={540} y={1150} s={0.68} expr="confiado" />
      </Lienzo>
      <div style={{position: 'absolute', left: 140, top: 220, width: 800, display: 'flex', flexWrap: 'wrap', gap: 34}}>
        {entradas.map((delay, i) => (
          <MiniReel key={i} i={i} delay={delay} />
        ))}
      </div>
      <Pildora y={850} texto="Video tras video" fondo={C.amarillo} color={C.tinta} delay={at('video2')} />
    </Camara>
  );
};

/* 6d · "sin gastar de más." */
const SinGastar: Plano = ({dur}) => {
  const at = useAt();
  return (
    <Camara dur={dur} dx={-14}>
      <LateralEscritorio expr="confiado" />
      <Tarjeta y={280} x={140} w={800} delay={at('sinGastar')}>
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 28, fontSize: 52, fontWeight: 900}}>
          <Marca ok delay={at('gastar')} />
          Sin gastar de más
        </div>
      </Tarjeta>
    </Camara>
  );
};

/* 7a · "En pocos días ya estaba ganando vistas," */
const Vistas: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const expr = segun<Expr>(f, 'neutro', [at('dias'), 'confiado'], [at('vistas'), 'asombro']);
  const dias = Math.floor(interpolate(f, [at('dias'), at('dias') + 20], [1, 7], clamp));
  return (
    <Camara dur={dur} z={[1.02, 1.08]}>
      <Lienzo>
        <FondoPanel />
        <Frente x={540} y={1130} s={0.75} expr={expr} />
      </Lienzo>
      <Tarjeta y={180} x={140} w={800} titulo="Pocos días" delay={at('pocos')}>
        <div style={{display: 'flex', justifyContent: 'space-between'}}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} style={{width: 88, height: 88, borderRadius: 20, background: f >= at('dias') && i < dias ? C.azul2 : '#e4e8f2'}} />
          ))}
        </div>
      </Tarjeta>
      <Tarjeta y={490} titulo="Vistas" delay={at('vistas')}>
        <Nivel sube desde={at('vistas')} hasta={at('recuperando')} />
      </Tarjeta>
    </Camara>
  );
};

/* 7b · "recuperando el terreno" */
const Recupera: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const carga = Math.floor(interpolate(f, [at('recuperando'), at('terreno') + 14], [0, 5], clamp));
  return (
    <Camara dur={dur} dx={14}>
      <LateralEscritorio expr="confiado" ventana="tarde" />
      <Tarjeta y={250} x={140} w={800} titulo="Recuperando terreno" delay={at('recuperando')}>
        <div style={{display: 'flex', justifyContent: 'center'}}>
          <Bateria carga={carga} w={640} h={150} />
        </div>
      </Tarjeta>
    </Camara>
  );
};

/* 7c · "y levantando su proyecto." */
const Levanta: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  return (
    <Camara dur={dur} z={[1.02, 1.1]}>
      <Lienzo>
        <FondoDia />
        <Frente x={540} y={980} s={0.92} expr="confiado" pose={f >= at('proyecto') ? 'celebrar' : 'reposo'} />
        <Escritorio y={1420} />
      </Lienzo>
      {f >= at('proyecto') && <Corazones />}
      <Tarjeta y={200} titulo={f >= at('proyecto') ? 'Su proyecto' : 'Levantando…'} delay={at('levantando')}>
        <Nivel sube desde={at('levantando')} hasta={at('proyecto') + 10} />
      </Tarjeta>
    </Camara>
  );
};

/* 8a · "Si tú tampoco quieres seguir perdiendo tiempo ni dinero," */
const TiempoDinero: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const expr = segun<Expr>(f, 'neutro', [at('tiempo'), 'duda'], [at('dinero'), 'decidido']);
  const icono: React.CSSProperties = {display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, fontSize: 48, fontWeight: 900};
  return (
    <Camara dur={dur} z={[1.0, 1.08]}>
      <Lienzo>
        <FondoNoche />
        <Frente x={540} y={940} s={0.95} expr={expr} pose="senalar" />
        <Escritorio y={1420} />
      </Lienzo>
      <Tarjeta y={230} x={90} w={420} delay={at('tiempo')} giro={-3}>
        <div style={icono}>
          <svg width={150} height={150}>
            <circle cx={75} cy={75} r={66} fill="#eef1f8" stroke={C.azul2} strokeWidth={12} />
            <path d="M75 75 V34" stroke={C.tinta} strokeWidth={11} strokeLinecap="round" transform={`rotate(${f * 9} 75 75)`} />
            <path d="M75 75 H104" stroke={C.tinta} strokeWidth={11} strokeLinecap="round" />
          </svg>
          Tiempo
        </div>
      </Tarjeta>
      <Tarjeta y={230} x={570} w={420} delay={at('dinero')} giro={3}>
        <div style={icono}>
          <svg width={150} height={150}>
            <circle cx={75} cy={75} r={68} fill={C.amarillo} />
            <circle cx={75} cy={75} r={46} fill="none" stroke="#e0a100" strokeWidth={12} />
          </svg>
          Dinero
        </div>
      </Tarjeta>
    </Camara>
  );
};

/* 8b · "comenta la palabra guía" */
const Comenta: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const escrito = 'GUÍA'.slice(0, Math.max(0, Math.floor((f - at('palabraGuia')) / 2) + 1));
  return (
    <Camara dur={dur} z={[1.0, 1.05]}>
      <Lienzo>
        <FondoDia />
        <Frente x={540} y={960} s={0.93} expr="confiado" pose="senalar" />
        <Escritorio y={1420} />
      </Lienzo>
      <Tarjeta y={210} titulo="Comentarios" delay={at('comenta')}>
        <div style={{border: `5px solid ${C.azul2}`, borderRadius: 60, padding: '22px 36px', fontSize: 52, fontWeight: 900, minHeight: 66}}>
          {escrito}
          <span style={{opacity: f % 20 < 10 ? 1 : 0, color: C.azul2}}>|</span>
        </div>
      </Tarjeta>
      <Pildora y={550} texto="Comenta GUÍA" fondo={C.amarillo} color={C.tinta} tam={76} delay={at('palabraGuia')} />
    </Camara>
  );
};

/* 8c · "o entra al enlace de mi perfil y empieza hoy mismo." */
const Enlace: Plano = ({dur}) => {
  const f = useCurrentFrame();
  const at = useAt();
  const pulso = f >= at('perfil') ? 1 + Math.abs(onda(f - at('perfil'), 36, 0.05)) : 1;
  return (
    <Camara dur={dur} z={[1.0, 1.04]}>
      <Lienzo>
        <FondoPanel />
        <Frente x={540} y={1180} s={0.64} expr="confiado" />
      </Lienzo>
      <Pildora y={200} texto="Comenta GUÍA" fondo={C.amarillo} color={C.tinta} tam={70} delay={YA} />
      <Tarjeta y={390} x={190} w={700} delay={at('oEntra')}>
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22}}>
          <svg width={130} height={130}>
            <circle cx={65} cy={65} r={64} fill="#e4e8f2" />
            <circle cx={65} cy={50} r={24} fill={C.azul2} />
            <path d="M22 110 Q 65 60 108 110 Q 65 142 22 110 Z" fill={C.azul2} />
          </svg>
          <Aparece delay={at('enlace')}>
            <div style={{transform: `scale(${pulso})`, background: C.azul2, color: '#fff', borderRadius: 60, padding: '22px 44px', fontSize: 40, fontWeight: 900}}>
              Enlace en mi perfil
            </div>
          </Aparece>
        </div>
      </Tarjeta>
      <Chispas delay={at('empieza')} y={830} />
      <Pildora y={790} texto="Empieza hoy mismo" fondo="#128a4b" tam={60} delay={at('empieza')} />
    </Camara>
  );
};

/** [palabra con la que entra el plano, componente] en orden del guion */
const PLANOS: [Ancla, Plano][] = [
  ['lo', Gancho],
  ['intentos', Caida],
  ['dejaron', EnCero],
  ['frustrado', Duda],
  ['penso', Rendirse],
  ['hasta', Noche],
  ['encontro', Hallazgo],
  ['no', SinMagia],
  ['ensenaba', CrearIA],
  ['completamente', Gratis],
  ['decidio', Decide],
  ['aplico', PasoAPaso],
  ['empezo', VideoTrasVideo],
  ['sinGastar', SinGastar],
  ['enPocos', Vistas],
  ['recuperando', Recupera],
  ['levantando', Levanta],
  ['si', TiempoDinero],
  ['comenta', Comenta],
  ['oEntra', Enlace],
];

/* ─────────────────────────────── Subtítulos ─────────────────────────────── */

const colorClave = (w: Palabra): string | null => {
  const t = limpiar(w.text);
  if (/^(perdi|perdid|cero|fall|frustr|rendi|mal|error|deuda|caida|magia|gast|nada)/.test(t)) return C.rojo;
  if (/^(gratis|ilimitad|guia|vistas|levant|recuper|video)/.test(t)) return C.verde;
  if (/^(ia|paso|hoy|comenta|perfil|enlace|empie)/.test(t) || w.highlight) return C.amarillo;
  return null;
};

// 0 = cada palabra aparece al decirse. Pon 0.55 para ver atenuadas las que vienen.
const PROXIMAS = 0;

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
              opacity: dicha ? 1 : PROXIMAS,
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

/** Palabras en las que algo aparece o se marca (para el "pop") */
const POPS: Ancla[] = [
  'fallidos', 'decisiones', 'volvieron', 'cero', 'rendirse', 'guia', 'magia', 'gratis', 'ilimitados',
  'conseguirla', 'paso1', 'paso2', 'paso3', 'video1', 'tras', 'video2', 'vistas', 'proyecto',
  'tiempo', 'dinero', 'palabraGuia', 'enlace',
];

const ReelVideo: React.FC<Props> = ({datos}) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  if (!datos) return null;
  const {marcas, paginas} = datos;

  // El corte entra como mucho 0,1 s antes de su palabra y nunca pisa la anterior
  const cortes = PLANOS.map(([a], i) =>
    i === 0 ? 0 : Math.round(Math.max(marcas[a].t - 0.1, Math.min(marcas[a].finAnterior, marcas[a].t)) * FPS),
  );

  return (
    <AbsoluteFill style={{backgroundColor: C.noche2, overflow: 'hidden'}}>
      {PLANOS.map(([a, Comp], i) => {
        const desde = cortes[i];
        const dur = Math.max(1, (cortes[i + 1] ?? durationInFrames) - desde);
        return (
          <Sequence key={a} from={desde} durationInFrames={dur}>
            <Reloj.Provider value={{marcas, desde}}>
              <Comp dur={dur} />
            </Reloj.Provider>
          </Sequence>
        );
      })}

      <Subtitulos paginas={paginas} />

      {/* Barra de avance */}
      <div style={{position: 'absolute', left: 0, top: 0, height: 12, width: `${(frame / durationInFrames) * 100}%`, background: C.amarillo}} />

      <Audio src={staticFile('voz.wav')} />
      {cortes.slice(1).map((desde) => (
        <Efecto key={`c${desde}`} tipo="corte" desde={desde} volumen={0.22} />
      ))}
      {POPS.map((a) => (
        <Efecto key={a} tipo="pop" desde={Math.ceil(marcas[a].t * FPS)} volumen={0.18} />
      ))}
      <Efecto tipo="final" desde={Math.ceil(marcas.empieza.t * FPS)} volumen={0.35} />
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
    defaultProps={{datos: null}}
    calculateMetadata={calcularMetadata}
  />
);

registerRoot(Root);
