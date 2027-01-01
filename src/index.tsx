import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Composition,
  Sequence,
  getStaticFiles,
  interpolate,
  registerRoot,
  spring,
  staticFile,
  useCurrentFrame,
} from 'remotion';

const FPS = 30;
const INK = '#141018';
const PAPER = '#FFF8EA';
const YELLOW = '#FFD93D';
const RED = '#FF5A5F';
const GREEN = '#35C46A';
const BLUE = '#4D8DFF';
const FONT = "'Arial Black', 'Liberation Sans', 'DejaVu Sans', Arial, sans-serif";

type Word = {text: string; start: number; end: number; highlight?: boolean};
type Data = {duration: number; pages?: any[]};
type Props = {data: Data | null};
type Hit = (frase: string, fraccion: number) => number;
type EscenaProps = {t: number; dur: number; hit: Hit};

// ---------- Utilidades ----------
const existe = (ruta: string) => getStaticFiles().some((f) => f.name === ruta);

const norm = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

const leerPaginas = (data: Data): Word[][] =>
  (data.pages ?? [])
    .map((p: any): Word[] => (Array.isArray(p) ? p : p.words ?? []))
    .filter((p) => p.length > 0);

const buscar = (words: Word[], frase: string, desde = 0, hasta = Infinity): number | null => {
  const f = frase.split(' ');
  for (let i = 0; i <= words.length - f.length; i++) {
    if (words[i].start < desde || words[i].start >= hasta) continue;
    if (f.every((x, j) => norm(words[i + j].text).startsWith(x))) return words[i].start;
  }
  return null;
};

const pop = (t: number, at: number) =>
  t < at ? 0 : spring({frame: (t - at) * FPS, fps: FPS, config: {damping: 11, stiffness: 160, mass: 0.7}});

const mix = (t: number, a: number, b: number, from: number, to: number) =>
  interpolate(t, [a, Math.max(b, a + 0.01)], [from, to], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

// ---------- Piezas 2D ----------
const Pop: React.FC<{
  t: number; at: number; x: number; y: number; r?: number; out?: number; children: React.ReactNode;
}> = ({t, at, x, y, r = 0, out, children}) => {
  const s = pop(t, at) * (out === undefined ? 1 : mix(t, out, out + 0.2, 1, 0));
  if (s <= 0.01) return null;
  return <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>{children}</g>;
};

const Texto: React.FC<{x?: number; y?: number; size: number; color?: string; children: React.ReactNode}> = ({
  x = 0, y = 0, size, color = INK, children,
}) => (
  <text x={x} y={y + size * 0.35} textAnchor="middle" fontSize={size} fill={color} fontFamily={FONT} fontWeight={900}>
    {children}
  </text>
);

const Tarjeta: React.FC<{w: number; h: number; fill?: string; texto?: string; size?: number; color?: string}> = ({
  w, h, fill = PAPER, texto, size = 48, color = INK,
}) => (
  <g>
    <rect x={-w / 2 + 8} y={-h / 2 + 14} width={w} height={h} rx={30} fill={INK} />
    <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={30} fill={fill} stroke={INK} strokeWidth={12} />
    {texto ? <Texto size={size} color={color}>{texto}</Texto> : null}
  </g>
);

const Trazo: React.FC<{d: string; color: string; w: number}> = ({d, color, w}) => (
  <g fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} stroke={INK} strokeWidth={w + 22} />
    <path d={d} stroke={color} strokeWidth={w} />
  </g>
);

const Equis: React.FC<{s?: number}> = ({s = 40}) => (
  <Trazo d={`M ${-s} ${-s} L ${s} ${s} M ${s} ${-s} L ${-s} ${s}`} color={RED} w={20} />
);

// ---------- Personaje ----------
type Mood = 'triste' | 'agobiado' | 'curioso' | 'asombrado' | 'feliz' | 'euforico' | 'seguro';
type Pose = 'abajo' | 'cabeza' | 'telefono' | 'arriba' | 'senala' | 'teclea';
type Brazo = number[]; // codoX, codoY, manoX, manoY

const POSES: Record<Pose, [Brazo, Brazo]> = {
  abajo: [[-125, -245, -120, -160], [125, -245, 120, -160]],
  cabeza: [[-215, -350, -118, -490], [215, -350, 118, -490]],
  telefono: [[-150, -215, -62, -255], [150, -215, 62, -255]],
  arriba: [[-190, -380, -225, -540], [190, -380, 225, -540]],
  senala: [[-135, -240, -95, -175], [185, -285, 265, -385]],
  teclea: [[-165, -225, -110, -185], [165, -225, 110, -185]],
};

const CEJAS: Record<Mood, number[]> = {
  // [izqFuera, izqDentro, derDentro, derFuera]
  triste: [-498, -522, -522, -498],
  agobiado: [-526, -498, -498, -526],
  curioso: [-508, -508, -532, -536],
  asombrado: [-534, -540, -540, -534],
  feliz: [-512, -518, -518, -512],
  euforico: [-524, -532, -532, -524],
  seguro: [-514, -504, -504, -514],
};

const Boca: React.FC<{mood: Mood}> = ({mood}) => {
  const linea = {fill: 'none', stroke: INK, strokeWidth: 11, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const};
  if (mood === 'triste') return <path d="M -34 -388 Q 0 -420 34 -388" {...linea} />;
  if (mood === 'agobiado') return <path d="M -40 -394 L -20 -410 L 0 -394 L 20 -410 L 40 -394" {...linea} />;
  if (mood === 'curioso') return <path d="M -20 -398 Q 6 -390 30 -408" {...linea} />;
  if (mood === 'asombrado') return <ellipse cx={0} cy={-392} rx={23} ry={29} fill="#5A1B28" stroke={INK} strokeWidth={10} />;
  if (mood === 'seguro') return <path d="M -34 -404 Q 8 -372 40 -414" {...linea} />;
  const grande = mood === 'euforico';
  return (
    <path
      d={grande ? 'M -52 -416 Q 0 -332 52 -416 Z' : 'M -40 -410 Q 0 -362 40 -410 Z'}
      fill="#8A2335" stroke={INK} strokeWidth={10} strokeLinejoin="round"
    />
  );
};

const Personaje: React.FC<{
  t: number; mood: Mood; pose: Pose; desde?: Pose; k?: number; x?: number; y?: number; s?: number;
  camisa?: string; children?: React.ReactNode;
}> = ({t, mood, pose, desde, k = 1, x = 540, y = 1240, s = 1, camisa = BLUE, children}) => {
  const a = POSES[desde ?? pose];
  const b = POSES[pose];
  const brazo = (i: 0 | 1) => a[i].map((v, j) => v + (b[i][j] - v) * k);
  const salto = mood === 'euforico' ? -Math.abs(Math.sin(t * 5.5)) * 55 : Math.sin(t * 3.2) * 6;
  const temblor = mood === 'agobiado' ? Math.sin(t * 26) * 5 : 0;
  const parpadeo = t % 2.6 > 2.46;
  const cejas = CEJAS[mood];
  const ojosRy = parpadeo ? 4 : mood === 'asombrado' ? 36 : 27;

  return (
    <g transform={`translate(${x + temblor} ${y}) scale(${s})`}>
      <ellipse cx={0} cy={8} rx={160} ry={24} fill="rgba(0,0,0,0.28)" />
      <g transform={`translate(0 ${salto})`}>
        <Trazo d="M -42 -185 L -55 -25" color="#3A3F5C" w={36} />
        <Trazo d="M 42 -185 L 55 -25" color="#3A3F5C" w={36} />
        <ellipse cx={-70} cy={-14} rx={52} ry={26} fill={PAPER} stroke={INK} strokeWidth={11} />
        <ellipse cx={70} cy={-14} rx={52} ry={26} fill={PAPER} stroke={INK} strokeWidth={11} />
        <path d="M -90 -325 Q 0 -375 90 -325 L 98 -170 Q 0 -145 -98 -170 Z" fill={camisa} stroke={INK} strokeWidth={13} strokeLinejoin="round" />

        <g transform={`rotate(${mood === 'triste' ? 6 : Math.sin(t * 2.1) * 2.5} 0 -350)`}>
          <circle cx={0} cy={-455} r={115} fill="#F2B98A" stroke={INK} strokeWidth={13} />
          <path d="M -118 -462 C -135 -610 90 -630 122 -482 C 70 -535 10 -505 -40 -548 C -50 -505 -85 -480 -118 -462 Z" fill="#3B2417" stroke={INK} strokeWidth={12} strokeLinejoin="round" />
          {mood === 'euforico' ? (
            <path d="M -66 -458 Q -42 -488 -18 -458 M 18 -458 Q 42 -488 66 -458" fill="none" stroke={INK} strokeWidth={11} strokeLinecap="round" />
          ) : (
            [-42, 42].map((ex) => (
              <g key={ex}>
                <ellipse cx={ex} cy={-458} rx={23} ry={ojosRy} fill="#fff" stroke={INK} strokeWidth={8} />
                {parpadeo ? null : (
                  <circle cx={ex + Math.sin(t * 1.7) * 5} cy={mood === 'triste' ? -448 : pose === 'telefono' ? -446 : -456} r={11} fill={INK} />
                )}
              </g>
            ))
          )}
          <path d={`M -70 ${cejas[0]} L -20 ${cejas[1]} M 20 ${cejas[2]} L 70 ${cejas[3]}`} stroke={INK} strokeWidth={13} strokeLinecap="round" />
          <Boca mood={mood} />
          {mood === 'agobiado' || mood === 'triste' ? (
            <path
              transform={`translate(${mood === 'triste' ? -58 : 92} ${-440 + ((t * 70) % 55)})`}
              d="M 0 -20 C 20 8 18 24 0 24 C -18 24 -20 8 0 -20 Z" fill="#8FD8FF" stroke={INK} strokeWidth={6}
            />
          ) : null}
        </g>

        {([0, 1] as const).map((i) => {
          const [cx, cy, mx, my] = brazo(i);
          return (
            <g key={i}>
              <Trazo d={`M ${i === 0 ? -74 : 74} -312 Q ${cx} ${cy} ${mx} ${my}`} color={camisa} w={30} />
              <circle cx={mx} cy={my} r={28} fill="#F2B98A" stroke={INK} strokeWidth={11} />
            </g>
          );
        })}
        {children}
      </g>
    </g>
  );
};

// ---------- Escenas ----------
const Escena1: React.FC<EscenaProps> = ({t, dur, hit}) => {
  const caida = hit('todo', 0.35);
  const nivel = mix(t, 0.2, dur - 0.3, 1, 0.05);
  return (
    <g>
      {[120, 260, 820, 950, 180, 890].map((x, i) => (
        <g key={i} transform={`translate(${x} ${430 + ((t * 300 + i * 190) % 760)}) rotate(${t * 90 + i * 40})`}>
          <rect x={-28} y={-28} width={56} height={56} rx={10} fill={PAPER} stroke={INK} strokeWidth={10} />
        </g>
      ))}
      <Pop t={t} at={0.05} x={540} y={540}>
        <Tarjeta w={700} h={200} />
        <Texto y={-45} size={48}>Mi proyecto</Texto>
        <rect x={-300} y={10} width={600} height={54} rx={27} fill="#DDD5C6" stroke={INK} strokeWidth={10} />
        <rect x={-292} y={18} width={584 * nivel} height={38} rx={19} fill={nivel > 0.5 ? GREEN : RED} />
      </Pop>
      <Personaje t={t} mood={t < caida ? 'asombrado' : 'triste'} pose="abajo" desde="cabeza" k={pop(t, caida)} camisa="#7C86A8" />
    </g>
  );
};

const Escena2: React.FC<EscenaProps> = ({t, dur, hit}) => {
  const a = hit('intentos', 0);
  const b = hit('malas', 0.28);
  const c = hit('gastos', 0.5);
  const d = hit('cero', 0.82);
  return (
    <g>
      {[[360, 480, a, 'Intento fallido', -4], [640, 605, b, 'Mala decisión', 4]].map(([x, y, at, texto, r], i) => (
        <Pop key={i} t={t} at={at as number} x={x as number} y={y as number} r={r as number} out={d - 0.2}>
          <Tarjeta w={580} h={108} texto={texto as string} size={52} />
          <Pop t={t} at={(at as number) + 0.35} x={270} y={-40}><Equis s={30} /></Pop>
        </Pop>
      ))}
      <Personaje t={t} mood={t < c ? 'triste' : 'agobiado'} pose={t < c ? 'abajo' : 'cabeza'} desde="abajo" k={t < c ? 1 : pop(t, c)} s={0.92} camisa="#7C86A8" />
      {t >= c
        ? [0, 1, 2, 3, 4].map((i) => {
            const p = Math.max(0, t - c - i * 0.18);
            const lado = i % 2 ? 1 : -1;
            return (
              <g key={i} opacity={p > 0 ? mix(p, 1.2, 1.6, 1, 0) : 0} transform={`translate(${540 + lado * (60 + p * 330)} ${990 - p * 300 + Math.sin(p * 9) * 30}) rotate(${lado * p * 120})`}>
                <rect x={-50} y={-68} width={100} height={136} rx={10} fill={PAPER} stroke={INK} strokeWidth={10} />
                <path d="M -26 -35 H 26 M -26 -5 H 26 M -26 25 H 8" stroke={INK} strokeWidth={9} strokeLinecap="round" />
              </g>
            );
          })
        : null}
      <Pop t={t} at={d} x={540 + Math.sin(t * 30) * 6} y={530}>
        <Tarjeta w={600} h={210} />
        <rect x={-200} y={-68} width={370} height={80} rx={14} fill="#fff" stroke={INK} strokeWidth={12} />
        <rect x={170} y={-46} width={34} height={36} fill={INK} />
        <rect x={-185} y={-53} width={28} height={50} fill={RED} opacity={Math.sin(t * 10) > 0 ? 1 : 0.2} />
        <Texto y={55} size={48} color={RED}>En cero</Texto>
      </Pop>
    </g>
  );
};

const Escena3: React.FC<EscenaProps> = ({t, dur, hit}) => {
  const dudas = hit('sin saber', 0.3);
  const rendirse = hit('rendirse', 0.75);
  const rayo = Math.sin(t * 7) > 0.75;
  return (
    <g>
      <g transform={`translate(${540 + Math.sin(t * 1.8) * 35} 520)`}>
        {[-150, -75, 0, 75, 150].map((x, i) => (
          <path key={i} d={`M ${x} ${60 + ((t * 260 + i * 47) % 90)} l -14 40`} stroke="#8FD8FF" strokeWidth={12} strokeLinecap="round" />
        ))}
        {rayo ? <path d="M 20 40 L -45 150 L 5 145 L -25 235 L 75 100 L 20 108 L 55 40 Z" fill={YELLOW} stroke={INK} strokeWidth={11} strokeLinejoin="round" /> : null}
        <path d="M -210 60 C -290 50 -270 -60 -170 -50 C -160 -140 -10 -160 30 -75 C 100 -140 220 -80 180 -20 C 280 -20 270 65 190 65 Z" fill="#8A86A3" stroke={INK} strokeWidth={14} strokeLinejoin="round" />
      </g>
      {[[220, 760], [850, 720], [190, 1000]].map(([x, y], i) => (
        <Pop key={i} t={t} at={dudas + i * 0.25} x={x} y={y + Math.sin(t * 4 + i) * 18} r={Math.sin(t * 3 + i) * 12}>
          <circle r={62} fill={PAPER} stroke={INK} strokeWidth={12} />
          <Texto size={72}>?</Texto>
        </Pop>
      ))}
      <Personaje t={t} mood={t < rendirse ? 'agobiado' : 'triste'} pose={t < rendirse ? 'cabeza' : 'abajo'} desde="cabeza" k={t < rendirse ? 1 : pop(t, rendirse)} camisa="#7C86A8" />
      <Pop t={t} at={rendirse} x={830} y={1230}>
        <Trazo d="M 0 0 L 0 -330" color="#B9824E" w={16} />
        <path d={`M 4 -330 Q 70 ${-355 + Math.sin(t * 8) * 16} 135 -320 L 135 -230 Q 70 ${-260 + Math.sin(t * 8) * 16} 4 -235 Z`} fill="#fff" stroke={INK} strokeWidth={11} strokeLinejoin="round" />
      </Pop>
    </g>
  );
};

const Escena4: React.FC<EscenaProps> = ({t, dur, hit}) => {
  const tel = hit('telefono', 0.4);
  const guia = hit('guia', 0.72);
  return (
    <g>
      {Array.from({length: 22}).map((_, i) => (
        <circle key={i} cx={(i * 263 + 70) % 1040} cy={420 + ((i * 179) % 640)} r={4 + Math.abs(Math.sin(t * 3 + i)) * 5} fill={PAPER} />
      ))}
      <path d="M 190 450 A 90 90 0 1 0 270 580 A 72 72 0 0 1 190 450 Z" fill={YELLOW} stroke={INK} strokeWidth={12} strokeLinejoin="round" />
      <circle cx={540} cy={970} r={200 + Math.sin(t * 4) * 14 + pop(t, guia) * 70} fill="#7FD8FF" opacity={0.25} />
      <Pop t={t} at={guia} x={540} y={515}>
        <g transform={`rotate(${t * 25})`}>
          {Array.from({length: 10}).map((_, i) => (
            <path key={i} transform={`rotate(${i * 36})`} d="M -22 -170 L 22 -170 L 0 -240 Z" fill={YELLOW} stroke={INK} strokeWidth={8} />
          ))}
        </g>
        <Tarjeta w={270} h={290} fill={RED} />
        <rect x={-112} y={-145} width={24} height={290} fill={INK} />
        <Texto x={12} y={-15} size={68} color={PAPER}>GUÍA</Texto>
        <Texto x={12} y={70} size={40} color={YELLOW}>Video IA</Texto>
      </Pop>
      <Personaje t={t} mood={t < tel ? 'triste' : t < guia ? 'curioso' : 'asombrado'} pose="telefono" desde="abajo" k={pop(t, 0.2)} s={0.9}>
        <rect x={-52} y={-335} width={104} height={165} rx={20} fill={INK} stroke={INK} strokeWidth={10} />
        <rect x={-40} y={-322} width={80} height={138} rx={9} fill="#BDF0FF" />
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={-30} y={-312 + ((i * 34 + t * 60) % 112)} width={60} height={14} rx={7} fill={BLUE} />
        ))}
      </Personaje>
    </g>
  );
};

const Escena5: React.FC<EscenaProps> = ({t, dur, hit}) => {
  const magia = hit('magia', 0.2);
  const ensena = hit('ensenaba', 0.38);
  const videos = hit('videos', 0.52);
  const gratis = hit('gratis', 0.72);
  const ilim = hit('ilimitados', 0.86);
  return (
    <g>
      <Pop t={t} at={0.1} x={540} y={560} out={ensena}>
        <g transform={`rotate(${Math.sin(t * 5) * 14})`}>
          <Trazo d="M -130 100 L 70 -50" color="#3B2D55" w={28} />
          <path d="M 110 -150 L 132 -98 L 188 -94 L 145 -57 L 160 -3 L 110 -33 L 62 -3 L 76 -57 L 33 -94 L 89 -98 Z" fill={YELLOW} stroke={INK} strokeWidth={12} strokeLinejoin="round" />
        </g>
        <Pop t={t} at={magia} x={0} y={0}><Equis s={130} /></Pop>
      </Pop>
      <Pop t={t} at={videos} x={540} y={470}><Tarjeta w={640} h={105} texto="Videos con IA" size={52} /></Pop>
      <Pop t={t} at={gratis} x={540} y={595} r={-3}><Tarjeta w={420} h={105} fill={GREEN} texto="GRATIS" size={62} /></Pop>
      <Pop t={t} at={ilim} x={540} y={715} r={3}><Tarjeta w={580} h={105} fill={YELLOW} texto="ILIMITADOS" size={58} /></Pop>
      <Personaje t={t} mood={t < ensena ? 'curioso' : t < gratis ? 'feliz' : 'asombrado'} pose={t < gratis ? 'senala' : 'arriba'} desde={t < gratis ? 'abajo' : 'senala'} k={pop(t, t < gratis ? ensena : gratis)} s={0.82} />
      <Pop t={t} at={ilim + 0.2} x={860} y={980} r={Math.sin(t * 4) * 10}>
        <Trazo d="M 0 0 C 30 -55 105 -55 105 0 C 105 55 30 55 0 0 C -30 -55 -105 -55 -105 0 C -105 55 -30 55 0 0" color={PAPER} w={22} />
      </Pop>
    </g>
  );
};

const Escena6: React.FC<EscenaProps> = ({t, dur, hit}) => {
  const pasos = [hit('decidio', 0), hit('aplico', 0.2), hit('paso', 0.32), hit('desde cero', 0.45)];
  const salida = hit('video', 0.65);
  const n = Math.max(1, Math.min(12, Math.floor((t - salida) * 5) + 1));
  return (
    <g>
      {['1 Idea', '2 Guion', '3 Video', '4 Publicar'].map((texto, i) => (
        <Pop key={texto} t={t} at={0.1 + i * 0.12} x={i % 2 ? 735 : 325} y={i < 2 ? 490 : 625} out={salida - 0.15}>
          <Tarjeta w={385} h={105} fill={t > pasos[i] + 0.35 ? '#C9F7D5' : PAPER} texto={texto} size={46} />
          <Pop t={t} at={pasos[i] + 0.35} x={178} y={-48}>
            <circle r={36} fill={GREEN} stroke={INK} strokeWidth={10} />
            <path d="M -17 0 L -4 14 L 19 -13" fill="none" stroke="#fff" strokeWidth={11} strokeLinecap="round" />
          </Pop>
        </Pop>
      ))}
      <Pop t={t} at={salida} x={540} y={540}><Tarjeta w={500} h={125} fill={YELLOW} texto={`Video ${n}`} size={66} /></Pop>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const at = salida + i * 0.28;
        const p = pop(t, at);
        const x = i % 2 ? 900 : 180;
        const y = 760 + Math.floor(i / 2) * 175;
        return (
          <Pop key={i} t={t} at={at} x={540 + (x - 540) * p} y={950 + (y - 950) * p + Math.sin(t * 4 + i) * 10} r={(i % 2 ? 1 : -1) * 8}>
            <rect x={-60} y={-80} width={120} height={160} rx={18} fill={[RED, BLUE, GREEN][i % 3]} stroke={INK} strokeWidth={11} />
            <path d="M -20 -30 L 32 0 L -20 30 Z" fill={PAPER} stroke={INK} strokeWidth={8} strokeLinejoin="round" />
          </Pop>
        );
      })}
      <Personaje t={t} mood={t < salida ? 'seguro' : 'feliz'} pose="teclea" desde="abajo" k={pop(t, 0.1)}>
        <g transform={`translate(0 ${Math.sin(t * 18) * 2})`}>
          <rect x={-105} y={-255} width={210} height={130} rx={16} fill="#C9CEDD" stroke={INK} strokeWidth={12} />
          <circle cx={0} cy={-190} r={18} fill={YELLOW} stroke={INK} strokeWidth={7} />
          <rect x={-130} y={-130} width={260} height={26} rx={13} fill="#9AA1B8" stroke={INK} strokeWidth={10} />
        </g>
      </Personaje>
    </g>
  );
};

const Escena7: React.FC<EscenaProps> = ({t, dur, hit}) => {
  const vistas = hit('vistas', 0.3);
  const terreno = hit('terreno', 0.52);
  const proyecto = hit('proyecto', 0.8);
  return (
    <g>
      {[60, 100, 130, 180, 240].map((h, i) => {
        const alto = h * pop(t, 0.15 + i * 0.28);
        return <rect key={i} x={235 + i * 128} y={690 - alto} width={98} height={alto} rx={14} fill={i === 4 ? YELLOW : PAPER} stroke={INK} strokeWidth={12} />;
      })}
      <path d="M 220 600 L 380 555 L 500 575 L 640 485 L 850 405" fill="none" stroke={INK} strokeWidth={34} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - mix(t, 0.4, vistas + 0.8, 0, 1)} />
      <path d="M 220 600 L 380 555 L 500 575 L 640 485 L 850 405" fill="none" stroke={RED} strokeWidth={16} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - mix(t, 0.4, vistas + 0.8, 0, 1)} />
      <Pop t={t} at={vistas} x={290} y={465} r={-6}><Tarjeta w={300} h={100} texto="¡Vistas!" size={48} /></Pop>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const p = (Math.max(0, t - vistas) * 0.6 + i / 6) % 1;
        if (t < vistas) return null;
        return (
          <g key={i} opacity={1 - p} transform={`translate(${(i % 2 ? 870 : 190) + Math.sin(p * 8 + i) * 35} ${1200 - p * 500}) scale(${0.8 + p * 0.5})`}>
            <path d="M 0 34 C -75 -15 -38 -68 0 -30 C 38 -68 75 -15 0 34 Z" fill={RED} stroke={INK} strokeWidth={10} />
          </g>
        );
      })}
      {[0, 1, 2].map((i) => (
        <Pop key={i} t={t} at={terreno + i * 0.25} x={875} y={1190 - i * 95}>
          <Tarjeta w={130} h={88} fill={[BLUE, YELLOW, PAPER][i]} />
        </Pop>
      ))}
      <Personaje t={t} mood="euforico" pose="arriba" desde="teclea" k={pop(t, 0.05)} s={0.88} camisa="#7B4DFF" />
      <Pop t={t} at={proyecto} x={170} y={1080 - Math.max(0, t - proyecto) * 190} r={12}>
        <path d={`M -30 75 L 0 ${150 + Math.sin(t * 30) * 25} L 30 75 Z`} fill={YELLOW} stroke={INK} strokeWidth={10} />
        <path d="M 0 -115 C 65 -55 55 35 42 80 L -42 80 C -55 35 -65 -55 0 -115 Z" fill={PAPER} stroke={INK} strokeWidth={13} />
        <circle cy={-25} r={24} fill={BLUE} stroke={INK} strokeWidth={10} />
      </Pop>
    </g>
  );
};

const Escena8: React.FC<EscenaProps> = ({t, dur, hit}) => {
  const comenta = hit('comenta', 0.38);
  const enlace = hit('enlace', 0.65);
  const empieza = hit('empieza', 0.85);
  const letras = 'GUÍA'.slice(0, Math.max(0, Math.floor((t - comenta) * 5)));
  const latido = 1 + (t > enlace ? Math.abs(Math.sin(t * 4.5)) * 0.06 : 0);
  return (
    <g>
      <Pop t={t} at={0.2} x={540} y={505}>
        <Tarjeta w={800} h={155} />
        <circle cx={-320} r={45} fill={BLUE} stroke={INK} strokeWidth={10} />
        <text x={-240} y={24} fontSize={68} fontFamily={FONT} fontWeight={900} fill={letras ? INK : '#8B8494'}>
          {letras || 'Comenta…'}
        </text>
        <g transform={`translate(315 0) scale(${1 + pop(t, comenta + 1) * 0.2})`}>
          <circle r={48} fill={GREEN} stroke={INK} strokeWidth={10} />
          <path d="M -20 -22 L 27 0 L -20 22 L -10 0 Z" fill="#fff" />
        </g>
      </Pop>
      <Pop t={t} at={enlace} x={540} y={675}>
        <g transform={`scale(${latido})`}>
          <Tarjeta w={780} h={112} fill={INK} texto="Enlace en mi perfil" size={50} color={YELLOW} />
        </g>
      </Pop>
      <Personaje t={t} mood={t < empieza ? 'seguro' : 'euforico'} pose={t < empieza ? 'senala' : 'arriba'} desde={t < empieza ? 'abajo' : 'senala'} k={pop(t, t < empieza ? 0.3 : empieza)} s={0.82} />
      <Pop t={t} at={comenta} x={170} y={880 - Math.abs(Math.sin(t * 5)) * 45}>
        <Trazo d="M 0 70 L 0 -60 M -50 -10 L 0 -70 L 50 -10" color={YELLOW} w={30} />
      </Pop>
      <Pop t={t} at={empieza} x={850} y={1150} r={-8}>
        <Tarjeta w={260} h={110} fill={RED} texto="¡Hoy!" size={60} color={PAPER} />
      </Pop>
    </g>
  );
};

const ESCENAS = [
  {C: Escena1, titulo: 'Lo perdió todo', color: '#5B6C8F', anclas: [] as string[], f: 0},
  {C: Escena2, titulo: 'Nada funcionaba', color: '#C8553D', anclas: ['intentos'], f: 0.065},
  {C: Escena3, titulo: 'A punto de rendirse', color: '#4B4466', anclas: ['frustrado'], f: 0.19},
  {C: Escena4, titulo: 'Hasta esa noche', color: '#1B2150', anclas: ['hasta que', 'una noche'], f: 0.28},
  {C: Escena5, titulo: 'Sin magia', color: '#0F8B8D', anclas: ['no le promet', 'prometia'], f: 0.4},
  {C: Escena6, titulo: 'Paso a paso', color: '#E8872B', anclas: ['decidio'], f: 0.54},
  {C: Escena7, titulo: 'Volvió a despegar', color: '#249B62', anclas: ['en pocos', 'pocos dias'], f: 0.69},
  {C: Escena8, titulo: 'Ahora te toca', color: '#7B4DFF', anclas: ['si tu', 'tampoco'], f: 0.82},
];

// ---------- Subtítulos, transición y sonido ----------
const Subtitulos: React.FC<{paginas: Word[][]; t: number}> = ({paginas, t}) => {
  let actual = -1;
  paginas.forEach((p, i) => {
    if (t >= p[0].start - 0.05) actual = i;
  });
  if (actual < 0) return null;
  const pagina = paginas[actual];
  if (t > pagina[pagina.length - 1].end + 0.9) return null;
  return (
    <div
      style={{
        position: 'absolute', left: 90, right: 150, top: 1285, height: 240,
        display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignContent: 'center',
        columnGap: 18, rowGap: 14, fontFamily: FONT, fontWeight: 900, fontSize: 74, lineHeight: 1.1,
        transform: `scale(${0.9 + 0.1 * pop(t, pagina[0].start - 0.05)})`,
      }}
    >
      {pagina.map((w, i) => {
        const activo = t >= w.start && t < (pagina[i + 1]?.start ?? w.end + 0.9);
        return (
          <span
            key={i}
            style={{
              padding: '2px 12px', borderRadius: 18,
              background: activo ? YELLOW : 'transparent',
              color: activo ? INK : w.highlight ? YELLOW : '#fff',
              WebkitTextStroke: activo ? '0px' : `14px ${INK}`,
              paintOrder: 'stroke fill',
              boxShadow: activo ? `0 0 0 7px ${INK}` : 'none',
            }}
          >
            {w.text.trim()}
          </span>
        );
      })}
    </div>
  );
};

const Sfx: React.FC<{nombre: string; en: number; volumen?: number}> = ({nombre, en, volumen = 0.25}) => {
  const archivo = [`sfx/${nombre}.mp3`, `sfx/${nombre}.wav`].find(existe);
  if (!archivo) return null;
  return (
    <Sequence from={Math.max(0, Math.round(en * FPS))} durationInFrames={FPS * 2} layout="none">
      <Audio src={staticFile(archivo)} volume={volumen} />
    </Sequence>
  );
};

const SONIDOS: [string, string][] = [
  ['pop', 'intentos'], ['pop', 'malas'], ['pop', 'gastos'], ['sad', 'rendirse'],
  ['ding', 'guia'], ['pop', 'gratis'], ['pop', 'ilimitados'], ['pop', 'aplico'],
  ['ding', 'vistas'], ['ding', 'comenta'], ['pop', 'enlace'],
];

// ---------- Video ----------
const ReelVideo: React.FC<Props> = ({data}) => {
  const frame = useCurrentFrame();
  if (!data) return null;
  const t = frame / FPS;
  const total = data.duration;
  const paginas = leerPaginas(data);
  const words = paginas.flat();

  // Cada escena empieza en su frase real; si Whisper la transcribe distinto, usa un tiempo estimado.
  const inicios = [0];
  for (let i = 1; i < ESCENAS.length; i++) {
    const previo = inicios[i - 1];
    const hallado = ESCENAS[i].anclas
      .map((a) => buscar(words, a, previo + 0.8))
      .find((x) => x !== null);
    inicios.push(Math.min(total - 0.5, hallado ?? Math.max(previo + 1, ESCENAS[i].f * total)));
  }

  let n = 0;
  inicios.forEach((ini, i) => {
    if (t >= ini) n = i;
  });
  const ini = inicios[n];
  const fin = inicios[n + 1] ?? total;
  const local = t - ini;
  const {C, titulo, color} = ESCENAS[n];
  const hit: Hit = (frase, fraccion) => {
    const a = buscar(words, frase, ini - 0.1, fin);
    return a === null ? (fin - ini) * fraccion : Math.max(0, a - ini);
  };
  const zoom = 1 + mix(local, 0, 0.35, 0.06, 0) + mix(local, 0, fin - ini, 0, 0.025);

  return (
    <AbsoluteFill style={{backgroundColor: color}}>
      <Audio src={staticFile('voz.wav')} />

      <svg width={1080} height={1920} viewBox="0 0 1080 1920">
        <g transform={`translate(540 800) rotate(${t * 4})`} opacity={0.08}>
          {Array.from({length: 12}).map((_, i) => (
            <path key={i} transform={`rotate(${i * 30})`} d="M 0 0 L -190 -1500 L 190 -1500 Z" fill="#fff" />
          ))}
        </g>
        <rect x={-20} y={1240} width={1120} height={700} fill="rgba(0,0,0,0.25)" />
        <path d="M 0 1240 H 1080" stroke={INK} strokeWidth={14} />
        <g transform={`translate(540 900) scale(${zoom}) translate(-540 -900)`}>
          <C t={local} dur={fin - ini} hit={hit} />
        </g>
      </svg>

      <div
        style={{
          position: 'absolute', left: 90, right: 150, top: 220, height: 150,
          display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center',
          fontFamily: FONT, fontWeight: 900, fontSize: 76, lineHeight: 1.05, color: PAPER,
          WebkitTextStroke: `16px ${INK}`, paintOrder: 'stroke fill',
          transform: `scale(${pop(local, 0.05)}) rotate(-2deg)`,
        }}
      >
        {titulo}
      </div>

      <Subtitulos paginas={paginas} t={t} />

      {inicios.slice(1).map((b, i) => {
        const d = (t - b) * FPS;
        if (Math.abs(d) > 7) return null;
        return (
          <div
            key={i}
            style={{
              position: 'absolute', top: -20, left: -220, width: 1520, height: 1960,
              background: ESCENAS[i + 1].color, borderLeft: `30px solid ${INK}`, borderRight: `30px solid ${INK}`,
              transform: `translateX(${mix(d, -7, 7, -1800, 1800)}px) skewX(-12deg)`,
            }}
          />
        );
      })}

      {inicios.slice(1).map((b, i) => (
        <Sfx key={`w${i}`} nombre="whoosh" en={b - 0.2} />
      ))}
      {SONIDOS.map(([nombre, palabra]) => {
        const en = buscar(words, palabra);
        return en === null ? null : <Sfx key={palabra} nombre={nombre} en={en} volumen={0.18} />;
      })}
    </AbsoluteFill>
  );
};

const Root: React.FC = () => (
  <Composition
    id="ReelVideo"
    component={ReelVideo}
    width={1080}
    height={1920}
    fps={FPS}
    durationInFrames={48 * FPS}
    defaultProps={{data: null} as Props}
    calculateMetadata={async () => {
      const res = await fetch(staticFile('captions.json'));
      if (!res.ok) throw new Error('Falta public/captions.json: ejecuta generar_voz.py antes del render.');
      const data: Data = await res.json();
      return {durationInFrames: Math.max(1, Math.ceil(data.duration * FPS)), props: {data}};
    }}
  />
);

registerRoot(Root);
