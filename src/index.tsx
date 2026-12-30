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
  card: '#171F4D',
  line: '#3C478A',
  text: '#F7F8FF',
  muted: '#AEB6E8',
  accent: '#FFD23F',
  mint: '#3EF0B0',
  red: '#FF5C7A',
};

type Word = {text: string; start: number; end: number; highlight: boolean};
type Page = {start: number; end: number; words: Word[]};
type Data = {duration: number; scenes: {start: number; end: number}[]; pages: Page[]};
type Props = {data: Data | null};

const CLAMP = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

// Entrada con resorte; "delay" en frames.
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
        transform: `translateY(${(1 - p) * 70}px) scale(${0.85 + p * 0.15})`,
      }}
    >
      {children}
    </div>
  );
};

const Background: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{background: `linear-gradient(165deg, ${C.bg} 20%, ${C.bg2} 100%)`}}>
      <svg width="1080" height="1920" viewBox="0 0 1080 1920">
        <defs>
          <pattern id="grid" width="72" height="72" patternUnits="userSpaceOnUse">
            <path d="M72 0H0V72" fill="none" stroke="#fff" strokeOpacity="0.045" strokeWidth="2" />
          </pattern>
        </defs>
        <rect width="1080" height="1920" fill="url(#grid)" />
        {new Array(45).fill(0).map((_, i) => {
          const speed = 0.4 + random(`s${i}`) * 1.2;
          const y = (((random(`y${i}`) * 1920 - frame * speed) % 1920) + 1920) % 1920;
          return (
            <circle
              key={i}
              cx={random(`x${i}`) * 1080 + Math.sin(frame / 40 + i) * 18}
              cy={y}
              r={2 + random(`r${i}`) * 4}
              fill={i % 5 === 0 ? C.accent : C.muted}
              opacity={0.15 + random(`o${i}`) * 0.3}
            />
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

const Title: React.FC<{children: React.ReactNode}> = ({children}) => (
  <Pop style={{fontSize: 68, fontWeight: 800, textAlign: 'center', lineHeight: 1.15}}>{children}</Pop>
);

const card: React.CSSProperties = {
  background: C.card,
  border: `3px solid ${C.line}`,
  borderRadius: 36,
  boxSizing: 'border-box',
};

const Stage: React.FC<{children: React.ReactNode}> = ({children}) => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        position: 'absolute',
        top: 180,
        left: 90,
        width: 900,
        height: 1010,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 40,
        opacity: interpolate(frame, [0, 8], [0, 1], CLAMP),
      }}
    >
      {children}
    </div>
  );
};

type SceneProps = {length: number};

const Hook: React.FC<SceneProps> = ({length}) => {
  const frame = useCurrentFrame();
  const strike = interpolate(frame, [length * 0.6, length * 0.75], [0, 1], CLAMP);
  return (
    <Stage>
      <Title>Videos virales desde tu teléfono</Title>
      <Pop delay={6}>
        <svg width="380" height="620" viewBox="0 0 380 620">
          <rect x="8" y="8" width="364" height="604" rx="56" fill={C.card} stroke={C.text} strokeWidth="10" />
          <rect x="135" y="30" width="110" height="24" rx="12" fill={C.text} />
          <circle cx="190" cy="250" r={82 + Math.sin(frame / 8) * 6} fill={C.accent} />
          <path d="M165 205L235 250L165 295Z" fill={C.bg} />
          <text x="190" y="460" textAnchor="middle" fill={C.text} fontSize="92" fontWeight="800" fontFamily={FONT}>
            9:16
          </text>
        </svg>
      </Pop>
      <Pop delay={Math.round(length * 0.45)}>
        <div style={{...card, position: 'relative', padding: '26px 48px', fontSize: 46, color: C.muted}}>
          Herramientas caras cada mes
          <div
            style={{position: 'absolute', left: 30, top: '50%', height: 12, borderRadius: 6, background: C.red, width: `calc((100% - 60px) * ${strike})`}}
          />
        </div>
      </Pop>
    </Stage>
  );
};

const Tools: React.FC<SceneProps> = ({length}) => {
  const steps = [
    {name: 'Gemini', detail: 'Idea y guion', at: 0.03, color: C.mint},
    {name: 'Claude o Antigravity', detail: 'Código de Remotion', at: 0.38, color: C.accent},
    {name: 'Voz y subtítulos', detail: 'Sincronizados', at: 0.75, color: C.red},
  ];
  return (
    <Stage>
      <Title>Tu fábrica de videos</Title>
      {steps.map((s, i) => (
        <Pop key={s.name} delay={Math.round(length * s.at)}>
          <div style={{...card, width: 900, height: 220, padding: '0 44px', display: 'flex', alignItems: 'center', gap: 40}}>
            <div
              style={{width: 120, height: 120, borderRadius: 60, background: s.color, color: C.bg, fontSize: 68, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}
            >
              {i + 1}
            </div>
            <div>
              <div style={{fontSize: 56, fontWeight: 800}}>{s.name}</div>
              <div style={{fontSize: 42, color: C.muted, marginTop: 12}}>{s.detail}</div>
            </div>
          </div>
        </Pop>
      ))}
    </Stage>
  );
};

const Cloud: React.FC<SceneProps> = ({length}) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [length * 0.25, length * 0.8], [0, 1], CLAMP);
  return (
    <Stage>
      <Title>Render en la nube</Title>
      <Pop delay={5}>
        <svg width="620" height="400" viewBox="0 0 620 400">
          <path
            d="M150 340C70 340 30 285 30 232C30 175 75 135 135 138C150 70 215 30 290 30C375 30 440 85 450 155C530 148 590 190 590 255C590 305 550 340 490 340Z"
            fill={C.card}
            stroke={C.text}
            strokeWidth="10"
          />
          <g transform={`translate(310 220) rotate(${frame * 3})`}>
            <circle r="52" fill="none" stroke={C.accent} strokeWidth="26" />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
              <rect key={a} x="-13" y="-90" width="26" height="32" rx="6" fill={C.accent} transform={`rotate(${a})`} />
            ))}
          </g>
        </svg>
      </Pop>
      <Pop delay={Math.round(length * 0.2)}>
        <div style={{...card, width: 900, padding: 46}}>
          <div style={{display: 'flex', justifyContent: 'space-between', fontSize: 46, fontWeight: 800}}>
            <span>GitHub Actions</span>
            <span style={{color: C.mint}}>{Math.round(progress * 100)}%</span>
          </div>
          <div style={{height: 34, borderRadius: 17, background: C.bg, marginTop: 30, overflow: 'hidden'}}>
            <div style={{height: '100%', width: `${progress * 100}%`, background: C.mint}} />
          </div>
          <div style={{fontSize: 42, color: C.muted, marginTop: 30}}>out/reel.mp4 en 1080x1920</div>
        </div>
      </Pop>
    </Stage>
  );
};

const Offer: React.FC<SceneProps> = ({length}) => (
  <Stage>
    <Title>Guía paso a paso con capturas reales</Title>
    <Pop delay={Math.round(length * 0.35)}>
      <div style={{...card, width: 900, padding: '56px 40px', textAlign: 'center', borderColor: C.accent}}>
        <div style={{fontSize: 140, fontWeight: 800, color: C.accent}}>3.000 Bs</div>
        <div style={{fontSize: 48, color: C.muted, margin: '14px 0'}}>o</div>
        <div style={{fontSize: 100, fontWeight: 800}}>3 USDT</div>
        <div style={{fontSize: 46, color: C.muted, marginTop: 20}}>por Binance</div>
      </div>
    </Pop>
    <Pop delay={Math.round(length * 0.75)}>
      <div style={{background: C.red, color: C.bg, borderRadius: 60, padding: '28px 60px', fontSize: 52, fontWeight: 800}}>
        Disponible solo por 7 días
      </div>
    </Pop>
  </Stage>
);

const CallToAction: React.FC<SceneProps> = ({length}) => {
  const frame = useCurrentFrame();
  const pulse = 1 + Math.sin(frame / 5) * 0.03;
  return (
    <Stage>
      <Title>Arma tu propio sistema</Title>
      <Pop delay={8}>
        <svg width="360" height="360" viewBox="0 0 360 360">
          <circle cx="180" cy="180" r="166" fill={C.card} stroke={C.mint} strokeWidth="12" />
          <path
            d="M95 185L155 245L270 125"
            fill="none"
            stroke={C.mint}
            strokeWidth="34"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="260"
            strokeDashoffset={interpolate(frame, [15, 45], [260, 0], CLAMP)}
          />
        </svg>
      </Pop>
      <Pop delay={Math.round(length * 0.5)}>
        <div style={{transform: `scale(${pulse})`, background: C.accent, color: C.bg, borderRadius: 40, padding: '38px 80px', fontSize: 72, fontWeight: 800}}>
          Escríbeme ahora
        </div>
      </Pop>
      <Pop delay={Math.round(length * 0.65)}>
        <div style={{display: 'flex', gap: 18}}>
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <div key={d} style={{...card, width: 100, height: 110, borderRadius: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 52, fontWeight: 800}}>
              {d}
            </div>
          ))}
        </div>
      </Pop>
      <Pop delay={Math.round(length * 0.75)} style={{fontSize: 44, color: C.muted}}>
        Antes de que cierren los 7 días
      </Pop>
    </Stage>
  );
};

const SCENES: React.FC<SceneProps>[] = [Hook, Tools, Cloud, Offer, CallToAction];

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
      <Background />
      {data.scenes.map((scene, i) => {
        const Scene = SCENES[i];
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
      <Audio src={staticFile('voz.mp3')} />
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
    id="Video"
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
