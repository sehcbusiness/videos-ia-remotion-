"""Genera public/voz.mp3 y public/captions.json para la composición "Video".

Requisito:  pip install "edge-tts>=7.2.7"
Uso:        python generar_voz.py
Opcional:   VOZ=es-MX-JorgeNeural VELOCIDAD=+15% python generar_voz.py
"""
import asyncio
import json
import os
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent
AUDIO_PATH = ROOT / "public" / "voz.mp3"
JSON_PATH = ROOT / "public" / "captions.json"

VOCES = ["es-VE-SebastianNeural", "es-CO-GonzaloNeural", "es-MX-JorgeNeural"]
VELOCIDAD = os.getenv("VELOCIDAD") or "+10%"
BITRATE = 48_000  # edge-tts entrega MP3 mono CBR a 48 kbps

GUION = [
    "¿Cómo hacer videos virales en 9:16 desde el teléfono sin pagar herramientas caras cada mes?",
    "Con Gemini armas la idea y el guion, en Claude o Antigravity generas el código de Remotion y la voz con subtítulos...",
    "...y lo subes a GitHub Actions para que renderice tu video 1080x1920 en la nube, todo desde tu teléfono.",
    "Si quieres el paso a paso completo con capturas reales, armé la guía por solo 3.000 bolívares o 3 USDT por Binance, disponible solo por 7 días.",
    "Deja de pagar suscripciones que apenas usas y arma tu propio sistema. Escríbeme ahora antes de que cierren los 7 días.",
]

# Cómo se PRONUNCIA cada término (en pantalla se muestra el original).
PRONUNCIACION = {
    "9:16": "nueve dieciséis",
    "1080x1920": "mil ochenta por mil novecientos veinte",
    "3.000": "tres mil",
    "3": "tres",
    "7": "siete",
    "USDT": "U S D T",
}

DESTACADAS = {
    "virales", "9:16", "teléfono", "gemini", "claude", "antigravity", "remotion",
    "subtítulos", "github", "actions", "1080x1920", "nube", "guía", "3.000",
    "bolívares", "3", "usdt", "binance", "7", "días", "suscripciones",
    "sistema", "escríbeme",
}

SIGNOS = "¿?¡!.,;:…\"'"


def hablado(token: str) -> str:
    nucleo = token.strip(SIGNOS)
    if nucleo in PRONUNCIACION:
        return token.replace(nucleo, PRONUNCIACION[nucleo])
    return token


async def sintetizar(texto: str, voz: str):
    """Devuelve (bytes_mp3, marcas_de_palabra) con hasta 4 intentos."""
    for intento in range(4):
        try:
            com = edge_tts.Communicate(texto, voz, rate=VELOCIDAD, boundary="WordBoundary")
            audio = bytearray()
            marcas = []
            async for chunk in com.stream():
                if chunk["type"] == "audio":
                    audio.extend(chunk["data"])
                elif chunk["type"] == "WordBoundary":
                    inicio = chunk["offset"] / 10_000_000
                    fin = inicio + chunk["duration"] / 10_000_000
                    marcas.append((chunk["text"], inicio, fin))
            if not audio or not marcas:
                raise RuntimeError("respuesta sin audio o sin marcas de tiempo")
            return bytes(audio), marcas
        except Exception as error:
            if intento == 3:
                raise
            print(f"  Reintentando ({voz}): {error}")
            await asyncio.sleep(2 * (intento + 1))


def alinear(tokens, marcas, duracion):
    """Asigna las marcas de edge-tts a las palabras que se ven en pantalla."""
    hablados = [hablado(t) for t in tokens]
    texto = " ".join(hablados).lower()
    rangos, pos = [], 0
    for h in hablados:
        rangos.append((pos, pos + len(h)))
        pos += len(h) + 1

    tiempos = [None] * len(tokens)
    cursor = 0
    for palabra, inicio, fin in marcas:
        desde = texto.find(palabra.lower(), cursor)
        if desde < 0:
            continue
        cursor = desde + len(palabra)
        for i, (a, b) in enumerate(rangos):
            if a < cursor and desde < b:
                previo = tiempos[i]
                tiempos[i] = (previo[0], fin) if previo else (inicio, fin)

    # Rellena las palabras que no hayan recibido marca.
    i = 0
    while i < len(tiempos):
        if tiempos[i] is not None:
            i += 1
            continue
        j = i
        while j < len(tiempos) and tiempos[j] is None:
            j += 1
        ini = tiempos[i - 1][1] if i > 0 else 0.0
        fin = tiempos[j][0] if j < len(tiempos) else duracion
        paso = max(fin - ini, 0.0) / (j - i)
        for k in range(i, j):
            tiempos[k] = (ini + paso * (k - i), ini + paso * (k - i + 1))
        i = j
    return tiempos


def paginar(palabras):
    """Agrupa en bloques cortos de subtítulos (máx. 4 palabras)."""
    paginas, actual = [], []
    for p in palabras:
        largo = sum(len(x["text"]) + 1 for x in actual) + len(p["text"])
        if actual and (len(actual) == 4 or largo > 26):
            paginas.append(actual)
            actual = []
        actual.append(p)
        if p["text"].endswith((".", ",", "?", "!")):
            paginas.append(actual)
            actual = []
    if actual:
        paginas.append(actual)
    return paginas


async def generar(voz: str):
    audio_total = bytearray()
    escenas, paginas = [], []
    offset = 0.0
    for numero, frase in enumerate(GUION):
        tokens = frase.split()
        audio, marcas = await sintetizar(" ".join(hablado(t) for t in tokens), voz)
        duracion = len(audio) * 8 / BITRATE
        palabras = [
            {
                "text": token,
                "start": round(offset + ini, 3),
                "end": round(offset + fin, 3),
                "highlight": token.strip(SIGNOS).lower() in DESTACADAS,
            }
            for token, (ini, fin) in zip(tokens, alinear(tokens, marcas, duracion))
        ]
        grupos = paginar(palabras)
        for i, grupo in enumerate(grupos):
            if i + 1 < len(grupos):
                fin_pagina = grupos[i + 1][0]["start"]
            else:
                fin_pagina = min(grupo[-1]["end"] + 0.35, offset + duracion)
            paginas.append({"start": grupo[0]["start"], "end": round(fin_pagina, 3), "words": grupo})
        escenas.append({"start": round(offset, 3), "end": round(offset + duracion, 3)})
        audio_total.extend(audio)
        offset += duracion
        print(f"  Escena {numero + 1}: {duracion:.2f} s")
    return bytes(audio_total), {"duration": round(offset, 3), "scenes": escenas, "pages": paginas}


async def main():
    preferida = os.getenv("VOZ")
    voces = ([preferida] if preferida else []) + [v for v in VOCES if v != preferida]
    for voz in voces:
        try:
            print(f"Generando con {voz} ({VELOCIDAD})")
            audio, datos = await generar(voz)
            break
        except Exception as error:
            print(f"Falló {voz}: {error}")
    else:
        raise SystemExit("No se pudo generar la voz con ninguna de las voces.")

    AUDIO_PATH.parent.mkdir(parents=True, exist_ok=True)
    AUDIO_PATH.write_bytes(audio)
    JSON_PATH.write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Listo: {datos['duration']:.1f} s en public/voz.mp3 y public/captions.json")


if __name__ == "__main__":
    asyncio.run(main())
