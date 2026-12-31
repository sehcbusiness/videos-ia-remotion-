import React from 'react';
import {
  AbsoluteFill,
  Audio,
  CalculateMetadataFunction,
  Composition,
  interpolate,
  random,
  registerRoot,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

const FPS = 30;
const FONT = "Arial, 'Liberation Sans', 'DejaVu Sans', sans-serif";
const C = {
  bg: '#0B1030',
  bg2: '#2A1458',
  cream: '#FFF6EA',
  creamCard: '#FFFFFF',
  inkDark: '#14131A',
  card: '#171F4D',
  line: '#3C478A',
  text: '#F7F8FF',
  muted: '#AEB6E8',
  accent: '#FFD23F',
  orange: '#FF6B2B',
  mint: '#3EF0B0',
  red: '#FF5C7A',
};

type Word = {text: string; start: number; end: number; highlight: boolean};
type Page = {start: number; end: number; words: Word[]};
type Data = {duration: number; scenes: {start: number; end: number}[]; pages: Page[]};
type Props = {data: Data | null};

const CLAMP = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

const usePop = (delay = 0) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return spring({frame: frame - delay, fps, config: {damping: 14, stiffness: 120}});
};

const Pop: React.FC<{delay?: number; children: React.ReactNode; style?: React.CSSProperties}> = ({
  delay = 0,
  children,
  style,
}) => {
  const p = usePop(delay);
  return (
    <div
      style={{
        ...style,
        opacity: interpolate(p, [0, 0.6], [0, 1], CLAMP),
        transform: `translateY(${(1 - p) * 70}px) scale(${0.86 + p * 0.14})`,
      }}
    >
      {children}
    </div>
  );
};

const Background: React.FC<{variant?: 'dark' | 'warm'}> = ({variant = 'dark'}) => {
  const frame = useCurrentFrame();
  const bgGradient =
    variant === 'warm'
      ? `linear-gradient(165deg, ${C.cream} 0%, #FFE4C4 100%)`
      : `linear-gradient(165deg, ${C.bg} 20%, ${C.bg2} 100%)`;

  return (
    <AbsoluteFill style={{background: bgGradient}}>
      <svg width="1080" height="1920" viewBox="0 0 1080 1920">
        <defs>
          <pattern id="grid" width="72" height="72" patternUnits="userSpaceOnUse">
            <path
              d="M72 0H0V72"
              fill="none"
              stroke={variant === 'warm' ? '#14131A' : '#FFFFFF'}
              strokeOpacity={variant === 'warm' ? '0.04' : '0.045'}
              strokeWidth="2"
            />
          </pattern>
        </defs>
        <rect width="1080" height="1920" fill="url(#grid)" />
        {new Array(40).fill(0).map((_, i) => {
          const speed = 0.4 + random(`s${i}`) * 1.1;
          const y = (((random(`y${i}`) * 1920 - frame * speed) % 1920) + 1920) % 1920;
          return (
            <circle
              key={i}
              cx={random(`x${i}`) * 1080 + Math.sin(frame / 40 + i) * 18}
              cy={y}
              r={2 + random(`r${i}`) * 4}
              fill={variant === 'warm' ? C.orange : i % 5 === 0 ? C.accent : C.muted}
              opacity={variant === 'warm' ? 0.12 : 0.15 + random(`o${i}`) * 0.28}
            />
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

const Title: React.FC<{children: React.ReactNode; color?: string}> = ({children, color = C.text}) => (
  <Pop style={{fontSize: 66, fontWeight: 800, textAlign: 'center', lineHeight: 1.15, color}}>
    {children}
  </Pop>
);

const card: React.CSSProperties = {
  background: C.card,
  border: `3px solid ${C.line}`,
  borderRadius: 36,
  boxSizing: 'border-box',
};

const warmCard: React.CSSProperties = {
  background: C.creamCard,
  border: '3px solid rgba(20, 19, 26, 0.12)',
  borderRadius: 36,
  boxShadow: '0 18px 40px rgba(20, 19, 26, 0.08)',
  boxSizing: 'border-box',
  color: C.inkDark,
};

const Stage: React.FC<{children: React.ReactNode}> = ({children}) => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        position: 'absolute',
        top: 165,
        left: 90,
        width: 900,
        height: 1030,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 36,
        opacity: interpolate(frame, [0, 8], [0, 1], CLAMP),
      }}
    >
      {children}
    </div>
  );
};

const PagoMovilIcon: React.FC = () => (
  <svg width="84" height="84" viewBox="0 0 84 84">
    <rect x="6" y="6" width="72" height="72" rx="22" fill="#1E6BFF" />
    <rect x="26" y="18" width="32" height="48" rx="6" fill="none" stroke="#FFFFFF" strokeWidth="4.5" />
    <circle cx="42" cy="57" r="3" fill="#FFFFFF" />
    <path d="M33 31H51M33 40H46" stroke="#FFD23F" strokeWidth="4.5" strokeLinecap="round" />
  </svg>
);

const BinanceIcon: React.FC = () => (
  <svg width="84" height="84" viewBox="0 0 84 84">
    <rect x="6" y="6" width="72" height="72" rx="22" fill="#181A20" />
    <path d="M42 18L53 29L42 40L31 29L42 18Z" fill="#F3BA2F" />
    <path d="M42 44L53 55L42 66L31 55L42 44Z" fill="#F3BA2F" />
    <path d="M20 36L27 43L20 50L13 43L20 36Z" fill="#F3BA2F" />
    <path d="M64 36L71 43L64 50L57 43L64 36Z" fill="#F3BA2F" />
  </svg>
);

type SceneProps = {length: number};

const Hook: React.FC<SceneProps> = ({length}) => {
  const frame = useCurrentFrame();
  const strike = interpolate(frame, [length * 0.55, length * 0.72], [0, 1], CLAMP);
  return (
    <Stage>
      <Background variant="dark" />
      <Title>Miles de dólares con IA</Title>
      <Pop delay={6}>
        <svg width="360" height="560" viewBox="0 0 380 620">
          <rect x="8" y="8" width="364" height="604" rx="56" fill={C.card} stroke={C.text} strokeWidth="10" />
          <rect x="135" y="30" width="110" height="24" rx="12" fill={C.text} />
          <circle cx="190" cy="245" r={80 + Math.sin(frame / 8) * 6} fill={C.accent} />
          <path d="M165 200L235 245L165 290Z" fill={C.bg} />
          <text x="190" y="455" textAnchor="middle" fill={C.text} fontSize="92" fontWeight="800" fontFamily={FONT}>
            9:16
          </text>
        </svg>
      </Pop>
      <Pop delay={Math.round(length * 0.4)}>
        <div style={{...card, position: 'relative', padding: '24px 44px', fontSize: 44, color: C.muted}}>
          Seguir sin arrancar hoy
          <div
            style={{
              position: 'absolute',
              left: 28,
              top: '50%',
              height: 11,
              borderRadius: 6,
              background: C.red,
              width: `calc((100% - 56px) * ${strike})`,
            }}
          />
        </div>
      </Pop>
    </Stage>
  );
};

const Tools: React.FC<SceneProps> = ({length}) => {
  const steps = [
    {name: '100% explicativa', detail: 'Videos con IA y animaciones', at: 0.04, badge: 'GUÍA', color: C.orange},
    {name: 'Todo desde tu celular', detail: 'Herramientas gratuitas', at: 0.36, badge: 'GRATIS', color: '#16A34A'},
    {name: 'Único gasto: la guía', detail: 'Sin suscripciones ocultas', at: 0.68, badge: 'CLARO', color: '#1E6BFF'},
  ];
  return (
    <Stage>
      <Background variant="warm" />
      <Title color={C.inkDark}>Crea desde tu celular</Title>
      {steps.map((s) => (
        <Pop key={s.name} delay={Math.round(length * s.at)}>
          <div style={{...warmCard, width: 900, height: 215, padding: '0 40px', display: 'flex', alignItems: 'center', gap: 32}}>
            <div
              style={{
                padding: '14px 22px',
                borderRadius: 24,
                background: s.color,
                color: '#FFFFFF',
                fontSize: 30,
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              {s.badge}
            </div>
            <div>
              <div style={{fontSize: 52, fontWeight: 800, color: C.inkDark}}>{s.name}</div>
              <div style={{fontSize: 38, color: '#4B4856', marginTop: 8}}>{s.detail}</div>
            </div>
          </div>
        </Pop>
      ))}
    </Stage>
  );
};

const Offer: React.FC<SceneProps> = ({length}) => (
  <Stage>
    <Background variant="dark" />
    <Title>Si estás en Venezuela</Title>
    <Pop delay={Math.round(length * 0.15)}>
      <div style={{...card, width: 900, padding: '34px 40px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderColor: C.accent}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 28}}>
          <PagoMovilIcon />
          <div>
            <div style={{fontSize: 36, color: C.muted}}>Pago Móvil</div>
            <div style={{fontSize: 68, fontWeight: 800, color: C.accent}}>3.000 Bs</div>
          </div>
        </div>
      </div>
    </Pop>
    <Pop delay={Math.round(length * 0.45)}>
      <div style={{...card, width: 900, padding: '34px 40px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderColor: C.mint}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 28}}>
          <BinanceIcon />
          <div>
            <div style={{fontSize: 36, color: C.muted}}>Binance</div>
            <div style={{fontSize: 68, fontWeight: 800, color: C.mint}}>3 USDT</div>
          </div>
        </div>
      </div>
    </Pop>
    <Pop delay={Math.round(length * 0.7)}>
      <div style={{fontSize: 40, color: C.muted, textAlign: 'center'}}>Elige la opción que prefieras</div>
    </Pop>
  </Stage>
);

const CallToAction: React.FC<SceneProps> = ({length}) => {
  const frame = useCurrentFrame();
  const pulse = 1 + Math.sin(frame / 5) * 0.03;
  return (
    <Stage>
      <Background variant="warm" />
      <Title color={C.inkDark}>Arranca hoy mismo</Title>
      <Pop delay={Math.round(length * 0.15)}>
        <div
          style={{
            ...warmCard,
            width: 900,
            padding: '44px 40px',
            textAlign: 'center',
            borderColor: C.orange,
          }}
        >
          <div style={{fontSize: 42, color: '#4B4856', marginBottom: 24}}>Comenta la palabra</div>
          <div
            style={{
              transform: `scale(${pulse})`,
              display: 'inline-block',
              background: C.orange,
              color: '#FFFFFF',
              borderRadius: 32,
              padding: '24px 68px',
              fontSize: 78,
              fontWeight: 900,
              letterSpacing: 3,
            }}
          >
            GUÍA
          </div>
        </div>
      </Pop>
      <Pop delay={Math.round(length * 0.5)}>
        <div style={{fontSize: 44, fontWeight: 700, color: C.inkDark, textAlign: 'center'}}>
          O revisa el enlace de mi perfil
        </div>
      </Pop>
    </Stage>
  );
};

const SCENES: React.FC<SceneProps>[] = [Hook, Tools, Offer, CallToAction];

const Captions: React.FC<{pages: Page[]}> = ({pages}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const time = frame / fps;
  const page = pages.find((p) => time >= p.start && time < p.end);
  if (!page) {
    return null;
  }
  const enter = spring({frame: frame - Math.round(page.start * fps), fps, config: {damping: 16, stiffness: 200}});

  return (
    <div style={{position: 'absolute', top: 1240, left: 90, width: 900, height: 290, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
      <div
        style={{display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: 22, rowGap: 10, transform: `scale(${0.9 + enter * 0.1})`}}
      >
        {page.words.map((w, i) => {
          const next = page.words[i + 1];
          const active = time >= w.start && time < (next ? next.start : page.end);
          return (
            <span
              key={`${w.start}-${i}`}
              style={{
                fontSize: 76,
                fontWeight: 900,
                lineHeight: 1.15,
                padding: '2px 12px',
                borderRadius: 16,
                background: active ? C.accent : 'transparent',
                color: active ? C.bg : w.highlight ? C.accent : C.text,
                textShadow: active ? 'none' : '0 6px 18px rgba(0,0,0,0.85)',
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};

const Video: React.FC<Props> = ({data}) => {
  const {fps, durationInFrames} = useVideoConfig();
  if (!data) {
    return null;
  }
  return (
    <AbsoluteFill style={{fontFamily: FONT, color: C.text}}>
      <Background variant="dark" />
      {data.scenes.map((scene, i) => {
        const Scene = SCENES[i % SCENES.length];
        const from = Math.round(scene.start * fps);
        const next = data.scenes[i + 1];
        const length = Math.max(1, (next ? Math.round(next.start * fps) : durationInFrames) - from);
        return (
          <Sequence key={scene.start} from={from} durationInFrames={length}>
            <Scene length={length} />
          </Sequence>
        );
      })}
      <Captions pages={data.pages} />
      <Audio src={staticFile('voz.wav')} />
    </AbsoluteFill>
  );
};

// La duración sale del JSON que genera generar_voz.py.
const calculateMetadata: CalculateMetadataFunction<Props> = async ({props}) => {
  const response = await fetch(staticFile('captions.json'));
  if (!response.ok) {
    throw new Error('Falta public/captions.json: ejecuta "python generar_voz.py" antes del render.');
  }
  const data = (await response.json()) as Data;
  return {
    durationInFrames: Math.ceil((data.duration + 0.3) * FPS),
    props: {...props, data},
  };
};

const Root: React.FC = () => (
  <Composition
    id="ReelVideo"
    component={Video}
    width={1080}
    height={1920}
    fps={FPS}
    durationInFrames={38 * FPS}
    defaultProps={{data: null}}
    calculateMetadata={calculateMetadata}
  />
);

registerRoot(Root);
