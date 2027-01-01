import React from 'react';
import {
  AbsoluteFill, Audio, Composition, Sequence, interpolate, random,
  registerRoot, spring, staticFile, useCurrentFrame, useVideoConfig,
} from 'remotion';

/* ───────────── Configuración ───────────── */
const FPS = 30;
const W = 1080;
const H = 1920;
const FUENTE = '"Montserrat", "DejaVu Sans", Arial, sans-serif';
const AVISO = 'Historia ilustrativa'; // deja '' para ocultarlo
const AMARILLO = '#FFE03D';
const TINTA = '#0A0718';

/* ───────────── Datos ───────────── */
type Palabra = { text: string; start: number; end: number; highlight: boolean };
type Pagina = { start: number; end: number; words: Palabra[] };
type Escena = { id: string; start: number; end: number };
type Datos = {
  duration: number;
  scenes: Escena[];
  cues: Record<string, number>;
  pages: Pagina[];
  sfx: string[];
};
const VACIO: Datos = { duration: 1, scenes: [], cues: {}, pages: [], sfx: [] };

/* ───────────── Utilidades de animación ───────────── */
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const lerp = (f: number, a: number, b: number, x: number, y: number) =>
  interpolate(f, [a, Math.max(b, a + 1)], [x, y], clamp);

type Kit = {
  f: number; // frame global
  ini: number; // inicio de la escena (frames)
  fin: number; // fin de la escena (frames)
  c: (nombre: string) => number; // frame de un cue
  pop: (desde: number, rebote?: number) => number; // 0 → 1 con rebote
  on: (desde: number) => boolean;
};

const crearKit = (data: Datos, f: number, e: Escena): Kit => {
  const ini = Math.round(e.start * FPS);
  const fin = Math.round(e.end * FPS);
  return {
    f, ini, fin,
    c: (n) => (data.cues[n] === undefined ? ini : Math.round(data.cues[n] * FPS)),
    pop: (desde, rebote = 11) =>
      f < desde ? 0 : spring({ frame: f - desde, fps: FPS, config: { damping: rebote, mass: 0.6, stiffness: 170 } }),
    on: (desde) => f >= desde,
  };
};

/* ───────────── Piezas base ───────────── */
const Pos: React.FC<{
  x: number; y: number; s?: number; r?: number; o?: number; children: React.ReactNode;
}> = ({ x, y, s = 1, r = 0, o = 1, children }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: 0, height: 0, opacity: o }}>
    <div style={{ position: 'absolute', transform: `translate(-50%, -50%) scale(${s}) rotate(${r}deg)` }}>
      {children}
    </div>
  </div>
);

const Titulo: React.FC<{ texto: string; y: number; tam?: number; color?: string; s?: number; r?: number }> = ({
  texto, y, tam = 104, color = '#fff', s = 1, r = 0,
}) => (
  <Pos x={540} y={y} s={s} r={r} o={Math.min(1, s * 2)}>
    <div style={{
      fontSize: tam, fontWeight: 900, color, whiteSpace: 'nowrap', letterSpacing: -2,
      textShadow: `0 10px 0 ${TINTA}`,
    }}>{texto}</div>
  </Pos>
);

const Sello: React.FC<{ texto: string; fondo: string; color?: string; tam?: number }> = ({
  texto, fondo, color = TINTA, tam = 64,
}) => (
  <div style={{
    background: fondo, color, fontSize: tam, fontWeight: 900, padding: '18px 42px',
    borderRadius: 24, whiteSpace: 'nowrap', border: `8px solid ${TINTA}`,
    boxShadow: `0 16px 0 ${TINTA}`,
  }}>{texto}</div>
);

type NombreIcono = 'x' | 'rutas' | 'recibo' | 'check' | 'play' | 'escudo' | 'reloj' | 'enlace' | 'ojo' | 'corazon' | 'enviar';

const Icono: React.FC<{ n: NombreIcono; t?: number; color?: string }> = ({ n, t = 90, color = '#fff' }) => {
  const trazo = { fill: 'none', stroke: color, strokeWidth: 10, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <svg width={t} height={t} viewBox="0 0 100 100" style={{ display: 'block' }}>
      {n === 'x' && <path {...trazo} strokeWidth={14} d="M22 22L78 78M78 22L22 78" />}
      {n === 'rutas' && <path {...trazo} d="M50 90V55L20 25M50 55L80 25M18 47V23H42M58 23H82V47" />}
      {n === 'recibo' && <path {...trazo} d="M22 10H78V90L64 80L50 90L36 80L22 90ZM50 25V62M36 50L50 64L64 50" />}
      {n === 'check' && <path {...trazo} strokeWidth={14} d="M18 52L42 76L84 26" />}
      {n === 'play' && <path d="M30 18L82 50L30 82Z" fill={color} />}
      {n === 'escudo' && <path {...trazo} d="M50 8L86 22V50C86 72 68 86 50 93C32 86 14 72 14 50V22ZM32 50L45 63L70 36" />}
      {n === 'reloj' && <path {...trazo} d="M50 10A40 40 0 1 0 50.1 10M50 28V52L68 62" />}
      {n === 'enlace' && <path {...trazo} d="M42 58L58 42M48 30L58 20A16 16 0 0 1 80 42L70 52M52 70L42 80A16 16 0 0 1 20 58L30 48" />}
      {n === 'ojo' && <path {...trazo} d="M6 50Q50 4 94 50Q50 96 6 50ZM50 38A12 12 0 1 0 50.1 38" />}
      {n === 'corazon' && <path d="M50 86C-10 50 14 4 50 30C86 4 110 50 50 86Z" fill={color} />}
      {n === 'enviar' && <path d="M8 12L94 50L8 88L22 55L60 50L22 45Z" fill={color} />}
    </svg>
  );
};

/* ───────────── Personaje (hilo conductor de la historia) ───────────── */
type PoseTipo = 'caido' | 'sentado' | 'telefono' | 'triunfo' | 'senala';

const Personaje: React.FC<{ pose: PoseTipo; f: number; alto?: number }> = ({ pose, f, alto = 520 }) => {
  const piel = '#F4B58C';
  const sudadera = '#FF8A3D';
  const pantalon = '#2B2F63';
  const resp = Math.sin(f / 12) * 4;
  const brazo = { fill: 'none', stroke: sudadera, strokeWidth: 38, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const pierna = { ...brazo, stroke: pantalon, strokeWidth: 46 };
  const sentado = pose === 'sentado';
  const cabezaY = (sentado ? 150 : pose === 'caido' ? 100 : 76) + resp;
  const hombro = (sentado ? 205 : 150) + resp;
  return (
    <svg width={alto * 0.75} height={alto} viewBox="0 0 300 400" style={{ overflow: 'visible' }}>
      <ellipse cx="150" cy="392" rx="130" ry="16" fill="#000" opacity="0.3" />
      {sentado ? (
        <path {...pierna} d="M125 330L70 285L62 370M175 330L230 285L238 370" />
      ) : (
        <path {...pierna} d="M127 260L115 370M173 260L185 370" />
      )}
      <path
        d={sentado
          ? `M100 ${hombro}Q150 ${hombro - 30} 200 ${hombro}L190 340Q150 355 110 340Z`
          : `M98 ${hombro}Q150 ${hombro - 34} 202 ${hombro}L190 272Q150 288 110 272Z`}
        fill={sudadera} stroke={sudadera} strokeWidth="22" strokeLinejoin="round"
      />
      {pose === 'caido' && <path {...brazo} d={`M100 ${hombro + 6}L82 260M200 ${hombro + 6}L218 260`} />}
      {pose === 'sentado' && <path {...brazo} d={`M105 ${hombro + 10}L62 282L118 ${cabezaY + 16}M195 ${hombro + 10}L238 282L182 ${cabezaY + 16}`} />}
      {pose === 'telefono' && <path {...brazo} d={`M100 ${hombro + 6}L92 225L142 205M200 ${hombro + 6}L208 225L162 205`} />}
      {pose === 'triunfo' && <path {...brazo} d={`M100 ${hombro}L55 95L48 35M200 ${hombro}L245 95L252 35`} />}
      {pose === 'senala' && <path {...brazo} d={`M100 ${hombro + 6}L84 262M200 ${hombro + 4}L252 150L285 96`} />}
      <circle cx="150" cy={cabezaY} r="52" fill={piel} />
      <path d={`M96 ${cabezaY - 4}Q92 ${cabezaY - 72} 158 ${cabezaY - 62}Q212 ${cabezaY - 56} 203 ${cabezaY - 2}Q180 ${cabezaY - 40} 96 ${cabezaY - 4}Z`} fill={TINTA} />
      {pose === 'triunfo' ? (
        <path d={`M128 ${cabezaY + 16}Q150 ${cabezaY + 40} 172 ${cabezaY + 16}`} fill="none" stroke={TINTA} strokeWidth="7" strokeLinecap="round" />
      ) : pose === 'caido' || sentado ? (
        <path d={`M134 ${cabezaY + 28}Q150 ${cabezaY + 14} 166 ${cabezaY + 28}`} fill="none" stroke={TINTA} strokeWidth="7" strokeLinecap="round" />
      ) : (
        <path d={`M135 ${cabezaY + 23}H165`} stroke={TINTA} strokeWidth="7" strokeLinecap="round" />
      )}
      <circle cx="132" cy={cabezaY} r="6" fill={TINTA} />
      <circle cx="168" cy={cabezaY} r="6" fill={TINTA} />
      {pose === 'telefono' && (
        <g>
          <circle cx="152" cy="195" r="62" fill="#16E0FF" opacity="0.22" />
          <rect x="128" y="168" width="48" height="74" rx="9" fill="#16E0FF" stroke={TINTA} strokeWidth="7" />
        </g>
      )}
    </svg>
  );
};

/* ───────────── Fondo ───────────── */
const PALETAS: Record<string, [string, string, string]> = {
  gancho: ['#5C0F1E', '#17040A', '#FF3B4E'],
  caida: ['#4A0E2B', '#14040F', '#FF5A5F'],
  rendirse: ['#2A3158', '#090C1C', '#8EA2FF'],
  telefono: ['#0C2560', '#040A1D', '#16E0FF'],
  guia: ['#5A1FD1', '#180546', '#FF4FD8'],
  accion: ['#1257E6', '#071B57', '#16E0FF'],
  vistas: ['#0C8F65', '#032A22', '#B6FF3B'],
  cta: ['#E0315F', '#3A0E58', '#FFE03D'],
};

const Fondo: React.FC<{ id: string; f: number }> = ({ id, f }) => {
  const [a, b, acento] = PALETAS[id] ?? PALETAS.gancho;
  const sube = id === 'vistas' || id === 'cta';
  return (
    <AbsoluteFill style={{ background: `linear-gradient(${165 + Math.sin(f / 45) * 14}deg, ${a}, ${b})` }}>
      <svg width={W} height={H}>
        <g stroke="#fff" strokeOpacity="0.06" strokeWidth="2">
          {Array.from({ length: 10 }, (_, i) => <path key={`v${i}`} d={`M${i * 120} 0V${H}`} />)}
          {Array.from({ length: 18 }, (_, i) => {
            const y = i * 120 + ((f * (sube ? -2 : 2)) % 120);
            return <path key={`h${i}`} d={`M0 ${y}H${W}`} />;
          })}
        </g>
        <circle cx={160 + Math.sin(f / 38) * 110} cy={420 + Math.cos(f / 52) * 90} r="310" fill={acento} opacity="0.12" />
        <circle cx={930 + Math.cos(f / 44) * 100} cy={1480 + Math.sin(f / 33) * 110} r="380" fill={acento} opacity="0.1" />
        {Array.from({ length: 22 }, (_, i) => {
          const v = 1.5 + random(`v${i}`) * 3;
          const base = random(`y${i}`) * H + f * v * (sube ? -1 : 1);
          const y = ((base % H) + H) % H;
          return <circle key={i} cx={random(`x${i}`) * W} cy={y} r={3 + random(`r${i}`) * 7} fill={acento} opacity="0.4" />;
        })}
      </svg>
    </AbsoluteFill>
  );
};

/* ───────────── Escena 1: gancho ───────────── */
const Gancho: React.FC<{ k: Kit }> = ({ k }) => {
  const { f, c, pop } = k;
  const golpe = c('todo');
  return (
    <>
      <Titulo texto="LO PERDIÓ" y={300} tam={112} s={interpolate(f, [0, 8], [1.35, 1], clamp)} />
      <Titulo texto="TODO" y={485} tam={230} color="#FF3B4E" s={f < golpe ? 0 : 2 - Math.min(1, pop(golpe, 14))} r={-4} />
      {Array.from({ length: 10 }, (_, i) => {
        const lado = i % 2 ? 1 : -1;
        const fila = Math.floor(i / 2);
        const cae = Math.max(0, f - c('perdio') - i);
        return (
          <Pos key={i}
            x={540 + lado * (270 + random(`bx${i}`) * 30) + lado * cae * 5}
            y={1110 - fila * 112 + cae * cae * 1.1}
            r={lado * cae * 5}>
            <div style={{ width: 150, height: 100, borderRadius: 18, background: i % 3 ? '#FF6B76' : AMARILLO, border: `8px solid ${TINTA}` }} />
          </Pos>
        );
      })}
      <Pos x={540} y={900}><Personaje pose="caido" f={f} alto={560} /></Pos>
    </>
  );
};

/* ───────────── Escena 2: caída ───────────── */
const Caida: React.FC<{ k: Kit }> = ({ k }) => {
  const { f, c, pop, on } = k;
  const fase2 = c('dejaron');
  const tarjetas: { cue: string; texto: string; icono: NombreIcono }[] = [
    { cue: 'intentos', texto: 'Intentos fallidos', icono: 'x' },
    { cue: 'decisiones', texto: 'Malas decisiones', icono: 'rutas' },
    { cue: 'gastos', texto: 'Gastos sin retorno', icono: 'recibo' },
  ];
  if (!on(fase2)) {
    return (
      <>
        <Titulo texto="TODO SE VINO ABAJO" y={290} tam={74} s={pop(k.ini)} />
        {tarjetas.map((t, i) => {
          const p = pop(c(t.cue));
          const huye = Math.max(0, f - c('volvieron') - i * 3);
          return (
            <Pos key={t.cue}
              x={540 + (1 - p) * (i % 2 ? 900 : -900) + huye * huye * (i % 2 ? -1.4 : 1.4)}
              y={480 + i * 215} r={(i - 1) * 3} o={p > 0 ? 1 : 0}>
              <div style={{ width: 780, height: 175, display: 'flex', alignItems: 'center', gap: 34, padding: '0 40px', boxSizing: 'border-box', background: '#fff', borderRadius: 30, border: `8px solid ${TINTA}`, boxShadow: `0 16px 0 ${TINTA}` }}>
                <div style={{ background: '#FF3B4E', borderRadius: 24, padding: 14 }}><Icono n={t.icono} t={90} /></div>
                <div style={{ fontSize: 50, fontWeight: 900, color: TINTA }}>{t.texto}</div>
              </div>
            </Pos>
          );
        })}
        <Pos x={540} y={1110}>
          <svg width="780" height="160" viewBox="0 0 780 160">
            <path d="M10 20L150 55L270 40L400 90L520 75L640 125L770 145" fill="none" stroke="#FF5A5F" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round"
              strokeDasharray="900" strokeDashoffset={900 * (1 - lerp(f, c('intentos'), c('volvieron'), 0, 1))} />
          </svg>
        </Pos>
      </>
    );
  }
  const cero = c('cero');
  const nivel = lerp(f, fase2, cero, 0.72, 0);
  const largo = 2 * Math.PI * 250;
  const golpe = pop(cero, 7);
  return (
    <>
      <Titulo texto="LO DEJARON EN" y={330} tam={86} s={pop(fase2)} />
      <Pos x={540} y={760} s={on(cero) ? 1 + (1 - golpe) * 0.25 : pop(fase2)}>
        <svg width="620" height="620" viewBox="0 0 620 620">
          <circle cx="310" cy="310" r="250" fill={TINTA} opacity="0.55" />
          <circle cx="310" cy="310" r="250" fill="none" stroke="#fff" strokeOpacity="0.18" strokeWidth="48" />
          <circle cx="310" cy="310" r="250" fill="none" stroke="#FF3B4E" strokeWidth="48" strokeLinecap="round"
            strokeDasharray={`${largo * nivel} ${largo}`} transform="rotate(-90 310 310)" opacity={nivel > 0.005 ? 1 : 0} />
          <text x="310" y="405" textAnchor="middle" fontSize="280" fontWeight="900" fill={on(cero) ? '#FF3B4E' : '#fff'} fontFamily={FUENTE}>
            {Math.round(nivel * 100)}
          </text>
        </svg>
      </Pos>
      {on(cero) && <Pos x={540} y={1120} s={golpe} r={-3}><Sello texto="EN CERO" fondo="#FF3B4E" color="#fff" /></Pos>}
    </>
  );
};

/* ───────────── Escena 3: rendirse ───────────── */
const Rendirse: React.FC<{ k: Kit }> = ({ k }) => {
  const { f, c, pop, on } = k;
  const dudas = c('sinsaber');
  const fondoBajo = c('rendirse');
  return (
    <>
      <svg width={W} height={H} style={{ position: 'absolute' }}>
        {Array.from({ length: 45 }, (_, i) => {
          const y = (random(`ly${i}`) * H + f * 34) % H;
          const x = random(`lx${i}`) * W;
          return <path key={i} d={`M${x} ${y}l-12 60`} stroke="#B8C4FF" strokeWidth="4" opacity="0.28" />;
        })}
      </svg>
      <Titulo texto="FRUSTRADO" y={300} tam={124} color="#B8C4FF" s={pop(c('frustrado'))} />
      <Pos x={230} y={520} s={on(fondoBajo) ? 0 : pop(k.ini + 8)}>
        <svg width="190" height="190" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="44" fill={TINTA} stroke="#fff" strokeWidth="6" />
          <path d="M50 50V20" stroke="#fff" strokeWidth="6" strokeLinecap="round" transform={`rotate(${f * 17} 50 50)`} />
          <path d="M50 50V30" stroke={AMARILLO} strokeWidth="7" strokeLinecap="round" transform={`rotate(${f * 3} 50 50)`} />
        </svg>
      </Pos>
      {[0, 1, 2].map((i) => (
        <Pos key={i} x={680 + i * 100} y={600 - i * 55 + Math.sin(f / 7 + i) * 14} s={on(fondoBajo) ? 0 : pop(dudas + i * 6)}>
          <div style={{ fontSize: 110 + i * 26, fontWeight: 900, color: '#8EA2FF' }}>?</div>
        </Pos>
      ))}
      <Pos x={540} y={860} s={1 + lerp(f, fondoBajo, fondoBajo + 20, 0, 0.1)}>
        <Personaje pose="sentado" f={f} alto={580} />
      </Pos>
      {on(fondoBajo) && (
        <>
          <Pos x={540} y={460} s={2 - Math.min(1, pop(fondoBajo, 15))} r={-5}><Sello texto="¿RENDIRSE?" fondo="#fff" tam={92} /></Pos>
          <Pos x={540} y={1195} s={pop(fondoBajo + 8)}>
            <div style={{ width: 360, height: 80, border: '10px solid #fff', borderRadius: 20, padding: 8, boxSizing: 'border-box' }}>
              <div style={{ width: `${lerp(f, fondoBajo + 8, k.fin - 4, 55, 7)}%`, height: '100%', background: '#FF3B4E', borderRadius: 8 }} />
            </div>
          </Pos>
        </>
      )}
    </>
  );
};

/* ───────────── Escena 4: teléfono ───────────── */
const Telefono: React.FC<{ k: Kit }> = ({ k }) => {
  const { f, c, pop, on } = k;
  const tel = c('telefono');
  const guia = c('guia');
  const dif = c('diferente');
  const sube = pop(tel, 15);
  const scroll = lerp(Math.min(f, guia), tel, guia, 0, -720);
  const zoom = pop(guia);
  return (
    <>
      <svg width={W} height={H} style={{ position: 'absolute' }}>
        {Array.from({ length: 40 }, (_, i) => (
          <circle key={i} cx={random(`sx${i}`) * W} cy={random(`sy${i}`) * 900} r={2 + random(`sr${i}`) * 4} fill="#fff"
            opacity={0.35 + 0.65 * Math.abs(Math.sin(f / 9 + i))} />
        ))}
        <path d="M900 250a80 80 0 1 0 55 135a66 66 0 0 1-55-135Z" fill={AMARILLO} opacity={Math.min(1, pop(c('noche')))} />
      </svg>
      {!on(tel) && (
        <>
          <Titulo texto="UNA NOCHE…" y={420} tam={112} s={pop(c('noche'))} />
          <Pos x={540} y={850}><Personaje pose="telefono" f={f} alto={580} /></Pos>
        </>
      )}
      {on(tel) && (
        <Pos x={540} y={760 + (1 - sube) * 900} s={1 + lerp(f, dif, dif + 12, 0, 0.07)}>
          <div style={{ width: 520, height: 920, background: '#101633', border: '18px solid #05060F', borderRadius: 70, overflow: 'hidden', position: 'relative', boxShadow: '0 0 90px rgba(22,224,255,.5)' }}>
            <div style={{ position: 'absolute', top: 40, left: 34, right: 34, transform: `translateY(${scroll}px)` }}>
              {Array.from({ length: 7 }, (_, i) => (
                <div key={i} style={{ height: 230, borderRadius: 30, background: '#27305C', marginBottom: 30, padding: 30, boxSizing: 'border-box' }}>
                  <div style={{ width: 90, height: 90, borderRadius: 45, background: '#4A5590' }} />
                  <div style={{ width: '85%', height: 22, borderRadius: 11, background: '#4A5590', marginTop: 24 }} />
                  <div style={{ width: '55%', height: 22, borderRadius: 11, background: '#3B4577', marginTop: 16 }} />
                </div>
              ))}
            </div>
            {on(guia) && (
              <div style={{ position: 'absolute', inset: 0, background: 'rgba(5,6,15,.78)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ width: 390, padding: '56px 0', borderRadius: 40, background: 'linear-gradient(150deg,#7B2CFF,#FF4FD8)', textAlign: 'center', transform: `scale(${zoom})`, color: '#fff' }}>
                  <div style={{ fontSize: 116, fontWeight: 900 }}>GUÍA</div>
                  <div style={{ fontSize: 44, fontWeight: 800 }}>Videos con IA</div>
                </div>
              </div>
            )}
          </div>
        </Pos>
      )}
      {on(guia) && [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dy], i) => {
        const d = 1 + (1 - zoom) * 0.8;
        return (
          <Pos key={i} x={540 + dx * 290 * d} y={760 + dy * 270 * d}>
            <div style={{
              width: 100, height: 100, borderColor: AMARILLO, borderStyle: 'solid', borderWidth: 0,
              borderTopWidth: dy < 0 ? 18 : 0, borderBottomWidth: dy > 0 ? 18 : 0,
              borderLeftWidth: dx < 0 ? 18 : 0, borderRightWidth: dx > 0 ? 18 : 0,
            }} />
          </Pos>
        );
      })}
      {on(dif) && <Pos x={540} y={262} s={pop(dif)} r={-3}><Sello texto="¡DIFERENTE!" fondo={AMARILLO} /></Pos>}
    </>
  );
};

/* ───────────── Escena 5: la guía ───────────── */
const Guia: React.FC<{ k: Kit }> = ({ k }) => {
  const { f, c, pop, on } = k;
  const crear = c('crear');
  const ia = c('ia');
  const gratis = c('gratis');
  const ilim = c('ilimitados');

  if (!on(crear)) {
    const magia = c('magia');
    return (
      <>
        <Titulo texto="SIN PROMESAS MÁGICAS" y={300} tam={68} s={pop(k.ini)} />
        <Pos x={540} y={760} s={pop(k.ini)} r={Math.sin(f / 10) * 4}>
          <div style={{ width: 460, height: 600, borderRadius: '20px 50px 50px 20px', background: 'linear-gradient(150deg,#FFE03D,#FF8A3D)', border: `10px solid ${TINTA}`, borderLeftWidth: 44, boxShadow: `22px 26px 0 ${TINTA}`, color: TINTA, textAlign: 'center' }}>
            <div style={{ fontSize: 130, fontWeight: 900, marginTop: 130 }}>GUÍA</div>
            <div style={{ fontSize: 50, fontWeight: 900, marginTop: 20 }}>Videos con IA</div>
          </div>
        </Pos>
        {on(magia) && (
          <>
            <Pos x={780} y={500} s={pop(magia)}>
              <div style={{ width: 230, height: 230, borderRadius: 120, background: '#FF3B4E', border: `10px solid ${TINTA}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icono n="x" t={150} />
              </div>
            </Pos>
            <Pos x={540} y={1120} s={pop(magia + 4)} r={-4}><Sello texto="NO ES MAGIA" fondo="#fff" /></Pos>
          </>
        )}
      </>
    );
  }

  if (!on(gratis)) {
    const circuito = lerp(f, ia, ia + 20, 0, 1);
    return (
      <>
        <Titulo texto="TE ENSEÑA A CREAR" y={290} tam={80} s={pop(crear)} />
        <Pos x={540} y={on(ia) ? 540 : 700} s={pop(crear) * (on(ia) ? 0.78 : 1)}>
          <div style={{ width: 720, height: 420, borderRadius: 40, background: TINTA, border: '10px solid #fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 40 }}>
            <Icono n="play" t={170} color="#FF4FD8" />
            <div style={{ width: 560, height: 20, borderRadius: 10, background: '#3A2E63' }}>
              <div style={{ width: `${lerp(f, crear, gratis, 5, 100)}%`, height: '100%', borderRadius: 10, background: AMARILLO }} />
            </div>
          </div>
        </Pos>
        {on(ia) && (
          <Pos x={540} y={960} s={pop(ia)}>
            <svg width="760" height="380" viewBox="0 0 760 380">
              <path d="M250 130H110V50H20M250 190H20M250 250H110V330H20M510 130H650V50H740M510 190H740M510 250H650V330H740"
                fill="none" stroke="#16E0FF" strokeWidth="12" strokeLinecap="round" strokeDasharray="330" strokeDashoffset={330 * (1 - circuito)} />
              <rect x="250" y="60" width="260" height="260" rx="44" fill="#16E0FF" stroke={TINTA} strokeWidth="12" />
              <text x="380" y="240" textAnchor="middle" fontSize="140" fontWeight="900" fill={TINTA} fontFamily={FUENTE}>IA</text>
            </svg>
          </Pos>
        )}
      </>
    );
  }

  const dibujo = lerp(f, ilim, ilim + 18, 0, 1);
  return (
    <>
      <Titulo texto="CREAR VIDEOS CON IA" y={280} tam={70} s={pop(gratis)} />
      <Pos x={540} y={530} s={2 - Math.min(1, pop(gratis, 14))} r={-6}><Sello texto="GRATIS" fondo={AMARILLO} tam={150} /></Pos>
      {on(ilim) && (
        <>
          <Pos x={540} y={860} s={1 + Math.sin(f / 5) * 0.03}>
            <svg width="760" height="330" viewBox="0 0 760 330">
              <path d="M380 165C300 50 230 30 165 30C80 30 30 95 30 165S80 300 165 300C230 300 300 280 380 165S530 30 595 30C680 30 730 95 730 165S680 300 595 300C530 300 460 280 380 165Z"
                fill="none" stroke="#16E0FF" strokeWidth="46" strokeLinecap="round" strokeDasharray="2200" strokeDashoffset={2200 * (1 - dibujo)} />
            </svg>
          </Pos>
          <Pos x={540} y={1120} s={pop(ilim + 6)}><Sello texto="E ILIMITADOS" fondo="#fff" tam={72} /></Pos>
        </>
      )}
    </>
  );
};

/* ───────────── Escena 6: acción ───────────── */
const Accion: React.FC<{ k: Kit }> = ({ k }) => {
  const { f, c, pop, on } = k;
  const paso = c('paso');
  const vids = c('videos');
  const gastar = c('gastar');

  if (!on(vids)) {
    const pasos = ['Elige tu idea', 'Crea el video', 'Publícalo'];
    const intervalo = Math.max(6, Math.floor((vids - paso) / 4));
    return (
      <>
        <Titulo texto={on(paso) ? 'PASO A PASO' : 'DECIDIÓ EMPEZAR'} y={300} tam={92} s={pop(on(paso) ? paso : k.ini)} />
        {!on(paso) ? (
          <>
            <Pos x={540} y={780}><Personaje pose="senala" f={f} alto={600} /></Pos>
            <Pos x={770} y={520} s={pop(c('conseguirla'))} r={8}><Sello texto="¡LA QUIERO!" fondo={AMARILLO} tam={52} /></Pos>
          </>
        ) : (
          pasos.map((texto, i) => {
            const entra = pop(paso + i * 4);
            const listo = paso + (i + 1) * intervalo;
            return (
              <Pos key={texto} x={540 + (1 - entra) * 900} y={520 + i * 230} s={on(listo) ? 1 + (1 - pop(listo)) * 0.08 : 1}>
                <div style={{ width: 800, height: 180, boxSizing: 'border-box', padding: '0 36px', display: 'flex', alignItems: 'center', gap: 34, borderRadius: 34, border: `8px solid ${TINTA}`, boxShadow: `0 14px 0 ${TINTA}`, background: on(listo) ? '#B6FF3B' : '#fff' }}>
                  <div style={{ width: 104, height: 104, borderRadius: 55, background: TINTA, color: '#fff', fontSize: 58, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {on(listo) ? <Icono n="check" t={68} color="#B6FF3B" /> : i + 1}
                  </div>
                  <div style={{ fontSize: 54, fontWeight: 900, color: TINTA }}>{texto}</div>
                </div>
              </Pos>
            );
          })
        )}
      </>
    );
  }

  const cada = Math.max(4, Math.floor((gastar - vids) / 7));
  const total = Math.min(6, 1 + Math.floor((f - vids) / cada));
  const colores = ['#FF4FD8', '#FF8A3D', '#16E0FF', '#B6FF3B', '#FFE03D', '#8E6BFF'];
  return (
    <>
      <Titulo texto={`VIDEO TRAS VIDEO: ${total}`} y={270} tam={72} s={pop(vids)} />
      {colores.map((color, i) => {
        const p = pop(vids + i * cada);
        return (
          <Pos key={color} x={290 + (i % 3) * 250} y={570 + Math.floor(i / 3) * 400} s={p} r={(1 - p) * 25}>
            <div style={{ width: 220, height: 370, borderRadius: 30, background: color, border: `8px solid ${TINTA}`, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 50 }}>
              <Icono n="play" t={90} color={TINTA} />
              <div style={{ width: 150, height: 18, borderRadius: 9, background: TINTA }} />
            </div>
          </Pos>
        );
      })}
      {on(gastar) && (
        <Pos x={540} y={770} s={pop(gastar)} r={-4}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24, background: '#fff', border: `10px solid ${TINTA}`, borderRadius: 40, padding: '30px 44px', boxShadow: `0 18px 0 ${TINTA}`, whiteSpace: 'nowrap' }}>
            <Icono n="escudo" t={110} color="#1257E6" />
            <div style={{ fontSize: 56, fontWeight: 900, color: TINTA }}>Sin gastar de más</div>
          </div>
        </Pos>
      )}
    </>
  );
};

/* ───────────── Escena 7: vistas ───────────── */
const Vistas: React.FC<{ k: Kit }> = ({ k }) => {
  const { f, c, pop, on } = k;
  const vistas = c('vistas');
  const rec = c('recuperando');
  const proy = c('proyecto');
  const cuenta = Math.round(Math.pow(lerp(f, k.ini, k.fin - 10, 0, 1), 1.8) * 12480);
  return (
    <>
      <Titulo texto={on(proy) ? 'SU PROYECTO SUBE' : on(rec) ? 'RECUPERANDO TERRENO' : 'EN POCOS DÍAS…'} y={270} tam={68} s={pop(on(proy) ? proy : on(rec) ? rec : k.ini)} />
      <Pos x={540} y={470} s={1 + (on(vistas) ? (1 - pop(vistas)) * 0.2 : 0)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 30, background: TINTA, borderRadius: 40, padding: '24px 50px', border: '8px solid #B6FF3B', whiteSpace: 'nowrap' }}>
          <Icono n="ojo" t={110} color="#B6FF3B" />
          <div style={{ fontSize: 120, fontWeight: 900, color: '#fff', minWidth: 450 }}>{cuenta.toLocaleString('es-ES', { useGrouping: 'always' } as any)}</div>
        </div>
      </Pos>
      {!on(proy) ? (
        <Pos x={540} y={880}>
          <svg width="800" height="520" viewBox="0 0 800 520" style={{ overflow: 'visible' }}>
            {[80, 130, 190, 270, 370, 470].map((alto, i) => {
              const h = alto * Math.min(1.1, pop(k.ini + i * 7));
              return <rect key={i} x={20 + i * 130} y={520 - h} width="100" height={h} rx="20" fill={i === 5 ? '#B6FF3B' : '#fff'} stroke={TINTA} strokeWidth="8" />;
            })}
            {on(rec) && (
              <path d="M30 350L260 280L440 190L730 -20M640 -20H735V75" fill="none" stroke={AMARILLO} strokeWidth="28" strokeLinecap="round" strokeLinejoin="round"
                strokeDasharray="1200" strokeDashoffset={1200 * (1 - lerp(f, rec, rec + 22, 0, 1))} />
            )}
          </svg>
        </Pos>
      ) : (
        <>
          <Pos x={540} y={860} s={pop(proy)}><Personaje pose="triunfo" f={f} alto={540} /></Pos>
          {[0, 1, 2, 3, 4].map((i) => (
            <Pos key={i} x={230 + i * 155} y={1150 - Math.min(1.1, pop(proy + i * 4)) * (i % 2 ? 40 : 0)} s={pop(proy + i * 4)}>
              <div style={{ width: 135, height: 80, borderRadius: 16, background: i % 2 ? AMARILLO : '#B6FF3B', border: `8px solid ${TINTA}` }} />
            </Pos>
          ))}
        </>
      )}
      {on(vistas) && Array.from({ length: 10 }, (_, i) => {
        const edad = (f - vistas + i * 9) % 60;
        return (
          <Pos key={i} x={(i % 2 ? 910 : 140) + Math.sin((f + i * 20) / 10) * 35} y={1120 - edad * 11} o={1 - edad / 60}>
            <Icono n="corazon" t={70} color="#FF4F7B" />
          </Pos>
        );
      })}
    </>
  );
};

/* ───────────── Escena 8: llamada a la acción ───────────── */
const Cta: React.FC<{ k: Kit }> = ({ k }) => {
  const { f, c, pop, on } = k;
  const tiempo = c('tiempo');
  const dinero = c('dinero');
  const comenta = c('comenta');
  const palabra = c('palabra') + 8;
  const enlace = c('enlace');
  const hoy = c('hoy');

  if (!on(comenta)) {
    const filas: { desde: number; texto: string; icono: NombreIcono }[] = [
      { desde: tiempo, texto: 'Perder tiempo', icono: 'reloj' },
      { desde: dinero, texto: 'Gastar de más', icono: 'recibo' },
    ];
    return (
      <>
        <Titulo texto="¿Y TÚ?" y={340} tam={170} color={AMARILLO} s={pop(k.ini)} />
        {!on(tiempo) && <Pos x={540} y={830}><Personaje pose="senala" f={f} alto={580} /></Pos>}
        {filas.map((fila, i) => on(fila.desde) && (
          <Pos key={fila.texto} x={540} y={620 + i * 290} s={pop(fila.desde)}>
            <div style={{ position: 'relative', width: 780, height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 36, background: '#fff', borderRadius: 40, border: `8px solid ${TINTA}`, boxShadow: `0 16px 0 ${TINTA}` }}>
              <Icono n={fila.icono} t={120} color={TINTA} />
              <div style={{ fontSize: 62, fontWeight: 900, color: TINTA }}>{fila.texto}</div>
              <div style={{ position: 'absolute', left: -20, top: 100, height: 26, borderRadius: 13, background: '#FF1F4B', transform: 'rotate(-7deg)', width: lerp(f, fila.desde + 6, fila.desde + 14, 0, 820) }} />
            </div>
          </Pos>
        ))}
      </>
    );
  }

  const letras = 'GUÍA'.slice(0, Math.max(0, Math.floor((f - palabra) / 3) + 1));
  const enviado = palabra + 18;
  return (
    <>
      {on(hoy) && Array.from({ length: 36 }, (_, i) => {
        const t = f - hoy;
        const ang = random(`ca${i}`) * Math.PI * 2;
        const v = 14 + random(`cv${i}`) * 20;
        return (
          <Pos key={i} x={540 + Math.cos(ang) * v * t} y={1100 + Math.sin(ang) * v * t + t * t * 0.6} r={t * 12 + i * 20} o={lerp(t, 20, 45, 1, 0)}>
            <div style={{ width: 24, height: 40, background: ['#16E0FF', '#B6FF3B', '#fff', '#FF4FD8'][i % 4] }} />
          </Pos>
        );
      })}
      <Titulo texto="COMENTA" y={270} tam={130} s={pop(comenta)} />
      <Titulo texto="«GUÍA»" y={440} tam={170} color={AMARILLO} s={pop(palabra) * (1 + Math.sin(f / 6) * 0.025)} />
      <Pos x={540} y={660} s={pop(comenta + 4)}>
        <div style={{ width: 800, height: 170, boxSizing: 'border-box', padding: '0 24px 0 46px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#fff', borderRadius: 90, border: `8px solid ${TINTA}`, boxShadow: `0 16px 0 ${TINTA}` }}>
          <div style={{ fontSize: 72, fontWeight: 900, color: letras ? TINTA : '#9B97AE' }}>
            {letras || 'Comentar…'}{letras && Math.floor(f / 8) % 2 ? '|' : ''}
          </div>
          <div style={{ width: 120, height: 120, borderRadius: 60, background: '#E0315F', display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${on(enviado) ? 0.75 + 0.25 * pop(enviado) : 1})` }}>
            <Icono n={on(enviado + 10) ? 'check' : 'enviar'} t={66} />
          </div>
        </div>
      </Pos>
      {on(enlace) && (
        <Pos x={540} y={890} s={pop(enlace)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24, background: TINTA, color: '#fff', borderRadius: 40, padding: '30px 50px', border: '8px solid #16E0FF', whiteSpace: 'nowrap' }}>
            <Icono n="enlace" t={90} color="#16E0FF" />
            <div style={{ fontSize: 56, fontWeight: 900 }}>Enlace en mi perfil</div>
          </div>
        </Pos>
      )}
      {on(hoy) && (
        <>
          <Pos x={540} y={1100} s={pop(hoy) * (1 + Math.sin(f / 4) * 0.035)}><Sello texto="EMPIEZA HOY" fondo={AMARILLO} tam={88} /></Pos>
        </>
      )}
    </>
  );
};

const ESCENAS: Record<string, React.FC<{ k: Kit }>> = {
  gancho: Gancho, caida: Caida, rendirse: Rendirse, telefono: Telefono,
  guia: Guia, accion: Accion, vistas: Vistas, cta: Cta,
};

/* ───────────── Subtítulos palabra a palabra ───────────── */
const Subtitulos: React.FC<{ pages: Pagina[] }> = ({ pages }) => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const pagina = pages.find((p) => t >= p.start && t < p.end);
  if (!pagina) return null;
  const entra = spring({ frame: f - Math.round(pagina.start * FPS), fps: FPS, config: { damping: 13, mass: 0.4 } });
  const tam = pagina.words.some((w) => w.text.length > 11) ? 70 : 82;
  let activa = 0;
  pagina.words.forEach((w, i) => { if (t >= w.start) activa = i; });
  return (
    <div style={{
      position: 'absolute', top: 1230, left: 110, width: 860, height: 270,
      display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignContent: 'center',
      columnGap: 34, rowGap: 14, transform: `scale(${0.85 + 0.15 * entra})`,
    }}>
      {pagina.words.map((w, i) => {
        const esActiva = i === activa;
        return (
          <span key={i} style={{
            display: 'inline-block', fontSize: tam, fontWeight: 900, lineHeight: 1.1, textTransform: 'uppercase',
            color: w.highlight ? AMARILLO : esActiva ? '#6FF0FF' : '#fff',
            opacity: t >= w.start - 0.04 ? 1 : 0.5,
            transform: `scale(${esActiva ? 1.1 : 1}) translateY(${esActiva ? -8 : 0}px)`,
            WebkitTextStroke: `16px ${TINTA}`, paintOrder: 'stroke fill',
            textShadow: '0 12px 24px rgba(0,0,0,.45)',
          }}>{w.text}</span>
        );
      })}
    </div>
  );
};

/* ───────────── Transiciones, cámara y sonido ───────────── */
const Barrido: React.FC<{ cortes: { frame: number; color: string }[] }> = ({ cortes }) => {
  const f = useCurrentFrame();
  const corte = cortes.find((x) => f >= x.frame - 6 && f < x.frame + 7);
  if (!corte) return null;
  const x = interpolate(f, [corte.frame - 6, corte.frame, corte.frame + 7], [-1900, -250, 1500], clamp);
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: x, top: -100, width: 1600, height: 2120, background: corte.color, transform: 'skewX(-12deg)', borderLeft: '36px solid #fff', borderRight: '36px solid #fff' }} />
    </AbsoluteFill>
  );
};

const Efectos: React.FC<{ data: Datos }> = ({ data }) => {
  // existe(): devuelve el archivo de public/sfx si está en el manifiesto; si no, no suena nada.
  const existe = (nombre: string) => data.sfx.find((a) => a.replace(/\.[^.]+$/, '') === nombre);
  const cue = (n: string) => data.cues[n];
  const lista: [string, number | undefined, number][] = [
    ...data.scenes.slice(1).map((e): [string, number, number] => ['whoosh', e.start - 0.15, 0.35]),
    ...['todo', 'cero', 'rendirse', 'gratis'].map((n): [string, number | undefined, number] => ['impacto', cue(n), 0.4]),
    ...['intentos', 'decisiones', 'gastos', 'magia', 'paso', 'videos', 'tiempo', 'dinero'].map((n): [string, number | undefined, number] => ['pop', cue(n), 0.35]),
    ...['guia', 'ilimitados', 'vistas', 'hoy'].map((n): [string, number | undefined, number] => ['ding', cue(n), 0.35]),
    ...['comenta', 'enlace'].map((n): [string, number | undefined, number] => ['click', cue(n), 0.45]),
  ];
  return (
    <>
      {lista.map(([nombre, segundo, volumen], i) => {
        const archivo = existe(nombre);
        if (!archivo || segundo === undefined) return null;
        return (
          <Sequence key={i} from={Math.max(0, Math.round(segundo * FPS))} durationInFrames={FPS * 2} layout="none">
            <Audio src={staticFile(`sfx/${archivo}`)} volume={volumen} />
          </Sequence>
        );
      })}
    </>
  );
};

/* ───────────── Composición principal ───────────── */
const ReelVideo: React.FC<{ data: Datos }> = ({ data }) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const t = f / FPS;
  const escena =
    data.scenes.find((e) => t >= e.start && t < e.end) ?? data.scenes[data.scenes.length - 1];
  if (!escena) return <AbsoluteFill style={{ background: TINTA }} />;

  const Contenido = ESCENAS[escena.id] ?? Gancho;
  const kit = crearKit(data, f, escena);

  // Cámara: golpe de zoom en cada cue + acercamiento lento dentro de la escena
  const ultimo = Object.values(data.cues).reduce((m, s) => (s <= t && s > m ? s : m), escena.start);
  const golpe = Math.max(0, 1 - (f - ultimo * FPS) / 7);
  const deriva = lerp(f, kit.ini, kit.fin, 0, 0.035);

  return (
    <AbsoluteFill style={{ fontFamily: FUENTE, overflow: 'hidden', background: TINTA }}>
      <Fondo id={escena.id} f={f} />
      <AbsoluteFill style={{ transform: `scale(${1 + golpe * 0.028 + deriva})`, transformOrigin: '50% 40%' }}>
        <Contenido k={kit} />
      </AbsoluteFill>
      <Subtitulos pages={data.pages} />
      <Barrido cortes={data.scenes.slice(1).map((e) => ({ frame: Math.round(e.start * FPS), color: (PALETAS[e.id] ?? PALETAS.gancho)[2] }))} />
      <div style={{ position: 'absolute', top: 130, left: 90, width: 900, height: 12, borderRadius: 6, background: 'rgba(255,255,255,.22)' }}>
        <div style={{ width: `${(f / Math.max(1, durationInFrames - 1)) * 100}%`, height: '100%', borderRadius: 6, background: AMARILLO }} />
      </div>
      {AVISO && (
        <div style={{ position: 'absolute', top: 158, left: 90, fontSize: 24, fontWeight: 800, color: 'rgba(255,255,255,.7)' }}>{AVISO}</div>
      )}
      <Audio src={staticFile('voz.wav')} />
      <Efectos data={data} />
    </AbsoluteFill>
  );
};

const Raiz: React.FC = () => (
  <Composition
    id="ReelVideo"
    component={ReelVideo}
    width={W}
    height={H}
    fps={FPS}
    durationInFrames={1}
    defaultProps={{ data: VACIO }}
    calculateMetadata={async () => {
      const res = await fetch(staticFile('captions.json'));
      if (!res.ok) throw new Error('Falta public/captions.json: ejecuta antes "python generar_voz.py".');
      const data: Datos = await res.json();
      return { durationInFrames: Math.ceil(data.duration * FPS), props: { data } };
    }}
  />
);

registerRoot(Raiz);
