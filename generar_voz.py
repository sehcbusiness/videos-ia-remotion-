
"""
Genera public/captions.json a partir de TU locución (public/voz.wav).
NO crea ni modifica audio: voz.wav solo se lee.

Los subtítulos usan el texto exacto de GUION (tildes y puntuación correctas)
y los tiempos reales que detecta faster-whisper.
Si regrabas la voz con otro texto, actualiza GUION, ESCENAS y CUES.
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
    "Lo perdió todo. Intentos fallidos, malas decisiones y gastos que nunca volvieron... "
    "lo dejaron en cero. Frustrado y sin saber qué hacer, pensó en rendirse. "
    "Hasta que una noche, navegando en su teléfono, encontró una guía diferente. "
    "No le prometía magia... le enseñaba a crear videos con inteligencia artificial "
    "completamente gratis e ilimitados. Decidió conseguirla, aplicó el paso a paso desde cero "
    "y empezó a sacar video tras video sin gastar de más. "
    "En pocos días ya estaba ganando vistas, recuperando el terreno y levantando su proyecto. "
    "Si tú tampoco quieres seguir perdiendo tiempo ni dinero, comenta la palabra guía "
    "o entra al enlace de mi perfil y empieza hoy mismo."
)

# (id de escena, primeras palabras de la escena) — en orden
ESCENAS = [
    ("gancho", "Lo perdió todo"),
    ("caida", "Intentos fallidos"),
    ("rendirse", "Frustrado y sin"),
    ("telefono", "Hasta que una"),
    ("guia", "No le prometía"),
    ("accion", "Decidió conseguirla"),
    ("vistas", "En pocos días"),
    ("cta", "Si tú tampoco"),
]

# (nombre del cue, frase que lo dispara) — en el MISMO orden del guion
CUES = [
    ("perdio", "perdió"), ("todo", "todo"), ("intentos", "Intentos"),
    ("decisiones", "malas decisiones"), ("gastos", "gastos"), ("volvieron", "volvieron"),
    ("dejaron", "dejaron"), ("cero", "cero"), ("frustrado", "Frustrado"),
    ("sinsaber", "sin saber"), ("rendirse", "rendirse"), ("noche", "noche"),
    ("telefono", "teléfono"), ("guia", "guía"), ("diferente", "diferente"),
    ("magia", "magia"), ("crear", "crear videos"), ("ia", "inteligencia"),
    ("gratis", "gratis"), ("ilimitados", "ilimitados"), ("conseguirla", "conseguirla"),
    ("paso", "paso a paso"), ("videos", "video tras video"), ("gastar", "sin gastar"),
    ("dias", "pocos días"), ("vistas", "vistas"), ("recuperando", "recuperando"),
    ("proyecto", "levantando"), ("tiempo", "tiempo"), ("dinero", "dinero"),
    ("comenta", "comenta"), ("palabra", "palabra guía"), ("enlace", "enlace"),
    ("hoy", "empieza hoy"),
]

CLAVES = {
    "perdio", "todo", "fallidos", "gastos", "cero", "frustrado", "rendirse", "telefono",
    "guia", "diferente", "magia", "videos", "inteligencia", "artificial", "gratis",
    "ilimitados", "vistas", "proyecto", "tiempo", "dinero", "comenta", "enlace", "hoy",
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
    pistas = {}  # tramos donde Whisper oyó algo distinto (ej. "2" en vez de "dos")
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

    # Rellena huecos repartiendo el tiempo según el largo de cada palabra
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

    palabras, anterior = [], 0.0
    for texto, (ini, fin) in zip(guion, tiempos):
        ini = min(max(ini, anterior), duracion)
        fin = min(max(fin, ini + 0.06), duracion)
        anterior = ini
        palabras.append({
            "text": texto,
            "start": round(ini, 3),
            "end": round(fin, 3),
            "highlight": normalizar(texto) in CLAVES,
        })
    return palabras


def buscar(normales, frase, desde):
    objetivo = [normalizar(p) for p in frase.split()]
    for i in range(desde, len(normales) - len(objetivo) + 1):
        if normales[i : i + len(objetivo)] == objetivo:
            return i
    sys.exit(f"ERROR: la frase «{frase}» no está en GUION (o está fuera de orden).")


def armar_datos(palabras, duracion):
    normales = [normalizar(p["text"]) for p in palabras]

    inicios, cursor = [], 0
    for _, frase in ESCENAS:
        cursor = buscar(normales, frase, cursor)
        inicios.append(cursor)

    limites = [0.0] + [round(max(0.0, palabras[i]["start"] - 0.12), 3) for i in inicios[1:]]
    limites.append(round(duracion, 3))
    escenas = [
        {"id": nombre, "start": limites[n], "end": limites[n + 1]}
        for n, (nombre, _) in enumerate(ESCENAS)
    ]

    cues, cursor = {}, 0
    for nombre, frase in CUES:
        cursor = buscar(normales, frase, cursor)
        cues[nombre] = palabras[cursor]["start"]
        cursor += 1

    paginas, actual = [], []
    for i, p in enumerate(palabras):
        actual.append(p)
        sig = palabras[i + 1] if i + 1 < len(palabras) else None
        cortar = (
            sig is None
            or (i + 1) in inicios
            or len(actual) >= MAX_PALABRAS
            or re.search(r"[.,;:?!…]$", p["text"])
            or sig["start"] - p["end"] > 0.45
            or len(" ".join(w["text"] for w in actual + [sig])) > MAX_LETRAS
        )
        if cortar:
            paginas.append({"start": actual[0]["start"], "end": actual[-1]["end"], "words": actual})
            actual = []
    for n, pagina in enumerate(paginas):
        tope = paginas[n + 1]["start"] if n + 1 < len(paginas) else duracion
        pagina["end"] = round(min(tope, pagina["end"] + 0.6), 3)

    sfx = []
    if CARPETA_SFX.is_dir():
        sfx = sorted(
            f.name for f in CARPETA_SFX.iterdir()
            if f.suffix.lower() in {".mp3", ".wav", ".ogg", ".m4a"} and f.stat().st_size > 0
        )

    return {"duration": round(duracion, 3), "scenes": escenas, "cues": cues, "pages": paginas, "sfx": sfx}


def main():
    if not AUDIO.is_file() or AUDIO.stat().st_size < 10_000:
        sys.exit("ERROR: falta public/voz.wav (tu locución). No se genera ninguna voz automática.")

    oidas, duracion = transcribir()
    if not oidas:
        sys.exit("ERROR: Whisper no detectó palabras en voz.wav.")

    datos = armar_datos(alinear(oidas, duracion), duracion)
    SALIDA.write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"OK: {SALIDA} | {datos['duration']} s | {len(datos['pages'])} páginas | SFX: {datos['sfx'] or 'ninguno'}")
    for e in datos["scenes"]:
        print(f"  {e['id']:<9} {e['start']:>6.2f} → {e['end']:>6.2f}")


if __name__ == "__main__":
    main()
