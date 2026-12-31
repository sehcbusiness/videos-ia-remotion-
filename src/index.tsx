import React, {useEffect, useState} from 'react';
import {
  AbsoluteFill,
  Audio,
  CalculateMetadataFunction,
  Composition,
  continueRender,
  delayRender,
  interpolate,
  registerRoot,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

const FPS = 30;

type Word = {text: string; start: number; end: number; highlight: boolean};
type Page = {start: number; end: number; words: Word[]};
type CaptionData = {
  duration: number;
  scenes: {start: number; end: number}[];
  pages: Page[];
};
type ReelProps = {data: CaptionData | null};

/* ---------- Estilo ---------- */

const DISPLAY = '"Anton", "Oswald", Impact, sans-serif';
const SERIF = '"Playfair Display", Georgia, serif';
const SANS = '"Inter", Helvetica, Arial, sans-serif';

type Theme = {bg: string; ink: string; soft: string; accent: string; glow: string};

const THEMES: Theme[] = [
  {bg: '#171238', ink: '#FFFFFF', soft: '#C9C4EC', accent: '#FF8A5B', glow: '#5B3FD9'},
  {bg: '#EEF0FF', ink: '#171238', soft: '#4B4675', accent: '#4A2FD6', glow: '#B9AEFF'},
  {bg: '#073B35', ink: '#FFFFFF', soft: '#BFE3D8', accent: '#7CF2C0', glow: '#117A66'},
  {bg: '#3B1FB0', ink: '#FFFFFF', soft: '#DCD5FF', accent: '#FFD1A8', glow: '#8B5CF6'},
];

const useFonts = () => {
  const [handle] = useState(() => delayRender('Cargando fuentes'));

  useEffect(() => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        continueRender(handle);
      }
    };
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@500;700&family=Playfair+Display:ital,wght@1,600&display=swap';
    link.onload = () => {
      const sample = 'GUÍA Venezuela bolívares ¿está? 0123';
      Promise.all([
        document.fonts.load('400 100px "Anton"', sample),
        document.fonts.load('italic 600 60px "Playfair Display"', sample),
        document.fonts.load('500 40px "Inter"', sample),
        document.fonts.load('700 40px "Inter"', sample),
      ]).then(finish, finish);
    };
    link.onerror = finish; // si falla la red, usa las fuentes de respaldo
    document.head.appendChild(link);
    const timeout = window.setTimeout(finish, 15000);
    return () => window.clearTimeout(timeout);
  }, [handle]);
};

/* ---------- Sincronización ---------- */

const clean = (t: string) =>
  t.toLowerCase().replace(/[¿?¡!.,;:]/g, '').trim();

// Segundo en que se dice `word` (opcionalmente, precedida por `prev`)
const cue = (words: Word[], word: string, fallback: number, prev?: string) => {
  const i = words.findIndex(
    (w, n) =>
      clean(w.text) === clean(word) &&
      (!prev || (n > 0 && clean(words[n - 1].text) === clean(prev))),
  );
  return i >= 0 ? words[i].start : fallback;
};

// Frases cortas: máximo 4 palabras y corte en la puntuación
const toPhrases = (words: Word[]): Word[][] => {
  const out: Word[][] = [];
  let current: Word[] = [];
  words.forEach((w, i) => {
    current.push(w);
    const punctuation = /[.,?!]$/.test(w.text);
    const nextEnds = /[.,?!]$/.test(words[i + 1]?.text ?? '');
    const full = current.length >= 4 && !nextEnds;
    if (punctuation || full || current.length >= 5 || i === words.length - 1) {
      out.push(current);
      current = [];
    }
  });
  return out;
};

/* ---------- Piezas ---------- */

const Reveal: React.FC<{
  at: number;
  children: React.ReactNode;
  from?: 'up' | 'left' | 'zoom';
  style?: React.CSSProperties;
}> = ({at, children, from = 'up', style}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const p = spring({
    frame: frame - Math.round(at * fps),
    fps,
    config: {damping: 16, stiffness: 120, mass: 0.8},
  });
  const transform =
    from === 'left'
      ? `translateX(${(1 - p) * -90}px)`
      : from === 'zoom'
        ? `scale(${0.7 + p * 0.3})`
        : `translateY(${(1 - p) * 60}px)`;
  return (
    <div style={{opacity: Math.min(1, Math.max(0, p)), transform, ...style}}>
      {children}
    </div>
  );
};

const big = (size: number, color: string): React.CSSProperties => ({
  fontFamily: DISPLAY,
  fontSize: size,
  lineHeight: 1.08,
  textTransform: 'uppercase',
  color,
});
const elegant = (size: number, color: string): React.CSSProperties => ({
  fontFamily: SERIF,
  fontStyle: 'italic',
  fontWeight: 600,
  fontSize: size,
  lineHeight: 1.2,
  color,
});
const plain = (size: number, color: string): React.CSSProperties => ({
  fontFamily: SANS,
  fontWeight: 500,
  fontSize: size,
  lineHeight: 1.35,
  color,
});

const Background: React.FC<{theme: Theme}> = ({theme}) => {
  const frame = useCurrentFrame();
  const x = Math.sin(frame / 70) * 90;
  const y = Math.cos(frame / 90) * 70;
  return (
    <AbsoluteFill style={{backgroundColor: theme.bg, overflow: 'hidden'}}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 85% 12%, ${theme.glow} 0%, transparent 48%), radial-gradient(circle at 5% 88%, ${theme.glow} 0%, transparent 42%)`,
          transform: `translate(${x}px, ${y}px) scale(1.25)`,
          opacity: 0.75,
        }}
      />
    </AbsoluteFill>
  );
};

// Zona segura para reels: deja libre la parte de arriba y la de los subtítulos
const Layout: React.FC<{children: React.ReactNode}> = ({children}) => (
  <AbsoluteFill
    style={{
      padding: '190px 90px 500px',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      gap: 36,
    }}
  >
    {children}
  </AbsoluteFill>
);

type IconName = 'phone' | 'tools' | 'guide' | 'mobilePay' | 'coin' | 'comment' | 'link';

const Icon: React.FC<{name: IconName; color: string; size?: number}> = ({
  name,
  color,
  size = 72,
}) => {
  const paths: Record<IconName, React.ReactNode> = {
    phone: (
      <>
        <rect x="6" y="2" width="12" height="20" rx="3" />
        <path d="M10 18h4" />
      </>
    ),
    tools: <path d="M14 7a4 4 0 0 0 5 5l-9 9-4-4 9-9M14 7a4 4 0 0 1 5-4l-2 3 2 2 3-2a4 4 0 0 1-3 6" />,
    guide: <path d="M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zm0 0v14" />,
    mobilePay: (
      <>
        <rect x="4" y="2" width="11" height="20" rx="3" />
        <path d="M11 12h10m-3-3 3 3-3 3" />
      </>
    ),
    coin: (
      <>
        <circle cx="12" cy="12" r="10" />
        <path d="M7 8h10M12 8v10" />
        <ellipse cx="12" cy="11.5" rx="6" ry="1.8" />
      </>
    ),
    comment: <path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5z" />,
    link: <path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1m2 4a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" />,
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{flexShrink: 0}}
    >
      {paths[name]}
    </svg>
  );
};

const card: React.CSSProperties = {
  backgroundColor: '#FFFFFF',
  borderRadius: 40,
  padding: '44px 48px',
  display: 'flex',
  alignItems: 'center',
  gap: 36,
  boxShadow: '0 30px 60px rgba(20, 10, 60, 0.18)',
};

/* ---------- Escenas ---------- */

type SceneProps = {theme: Theme; words: Word[]; start: number; end: number};

const Hook: React.FC<SceneProps> = ({theme, words}) => {
  const {fps} = useVideoConfig();
  const t = useCurrentFrame() / fps;
  const contrast = cue(words, 'todavía', 4.5);
  const cheer = cue(words, 'No', 8);

  if (t >= cheer) {
    return (
      <Layout>
        <Reveal at={cheer} from="zoom" style={{textAlign: 'center'}}>
          <div style={elegant(100, theme.soft)}>No pierdas</div>
          <div style={big(230, theme.ink)}>las ganas</div>
        </Reveal>
      </Layout>
    );
  }

  return (
    <Layout>
      <Reveal at={0}>
        <div style={elegant(58, theme.soft)}>¿Ves cómo la gente está haciendo</div>
      </Reveal>
      <Reveal at={cue(words, 'miles', 1.2)} from="left">
        <div style={big(190, theme.accent)}>miles de dólares</div>
      </Reveal>
      <Reveal at={cue(words, 'creando', 2.2)}>
        <div style={plain(54, theme.ink)}>creando videos con inteligencia artificial</div>
      </Reveal>
      <Reveal at={contrast} style={{...card, marginTop: 40, display: 'block'}}>
        <div style={elegant(56, '#4B4675')}>y tú todavía sigues</div>
        <div style={big(92, '#171238')}>sin hacer ninguno?</div>
      </Reveal>
    </Layout>
  );
};

const Guide: React.FC<SceneProps> = ({theme, words, start}) => {
  const {fps} = useVideoConfig();
  const t = useCurrentFrame() / fps;
  const second = cue(words, 'Todo', start + 7);

  if (t < second) {
    return (
      <Layout>
        <Reveal at={start}>
          <div style={elegant(70, theme.soft)}>Aquí tienes una guía</div>
        </Reveal>
        <Reveal at={cue(words, 'cien', start + 0.8)} from="zoom">
          <div style={big(330, theme.accent)}>100%</div>
          <div style={big(150, theme.ink)}>explicativa</div>
        </Reveal>
        <Reveal at={cue(words, 'crear', start + 2.5)}>
          <div style={plain(58, theme.ink)}>para crear tus videos con inteligencia artificial</div>
        </Reveal>
        <Reveal at={cue(words, 'animaciones', start + 5)} from="left">
          <div style={elegant(82, theme.accent)}>y animaciones gratuitas</div>
        </Reveal>
      </Layout>
    );
  }

  const rows: {icon: IconName; text: string; at: number}[] = [
    {icon: 'phone', text: 'Todo desde tu celular', at: second},
    {icon: 'tools', text: 'Con herramientas gratis', at: cue(words, 'herramientas', second + 1.2)},
    {icon: 'guide', text: 'Lo único que pagas es la guía', at: cue(words, 'único', second + 3)},
  ];

  return (
    <Layout>
      {rows.map((r) => (
        <Reveal key={r.icon} at={r.at} from="left" style={{...card, minHeight: 190}}>
          <Icon name={r.icon} color={theme.accent} size={96} />
          <div style={{...plain(54, '#171238'), fontWeight: 700}}>{r.text}</div>
        </Reveal>
      ))}
    </Layout>
  );
};

const PriceCard: React.FC<{
  at: number;
  icon: IconName;
  amount: string;
  unit: string;
  method: string;
}> = ({at, icon, amount, unit, method}) => (
  <Reveal at={at} style={{...card, padding: '56px 48px'}}>
    <Icon name={icon} color="#0B7A5E" size={120} />
    <div>
      <div style={{display: 'flex', alignItems: 'baseline', gap: 20}}>
        <span style={big(150, '#073B35')}>{amount}</span>
        <span style={big(72, '#0B7A5E')}>{unit}</span>
      </div>
      <div style={plain(46, '#35544E')}>{method}</div>
    </div>
  </Reveal>
);

const Offer: React.FC<SceneProps> = ({theme, words, start}) => (
  <Layout>
    <Reveal at={start}>
      <div style={elegant(64, theme.soft)}>Y lo mejor:</div>
    </Reveal>
    <Reveal at={cue(words, 'Venezuela', start + 1)} from="left">
      <div style={big(104, theme.ink)}>si estás en Venezuela</div>
    </Reveal>
    <Reveal at={cue(words, 'cuesta', start + 2)}>
      <div style={plain(52, theme.soft)}>la guía cuesta solo</div>
    </Reveal>
    <PriceCard
      at={cue(words, 'tres', start + 3)}
      icon="mobilePay"
      amount="3.000"
      unit="Bs"
      method="por Pago Móvil"
    />
    <PriceCard
      at={cue(words, 'tres', start + 6, 'o')}
      icon="coin"
      amount="3"
      unit="USDT"
      method="si pagas por Binance"
    />
  </Layout>
);

const CallToAction: React.FC<SceneProps> = ({theme, words, start}) => (
  <Layout>
    <Reveal at={start}>
      <div style={elegant(72, theme.soft)}>Si quieres la guía,</div>
    </Reveal>
    <Reveal at={cue(words, 'comenta', start + 1)} from="zoom" style={{...card, display: 'block', textAlign: 'center'}}>
      <div style={{display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 24}}>
        <Icon name="comment" color="#3B1FB0" />
        <span style={plain(52, '#4B4675')}>comenta la palabra</span>
      </div>
      <div style={{...big(290, '#3B1FB0'), marginTop: 20}}>GUÍA</div>
    </Reveal>
    <Reveal at={cue(words, 'revisa', start + 3)} from="left">
      <div style={{display: 'flex', alignItems: 'center', gap: 28}}>
        <Icon name="link" color={theme.accent} />
        <div style={plain(48, theme.ink)}>o revisa el enlace de mi perfil</div>
      </div>
    </Reveal>
    <Reveal at={cue(words, 'arranca', start + 5)}>
      <div style={big(96, theme.accent)}>y arranca hoy mismo</div>
    </Reveal>
  </Layout>
);

const SCENES: React.FC<SceneProps>[] = [Hook, Guide, Offer, CallToAction];

/* ---------- Subtítulos ---------- */

const Subtitles: React.FC<{phrases: Word[][]; theme: Theme}> = ({phrases, theme}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;

  let index = -1;
  phrases.forEach((p, i) => {
    if (p[0].start <= t) index = i;
  });
  if (index < 0) return null;

  const phrase = phrases[index];
  const opacity = interpolate(
    frame - phrase[0].start * fps,
    [0, 5],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );

  return (
    <div
      style={{
        position: 'absolute',
        left: 110,
        right: 110,
        bottom: 350,
        textAlign: 'center',
        opacity,
        ...plain(46, theme.ink),
      }}
    >
      {phrase.map((w) => w.text).join(' ')}
    </div>
  );
};

/* ---------- Composición ---------- */

const Reel: React.FC<ReelProps> = ({data}) => {
  useFonts();
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  if (!data) return null;

  const words = data.pages.flatMap((p) => p.words);
  const at = (i: number) => data.scenes[i]?.start ?? (data.duration / 4) * i;

  // Cada escena empieza cuando la voz llega a esa parte del guion.
  // "Y" y "Si" se repiten, por eso se buscan junto a la palabra siguiente.
  const before = (first: string, second: string, fallback: number) => {
    const i = words.findIndex(
      (w, n) => clean(w.text) === first && clean(words[n + 1]?.text ?? '') === second,
    );
    return i >= 0 ? words[i].start : fallback;
  };
  const starts = [
    0,
    cue(words, 'Porque', at(1)),
    before('y', 'lo', at(2)),
    before('si', 'quieres', at(3)),
  ];

  let active = 0;
  starts.forEach((s, i) => {
    if (frame >= Math.round(s * fps)) active = i;
  });

  return (
    <AbsoluteFill style={{backgroundColor: THEMES[0].bg}}>
      <Audio src={staticFile('voz.wav')} />
      {SCENES.map((Scene, i) => {
        const from = Math.round(starts[i] * fps);
        const nextFrom = i < 3 ? Math.round(starts[i + 1] * fps) : Infinity;
        // La escena anterior se mantiene debajo mientras entra la siguiente
        if (frame < from || frame >= nextFrom + 10) return null;
        const opacity =
          i === 0
            ? 1
            : interpolate(frame, [from, from + 10], [0, 1], {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
              });
        return (
          <AbsoluteFill key={i} style={{opacity}}>
            <Background theme={THEMES[i]} />
            <Scene
              theme={THEMES[i]}
              words={words}
              start={starts[i]}
              end={i < 3 ? starts[i + 1] : data.duration}
            />
          </AbsoluteFill>
        );
      })}
      <Subtitles phrases={toPhrases(words)} theme={THEMES[active]} />
    </AbsoluteFill>
  );
};

const calculateMetadata: CalculateMetadataFunction<ReelProps> = async ({props}) => {
  const response = await fetch(staticFile('captions.json'));
  if (!response.ok) {
    throw new Error('No se pudo leer public/captions.json. Ejecuta generar_voz.py antes del render.');
  }
  const data = (await response.json()) as CaptionData;
  return {
    durationInFrames: Math.max(1, Math.ceil(data.duration * FPS)),
    props: {...props, data},
  };
};

const RemotionRoot: React.FC = () => (
  <Composition
    id="ReelVideo"
    component={Reel}
    width={1080}
    height={1920}
    fps={FPS}
    durationInFrames={FPS * 38}
    defaultProps={{data: null}}
    calculateMetadata={calculateMetadata}
  />
);

registerRoot(RemotionRoot);
