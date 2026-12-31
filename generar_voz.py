"""Genera public/captions.json a partir de public/voz.wav usando faster-whisper.

El TEXTO de los subtítulos sale de tu guion (ortografía correcta: USDT, Binance...)
y los TIEMPOS salen de Whisper (pausas reales de tu voz).
"""

from __future__ import annotations

import difflib
import json
import os
import re
import shutil
import unicodedata

from faster_whisper import WhisperModel, decode_audio

SALIDA_WAV = "public/voz.wav"
RESPALDO_WAV = "voz_base.wav"
SALIDA_JSON = "public/captions.json"

MODELO = os.getenv("WHISPER_MODEL", "small")  # "base" es más rápido, "small" más preciso
SAMPLE_RATE = 16000
COINCIDENCIA_MINIMA = 0.45

# Cada escena tiene sus frases cortas. *palabra* = se destaca en color de acento.
GUION: list[tuple[str, list[str]]] = [
    (
        "gancho",
        [
            "¿Ves cómo la gente",
            "está haciendo *miles* *de* *dólares*",
            "creando videos con",
            "*inteligencia* *artificial*",
            "y tú todavía",
            "sigues sin hacer *ninguno?*",
        ],
    ),
    (
        "animo",
        [
            "*No* *pierdas* *las* *ganas.*",
            "Porque aquí tienes",
            "una *guía* cien por ciento",
            "*explicativa* para crear",
            "tus videos con",
            "*inteligencia* *artificial*",
            "y *animaciones* *gratuitas.*",
        ],
    ),
    (
        "celular",
        [
            "Todo desde tu *celular*",
            "y con herramientas *gratis,*",
            "donde lo *único*",
            "que gastarás dinero",
            "es en comprar *la* *guía.*",
        ],
    ),
    (
        "venezuela",
        [
            "Y lo mejor,",
            "si estás en *Venezuela,*",
            "la guía cuesta solo",
            "*tres* *mil* *bolívares*",
            "por *Pago* *Móvil*",
            "o *tres* *USDT*",
            "si pagas por *Binance.*",
        ],
    ),
    (
        "cta",
        [
            "Si quieres la guía,",
            "comenta la palabra *GUÍA*",
            "o revisa el *enlace*",
            "de mi *perfil*",
            "y *arranca* hoy mismo.",
        ],
    ),
]

# Momentos en los que aparece cada elemento visual: (escena, palabra, nº de aparición)
CUES: dict[str, tuple[str, str, int]] = {
    "dolares": ("gancho", "dólares", 0),
    "ia": ("gancho", "inteligencia", 0),
    "tu": ("gancho", "tú", 0),
    "ninguno": ("gancho", "ninguno", 0),
    "guia": ("animo", "guía", 0),
    "explicativa": ("animo", "explicativa", 0),
    "videos": ("animo", "videos", 0),
    "ia2": ("animo", "inteligencia", 0),
    "animaciones": ("animo", "animaciones", 0),
    "gratuitas": ("animo", "gratuitas", 0),
    "celular": ("celular", "celular", 0),
    "herramientas": ("celular", "herramientas", 0),
    "unico": ("celular", "único", 0),
    "comprarGuia": ("celular", "guía", 0),
    "venezuela": ("venezuela", "Venezuela", 0),
    "bolivares": ("venezuela", "tres", 0),
    "pagoMovil": ("venezuela", "Pago", 0),
    "usdt": ("venezuela", "tres", 1),
    "binance": ("venezuela", "Binance", 0),
    "comenta": ("cta", "comenta", 0),
    "enlace": ("cta", "enlace", 0),
    "arranca": ("cta", "arranca", 0),
}


def normalizar(texto: str) -> str:
    texto = unicodedata.normalize("NFD", texto.lower())
    texto = "".join(c for c in texto if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]", "", texto)


def repartir(palabras: list[str], inicio: float, fin: float) -> list[tuple[float, float]]:
    """Reparte un tramo corto entre palabras según su longitud."""
    pesos = [max(len(normalizar(p)), 1) for p in palabras]
    total = sum(pesos)
    tiempos = []
    cursor = inicio
    for peso in pesos:
        siguiente = cursor + (fin - inicio) * peso / total
        tiempos.append((cursor, siguiente))
        cursor = siguiente
    return tiempos


def transcribir(audio) -> list[dict]:
    print(f"Transcribiendo con Whisper '{MODELO}'...")
    modelo = WhisperModel(MODELO, device="cpu", compute_type="int8")
    segmentos, _ = modelo.transcribe(
        audio,
        language="es",
        beam_size=5,
        word_timestamps=True,
        condition_on_previous_text=False,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 300},
        initial_prompt="Guía para crear videos con inteligencia artificial. Venezuela, Pago Móvil, USDT, Binance.",
    )

    oidas: list[dict] = []
    for segmento in segmentos:
        for palabra in segmento.words or []:
            original = palabra.word.strip()
            limpia = normalizar(original)
            if not limpia:
                continue
            # Whisper suele escribir los números con cifras
            equivalencias = {
                "100": "cien por ciento" if "%" in original else "cien",
                "3000": "tres mil",
                "3": "tres",
            }
            partes = equivalencias.get(limpia, limpia).split()
            for parte, (a, b) in zip(partes, repartir(partes, palabra.start, palabra.end)):
                oidas.append({"norm": normalizar(parte), "start": a, "end": b})
    return oidas


def alinear(guion: list[str], oidas: list[dict], duracion: float) -> list[tuple[float, float]]:
    """Asigna a cada palabra del guion un (start, end) tomado de Whisper."""
    if not oidas:
        raise RuntimeError("Whisper no detectó voz en public/voz.wav.")

    a = [normalizar(p) for p in guion]
    b = [o["norm"] for o in oidas]
    tiempos: list[tuple[float, float] | None] = [None] * len(guion)
    exactas = 0

    for tipo, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tipo == "equal":
            for i, j in zip(range(i1, i2), range(j1, j2)):
                tiempos[i] = (oidas[j]["start"], oidas[j]["end"])
                exactas += 1
        elif tipo == "replace":
            tramo = repartir(guion[i1:i2], oidas[j1]["start"], oidas[j2 - 1]["end"])
            tiempos[i1:i2] = tramo
        elif tipo == "delete":
            inicio = oidas[j1 - 1]["end"] if j1 > 0 else 0.0
            fin = oidas[j1]["start"] if j1 < len(oidas) else duracion
            fin = max(fin, inicio + 0.12 * (i2 - i1))
            tiempos[i1:i2] = repartir(guion[i1:i2], inicio, fin)

    ratio = exactas / len(guion)
    print(f"Coincidencia guion/audio: {ratio:.0%}")
    if ratio < COINCIDENCIA_MINIMA:
        escuchado = " ".join(b)
        raise RuntimeError(
            f"El audio no coincide con el guion ({ratio:.0%}). Whisper escuchó: {escuchado}"
        )

    # Garantiza orden creciente y valores dentro del audio
    limpios: list[tuple[float, float]] = []
    anterior = 0.0
    for tramo in tiempos:
        inicio, fin = tramo if tramo else (anterior, anterior + 0.1)
        inicio = min(max(inicio, anterior), duracion)
        fin = min(max(fin, inicio + 0.05), duracion)
        limpios.append((inicio, fin))
        anterior = inicio
    return limpios


def construir_captions(oidas: list[dict], duracion: float) -> dict:
    planas = []  # (escena, nº de página, texto, destacado)
    num_pagina = 0
    for escena, frases in GUION:
        for frase in frases:
            for token in frase.split():
                planas.append((escena, num_pagina, token.replace("*", ""), "*" in token))
            num_pagina += 1

    tiempos = alinear([p[2] for p in planas], oidas, duracion)

    pages: list[dict] = []
    ultima = -1
    for (escena, pagina, texto, destacado), (inicio, fin) in zip(planas, tiempos):
        if pagina != ultima:
            pages.append({"scene": escena, "start": round(inicio, 3), "end": 0.0, "words": []})
            ultima = pagina
        pages[-1]["words"].append(
            {"text": texto, "start": round(inicio, 3), "end": round(fin, 3), "highlight": destacado}
        )

    for i, page in enumerate(pages):
        fin_voz = page["words"][-1]["end"]
        siguiente = pages[i + 1]["start"] if i + 1 < len(pages) else duracion
        # En pausas largas el subtítulo desaparece poco después de la última palabra
        page["end"] = round(min(siguiente, fin_voz + 0.6), 3)
    pages[-1]["end"] = round(duracion, 3)

    inicios = []
    for escena, _ in GUION:
        primera = next(p for p in pages if p["scene"] == escena)
        inicios.append(max(primera["start"] - 0.12, 0.0))
    inicios[0] = 0.0

    scenes = [
        {
            "id": escena,
            "start": round(inicios[i], 3),
            "end": round(inicios[i + 1] if i + 1 < len(GUION) else duracion, 3),
        }
        for i, (escena, _) in enumerate(GUION)
    ]

    cues = {}
    for nombre, (escena, palabra, n) in CUES.items():
        coincidencias = [
            w["start"]
            for p in pages
            if p["scene"] == escena
            for w in p["words"]
            if normalizar(w["text"]) == normalizar(palabra)
        ]
        cues[nombre] = coincidencias[n]

    return {
        "duration": round(duracion, 3),
        "scenes": scenes,
        "cues": cues,
        "pages": pages,
    }


def main() -> None:
    os.makedirs(os.path.dirname(SALIDA_WAV), exist_ok=True)
    if os.path.exists(SALIDA_WAV) and os.path.getsize(SALIDA_WAV) > 0:
        print(f"Usando audio existente en {SALIDA_WAV}")
    elif os.path.exists(RESPALDO_WAV) and os.path.getsize(RESPALDO_WAV) > 0:
        shutil.copyfile(RESPALDO_WAV, SALIDA_WAV)
        print(f"Copiado respaldo a {SALIDA_WAV}")
    else:
        raise FileNotFoundError(
            "No se encontró public/voz.wav. Sube tu archivo public/voz.wav al repositorio para continuar."
        )

    audio = decode_audio(SALIDA_WAV, sampling_rate=SAMPLE_RATE)
    duracion = len(audio) / SAMPLE_RATE
    captions = construir_captions(transcribir(audio), duracion)

    with open(SALIDA_JSON, "w", encoding="utf-8") as f:
        json.dump(captions, f, ensure_ascii=False, indent=2)
    print(f"Generado {SALIDA_JSON} con duración {duracion:.2f}s y {len(captions['pages'])} subtítulos")


if __name__ == "__main__":
    main()
