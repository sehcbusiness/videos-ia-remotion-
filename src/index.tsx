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

const F = {
  sans: "'Inter', 'Montserrat', Arial, 'Liberation Sans', sans-serif",
  condensed: "'Oswald', 'Arial Narrow', Impact, 'Liberation Sans', sans-serif",
  serif: "Georgia, 'Playfair Display', 'Times New Roman', serif",
};

const PALETTE = {
  darkBg: '#0B1030',
  darkBg2: '#23134E',
  creamBg: '#FFF8EE',
  sunBg: '#FFCC29',
  sunBg2: '#FFA81E',
  inkDark: '#14131A',
  inkSoft: '#4A4758',
  inkLight: '#F8F9FF',
  mutedLight: '#B8C0EE',
  cardDark: '#161E4A',
  cardLight: '#FFFFFF',
  lineDark: 'rgba(255,255,255,0.14)',
  lineLight: 'rgba(20,19,26,0.12)',
  gold: '#FFD23F',
  orange: '#FF6422',
  mint: '#22C55E',
  blue: '#1E6BFF',
  binance: '#F3BA2F',
};

type Word = {text: string; start: number; end: number; highlight: boolean};
type Page = {start: number; end: number; words: Word[]};
type Data = {duration: number; scenes: {start: number; end: number}[]; pages: Page[]};
type Props = {data: Data | null};

const CLAMP = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

const usePop = (delay = 0, stiffness = 170, damping = 15) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return spring({frame: frame - delay, fps, config: {damping, stiffness}});
};

const Pop: React.FC<{
  delay?: number;
  yOffset?: number;
  scaleFrom?: number;
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({delay = 0, yOffset = 48, scaleFrom = 0.92, children, style}) => {
  const p = usePop(delay);
  return (
    <div
      style={{
        ...style,
        opacity: interpolate(p, [0, 0.55], [0, 1], CLAMP),
        transform: `translateY(${(1 - p) * yOffset}px) scale(${scaleFrom + p * (1 - scaleFrom)})`,
      }}
    >
      {children}
    </div>
  );
};

const FullScreenBg: React.FC<{mode: 'dark' | 'cream' | 'sun'}> = ({mode}) => {
  const frame = useCurrentFrame();

  if (mode === 'sun') {
    return (
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 50% 42%, ${PALETTE.sunBg} 0%, ${PALETTE.sunBg2} 100%)`,
        }}
      >
        <svg width="1080" height="1920" viewBox="0 0 1080 1920">
          <g transform={`translate(540 820) rotate(${frame * 0.25})`}>
            {new Array(16).fill(0).map((_, i) => (
              <polygon
                key={i}
                points="0,0 -110,-1600 110,-1600"
                fill="#FFFFFF"
                opacity={i % 2 === 0 ? 0.14 : 0.04}
                transform={`rotate(${i * (360 / 16)})`}
              />
            ))}
          </g>
        </svg>
      </AbsoluteFill>
    );
  }

  if (mode === 'cream') {
    return (
      <AbsoluteFill
        style={{
          background: `linear-gradient(180deg, ${PALETTE.creamBg} 0%, #FFF0DB 100%)`,
        }}
      >
        <svg width="1080" height="1920" viewBox="0 0 1080 1920">
          <defs>
            <pattern id="dotsLight" width="44" height="44" patternUnits="userSpaceOnUse">
              <circle cx="8" cy="8" r="3" fill={PALETTE.inkDark} fillOpacity="0.08" />
            </pattern>
          </defs>
          <rect width="1080" height="1920" fill="url(#dotsLight)" />
        </svg>
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(165deg, ${PALETTE.darkBg} 15%, ${PALETTE.darkBg2} 100%)`,
      }}
    >
      <svg width="1080" height="1920" viewBox="0 0 1080 1920">
        <defs>
          <pattern id="gridDark" width="72" height="72" patternUnits="userSpaceOnUse">
            <path d="M72 0H0V72" fill="none" stroke="#FFFFFF" strokeOpacity="0.04" strokeWidth="2" />
          </pattern>
        </defs>
        <rect width="1080" height="1920" fill="url(#gridDark)" />
        {new Array(24).fill(0).map((_, i) => {
          const speed = 0.35 + random(`sp${i}`) * 0.85;
          const y = (((random(`yy${i}`) * 1920 - frame * speed) % 1920) + 1920) % 1920;
          return (
            <circle
              key={i}
              cx={random(`xx${i}`) * 1080}
              cy={y}
              r={2.5 + random(`rr${i}`) * 3.5}
              fill={i % 4 === 0 ? PALETTE.gold : PALETTE.mutedLight}
              opacity={0.18}
            />
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

const PagoMovilBadge: React.FC = () => (
  <svg width="92" height="92" viewBox="0 0 92 92">
    <rect x="4" y="4" width="84" height="84" rx="26" fill={PALETTE.blue} />
    <rect x="29" y="20" width="34" height="52" rx="7" fill="none" stroke="#FFFFFF" strokeWidth="4.5" />
    <circle cx="46" cy="63" r="3.2" fill="#FFFFFF" />
    <path d="M36 34H56M36 44H50" stroke={PALETTE.gold} strokeWidth="4.5" strokeLinecap="round" />
  </svg>
);

const BinanceBadge: React.FC = () => (
  <svg width="92" height="92" viewBox="0 0 92 92">
    <rect x="4" y="4" width="84" height="84" rx="26" fill="#181A20" />
    <path d="M46 20L58 32L46 44L34 32L46 20Z" fill={PALETTE.binance} />
    <path d="M46 48L58 60L46 72L34 60L46 48Z" fill={PALETTE.binance} />
    <path d="M22 39L29 46L22 53L15 46L22 39Z" fill={PALETTE.binance} />
    <path d="M70 39L77 46L70 53L63 46L70 39Z" fill={PALETTE.binance} />
  </svg>
);

type SceneProps = {length: number};

const SceneHook: React.FC<SceneProps> = ({length}) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{padding: '150px 72px', justifyContent: 'space-between', alignItems: 'center'}}>
      <FullScreenBg mode="dark" />
      <Pop delay={2} style={{textAlign: 'center'}}>
        <div
          style={{
            fontFamily: F.condensed,
            fontSize: 104,
            fontWeight: 800,
            lineHeight: 0.98,
            letterSpacing: 1,
            color: PALETTE.inkLight,
          }}
        >
          MILES DE <span style={{color: PALETTE.gold}}>DÓLARES</span>
        </div>
        <div
          style={{
            fontFamily: F.serif,
            fontStyle: 'italic',
            fontSize: 64,
            color: PALETTE.mutedLight,
            marginTop: 10,
          }}
        >
          con inteligencia artificial
        </div>
      </Pop>

      <Pop delay={Math.round(length * 0.22)} style={{width: '100%'}}>
        <div
          style={{
            background: PALETTE.cardDark,
            border: `2px solid ${PALETTE.lineDark}`,
            borderRadius: 36,
            padding: '44px 42px',
            boxShadow: '0 24px 50px rgba(0,0,0,0.32)',
          }}
        >
          <div style={{fontFamily: F.sans, fontSize: 42, fontWeight: 700, color: PALETTE.inkLight, lineHeight: 1.25}}>
            ¿Ves cómo otros avanzan...
          </div>
          <div
            style={{
              fontFamily: F.condensed,
              fontSize: 78,
              fontWeight: 800,
              color: PALETTE.gold,
              marginTop: 12,
              transform: `scale(${1 + Math.sin(frame / 7) * 0.02})`,
              transformOrigin: 'left center',
            }}
          >
            Y TÚ SIGUES IGUAL?
          </div>
        </div>
      </Pop>

      <Pop delay={Math.round(length * 0.55)}>
        <div
          style={{
            background: PALETTE.mint,
            color: PALETTE.inkDark,
            fontFamily: F.condensed,
            fontSize: 54,
            fontWeight: 800,
            padding: '18px 42px',
            borderRadius: 999,
            letterSpacing: 1,
          }}
        >
          ¡NO PIERDAS LAS GANAS!
        </div>
      </Pop>
    </AbsoluteFill>
  );
};

const SceneMethod: React.FC<SceneProps> = ({length}) => {
  const items = [
    {
      tag: 'GUÍA',
      tagBg: PALETTE.orange,
      title: '100% explicativa',
      sub: 'Videos con IA y animaciones',
      fontTitle: F.condensed,
      at: 0.06,
    },
    {
      tag: 'CELULAR',
      tagBg: PALETTE.blue,
      title: 'Todo desde tu teléfono',
      sub: 'Herramientas gratuitas',
      fontTitle: F.sans,
      at: 0.36,
    },
    {
      tag: 'CLARO',
      tagBg: PALETTE.mint,
      title: 'Único gasto: la guía',
      sub: 'Sin pagos mensuales extra',
      fontTitle: F.serif,
      at: 0.66,
    },
  ];

  return (
    <AbsoluteFill style={{padding: '140px 68px', justifyContent: 'center', gap: 34}}>
      <FullScreenBg mode="cream" />
      <Pop delay={2} style={{textAlign: 'center', marginBottom: 8}}>
        <div style={{fontFamily: F.serif, fontStyle: 'italic', fontSize: 54, color: PALETTE.inkSoft}}>
          Paso a paso, sin rodeos
        </div>
        <div
          style={{
            fontFamily: F.condensed,
            fontSize: 96,
            fontWeight: 800,
            color: PALETTE.inkDark,
            lineHeight: 0.98,
          }}
        >
          DESDE TU CELULAR
        </div>
      </Pop>

      {items.map((it) => (
        <Pop key={it.title} delay={Math.round(length * it.at)}>
          <div
            style={{
              background: PALETTE.cardLight,
              border: `2px solid ${PALETTE.lineLight}`,
              borderRadius: 34,
              padding: '32px 36px',
              display: 'flex',
              alignItems: 'center',
              gap: 28,
              boxShadow: '0 16px 36px rgba(20,19,26,0.07)',
            }}
          >
            <div
              style={{
                background: it.tagBg,
                color: '#FFFFFF',
                fontFamily: F.condensed,
                fontSize: 34,
                fontWeight: 800,
                padding: '14px 22px',
                borderRadius: 20,
                flexShrink: 0,
                letterSpacing: 0.8,
              }}
            >
              {it.tag}
            </div>
            <div>
              <div
                style={{
                  fontFamily: it.fontTitle,
                  fontSize: it.fontTitle === F.condensed ? 58 : 48,
                  fontWeight: 800,
                  fontStyle: it.fontTitle === F.serif ? 'italic' : 'normal',
                  color: PALETTE.inkDark,
                  lineHeight: 1.08,
                }}
              >
                {it.title}
              </div>
              <div style={{fontFamily: F.sans, fontSize: 34, color: PALETTE.inkSoft, marginTop: 6}}>
                {it.sub}
              </div>
            </div>
          </div>
        </Pop>
      ))}
    </AbsoluteFill>
  );
};

const SceneVenezuela: React.FC<SceneProps> = ({length}) => (
  <AbsoluteFill style={{padding: '145px 68px', justifyContent: 'center', gap: 34}}>
    <FullScreenBg mode="dark" />
    <Pop delay={2} style={{textAlign: 'center'}}>
      <div style={{fontFamily: F.sans, fontSize: 38, fontWeight: 700, color: PALETTE.mutedLight}}>
        Si estás en
      </div>
      <div
        style={{
          fontFamily: F.condensed,
          fontSize: 102,
          fontWeight: 800,
          color: PALETTE.gold,
          lineHeight: 0.98,
        }}
      >
        VENEZUELA
      </div>
    </Pop>

    <Pop delay={Math.round(length * 0.18)}>
      <div
        style={{
          background: PALETTE.cardDark,
          border: `2px solid ${PALETTE.gold}`,
          borderRadius: 36,
          padding: '34px 38px',
          display: 'flex',
          alignItems: 'center',
          gap: 28,
          boxShadow: '0 20px 44px rgba(0,0,0,0.28)',
        }}
      >
        <PagoMovilBadge />
        <div>
          <div style={{fontFamily: F.sans, fontSize: 34, color: PALETTE.mutedLight}}>Pago Móvil</div>
          <div style={{fontFamily: F.condensed, fontSize: 82, fontWeight: 800, color: PALETTE.gold, lineHeight: 1}}>
            3.000 Bs
          </div>
        </div>
      </div>
    </Pop>

    <Pop delay={Math.round(length * 0.45)}>
      <div
        style={{
          background: PALETTE.cardDark,
          border: `2px solid ${PALETTE.binance}`,
          borderRadius: 36,
          padding: '34px 38px',
          display: 'flex',
          alignItems: 'center',
          gap: 28,
          boxShadow: '0 20px 44px rgba(0,0,0,0.28)',
        }}
      >
        <BinanceBadge />
        <div>
          <div style={{fontFamily: F.sans, fontSize: 34, color: PALETTE.mutedLight}}>Binance</div>
          <div style={{fontFamily: F.condensed, fontSize: 82, fontWeight: 800, color: PALETTE.binance, lineHeight: 1}}>
            3 USDT
          </div>
        </div>
      </div>
    </Pop>
  </AbsoluteFill>
);

const SceneCTA: React.FC<SceneProps> = ({length}) => {
  const frame = useCurrentFrame();
  const pulse = 1 + Math.sin(frame / 6) * 0.035;

  return (
    <AbsoluteFill style={{padding: '150px 68px', justifyContent: 'center', alignItems: 'center', gap: 38}}>
      <FullScreenBg mode="sun" />
      <Pop delay={2} style={{textAlign: 'center'}}>
        <div
          style={{
            fontFamily: F.serif,
            fontStyle: 'italic',
            fontSize: 56,
            color: PALETTE.inkDark,
          }}
        >
          Comenta la palabra
        </div>
      </Pop>

      <Pop delay={Math.round(length * 0.2)}>
        <div
          style={{
            transform: `scale(${pulse})`,
            background: PALETTE.inkDark,
            color: PALETTE.gold,
            fontFamily: F.condensed,
            fontSize: 126,
            fontWeight: 800,
            padding: '26px 76px',
            borderRadius: 42,
            letterSpacing: 4,
            boxShadow: '0 22px 48px rgba(20,19,26,0.25)',
          }}
        >
          GUÍA
        </div>
      </Pop>

      <Pop delay={Math.round(length * 0.45)} style={{textAlign: 'center'}}>
        <div
          style={{
            background: PALETTE.cardLight,
            borderRadius: 32,
            padding: '28px 40px',
            boxShadow: '0 14px 30px rgba(20,19,26,0.12)',
          }}
        >
          <div style={{fontFamily: F.sans, fontSize: 40, fontWeight: 700, color: PALETTE.inkDark}}>
            O ve al enlace de mi perfil
          </div>
          <div
            style={{
              fontFamily: F.condensed,
              fontSize: 56,
              fontWeight: 800,
              color: PALETTE.orange,
              marginTop: 8,
            }}
          >
            ¡Y ARRANCA HOY MISMO!
          </div>
        </div>
      </Pop>
    </AbsoluteFill>
  );
};

const SCENES: React.FC<SceneProps>[] = [SceneHook, SceneMethod, SceneVenezuela, SceneCTA];

// Frases cinéticas limpias en la parte inferior (sin caja amarilla por palabra)
const KineticLine: React.FC<{pages: Page[]}> = ({pages}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const time = frame / fps;
  const page = pages.find((p) => time >= p.start && time < p.end);
  if (!page) {
    return null;
  }

  const text = page.words.map((w) => w.text).join(' ');
  const enter = spring({
    frame: frame - Math.round(page.start * fps),
    fps,
    config: {damping: 18, stiffness: 220},
  });

  return (
    <div
      style={{
        position: 'absolute',
        left: 60,
        right: 60,
        bottom: 135,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          fontFamily: F.sans,
          fontSize: 44,
          fontWeight: 800,
          lineHeight: 1.2,
          textAlign: 'center',
          color: '#FFFFFF',
          background: 'rgba(14, 17, 38, 0.72)',
          backdropFilter: 'blur(8px)',
          padding: '18px 30px',
          borderRadius: 24,
          border: '1px solid rgba(255,255,255,0.14)',
          opacity: interpolate(enter, [0, 0.5], [0, 1], CLAMP),
          transform: `translateY(${(1 - enter) * 18}px)`,
          boxShadow: '0 12px 30px rgba(0,0,0,0.25)',
        }}
      >
        {text}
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
    <AbsoluteFill style={{fontFamily: F.sans}}>
      <FullScreenBg mode="dark" />
      {data.scenes.map((scene, i) => {
        const SceneComponent = SCENES[i % SCENES.length];
        const from = Math.round(scene.start * fps);
        const next = data.scenes[i + 1];
        const length = Math.max(1, (next ? Math.round(next.start * fps) : durationInFrames) - from);
        return (
          <Sequence key={scene.start} from={from} durationInFrames={length}>
            <SceneComponent length={length} />
          </Sequence>
        );
      })}
      <KineticLine pages={data.pages} />
      <Audio src={staticFile('voz.wav')} />
    </AbsoluteFill>
  );
};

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
