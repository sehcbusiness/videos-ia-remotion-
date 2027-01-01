
import React, {createContext, useContext, useEffect, useState} from 'react';
import {
	AbsoluteFill,
	Audio,
	Composition,
	Easing,
	continueRender,
	delayRender,
	interpolate,
	registerRoot,
	staticFile,
	useCurrentFrame,
} from 'remotion';
import type {CalculateMetadataFunction} from 'remotion';

const FPS = 30;
const ANCHO = 1080;
const ALTO = 1920;
const COLA_SEG = 0.8; // aire al final, después de la última palabra

const ORO = '#F5B95A';
const ORO_2 = '#E5A94C';
const ORO_SUAVE = '#F8D28B';
const GRIS = 'rgba(255,255,255,0.72)';
const VERDE = '#3DDC84';
const ROJO = '#FF4D4F';
const SANS = "'Montserrat', 'DejaVu Sans', sans-serif";
const SERIF = "'Playfair Display', 'DejaVu Serif', Georgia, serif";

/* ───────────────────────── GUION Y ANCLAS ─────────────────────────
 * Cada ancla es una lista de frases alternativas (de más a menos específica).
 * Se comparan sin acentos, mayúsculas ni puntuación. Los tiempos salen SIEMPRE
 * de public/captions.json; aquí no hay ningún segundo escrito a mano.
 */
type IdEscena = 'gancho' | 'puedes' | 'cara' | 'formatos' | 'ventas' | 'contraste' | 'cierre';

const GUION: Record<IdEscena, {inicio: string[]; pops: Record<string, string[]>}> = {
	gancho: {
		inicio: [], // arranca en el frame 0
		pops: {
			gratis: ['gratis'],
			cien: ['cien por ciento', '100 por ciento', 'por ciento'],
			suscripciones: ['sin suscripciones', 'suscripciones'],
			cursos: ['sin cursos', 'cursos'],
		},
	},
	puedes: {
		inicio: ['y lo mejor', 'lo mejor', 'tu tambien puedes', 'tambien puedes'],
		pops: {
			hoy: ['hoy mismo', 'hoy'],
			ia: ['inteligencia artificial', 'inteligencia', 'artificial', 'ia'],
			herramientas: ['herramientas gratuitas', 'herramientas', 'gratuitas'],
		},
	},
	cara: {
		inicio: ['no quieres mostrar', 'quieres mostrar', 'mostrar tu cara', 'tu cara'],
		pops: {
			sinCara: ['tu cara', 'cara'],
			sinVoz: ['tu voz', 'no te gusta'],
			vozIA: ['usa una', 'una de ia', 'de ia'],
		},
	},
	formatos: {
		inicio: ['animaciones', 'subtitulos dinamicos', 'videos brutales'],
		pops: {
			brutales: ['videos brutales', 'brutales'],
			subtitulos: ['subtitulos'],
			historias: ['historias'],
			datos: ['datos curiosos', 'curiosos'],
			producto: ['promocionar', 'tu vendes', 'vendes'],
		},
	},
	ventas: {
		inicio: ['y mira lo que', 'mira lo que', 'pasa con tus ventas', 'tus ventas'],
		pops: {
			arriba: ['para arriba', 'arriba'],
			virales: ['rompiendo las redes', 'rompiendo', 'redes'],
		},
	},
	contraste: {
		inicio: ['afuera te cobran', 'afuera', 'a fuera', 'te cobran'],
		pops: {
			caro: ['te cobran', 'cobran', 'fortuna'],
			aqui: ['y aqui no', 'aqui no', 'aqui'],
		},
	},
	cierre: {
		inicio: ['asi que aprovecha', 'aprovecha', 'antes de que pase'],
		pops: {
			sigueme: ['sigueme'],
			comenta: ['comenta', 'palabra guia'],
			paso: ['paso a paso', 'el paso'],
			arranques: ['arranques', 'sin gastar'],
		},
	},
};

const ORDEN: IdEscena[] = ['gancho', 'puedes', 'cara', 'formatos', 'ventas', 'contraste', 'cierre'];

/* ───────────────────────── LECTURA DE DATOS ───────────────────────── */
type Palabra = {texto: string; ini: number; fin: number};
type Pagina = {words: Palabra[]};
type Datos = {
	paginas: Pagina[];
	anclas: Record<string, number>; // segundos
	duracionSeg: number;
};

const normalizar = (s: string) =>
	s
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/%/g, ' por ciento ')
		.replace(/[^a-z0-9\s]/g, '')
		.trim();

// Tolera una letra de diferencia en palabras de 5+ letras
const parecidas = (a: string, b: string): boolean => {
	if (a === b) return true;
	if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
	let i = 0;
	while (i < a.length && a[i] === b[i]) i++;
	const resto = (x: string, n: number) => x.slice(i + n);
	return resto(a, 1) === resto(b, 1) || resto(a, 1) === resto(b, 0) || resto(a, 0) === resto(b, 1);
};

type Token = {t: string; ini: number};

const buscar = (tokens: Token[], frases: string[], desde: number, hasta: number): number => {
	for (const frase of frases) {
		const f = normalizar(frase).split(/\s+/);
		for (let i = desde; i + f.length <= hasta; i++) {
			if (f.every((p, k) => parecidas(tokens[i + k].t, p))) return i;
		}
	}
	return -1;
};

const leerTiempo = (w: any, tipo: 'start' | 'end'): number | null => {
	const opciones: [unknown, number][] = [
		[w[tipo], 1],
		[w[`${tipo}Sec`], 1],
		[w[`${tipo}Ms`], 1 / 1000],
		[w[tipo === 'start' ? 'fromMs' : 'toMs'], 1 / 1000],
		[w[`${tipo}Frame`], 1 / FPS],
	];
	for (const [v, factor] of opciones) {
		if (v !== undefined && v !== null && Number.isFinite(Number(v))) return Number(v) * factor;
	}
	return null;
};

// En pantalla no puede aparecer dinero: "un centavo" se muestra como "nada"
const limpiarSubtitulos = (palabras: Palabra[]): Palabra[] => {
	const salida: Palabra[] = [];
	for (const p of palabras) {
		let {texto, ini} = p;
		texto = texto.replace(/[$€£¥₡₲₿]/g, '');
		if (/^centavos?$/.test(normalizar(texto))) {
			const previa = salida[salida.length - 1];
			if (previa && normalizar(previa.texto) === 'un') {
				ini = previa.ini;
				salida.pop();
			}
			texto = texto.replace(/centavos?/i, 'nada');
		}
		if (texto.trim()) salida.push({texto: texto.trim(), ini, fin: p.fin});
	}
	return salida;
};

const leerDatos = (json: any, duracionAudio: number): Datos => {
	const crudas: any[] = Array.isArray(json?.pages) ? json.pages : [json];
	const porPagina: Palabra[][] = crudas.map((pg) =>
		(pg?.words ?? []).flatMap((w: any) => {
			const texto = String(w.text ?? w.word ?? '').trim();
			const ini = leerTiempo(w, 'start');
			if (!texto || ini === null) return [];
			return [{texto, ini, fin: leerTiempo(w, 'end') ?? ini}];
		}),
	);
	const palabras = porPagina.flat();
	if (palabras.length === 0) {
		throw new Error('public/captions.json no tiene palabras con tiempo en pages[].words');
	}

	const ultimoFin = Math.max(...palabras.map((p) => p.fin));
	if (ultimoFin > duracionAudio * 3 + 5) {
		throw new Error(
			`captions.json llega a ${ultimoFin} y voz.wav dura ${duracionAudio.toFixed(1)}s: revisa las unidades (se esperan segundos)`,
		);
	}

	const tokens: Token[] = palabras.flatMap((p) =>
		normalizar(p.texto)
			.split(/\s+/)
			.filter(Boolean)
			.map((t) => ({t, ini: p.ini})),
	);

	// 1) Inicio de cada escena, en orden
	const indices: number[] = [0];
	for (const id of ORDEN.slice(1)) {
		const i = buscar(tokens, GUION[id].inicio, indices[indices.length - 1] + 1, tokens.length);
		if (i < 0) {
			throw new Error(
				`No encuentro el inicio de la escena "${id}" (${GUION[id].inicio.join(' | ')}). ` +
					`Transcripción: ${tokens.map((t) => t.t).join(' ')}`,
			);
		}
		indices.push(i);
	}

	// 2) Pops: se buscan solo dentro de su escena
	const anclas: Record<string, number> = {};
	ORDEN.forEach((id, n) => {
		const desde = indices[n];
		const hasta = indices[n + 1] ?? tokens.length;
		anclas[id] = n === 0 ? 0 : tokens[desde].ini;
		for (const [clave, frases] of Object.entries(GUION[id].pops)) {
			const i = buscar(tokens, frases, desde, hasta);
			if (i < 0) console.warn(`Ancla "${id}.${clave}" no encontrada: entra con la escena`);
			anclas[`${id}.${clave}`] = i < 0 ? anclas[id] : tokens[i].ini;
		}
	});

	// 3) Páginas de subtítulos (máximo 6 palabras por pantalla)
	const paginas: Pagina[] = porPagina.flatMap((pg) => {
		const limpias = limpiarSubtitulos(pg);
		const trozos = Math.ceil(limpias.length / 6);
		const tam = Math.ceil(limpias.length / Math.max(trozos, 1));
		return Array.from({length: trozos}, (_, i) => ({words: limpias.slice(i * tam, (i + 1) * tam)}));
	});

	return {paginas, anclas, duracionSeg: Math.max(duracionAudio, ultimoFin) + COLA_SEG};
};

const duracionDeAudio = (src: string) =>
	new Promise<number>((resolve, reject) => {
		const a = document.createElement('audio');
		a.preload = 'metadata';
		a.onloadedmetadata = () =>
			Number.isFinite(a.duration) ? resolve(a.duration) : reject(new Error('Duración de voz.wav ilegible'));
		a.onerror = () => reject(new Error('No se pudo cargar public/voz.wav'));
		a.src = src;
	});

type Props = {datos: Datos | null};

const calcular: CalculateMetadataFunction<Props> = async ({props}) => {
	const [respuesta, duracionAudio] = await Promise.all([
		fetch(staticFile('captions.json')),
		duracionDeAudio(staticFile('voz.wav')),
	]);
	if (!respuesta.ok) throw new Error('No se pudo leer public/captions.json');
	const datos = leerDatos(await respuesta.json(), duracionAudio);
	return {durationInFrames: Math.ceil(datos.duracionSeg * FPS), props: {...props, datos}};
};

const Anclas = createContext<Record<string, number>>({});

/** Frame exacto en el que se pronuncia el ancla */
const useAt = (clave: string) => Math.round((useContext(Anclas)[clave] ?? 0) * FPS);

/* ───────────────────────── ANIMACIÓN ───────────────────────── */
const suave = Easing.inOut(Easing.cubic);
const avance = (frame: number, desde: number, dur: number) =>
	interpolate(frame, [desde, desde + dur], [0, 1], {
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
		easing: suave,
	});

type Origen = 'abajo' | 'arriba' | 'izq' | 'der' | 'escala';

/** Entrada con curva suave y estela (motion blur simulado) mientras va rápido */
const Entra: React.FC<{
	at: number;
	desde?: Origen;
	dist?: number;
	dur?: number;
	style?: React.CSSProperties;
	children: React.ReactNode;
}> = ({at, desde = 'abajo', dist = 150, dur = 16, style, children}) => {
	const frame = useCurrentFrame();
	const pose = (f: number) => {
		const resto = 1 - avance(f, at, dur);
		if (desde === 'escala') return `scale(${1 - resto * 0.14})`;
		const signo = desde === 'abajo' || desde === 'der' ? 1 : -1;
		const px = resto * dist * signo;
		return desde === 'izq' || desde === 'der' ? `translateX(${px}px)` : `translateY(${px}px)`;
	};
	const p = avance(frame, at, dur);
	const velocidad = desde === 'escala' ? 0 : (p - avance(frame - 1, at, dur)) * dist;

	return (
		<div style={{position: 'relative', ...style}}>
			{velocidad > 7 &&
				[3, 1.5].map((atras) => (
					<div
						key={atras}
						style={{
							position: 'absolute',
							inset: 0,
							transform: pose(frame - atras),
							opacity: p * (atras === 3 ? 0.1 : 0.2),
							filter: `blur(${Math.min(velocidad / 3, 9)}px)`,
						}}
					>
						{children}
					</div>
				))}
			<div
				style={{
					position: 'relative',
					height: '100%',
					transform: pose(frame),
					opacity: Math.min(1, p * 1.5),
				}}
			>
				{children}
			</div>
		</div>
	);
};

/* ───────────────────────── PIEZAS ───────────────────────── */
const vidrio: React.CSSProperties = {
	background: 'rgba(24, 21, 17, 0.76)',
	border: '2px solid rgba(245, 185, 90, 0.22)',
	backdropFilter: 'blur(18px)',
	WebkitBackdropFilter: 'blur(18px)',
	borderRadius: 40,
	boxShadow: '0 30px 70px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.06)',
	boxSizing: 'border-box',
};

const degradadoOro: React.CSSProperties = {
	backgroundImage: `linear-gradient(180deg, ${ORO_SUAVE}, ${ORO_2})`,
	WebkitBackgroundClip: 'text',
	backgroundClip: 'text',
	color: 'transparent',
};

const centrado: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	alignItems: 'center',
	justifyContent: 'center',
	textAlign: 'center',
};

const Caja: React.FC<{x: number; y: number; w: number; h: number; children: React.ReactNode}> = ({
	x, y, w, h, children,
}) => <div style={{position: 'absolute', left: x, top: y, width: w, height: h}}>{children}</div>;

const Titulo: React.FC<{escena: IdEscena; num: string; texto: string}> = ({escena, num, texto}) => {
	const at = useAt(escena);
	return (
		<Caja x={110} y={230} w={860} h={170}>
			<Entra at={at} desde="arriba" dist={60} style={{height: '100%'}}>
				<div style={{...centrado, height: '100%', gap: 8}}>
					<div style={{fontFamily: SERIF, fontStyle: 'italic', fontSize: 70, fontWeight: 700, color: ORO}}>
						{num}
					</div>
					<div style={{fontSize: 34, fontWeight: 800, letterSpacing: 6, color: GRIS}}>{texto}</div>
				</div>
			</Entra>
		</Caja>
	);
};

const Pill: React.FC<{texto: string; lleno?: boolean; size?: number}> = ({texto, lleno, size = 38}) => (
	<div
		style={{
			...vidrio,
			...centrado,
			height: '100%',
			borderRadius: 999,
			fontSize: size,
			fontWeight: 800,
			padding: '0 30px',
			...(lleno
				? {background: `linear-gradient(135deg, ${ORO_SUAVE}, ${ORO_2})`, color: '#171006'}
				: {color: '#fff'}),
		}}
	>
		{texto}
	</div>
);

type NombreIcono =
	| 'cara' | 'mic' | 'play' | 'historia' | 'dato' | 'texto' | 'producto' | 'check' | 'equis';

const TRAZOS: Record<NombreIcono, React.ReactNode> = {
	cara: <><circle cx="32" cy="32" r="22" /><path d="M23 27h1M40 27h1M23 41c5 5 13 5 18 0" /></>,
	mic: <><rect x="23" y="8" width="18" height="30" rx="9" /><path d="M15 30c0 22 34 22 34 0M32 47v9M22 56h20" /></>,
	play: <path d="M22 14l28 18-28 18z" />,
	historia: <path d="M32 16c-6-5-14-6-22-4v36c8-2 16-1 22 4 6-5 14-6 22-4V12c-8-2-16-1-22 4zm0 0v36" />,
	dato: <><path d="M24 46c0-7-10-10-10-21a18 18 0 0136 0c0 11-10 14-10 21z" /><path d="M25 55h14" /></>,
	texto: <><rect x="6" y="12" width="52" height="40" rx="8" /><path d="M15 34h14M37 34h12M15 43h24" /></>,
	producto: <><path d="M10 20l22-10 22 10v26L32 56 10 46z" /><path d="M10 20l22 10 22-10M32 30v26" /></>,
	check: <path d="M12 34l13 13 27-30" />,
	equis: <path d="M16 16l32 32M48 16L16 48" />,
};

const Icono: React.FC<{nombre: NombreIcono; size?: number; color?: string; tachado?: boolean}> = ({
	nombre, size = 100, color = ORO, tachado,
}) => (
	<svg width={size} height={size} viewBox="0 0 64 64" fill="none" stroke={color} strokeWidth={3.5}
		strokeLinecap="round" strokeLinejoin="round">
		{TRAZOS[nombre]}
		{tachado && <path d="M8 56L56 8" stroke={ROJO} strokeWidth={5} />}
	</svg>
);

const Tarjeta: React.FC<{icono: NombreIcono; texto: string; tachado?: boolean}> = ({icono, texto, tachado}) => (
	<div style={{...vidrio, ...centrado, height: '100%', gap: 22, padding: 24}}>
		<Icono nombre={icono} tachado={tachado} size={110} />
		<div style={{fontSize: 40, fontWeight: 800, lineHeight: 1.15}}>{texto}</div>
	</div>
);

/* ───────────────────────── PLANOS ───────────────────────── */
const Gancho: React.FC = () => {
	const frame = useCurrentFrame();
	const gratis = useAt('gancho.gratis');
	const cien = useAt('gancho.cien');
	const subs = useAt('gancho.suscripciones');
	const cursos = useAt('gancho.cursos');
	const cambio = avance(frame, cien, 14);

	return (
		<>
			{[-1, 1].map((lado) => (
				<Caja key={lado} x={540 - 230 + lado * 245} y={500} w={460} h={640}>
					<Entra at={-9} desde={lado < 0 ? 'izq' : 'der'} dist={220} dur={24} style={{height: '100%'}}>
						<div
							style={{
								...vidrio, height: '100%', padding: 44, opacity: 0.55, filter: 'blur(3px)',
								transform: `rotate(${lado * 7}deg)`,
							}}
						>
							<Icono nombre={lado < 0 ? 'play' : 'mic'} size={90} />
							{[100, 72, 88, 54].map((w) => (
								<div key={w} style={{height: 22, width: `${w}%`, marginTop: 46, borderRadius: 11,
									background: 'rgba(245,185,90,0.2)'}} />
							))}
						</div>
					</Entra>
				</Caja>
			))}
			<Caja x={200} y={460} w={680} h={560}>
				<Entra at={-9} desde="escala" dur={18} style={{height: '100%'}}>
					<div style={{...vidrio, height: '100%', position: 'relative',
						boxShadow: '0 0 90px rgba(245,185,90,0.25), 0 30px 70px rgba(0,0,0,0.6)'}}>
						<div style={{...centrado, position: 'absolute', inset: 0, opacity: 1 - cambio}}>
							<Entra at={gratis} dist={50}>
								<div style={{...degradadoOro, fontFamily: SERIF, fontStyle: 'italic', fontWeight: 700,
									fontSize: 160, lineHeight: 1.3, paddingRight: 12}}>Gratis.</div>
							</Entra>
						</div>
						<div style={{...centrado, position: 'absolute', inset: 0, opacity: cambio,
							transform: `scale(${0.9 + cambio * 0.1})`}}>
							<div style={{...degradadoOro, fontWeight: 900, fontSize: 200, lineHeight: 1}}>100%</div>
							<div style={{fontWeight: 900, fontSize: 112, lineHeight: 1.15}}>GRATIS</div>
						</div>
					</div>
				</Entra>
			</Caja>
			<Caja x={210} y={1050} w={660} h={88}>
				<Entra at={subs} dist={90} style={{height: '100%'}}>
					<Pill texto="SIN SUSCRIPCIONES" lleno />
				</Entra>
			</Caja>
			<Caja x={300} y={1156} w={480} h={80}>
				<Entra at={cursos} dist={80} style={{height: '100%'}}>
					<Pill texto="NI CURSOS" />
				</Entra>
			</Caja>
		</>
	);
};

const Puedes: React.FC = () => {
	const escena = useAt('puedes');
	const items = [
		{at: useAt('puedes.hoy'), texto: 'Hoy mismo'},
		{at: useAt('puedes.ia'), texto: 'IA'},
		{at: useAt('puedes.herramientas'), texto: 'Herramientas gratis'},
	];
	return (
		<>
			<Titulo escena="puedes" num="02" texto="LO MEJOR" />
			<Caja x={140} y={440} w={800} h={740}>
				<Entra at={escena} dist={180} style={{height: '100%'}}>
					<div style={{...vidrio, height: '100%'}} />
				</Entra>
			</Caja>
			<Caja x={180} y={500} w={720} h={200}>
				<Entra at={escena + 4} dist={60} style={{height: '100%'}}>
					<div style={{...centrado, height: '100%', fontFamily: SERIF, fontStyle: 'italic', fontWeight: 700,
						fontSize: 72, lineHeight: 1.25}}>
						<div>Tú también</div>
						<div style={{color: ORO}}>puedes</div>
					</div>
				</Entra>
			</Caja>
			{items.map((it, i) => (
				<Caja key={it.texto} x={220} y={750 + i * 132} w={640} h={104}>
					<Entra at={it.at} desde={i % 2 ? 'der' : 'izq'} dist={200} style={{height: '100%'}}>
						<Pill texto={it.texto} lleno={it.texto === 'IA'} size={44} />
					</Entra>
				</Caja>
			))}
		</>
	);
};

const Onda: React.FC = () => {
	const frame = useCurrentFrame();
	const anclas = useContext(Anclas);
	const t = (frame - Math.round(anclas['cara.vozIA'] * FPS)) / FPS;
	return (
		<div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, height: 120}}>
			{Array.from({length: 28}, (_, i) => (
				<div key={i} style={{width: 12, borderRadius: 6, background: i % 3 ? ORO : ORO_SUAVE,
					height: 18 + 90 * Math.abs(Math.sin(t * 7 + i * 0.55) * Math.sin(t * 2.3 + i * 0.21))}} />
			))}
		</div>
	);
};

const Cara: React.FC = () => {
	const sinCara = useAt('cara.sinCara');
	const sinVoz = useAt('cara.sinVoz');
	const vozIA = useAt('cara.vozIA');
	return (
		<>
			<Titulo escena="cara" num="03" texto="NO HACE FALTA MOSTRARTE" />
			<Caja x={120} y={460} w={405} h={390}>
				<Entra at={sinCara} desde="izq" dist={240} style={{height: '100%'}}>
					<Tarjeta icono="cara" texto="Sin tu cara" tachado />
				</Entra>
			</Caja>
			<Caja x={555} y={460} w={405} h={390}>
				<Entra at={sinVoz} desde="der" dist={240} style={{height: '100%'}}>
					<Tarjeta icono="mic" texto="Sin tu voz" tachado />
				</Entra>
			</Caja>
			<Caja x={120} y={885} w={840} h={290}>
				<Entra at={vozIA} dist={170} style={{height: '100%'}}>
					<div style={{...vidrio, ...centrado, height: '100%', gap: 20, borderColor: ORO}}>
						<div style={{...degradadoOro, fontSize: 60, fontWeight: 900}}>Voz con IA</div>
						<Onda />
					</div>
				</Entra>
			</Caja>
		</>
	);
};

const Formatos: React.FC = () => {
	const frame = useCurrentFrame();
	const escena = useAt('formatos');
	const brutales = useAt('formatos.brutales');
	const cambio = avance(frame, brutales, 12);
	const items: {at: number; icono: NombreIcono; texto: string}[] = [
		{at: useAt('formatos.subtitulos'), icono: 'texto', texto: 'Subtítulos dinámicos'},
		{at: useAt('formatos.historias'), icono: 'historia', texto: 'Historias'},
		{at: useAt('formatos.datos'), icono: 'dato', texto: 'Datos curiosos'},
		{at: useAt('formatos.producto'), icono: 'producto', texto: 'Tu producto'},
	];
	return (
		<>
			<Titulo escena="formatos" num="04" texto="CREA LO QUE QUIERAS" />
			<Caja x={140} y={430} w={800} h={110}>
				<Entra at={escena} desde="escala" style={{height: '100%'}}>
					{['Animaciones', 'Videos brutales'].map((t, i) => (
						<div key={t} style={{...centrado, ...degradadoOro, position: 'absolute', inset: 0,
							fontFamily: SERIF, fontStyle: 'italic', fontWeight: 700, fontSize: 70,
							opacity: i ? cambio : 1 - cambio}}>{t}</div>
					))}
				</Entra>
			</Caja>
			{items.map((it, i) => (
				<Caja key={it.texto} x={120 + (i % 2) * 435} y={570 + Math.floor(i / 2) * 320} w={405} h={290}>
					<Entra at={it.at} desde={i % 2 ? 'der' : 'izq'} dist={220} style={{height: '100%'}}>
						<Tarjeta icono={it.icono} texto={it.texto} />
					</Entra>
				</Caja>
			))}
		</>
	);
};

const puntoCurva = (t: number) => {
	const P = [[60, 500], [380, 490], [560, 370], [740, 90]];
	const u = 1 - t;
	const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
	return {
		x: P.reduce((s, p, i) => s + p[0] * k[i], 0),
		y: P.reduce((s, p, i) => s + p[1] * k[i], 0),
	};
};

const Ventas: React.FC = () => {
	const frame = useCurrentFrame();
	const escena = useAt('ventas');
	const arriba = useAt('ventas.arriba');
	const virales = useAt('ventas.virales');
	const p = avance(frame, arriba - 4, 34);
	const puntos = (desde: number) =>
		Array.from({length: 40}, (_, i) => {
			const q = puntoCurva(desde + ((p - desde) * i) / 39);
			return `${q.x},${q.y}`;
		}).join(' ');
	const fin = puntoCurva(p);
	const antes = puntoCurva(Math.max(0, p - 0.02));
	const angulo = p > 0.02 ? (Math.atan2(fin.y - antes.y, fin.x - antes.x) * 180) / Math.PI : -10;

	return (
		<>
			<Titulo escena="ventas" num="05" texto="MIRA LO QUE PASA" />
			<Caja x={120} y={450} w={840} h={580}>
				<Entra at={escena} dist={180} style={{height: '100%'}}>
					<div style={{...vidrio, height: '100%', overflow: 'hidden'}}>
						<svg width="100%" height="100%" viewBox="0 0 800 560" fill="none">
							{[140, 260, 380, 500].map((y) => (
								<path key={y} d={`M50 ${y}H750`} stroke="rgba(255,255,255,0.08)" strokeWidth={2} />
							))}
							{p > 0 && (
								<>
									<polyline points={puntos(0)} stroke={ORO} strokeWidth={34} opacity={0.14}
										strokeLinecap="round" />
									<polyline points={puntos(Math.max(0, p - 0.28))} stroke={ORO_SUAVE} strokeWidth={24}
										opacity={0.3} strokeLinecap="round" />
									<polyline points={puntos(0)} stroke={ORO} strokeWidth={11} strokeLinecap="round" />
									<path d="M-16 -28L34 0L-16 28Z" fill={ORO_SUAVE}
										transform={`translate(${fin.x} ${fin.y}) rotate(${angulo})`} />
								</>
							)}
						</svg>
					</div>
				</Entra>
			</Caja>
			<Caja x={140} y={1056} w={800} h={92}>
				<Entra at={arriba} dist={100} style={{height: '100%'}}>
					<Pill texto="VENTAS PARA ARRIBA" lleno size={46} />
				</Entra>
			</Caja>
			<Caja x={300} y={1164} w={480} h={80}>
				<Entra at={virales} desde="der" dist={220} style={{height: '100%'}}>
					<Pill texto="VIRALES" size={42} />
				</Entra>
			</Caja>
		</>
	);
};

const Contraste: React.FC = () => {
	const frame = useCurrentFrame();
	const caro = useAt('contraste.caro');
	const aqui = useAt('contraste.aqui');
	const apagar = avance(frame, aqui, 14);
	const lado = (icono: NombreIcono, color: string, kicker: string, texto: string) => (
		<div style={{...vidrio, ...centrado, height: '100%', gap: 16, borderColor: color}}>
			<Icono nombre={icono} color={color} size={90} />
			<div style={{fontSize: 40, fontWeight: 700, color: GRIS}}>{kicker}</div>
			<div style={{fontSize: 58, fontWeight: 900, color, lineHeight: 1.15}}>{texto}</div>
		</div>
	);
	return (
		<>
			<Titulo escena="contraste" num="06" texto="LA DIFERENCIA" />
			<Caja x={150} y={440} w={780} h={350}>
				<Entra at={caro} desde="izq" dist={280} style={{height: '100%'}}>
					<div style={{height: '100%', opacity: 1 - apagar * 0.55, transform: `scale(${1 - apagar * 0.06})`}}>
						{lado('equis', ROJO, 'Afuera', 'cobran caro')}
					</div>
				</Entra>
			</Caja>
			<Caja x={150} y={825} w={780} h={350}>
				<Entra at={aqui} desde="der" dist={280} style={{height: '100%'}}>
					{lado('check', VERDE, 'Aquí', 'sin gastar nada')}
				</Entra>
			</Caja>
		</>
	);
};

const Cierre: React.FC = () => {
	const escena = useAt('cierre');
	const sigueme = useAt('cierre.sigueme');
	const comenta = useAt('cierre.comenta');
	const paso = useAt('cierre.paso');
	const arranques = useAt('cierre.arranques');
	return (
		<>
			<Titulo escena="cierre" num="07" texto="TU TURNO" />
			<Caja x={130} y={430} w={820} h={780}>
				<Entra at={escena} desde="escala" style={{height: '100%'}}>
					<div style={{...vidrio, height: '100%', borderColor: ORO,
						boxShadow: '0 0 100px rgba(245,185,90,0.28), 0 30px 70px rgba(0,0,0,0.6)'}} />
				</Entra>
			</Caja>
			<Caja x={170} y={470} w={740} h={130}>
				<Entra at={escena + 4} dist={60} style={{height: '100%'}}>
					<div style={{...centrado, height: '100%', fontFamily: SERIF, fontStyle: 'italic', fontSize: 50,
						color: ORO_SUAVE}}>Antes de que pase la ola</div>
				</Entra>
			</Caja>
			<Caja x={210} y={630} w={660} h={128}>
				<Entra at={sigueme} dist={120} style={{height: '100%'}}>
					<Pill texto="SÍGUEME" lleno size={62} />
				</Entra>
			</Caja>
			<Caja x={210} y={795} w={660} h={128}>
				<Entra at={comenta} desde="der" dist={220} style={{height: '100%'}}>
					<Pill texto="COMENTA GUÍA" size={54} />
				</Entra>
			</Caja>
			<Caja x={210} y={960} w={660} h={110}>
				<Entra at={paso} desde="izq" dist={220} style={{height: '100%'}}>
					<div style={{...centrado, ...degradadoOro, height: '100%', fontSize: 58, fontWeight: 900}}>
						PASO A PASO
					</div>
				</Entra>
			</Caja>
			<Caja x={210} y={1085} w={660} h={70}>
				<Entra at={arranques} dist={50} style={{height: '100%'}}>
					<div style={{...centrado, height: '100%', fontSize: 34, fontWeight: 700, color: GRIS}}>
						Arranca sin gastar nada
					</div>
				</Entra>
			</Caja>
		</>
	);
};

const PLANOS: Record<IdEscena, React.FC> = {
	gancho: Gancho,
	puedes: Puedes,
	cara: Cara,
	formatos: Formatos,
	ventas: Ventas,
	contraste: Contraste,
	cierre: Cierre,
};

/* ───────────────────────── SUBTÍTULOS ───────────────────────── */
const Subtitulos: React.FC<{paginas: Pagina[]}> = ({paginas}) => {
	const frame = useCurrentFrame();
	const enFrame = (s: number) => Math.round(s * FPS);
	let n = -1;
	paginas.forEach((pg, i) => {
		if (enFrame(pg.words[0].ini) <= frame) n = i;
	});
	if (n < 0) return null;
	const words = paginas[n].words;
	if (frame > enFrame(words[words.length - 1].fin) + 18) return null;

	let activa = -1;
	words.forEach((w, i) => {
		if (enFrame(w.ini) <= frame) activa = i;
	});
	const entrada = avance(frame, enFrame(words[0].ini) - 1, 6);

	return (
		// Zona segura: lejos del borde inferior (título/canal) y de los botones laterales
		<div style={{position: 'absolute', left: 140, width: 800, top: 1270, height: 220, ...centrado}}>
			<div
				style={{
					display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: 20, rowGap: 6,
					padding: '20px 30px', borderRadius: 34, background: 'rgba(7,6,5,0.62)',
					opacity: 0.4 + entrada * 0.6, transform: `translateY(${(1 - entrada) * 16}px)`,
				}}
			>
				{words.map((w, i) => {
					const esActiva = i === activa;
					const p = esActiva ? avance(frame, enFrame(w.ini) - 1, 5) : 0;
					return (
						<span
							key={`${n}-${i}`}
							style={{
								display: 'inline-block', fontSize: 58, fontWeight: 900, lineHeight: 1.25,
								color: esActiva ? ORO_SUAVE : i < activa ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.45)',
								transform: `scale(${1 + p * 0.08})`,
								textShadow: esActiva
									? `0 0 28px rgba(245,185,90,0.75), 0 4px 12px #000`
									: '0 4px 12px #000',
							}}
						>
							{w.texto}
						</span>
					);
				})}
			</div>
		</div>
	);
};

/* ───────────────────────── COMPOSICIÓN ───────────────────────── */
const Fondo: React.FC = () => {
	const frame = useCurrentFrame();
	const respiro = 0.9 + 0.1 * Math.sin(frame / 40);
	return (
		<AbsoluteFill style={{background: 'linear-gradient(180deg, #0D0B09, #070605)'}}>
			<AbsoluteFill style={{opacity: respiro, background:
				'radial-gradient(ellipse 700px 760px at 540px 820px, rgba(245,185,90,0.24), rgba(229,169,76,0.07) 55%, transparent 100%)'}} />
			<AbsoluteFill style={{background:
				'radial-gradient(ellipse at 50% 45%, transparent 55%, rgba(0,0,0,0.65) 100%)'}} />
		</AbsoluteFill>
	);
};

/** Carga Montserrat y Playfair; si no hay red, sigue con las fuentes del runner */
const useFuentes = () => {
	const [handle] = useState(() => delayRender('Cargando fuentes'));
	useEffect(() => {
		let listo = false;
		const terminar = () => {
			if (listo) return;
			listo = true;
			continueRender(handle);
		};
		const limite = setTimeout(terminar, 8000);
		const link = document.createElement('link');
		link.rel = 'stylesheet';
		link.href =
			'https://fonts.googleapis.com/css2?family=Montserrat:wght@700;800;900&family=Playfair+Display:ital,wght@1,700&display=block';
		link.onload = () => {
			Promise.all([
				document.fonts.load('900 60px Montserrat'),
				document.fonts.load('italic 700 60px "Playfair Display"'),
			]).then(terminar, terminar);
		};
		link.onerror = terminar;
		document.head.appendChild(link);
		return () => clearTimeout(limite);
	}, [handle]);
};

const ReelVideo: React.FC<Props> = ({datos}) => {
	const frame = useCurrentFrame();
	useFuentes();
	if (!datos) return null;
	const SALIDA = 9;

	return (
		<Anclas.Provider value={datos.anclas}>
			<AbsoluteFill style={{fontFamily: SANS, color: '#fff'}}>
				<Fondo />
				<Audio src={staticFile('voz.wav')} />
				{ORDEN.map((id, i) => {
					const ini = Math.round(datos.anclas[id] * FPS);
					const sig = ORDEN[i + 1];
					const fin = sig ? Math.round(datos.anclas[sig] * FPS) : Infinity;
					if (frame < ini || frame >= fin + SALIDA) return null;
					const salida = sig ? avance(frame, fin, SALIDA) : 0;
					const Plano = PLANOS[id];
					return (
						<AbsoluteFill key={id} style={{opacity: 1 - salida,
							transform: `translateY(${-salida * 90}px)`, filter: salida ? `blur(${salida * 10}px)` : undefined}}>
							<Plano />
						</AbsoluteFill>
					);
				})}
				<Subtitulos paginas={datos.paginas} />
			</AbsoluteFill>
		</Anclas.Provider>
	);
};

const Root: React.FC = () => (
	<Composition
		id="ReelVideo"
		component={ReelVideo}
		width={ANCHO}
		height={ALTO}
		fps={FPS}
		durationInFrames={FPS * 30} // lo reemplaza calculateMetadata
		defaultProps={{datos: null} as Props}
		calculateMetadata={calcular}
	/>
);

registerRoot(Root);
