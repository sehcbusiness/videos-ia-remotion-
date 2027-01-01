import React, {createContext, useContext} from 'react';
import {
	AbsoluteFill,
	Audio,
	Composition,
	Easing,
	Sequence,
	continueRender,
	delayRender,
	getStaticFiles,
	interpolate,
	registerRoot,
	staticFile,
	useCurrentFrame,
} from 'remotion';
import type {CalculateMetadataFunction} from 'remotion';

const FPS = 30;
const ANCHO = 1080;
const ALTO = 1920;
const COLA_SEG = 0.5; // aire al final, después de la última palabra

const ORO = '#F5B95A';
const ORO_2 = '#E5A94C';
const ORO_SUAVE = '#F8D28B';
const GRIS = 'rgba(255,255,255,0.72)';
const VERDE = '#3DDC84';
const ROJO = '#FF4D4F';
const SANS = "'Montserrat', 'DejaVu Sans', sans-serif";
const SERIF = "'Playfair Display', 'DejaVu Serif', Georgia, serif";

/* ───────────────────────── FUENTES ───────────────────────── */
// El workflow instala fonts-montserrat; esto suma la serif y nunca bloquea el render
if (typeof document !== 'undefined') {
	const espera = delayRender('fuentes');
	let listo = false;
	const terminar = () => {
		if (listo) return;
		listo = true;
		continueRender(espera);
	};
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
	setTimeout(terminar, 8000);
}

/* ───────────────────────── GUION Y ANCLAS ─────────────────────────
 * Un plano por frase. `inicio` y `pops` son frases alternativas que se buscan en
 * public/captions.json; no hay ningún segundo escrito a mano.
 * Si el inicio de un plano no aparece, se salta y sigue el anterior.
 */
type Transicion = 'der' | 'izq' | 'abajo' | 'zoom' | 'alejar';
type DefPlano = {id: string; cap: number; tr: Transicion; inicio: string[]; pops?: Record<string, string[]>};

const GUION: DefPlano[] = [
	{id: 'gratis', cap: 1, tr: 'zoom', inicio: ['gratis']},
	{id: 'video', cap: 1, tr: 'der', inicio: ['todo este video', 'este video', 'todo este'], pops: {viendo: ['estas viendo', 'viendo']}},
	{id: 'cien', cap: 1, tr: 'zoom', inicio: ['se hizo', 'cien por ciento', '100 por ciento', 'por ciento']},
	{id: 'sinsub', cap: 1, tr: 'abajo', inicio: ['sin suscripciones', 'suscripciones'], pops: {cursos: ['sin cursos', 'cursos']}},
	{id: 'puedes', cap: 2, tr: 'der', inicio: ['y lo mejor', 'lo mejor', 'tu tambien'], pops: {puedes: ['tu tambien', 'puedes']}},
	{id: 'hoy', cap: 2, tr: 'zoom', inicio: ['hacerlo hoy', 'hacerlo', 'hoy mismo'], pops: {pagar: ['sin pagar', 'pagar']}},
	{id: 'ia', cap: 2, tr: 'izq', inicio: ['solo con', 'inteligencia artificial', 'inteligencia'], pops: {ia: ['inteligencia'], herramientas: ['herramientas', 'gratuitas']}},
	{id: 'cara', cap: 3, tr: 'der', inicio: ['no quieres mostrar', 'quieres mostrar', 'mostrar tu cara'], pops: {falta: ['no hace falta', 'hace falta']}},
	{id: 'voz', cap: 3, tr: 'izq', inicio: ['no te gusta', 'gusta tu voz', 'tu voz']},
	{id: 'vozia', cap: 3, tr: 'zoom', inicio: ['usa una', 'una de ia', 'de ia'], pops: {esta: ['como esta', 'estas escuchando', 'escuchando']}},
	{id: 'anim', cap: 4, tr: 'abajo', inicio: ['animaciones'], pops: {subs: ['subtitulos'], brutales: ['videos brutales', 'brutales']}},
	{id: 'historias', cap: 4, tr: 'der', inicio: ['haz historias', 'historias'], pops: {datos: ['datos curiosos', 'curiosos'], gana: ['lo que se', 'se te pegue']}},
	{id: 'producto', cap: 4, tr: 'zoom', inicio: ['hasta promocionar', 'promocionar'], pops: {vendes: ['tu vendes', 'vendes']}},
	{id: 'ventas', cap: 5, tr: 'abajo', inicio: ['y mira lo', 'mira lo que', 'tus ventas'], pops: {arriba: ['para arriba', 'arriba']}},
	{id: 'virales', cap: 5, tr: 'alejar', inicio: ['porque hoy', 'estos videos con', 'estan rompiendo'], pops: {rompiendo: ['rompiendo', 'redes']}},
	{id: 'caro', cap: 6, tr: 'izq', inicio: ['afuera', 'a fuera', 'te cobran'], pops: {ensenar: ['por ensenarte', 'ensenarte']}},
	{id: 'aqui', cap: 6, tr: 'der', inicio: ['y aqui no', 'aqui no', 'aqui']},
	{id: 'ola', cap: 7, tr: 'alejar', inicio: ['asi que aprovecha', 'aprovecha'], pops: {ola: ['la ola', 'ola']}},
	{id: 'sigueme', cap: 7, tr: 'zoom', inicio: ['sigueme', 'comenta la'], pops: {comenta: ['comenta'], guia: ['palabra guia', 'guia']}},
	{id: 'paso', cap: 7, tr: 'der', inicio: ['y te paso', 'te paso el', 'paso a paso'], pops: {completo: ['completo']}},
	{id: 'final', cap: 7, tr: 'zoom', inicio: ['para que arranques', 'arranques', 'sin gastar'], pops: {gastar: ['sin gastar', 'gastar']}},
];

const CAPITULOS: Record<number, string> = {
	2: 'LO MEJOR',
	3: 'NO HACE FALTA MOSTRARTE',
	4: 'CREA LO QUE QUIERAS',
	5: 'MIRA LO QUE PASA',
	6: 'LA DIFERENCIA',
	7: 'TU TURNO',
};

/* ───────────────────────── LECTURA DE DATOS ───────────────────────── */
type Palabra = {texto: string; ini: number; fin: number};
type Pagina = {words: Palabra[]; fin: number};
type Corte = {id: string; seg: number; cap: number; tr: Transicion};
type Datos = {
	paginas: Pagina[];
	cortes: Corte[];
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

// En pantalla no puede aparecer dinero:
// "sin pagar (ni) un centavo" se muestra como "SIN PAGAR NADA"; cualquier otro "centavo", como "NADA"
type ConPagina = Palabra & {pagina: number};

const limpiarSubtitulos = (palabras: ConPagina[]): ConPagina[] => {
	const salida: ConPagina[] = [];
	for (const p of palabras) {
		const texto = p.texto.replace(/[$€£¥₡₲₿]/g, '').trim();
		if (!/^centavos?$/.test(normalizar(texto))) {
			if (texto) salida.push({...p, texto});
			continue;
		}
		let {ini, pagina} = p;
		while (salida.length && ['ni', 'un', 'solo'].includes(normalizar(salida[salida.length - 1].texto))) {
			const previa = salida.pop()!;
			ini = previa.ini;
			pagina = previa.pagina;
		}
		const [sin, pagar] = salida.slice(-2);
		if (sin && pagar && normalizar(sin.texto) === 'sin' && normalizar(pagar.texto) === 'pagar') {
			sin.texto = 'SIN';
			pagar.texto = 'PAGAR';
			pagina = sin.pagina;
			pagar.pagina = pagina;
		}
		salida.push({texto: 'NADA', ini, fin: p.fin, pagina});
	}
	return salida;
};

const leerDatos = (json: any): Datos => {
	const crudas: any[] = Array.isArray(json?.pages) ? json.pages : [];
	const palabras: ConPagina[] = crudas.flatMap((pg, pagina) =>
		(pg.words ?? []).map((w: any) => ({
			texto: String(w.text ?? '').trim(),
			ini: Number(w.start),
			fin: Number(w.end),
			pagina,
		})),
	);
	if (palabras.length === 0 || palabras.some((p) => !Number.isFinite(p.ini) || !Number.isFinite(p.fin))) {
		throw new Error('captions.json sin pages[].words con start/end. Ejecuta generar_voz.py');
	}
	const ultimoFin = Math.max(...palabras.map((p) => p.fin));

	const tokens: Token[] = palabras.flatMap((p) =>
		normalizar(p.texto)
			.split(/\s+/)
			.filter(Boolean)
			.map((t) => ({t, ini: p.ini})),
	);

	// 1) Inicio de cada plano, en orden y sin saltar demasiado lejos
	const hallados: {def: DefPlano; i: number}[] = [];
	for (const def of GUION) {
		const previo = hallados.length ? hallados[hallados.length - 1].i : -1;
		const i = hallados.length ? buscar(tokens, def.inicio, previo + 1, Math.min(tokens.length, previo + 40)) : 0;
		if (i < 0) console.warn(`Plano "${def.id}" no encontrado: sigue el anterior`);
		else hallados.push({def, i});
	}
	if (hallados.length < GUION.length / 2) {
		throw new Error(`captions.json no corresponde al guion: ${tokens.map((t) => t.t).join(' ')}`);
	}

	// 2) Pops, buscados solo dentro de su plano
	const anclas: Record<string, number> = {};
	const cortes: Corte[] = hallados.map(({def, i}, n) => {
		const hasta = hallados[n + 1]?.i ?? tokens.length;
		const seg = n === 0 ? 0 : tokens[i].ini;
		for (const [clave, frases] of Object.entries(def.pops ?? {})) {
			const j = buscar(tokens, frases, i, hasta);
			anclas[`${def.id}.${clave}`] = j < 0 ? seg : tokens[j].ini;
		}
		anclas[def.id] = seg;
		return {id: def.id, seg, cap: def.cap, tr: def.tr};
	});

	// 3) Las mismas páginas que arma generar_voz.py
	const limpias = limpiarSubtitulos(palabras);
	const paginas: Pagina[] = crudas.flatMap((pg, n) => {
		const words = limpias.filter((p) => p.pagina === n);
		return words.length
			? [{words, fin: Math.max(Number(pg.end) || 0, words[words.length - 1].fin)}]
			: [];
	});

	return {paginas, cortes, anclas, duracionSeg: Math.max(Number(json.duration) || 0, ultimoFin) + COLA_SEG};
};

type Props = {datos: Datos | null};

const calcular: CalculateMetadataFunction<Props> = async ({props}) => {
	const respuesta = await fetch(staticFile('captions.json'));
	if (!respuesta.ok) throw new Error('No se pudo leer public/captions.json');
	const datos = leerDatos(await respuesta.json());
	return {durationInFrames: Math.ceil(datos.duracionSeg * FPS), props: {...props, datos}};
};

const Anclas = createContext<Record<string, number>>({});

/** Frame exacto en el que se pronuncia el ancla */
const useAt = (clave: string) => Math.round((useContext(Anclas)[clave] ?? 0) * FPS);

/* ───────────────────────── ANIMACIÓN ───────────────────────── */
const suave = Easing.inOut(Easing.cubic);
const rapido = Easing.bezier(0.2, 0.85, 0.25, 1); // arranca con energía y frena sin rebote
const avance = (frame: number, desde: number, dur: number, easing = suave) =>
	interpolate(frame, [desde, desde + dur], [0, 1], {
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
		easing,
	});

type Origen = 'abajo' | 'arriba' | 'izq' | 'der' | 'escala';

/** Entrada rápida con estela mientras el elemento va deprisa */
const Entra: React.FC<{
	at: number;
	desde?: Origen;
	dist?: number;
	dur?: number;
	style?: React.CSSProperties;
	children: React.ReactNode;
}> = ({at, desde = 'abajo', dist = 170, dur = 9, style, children}) => {
	const frame = useCurrentFrame();
	const pose = (f: number) => {
		const resto = 1 - avance(f, at, dur, rapido);
		if (desde === 'escala') return `scale(${1 - resto * 0.25})`;
		const px = resto * dist * (desde === 'abajo' || desde === 'der' ? 1 : -1);
		return desde === 'izq' || desde === 'der' ? `translateX(${px}px)` : `translateY(${px}px)`;
	};
	const p = avance(frame, at, dur, rapido);
	const velocidad = desde === 'escala' ? 0 : (p - avance(frame - 1, at, dur, rapido)) * dist;

	return (
		<div style={{position: 'relative', ...style}}>
			{velocidad > 8 &&
				[2, 1].map((atras) => (
					<div
						key={atras}
						style={{
							position: 'absolute',
							inset: 0,
							transform: pose(frame - atras),
							opacity: p * (atras === 2 ? 0.1 : 0.2),
							filter: `blur(${Math.min(velocidad / 4, 10)}px)`,
						}}
					>
						{children}
					</div>
				))}
			<div style={{position: 'relative', height: '100%', transform: pose(frame), opacity: Math.min(1, p * 2)}}>
				{children}
			</div>
		</div>
	);
};

/** Micro-movimiento permanente */
const Vivo: React.FC<{fase?: number; amp?: number; children: React.ReactNode}> = ({fase = 0, amp = 7, children}) => {
	const f = useCurrentFrame();
	return (
		<div style={{height: '100%', transform: `translateY(${Math.sin(f / 17 + fase) * amp}px) rotate(${Math.sin(f / 29 + fase) * 0.5}deg)`}}>
			{children}
		</div>
	);
};

const Pulso: React.FC<{children: React.ReactNode}> = ({children}) => {
	const f = useCurrentFrame();
	return <div style={{height: '100%', transform: `scale(${1 + Math.sin(f / 7) * 0.022})`}}>{children}</div>;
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

const Caja: React.FC<{x: number; y: number; w: number; h: number; children: React.ReactNode}> = ({
	x, y, w, h, children,
}) => <div style={{position: 'absolute', left: x, top: y, width: w, height: h}}>{children}</div>;

/** Caja + entrada + vida */
const Bloque: React.FC<{
	x: number; y: number; w: number; h: number; at: number; desde?: Origen; fase?: number;
	children: React.ReactNode;
}> = ({x, y, w, h, at, desde, fase, children}) => (
	<Caja x={x} y={y} w={w} h={h}>
		<Entra at={at} desde={desde} style={{height: '100%'}}>
			<Vivo fase={fase}>{children}</Vivo>
		</Entra>
	</Caja>
);

const Pill: React.FC<{texto: string; lleno?: boolean; size?: number}> = ({texto, lleno, size = 38}) => {
	const f = useCurrentFrame();
	return (
		<div
			style={{
				...vidrio,
				...centrado,
				position: 'relative',
				overflow: 'hidden',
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
			{/* destello que recorre el botón */}
			<div style={{position: 'absolute', top: 0, bottom: 0, width: 90, left: `${((f % 54) / 54) * 180 - 40}%`,
				background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.35), transparent)',
				transform: 'skewX(-20deg)'}} />
		</div>
	);
};

const Tarjeta: React.FC<{icono: NombreIcono; texto: string; tachado?: boolean; size?: number; color?: string}> = ({
	icono, texto, tachado, size = 40, color = ORO,
}) => {
	const f = useCurrentFrame();
	return (
		<div style={{...vidrio, ...centrado, height: '100%', gap: 22, padding: 24}}>
			<div style={{transform: `scale(${1 + Math.sin(f / 9) * 0.05}) rotate(${Math.sin(f / 13) * 3}deg)`}}>
				<Icono nombre={icono} tachado={tachado} color={color} size={size * 2.8} />
			</div>
			<div style={{fontSize: size, fontWeight: 900, lineHeight: 1.15}}>{texto}</div>
		</div>
	);
};

const Serif: React.FC<{children: React.ReactNode; size?: number}> = ({children, size = 90}) => (
	<div style={{...centrado, height: '100%'}}>
		<div style={{...degradadoOro, fontFamily: SERIF, fontStyle: 'italic', fontWeight: 700, fontSize: size,
			lineHeight: 1.3, padding: '0 14px'}}>{children}</div>
	</div>
);

const Onda: React.FC<{alto?: number; barras?: number}> = ({alto = 120, barras = 28}) => {
	const t = useCurrentFrame() / FPS;
	return (
		<div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, height: alto}}>
			{Array.from({length: barras}, (_, i) => (
				<div key={i} style={{width: 12, borderRadius: 6, background: i % 3 ? ORO : ORO_SUAVE,
					height: alto * (0.14 + 0.82 * Math.abs(Math.sin(t * 9 + i * 0.55) * Math.sin(t * 3.1 + i * 0.21)))}} />
			))}
		</div>
	);
};

/* ───────────────────────── PLANOS ───────────────────────── */
const PGratis: React.FC = () => (
	<>
		<Bloque x={110} y={520} w={860} h={380} at={-5} desde="escala">
			<Serif size={250}>Gratis.</Serif>
		</Bloque>
		<Bloque x={270} y={950} w={540} h={96} at={4}>
			<Pulso><Pill texto="SÍ, EN SERIO" size={42} /></Pulso>
		</Bloque>
	</>
);

const PVideo: React.FC = () => {
	const ini = useAt('video');
	const viendo = useAt('video.viendo');
	const f = useCurrentFrame();
	return (
		<>
			<Bloque x={270} y={330} w={540} h={860} at={ini} desde="abajo">
				<div style={{...vidrio, ...centrado, height: '100%', gap: 50, borderColor: ORO}}>
					<div style={{transform: `scale(${1 + Math.sin(f / 7) * 0.07})`}}><Icono nombre="play" size={190} /></div>
					<Onda alto={150} barras={18} />
					<div style={{width: '78%', height: 16, borderRadius: 8, background: 'rgba(255,255,255,0.14)'}}>
						<div style={{width: `${Math.min(100, Math.max(4, (f - ini) * 1.6))}%`, height: '100%', borderRadius: 8, background: ORO}} />
					</div>
				</div>
			</Bloque>
			<Bloque x={230} y={1100} w={620} h={100} at={viendo} desde="izq">
				<Pulso><Pill texto="ESTE VIDEO" lleno size={48} /></Pulso>
			</Bloque>
		</>
	);
};

const PCien: React.FC = () => {
	const ini = useAt('cien');
	return (
		<>
			<Bloque x={120} y={450} w={840} h={620} at={ini} desde="escala">
				<div style={{...vidrio, ...centrado, height: '100%',
					boxShadow: '0 0 110px rgba(245,185,90,0.32), 0 30px 70px rgba(0,0,0,0.6)'}}>
					<div style={{...degradadoOro, fontWeight: 900, fontSize: 270, lineHeight: 1}}>100%</div>
					<div style={{fontWeight: 900, fontSize: 150, lineHeight: 1.15}}>GRATIS</div>
				</div>
			</Bloque>
		</>
	);
};

const PSinSub: React.FC = () => (
	<>
		<Bloque x={140} y={340} w={800} h={390} at={useAt('sinsub')} desde="izq">
			<Tarjeta icono="equis" color={ROJO} texto="SIN SUSCRIPCIONES" size={54} />
		</Bloque>
		<Bloque x={140} y={780} w={800} h={390} at={useAt('sinsub.cursos')} desde="der" fase={2}>
			<Tarjeta icono="equis" color={ROJO} texto="SIN CURSOS" size={54} />
		</Bloque>
	</>
);

const PPuedes: React.FC = () => (
	<>
		<Bloque x={130} y={480} w={820} h={200} at={useAt('puedes')} desde="izq">
			<Serif size={120}>Lo mejor:</Serif>
		</Bloque>
		<Bloque x={130} y={720} w={820} h={420} at={useAt('puedes.puedes')} desde="escala" fase={2}>
			<div style={{...vidrio, ...centrado, height: '100%', fontWeight: 900, fontSize: 100, lineHeight: 1.2, borderColor: ORO}}>
				<div>TÚ TAMBIÉN</div>
				<div style={degradadoOro}>PUEDES</div>
			</div>
		</Bloque>
	</>
);

const PHoy: React.FC = () => (
	<>
		<Bloque x={180} y={480} w={720} h={160} at={useAt('hoy')} desde="der">
			<Pulso><Pill texto="HOY MISMO" lleno size={70} /></Pulso>
		</Bloque>
		<Bloque x={140} y={710} w={800} h={440} at={useAt('hoy.pagar')} fase={2}>
			<Tarjeta icono="check" color={VERDE} texto="SIN PAGAR NADA" size={62} />
		</Bloque>
	</>
);

const PIA: React.FC = () => {
	const ia = useAt('ia.ia');
	const herr = useAt('ia.herramientas');
	return (
		<>
			<Bloque x={270} y={440} w={540} h={430} at={useAt('ia')} desde="escala">
				<div style={{...vidrio, ...centrado, height: '100%', borderColor: ORO}}>
					<div style={{...degradadoOro, fontWeight: 900, fontSize: 250, lineHeight: 1.1}}>IA</div>
				</div>
			</Bloque>
			<Bloque x={160} y={920} w={760} h={96} at={ia} desde="izq">
				<Pill texto="Inteligencia artificial" size={44} />
			</Bloque>
			<Bloque x={160} y={1050} w={760} h={110} at={herr} desde="der" fase={2}>
				<Pulso><Pill texto="HERRAMIENTAS GRATIS" lleno size={46} /></Pulso>
			</Bloque>
		</>
	);
};

const PCara: React.FC = () => (
	<>
		<Bloque x={170} y={450} w={740} h={560} at={useAt('cara')} desde="der">
			<Tarjeta icono="cara" tachado texto="Sin tu cara" size={80} />
		</Bloque>
		<Bloque x={230} y={1065} w={620} h={100} at={useAt('cara.falta')} desde="abajo" fase={2}>
			<Pulso><Pill texto="NO HACE FALTA" lleno size={46} /></Pulso>
		</Bloque>
	</>
);

const PVoz: React.FC = () => (
	<Bloque x={170} y={480} w={740} h={640} at={useAt('voz')} desde="izq">
		<Tarjeta icono="mic" tachado texto="Sin tu voz" size={80} />
	</Bloque>
);

const PVozIA: React.FC = () => (
	<>
		<Bloque x={110} y={510} w={860} h={500} at={useAt('vozia')} desde="escala">
			<div style={{...vidrio, ...centrado, height: '100%', gap: 40, borderColor: ORO}}>
				<div style={{...degradadoOro, fontSize: 100, fontWeight: 900}}>Voz con IA</div>
				<Onda alto={220} barras={32} />
			</div>
		</Bloque>
		<Bloque x={230} y={1060} w={620} h={100} at={useAt('vozia.esta')} fase={2}>
			<Pulso><Pill texto="COMO ESTA" lleno size={48} /></Pulso>
		</Bloque>
	</>
);

const PAnim: React.FC = () => (
	<>
		<Bloque x={130} y={440} w={820} h={200} at={useAt('anim')} desde="izq">
			<Pill texto="ANIMACIONES" size={70} />
		</Bloque>
		<Bloque x={130} y={680} w={820} h={200} at={useAt('anim.subs')} desde="der" fase={2}>
			<Pill texto="SUBTÍTULOS DINÁMICOS" size={52} />
		</Bloque>
		<Bloque x={130} y={920} w={820} h={230} at={useAt('anim.brutales')} desde="escala" fase={4}>
			<Pulso><Pill texto="VIDEOS BRUTALES" lleno size={68} /></Pulso>
		</Bloque>
	</>
);

const PHistorias: React.FC = () => (
	<>
		<Bloque x={110} y={450} w={420} h={500} at={useAt('historias')} desde="izq">
			<Tarjeta icono="historia" texto="Historias" size={48} />
		</Bloque>
		<Bloque x={550} y={520} w={420} h={500} at={useAt('historias.datos')} desde="der" fase={2}>
			<Tarjeta icono="dato" texto="Datos curiosos" size={46} />
		</Bloque>
		<Bloque x={180} y={1070} w={720} h={100} at={useAt('historias.gana')} fase={4}>
			<Pulso><Pill texto="LO QUE QUIERAS" lleno size={48} /></Pulso>
		</Bloque>
	</>
);

const PProducto: React.FC = () => (
	<>
		<Bloque x={200} y={450} w={680} h={560} at={useAt('producto')} desde="escala">
			<Tarjeta icono="producto" texto="Tu producto" size={76} />
		</Bloque>
		<Bloque x={230} y={1060} w={620} h={100} at={useAt('producto.vendes')} fase={2}>
			<Pulso><Pill texto="PROMOCIÓNALO" lleno size={46} /></Pulso>
		</Bloque>
	</>
);

const puntoCurva = (t: number) => {
	const P = [[60, 600], [380, 590], [560, 440], [740, 90]];
	const u = 1 - t;
	const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
	return {
		x: P.reduce((s, p, i) => s + p[0] * k[i], 0),
		y: P.reduce((s, p, i) => s + p[1] * k[i], 0),
	};
};

const PVentas: React.FC = () => {
	const frame = useCurrentFrame();
	const ini = useAt('ventas');
	const arriba = useAt('ventas.arriba');
	// se traza desde el inicio del plano y llega a la punta justo tras "para arriba"
	const p = avance(frame, ini + 3, Math.max(20, arriba - ini + 12));
	const puntos = (desde: number, hasta = p) =>
		Array.from({length: 40}, (_, i) => {
			const q = puntoCurva(desde + ((hasta - desde) * i) / 39);
			return `${q.x},${q.y}`;
		}).join(' ');
	const fin = puntoCurva(p);
	const antes = puntoCurva(Math.max(0, p - 0.02));
	const angulo = p > 0.02 ? (Math.atan2(fin.y - antes.y, fin.x - antes.x) * 180) / Math.PI : -10;

	return (
		<>
			<Bloque x={120} y={440} w={840} h={610} at={ini} desde="abajo">
				<div style={{...vidrio, height: '100%', overflow: 'hidden'}}>
					<svg width="100%" height="100%" viewBox="0 0 800 660" fill="none">
						{[120, 240, 360, 480, 600].map((y) => (
							<path key={y} d={`M50 ${y}H750`} stroke="rgba(255,255,255,0.08)" strokeWidth={2} />
						))}
						<polyline points={puntos(0)} stroke={ORO} strokeWidth={38} opacity={0.14} strokeLinecap="round" />
						<polyline points={puntos(0)} stroke={ORO} strokeWidth={13} strokeLinecap="round" />
						{[0, 0.33, 0.66].map((d) => {
							const q = puntoCurva(((frame / 36 + d) % 1) * p);
							return <circle key={d} cx={q.x} cy={q.y} r={9} fill="#fff" opacity={0.85} />;
						})}
						<path d="M-18 -32L40 0L-18 32Z" fill={ORO_SUAVE}
							transform={`translate(${fin.x} ${fin.y}) rotate(${angulo}) scale(${1 + Math.sin(frame / 6) * 0.08})`} />
					</svg>
				</div>
			</Bloque>
			<Bloque x={130} y={1080} w={820} h={104} at={arriba} desde="izq" fase={2}>
				<Pulso><Pill texto="VENTAS PARA ARRIBA" lleno size={50} /></Pulso>
			</Bloque>
		</>
	);
};

const PVirales: React.FC = () => {
	const f = useCurrentFrame();
	const ini = useAt('virales');
	return (
		<>
			{Array.from({length: 6}, (_, i) => (
				<Bloque key={i} x={130 + (i % 3) * 280} y={430 + Math.floor(i / 3) * 320} w={260} h={295}
					at={ini + i * 2} desde={i < 3 ? 'arriba' : 'abajo'} fase={i}>
					<div style={{...vidrio, ...centrado, height: '100%', gap: 24,
						borderColor: Math.floor(f / 6) % 6 === i ? ORO : 'rgba(245,185,90,0.22)'}}>
						<Icono nombre="play" size={88} />
						<div style={{width: '70%', height: 12, borderRadius: 6, background: 'rgba(245,185,90,0.25)'}}>
							<div style={{width: `${((f * 3 + i * 17) % 100)}%`, height: '100%', borderRadius: 6, background: ORO}} />
						</div>
					</div>
				</Bloque>
			))}
			<Bloque x={270} y={1076} w={540} h={108} at={useAt('virales.rompiendo')} desde="escala">
				<Pulso><Pill texto="VIRALES" lleno size={60} /></Pulso>
			</Bloque>
		</>
	);
};

const Lado: React.FC<{icono: NombreIcono; color: string; kicker: string; texto: string}> = ({icono, color, kicker, texto}) => (
	<div style={{...vidrio, ...centrado, height: '100%', gap: 30, borderColor: color}}>
		<Icono nombre={icono} color={color} size={180} />
		<div style={{fontSize: 56, fontWeight: 700, color: GRIS}}>{kicker}</div>
		<div style={{fontSize: 80, fontWeight: 900, color, lineHeight: 1.15}}>{texto}</div>
	</div>
);

const PCaro: React.FC = () => (
	<>
		<Bloque x={150} y={440} w={780} h={600} at={useAt('caro')} desde="izq">
			<Lado icono="equis" color={ROJO} kicker="Afuera" texto="cobran caro" />
		</Bloque>
		<Bloque x={230} y={1075} w={620} h={96} at={useAt('caro.ensenar')} fase={2}>
			<Pill texto="POR ENSEÑARTE ESTO" size={38} />
		</Bloque>
	</>
);

const PAqui: React.FC = () => (
	<Bloque x={150} y={450} w={780} h={700} at={useAt('aqui')} desde="der">
		<Pulso><Lado icono="check" color={VERDE} kicker="Aquí" texto="sin gastar nada" /></Pulso>
	</Bloque>
);

const POla: React.FC = () => {
	const f = useCurrentFrame();
	const ola = (dy: number, fase: number) =>
		'M' + Array.from({length: 41}, (_, i) => `${i * 22},${dy + Math.sin(i / 4 + f / 7 + fase) * 45}`).join(' L');
	return (
		<>
			<Bloque x={130} y={440} w={820} h={330} at={useAt('ola')} desde="escala">
				<Serif size={130}>Aprovecha</Serif>
			</Bloque>
			<Caja x={100} y={780} w={880} h={260}>
				<svg width={880} height={260} fill="none" strokeLinecap="round">
					<path d={ola(90, 0)} stroke={ORO} strokeWidth={12} />
					<path d={ola(140, 1.4)} stroke={ORO_2} strokeWidth={9} opacity={0.55} />
					<path d={ola(190, 2.8)} stroke={ORO_SUAVE} strokeWidth={6} opacity={0.3} />
				</svg>
			</Caja>
			<Bloque x={160} y={1070} w={760} h={100} at={useAt('ola.ola')} fase={2}>
				<Pill texto="ANTES DE QUE PASE LA OLA" size={36} />
			</Bloque>
		</>
	);
};

const PSigueme: React.FC = () => (
	<>
		<Bloque x={180} y={470} w={720} h={180} at={useAt('sigueme')} desde="escala">
			<Pulso><Pill texto="SÍGUEME" lleno size={90} /></Pulso>
		</Bloque>
		<Bloque x={180} y={710} w={720} h={160} at={useAt('sigueme.comenta')} desde="der" fase={2}>
			<Pill texto="COMENTA" size={72} />
		</Bloque>
		<Bloque x={180} y={920} w={720} h={230} at={useAt('sigueme.guia')} fase={4}>
			<div style={{...vidrio, ...centrado, height: '100%', borderColor: ORO}}>
				<div style={{...degradadoOro, fontWeight: 900, fontSize: 150}}>GUÍA</div>
			</div>
		</Bloque>
	</>
);

const PPaso: React.FC = () => {
	const ini = useAt('paso');
	const completo = useAt('paso.completo');
	return (
		<>
			{[1, 2, 3].map((n) => (
				<Bloque key={n} x={170} y={430 + (n - 1) * 190} w={740} h={160} at={ini + (n - 1) * 5}
					desde={n % 2 ? 'izq' : 'der'} fase={n}>
					<div style={{...vidrio, display: 'flex', alignItems: 'center', gap: 40, height: '100%', padding: '0 50px',
						fontSize: 58, fontWeight: 900}}>
						<span style={{color: ORO, fontFamily: SERIF, fontStyle: 'italic', fontSize: 80}}>{n}</span>
						<span style={{flex: 1}}>Paso {n}</span>
						<Icono nombre="check" color={VERDE} size={70} />
					</div>
				</Bloque>
			))}
			<Bloque x={170} y={1050} w={740} h={110} at={completo} desde="escala">
				<Pulso><Pill texto="PASO A PASO COMPLETO" lleno size={44} /></Pulso>
			</Bloque>
		</>
	);
};

const PFinal: React.FC = () => {
	const ini = useAt('final');
	return (
		<>
			<Bloque x={180} y={450} w={720} h={150} at={ini} desde="izq">
				<Pulso><Pill texto="SÍGUEME" lleno size={72} /></Pulso>
			</Bloque>
			<Bloque x={180} y={640} w={720} h={150} at={ini + 3} desde="der" fase={2}>
				<Pill texto="COMENTA GUÍA" size={58} />
			</Bloque>
			<Bloque x={180} y={850} w={720} h={310} at={useAt('final.gastar')} fase={4}>
				<Tarjeta icono="check" color={VERDE} texto="Sin gastar nada" size={48} />
			</Bloque>
		</>
	);
};

const PLANOS: Record<string, React.FC> = {
	gratis: PGratis, video: PVideo, cien: PCien, sinsub: PSinSub,
	puedes: PPuedes, hoy: PHoy, ia: PIA,
	cara: PCara, voz: PVoz, vozia: PVozIA,
	anim: PAnim, historias: PHistorias, producto: PProducto,
	ventas: PVentas, virales: PVirales,
	caro: PCaro, aqui: PAqui,
	ola: POla, sigueme: PSigueme, paso: PPaso, final: PFinal,
};

/* ───────────────────────── CÁMARA Y TRANSICIONES ───────────────────────── */
const ENTRADA = 7;
const SALIDA = 5;

const Camara: React.FC<{
	n: number; ini: number; fin: number; tr: Transicion; siguiente?: Transicion; children: React.ReactNode;
}> = ({n, ini, fin, tr, siguiente, children}) => {
	const frame = useCurrentFrame();

	// Posición de la transición en un frame dado
	const pose = (f: number) => {
		const e = n === 0 ? 1 : avance(f, ini, ENTRADA, rapido);
		const s = siguiente ? avance(f, fin, SALIDA, Easing.in(Easing.cubic)) : 0;
		let x = 0;
		let y = 0;
		let z = 1;
		if (tr === 'der') x += (1 - e) * 420;
		if (tr === 'izq') x -= (1 - e) * 420;
		if (tr === 'abajo') y += (1 - e) * 380;
		if (tr === 'zoom') z *= 0.78 + 0.22 * e;
		if (tr === 'alejar') z *= 1.24 - 0.24 * e;
		if (siguiente === 'der') x -= s * 420;
		if (siguiente === 'izq') x += s * 420;
		if (siguiente === 'abajo') y -= s * 380;
		if (siguiente === 'zoom') z *= 1 + s * 0.22;
		if (siguiente === 'alejar') z *= 1 - s * 0.2;
		// el plano saliente se desvanece en 3 frames para que no se encimen los textos
		const fuera = siguiente ? Math.min(1, Math.max(0, (f - fin) / 3)) : 0;
		return {x, y, z, opacidad: Math.min(1, e * 1.6) * (1 - fuera)};
	};
	const a = pose(frame);
	const b = pose(frame - 1);
	// Motion blur direccional según la velocidad
	const bx = Math.min(30, Math.abs(a.x - b.x) * 0.25);
	const by = Math.min(30, Math.abs(a.y - b.y) * 0.25);
	const bz = Math.min(7, Math.abs(a.z - b.z) * 120);
	const borroso = bx + by + bz > 0.8;

	// Micro-paneo y zoom constantes, alternando el sentido en cada plano
	const u = interpolate(frame, [ini, fin + SALIDA], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
	const lado = n % 2 ? -1 : 1;
	const zoom = n % 2 ? 1.07 - 0.065 * u : 1 + 0.07 * u;
	const panX = lado * (u - 0.5) * 30;
	const panY = (0.5 - u) * 16;

	return (
		<>
			{borroso && (
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<filter id={`mb-${n}`} x="-20%" y="-20%" width="140%" height="140%">
						<feGaussianBlur stdDeviation={`${bx + bz} ${by + bz}`} />
					</filter>
				</svg>
			)}
			<AbsoluteFill
				style={{
					opacity: a.opacidad,
					transformOrigin: '540px 800px',
					transform: `translate(${a.x + panX}px, ${a.y + panY}px) scale(${a.z * zoom})`,
					filter: borroso ? `url(#mb-${n})` : undefined,
				}}
			>
				{children}
			</AbsoluteFill>
		</>
	);
};

const Encabezado: React.FC<{cap: number; at: number}> = ({cap, at}) =>
	CAPITULOS[cap] ? (
		<Caja x={110} y={200} w={860} h={170}>
			<Entra at={at} desde="arriba" dist={80} style={{height: '100%'}}>
				<div style={{...centrado, height: '100%', gap: 8}}>
					<div style={{fontFamily: SERIF, fontStyle: 'italic', fontSize: 70, fontWeight: 700, color: ORO}}>
						{`0${cap}`}
					</div>
					<div style={{fontSize: 34, fontWeight: 800, letterSpacing: 6, color: GRIS}}>{CAPITULOS[cap]}</div>
				</div>
			</Entra>
		</Caja>
	) : null;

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
	if (frame >= enFrame(paginas[n].fin)) return null;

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

/* ───────────────────────── EFECTOS DE SONIDO (opcionales) ───────────────────────── */
// Solo suenan si el archivo existe en public/sfx/
const Efecto: React.FC<{archivo: string; seg: number; volumen: number}> = ({archivo, seg, volumen}) =>
	getStaticFiles().some((f) => f.name === archivo) ? (
		<Sequence from={Math.round(seg * FPS)} durationInFrames={45}>
			<Audio src={staticFile(archivo)} volume={volumen} />
		</Sequence>
	) : null;

/* ───────────────────────── COMPOSICIÓN ───────────────────────── */
const azar = (i: number) => {
	const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
	return v - Math.floor(v);
};

const Fondo: React.FC<{golpe: number}> = ({golpe}) => {
	const f = useCurrentFrame();
	return (
		<AbsoluteFill style={{background: 'linear-gradient(180deg, #0D0B09, #070605)'}}>
			<AbsoluteFill style={{opacity: 0.85 + 0.1 * Math.sin(f / 18) + golpe * 0.3,
				transform: `translate(${Math.sin(f / 47) * 60}px, ${Math.cos(f / 61) * 50}px)`,
				background: 'radial-gradient(ellipse 700px 760px at 540px 820px, rgba(245,185,90,0.25), rgba(229,169,76,0.07) 55%, transparent 100%)'}} />
			{/* polvo dorado en suspensión */}
			{Array.from({length: 30}, (_, i) => {
				const r = 2 + azar(i + 60) * 4;
				return (
					<div key={i} style={{position: 'absolute', width: r * 2, height: r * 2, borderRadius: r, background: ORO,
						left: azar(i) * ANCHO + Math.sin(f / 30 + i) * 24,
						top: ALTO - ((azar(i + 30) * ALTO + f * (1.2 + azar(i + 90) * 2.6)) % ALTO),
						opacity: 0.12 + azar(i + 120) * 0.25}} />
				);
			})}
			<AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 45%, transparent 55%, rgba(0,0,0,0.65) 100%)'}} />
		</AbsoluteFill>
	);
};

const ReelVideo: React.FC<Props> = ({datos}) => {
	const frame = useCurrentFrame();
	if (!datos) return null;
	const cortes = datos.cortes.map((c) => ({...c, ini: Math.round(c.seg * FPS)}));

	let actual = 0;
	cortes.forEach((c, i) => {
		if (c.ini <= frame) actual = i;
	});
	const cap = cortes[actual].cap;
	const inicioCap = cortes.find((c) => c.cap === cap)!.ini;
	const golpe = 1 - avance(frame, cortes[actual].ini, 12);

	return (
		<Anclas.Provider value={datos.anclas}>
			<AbsoluteFill style={{fontFamily: SANS, color: '#fff', overflow: 'hidden'}}>
				<Fondo golpe={golpe} />
				<Audio src={staticFile('voz.wav')} />
				{cortes.map((c, n) => {
					const sig = cortes[n + 1];
					const fin = sig ? sig.ini : Math.ceil(datos.duracionSeg * FPS);
					if (frame < c.ini || (sig && frame >= fin + SALIDA)) return null;
					const Plano = PLANOS[c.id];
					return (
						<Camara key={c.id} n={n} ini={c.ini} fin={fin} tr={c.tr} siguiente={sig?.tr}>
							<Plano />
						</Camara>
					);
				})}
				<Encabezado key={cap} cap={cap} at={inicioCap} />
				<Subtitulos paginas={datos.paginas} />
				{cortes.slice(1).map((c) => (
					<Efecto key={`corte-${c.id}`} archivo="sfx/whoosh.mp3" seg={c.seg} volumen={0.18} />
				))}
				{Object.entries(datos.anclas)
					.filter(([clave]) => clave.includes('.'))
					.map(([clave, seg]) => (
						<Efecto key={clave} archivo="sfx/pop.mp3" seg={seg} volumen={0.18} />
					))}
				{datos.anclas.sigueme !== undefined && (
					<Efecto archivo="sfx/success.mp3" seg={datos.anclas.sigueme} volumen={0.35} />
				)}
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
