"""
Genera public/captions.json a partir de TU locución (public/voz.wav).
NO crea ni modifica audio: voz.wav solo se lee.

Los subtítulos usan el texto exacto de GUION (tildes y puntuación correctas)
y los tiempos reales que detecta faster-whisper.
Si regrabas la voz con otro texto, actualiza GUION, ESCENAS, CUES y CLAVES.
"""
import json
import os
import re
import sys
import unicodedata
from difflib import SequenceMatcher
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
AUDIO = RAIZ / "public" / "voz.wav"
SALIDA = RAIZ / "public" / "captions.json"
CARPETA_SFX = RAIZ / "public" / "sfx"

GUION = (
    "Abres la nevera por cuarta vez en diez minutos "
    "como si mágicamente hubiera aparecido comida nueva. "
    "Y al final te cuento por qué tu cerebro hace eso. "
    "No es hambre de verdad: cuando estás aburrido, cansado o buscando dopamina rápida, "
    "tu cerebro manda una señal falsa de ve a revisar esperando una recompensa fácil. "
    "Lo más loco es que el mismo circuito que te hace abrir la nevera sin hambre "
    "es el que te hace revisar notificaciones cada dos minutos. "
    "¿Eres del equipo reviso la nevera aunque no haya nada o del equipo miro el celular y cierro? "
    "Comenta uno o dos y sígueme para más."
)

# (id de escena, primeras palabras de la escena) — en orden
ESCENAS = [
    ("nevera", "Abres la nevera por cuarta"),
    ("cerebro", "No es hambre de verdad"),
    ("celular", "Lo más loco es que el mismo circuito"),
    ("cierre", "Eres del equipo reviso la nevera"),
]

# (nombre del cue, frase que lo dispara) — en el MISMO orden del guion
CUES = [
    ("cuarta_vez", "cuarta vez"),
    ("comida_nueva", "comida nueva"),
    ("cerebro_gancho", "tu cerebro hace eso"),
    ("dopamina", "dopamina rápida"),
    ("senal_falsa", "señal falsa"),
    ("circuito", "mismo circuito"),
    ("notificaciones", "revisar notificaciones"),
    ("equipo_nevera", "reviso la nevera"),
    ("equipo_celular", "miro el celular"),
    ("comenta", "Comenta uno o dos"),
    ("sigueme", "sígueme"),
]

CLAVES = {
    "nevera", "cuarta", "diez", "comida", "cerebro",
    "hambre", "aburrido", "cansado", "dopamina", "rápida",
    "señal", "falsa", "recompensa", "circuito",
    "notificaciones", "minutos", "equipo", "celular",
    "comenta", "sígueme",
}

MAX_PALABRAS = 4
MAX_LETRAS = 22


def normalizar(texto: str) -> str:
    sin_tildes = unicodedata.normalize("NFD", texto.lower())
    return re.sub(r"[^a-z0-9ñ]", "", "".join(c for c in sin_tildes if unicodedata.category(c) != "Mn"))


def transcribir():
    from faster_whisper import WhisperModel

    modelo = WhisperModel(os.getenv("WHISPER_MODEL", "small"), device="cpu", compute_type="int8")
    segmentos, info = modelo.transcribe(
        str(AUDIO),
        language="es",
        word_timestamps=True,
        vad_filter=False,
        condition_on_previous_text=False,
    )
    palabras = [
        {"text": p.word.strip(), "start": float(p.start), "end": float(p.end)}
        for s in segmentos
        for p in (s.words or [])
        if normalizar(p.word)
    ]
    return palabras, float(info.duration)


def alinear(oidas, duracion):
    """Asigna a cada palabra del GUION el tiempo de la palabra que oyó Whisper."""
    guion = GUION.split()
    a = [normalizar(p) for p in guion]
    b = [normalizar(p["text"]) for p in oidas]
    bloques = SequenceMatcher(None, a, b, autojunk=False).get_opcodes()

    tiempos = [None] * len(guion)
    pistas = {}
    exactas = 0
    for tipo, i1, i2, j1, j2 in bloques:
        if tipo == "equal" or (tipo == "replace" and i2 - i1 == j2 - j1):
            for i, j in zip(range(i1, i2), range(j1, j2)):
                tiempos[i] = (oidas[j]["start"], oidas[j]["end"])
            if tipo == "equal":
                exactas += i2 - i1
        elif tipo == "replace":
            pistas[(i1, i2)] = (oidas[j1]["start"], oidas[j2 - 1]["end"])

    cobertura = exactas / len(guion)
    print(f"Coincidencia guion/audio: {cobertura:.0%}")
    if cobertura < 0.6:
        sys.exit(
            "ERROR: voz.wav no coincide con GUION. Whisper oyó:\n"
            + " ".join(p["text"] for p in oidas)
        )

    i = 0
    while i < len(guion):
        if tiempos[i] is not None:
            i += 1
            continue
        j = i
        while j < len(guion) and tiempos[j] is None:
            j += 1
        izq = tiempos[i - 1][1] if i else 0.0
        der = tiempos[j][0] if j < len(guion) else duracion
        izq, der = pistas.get((i, j), (izq, max(der, izq + 0.08 * (j - i))))
        total = sum(len(a[k]) + 1 for k in range(i, j))
        t = izq
        for k in range(i, j):
            paso = (der - izq) * (len(a[k]) + 1) / total
            tiempos[k] = (t, t + paso)
            t += paso
        i = j

    resultado = []
    previo = 0.0
    for palabra, (inicio, fin) in zip(guion, tiempos):
        inicio = min(max(inicio, previo), duracion)
        fin = min(max(fin, inicio + 0.05), duracion)
        resultado.append({"text": palabra, "start": round(inicio, 3), "end": round(fin, 3)})
        previo = inicio
    return resultado


def marcar(palabras, lista):
    """Convierte [(id, frase)] en [{id, start}] buscando cada frase en orden."""
    limpias = [normalizar(p["text"]) for p in palabras]
    marcas, desde = [], 0
    for nombre, frase in lista:
        buscada = [normalizar(x) for x in frase.split()]
        n = len(buscada)
        pos = next((i for i in range(desde, len(limpias) - n + 1) if limpias[i:i + n] == buscada), None)
        if pos is None:
            sys.exit(f"ERROR: la frase '{frase}' ({nombre}) no está en GUION en ese orden.")
        marcas.append({"id": nombre, "start": palabras[pos]["start"]})
        desde = pos + 1
    return marcas


def paginar(palabras):
    """Agrupa las palabras en bloques cortos, cortando también en la puntuación."""
    paginas, actual = [], []

    def cerrar():
        if actual:
            paginas.append({
                "start": actual[0]["start"],
                "end": actual[-1]["end"],
                "text": " ".join(p["text"] for p in actual),
                "words": [{**p, "key": normalizar(p["text"]) in claves} for p in actual],
            })
            actual.clear()

    claves = {normalizar(c) for c in CLAVES}
    for palabra in palabras:
        largo = len(" ".join(p["text"] for p in actual + [palabra]))
        if actual and (len(actual) >= MAX_PALABRAS or largo > MAX_LETRAS):
            cerrar()
        actual.append(palabra)
        if palabra["text"][-1] in ".,:;?!":
            cerrar()
    cerrar()
    return paginas


def main():
    if not AUDIO.is_file():
        sys.exit("ERROR: falta public/voz.wav")
    oidas, duracion = transcribir()
    palabras = alinear(oidas, duracion)
    sfx = sorted(
        f.name for f in CARPETA_SFX.glob("*") if f.suffix.lower() in {".wav", ".mp3", ".ogg", ".m4a"}
    ) if CARPETA_SFX.is_dir() else []
    datos = {
        "duration": round(duracion, 3),
        "scenes": marcar(palabras, ESCENAS),
        "cues": marcar(palabras, CUES),
        "pages": paginar(palabras),
        "sfx": sfx,
    }
    SALIDA.write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"OK: {SALIDA.name} con {len(palabras)} palabras y {duracion:.2f} s")


if __name__ == "__main__":
    main()
