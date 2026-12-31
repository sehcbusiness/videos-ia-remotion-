import json
import os
import shutil
import wave

SALIDA_WAV = "public/voz.wav"
RESPALDO_WAV = "voz_base.wav"
SALIDA_JSON = "public/captions.json"

GUION_BLOQUES = [
    (
        "¿Ves cómo la gente está haciendo miles de dólares creando videos con inteligencia artificial y tú todavía sigues sin hacer ninguno?",
        ["miles", "dólares", "inteligencia", "artificial"],
    ),
    (
        "No pierdas las ganas. Porque aquí tienes una guía cien por ciento explicativa para crear tus videos con inteligencia artificial y animaciones gratuitas.",
        ["guía", "explicativa", "inteligencia", "artificial", "animaciones", "gratuitas"],
    ),
    (
        "Todo desde tu celular y con herramientas gratis, donde lo único que gastarás dinero es en comprar la guía.",
        ["celular", "herramientas", "gratis", "único", "guía"],
    ),
    (
        "Y lo mejor, si estás en Venezuela, la guía cuesta solo tres mil bolívares por Pago Móvil o tres USDT si pagas por Binance.",
        ["Venezuela", "guía", "tres", "mil", "bolívares", "Pago", "Móvil", "USDT", "Binance"],
    ),
    (
        "Si quieres la guía, comenta la palabra guía o revisa el enlace de mi perfil y arranca hoy mismo.",
        ["guía", "comenta", "palabra", "enlace", "perfil", "arranca"],
    ),
]


def obtener_duracion_wav(ruta_wav: str) -> float:
    with wave.open(ruta_wav, "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        if rate <= 0:
            raise ValueError("El framerate de public/voz.wav no es válido.")
        return frames / float(rate)


def construir_captions(duracion: float) -> dict:
    num_escenas = 4  # Hook, Tools, Offer, CallToAction
    duracion_escena = duracion / num_escenas
    scenes = []
    for i in range(num_escenas):
        start = round(i * duracion_escena, 3)
        end = round(duracion if i == num_escenas - 1 else (i + 1) * duracion_escena, 3)
        scenes.append({"start": start, "end": end})

    # Repartir las frases/páginas de subtítulos a lo largo de la duración total
    total_palabras = sum(len(frase.split()) for frase, _ in GUION_BLOQUES)
    tiempo_por_palabra = duracion / max(total_palabras, 1)

    pages = []
    cursor = 0.0
    for idx, (frase, destacados) in enumerate(GUION_BLOQUES):
        palabras = frase.split()
        # Dividir frases largas en grupos de hasta 5 palabras para que quepan grandes en 9:16
        tam_grupo = 5
        for g_start in range(0, len(palabras), tam_grupo):
            grupo = palabras[g_start : g_start + tam_grupo]
            page_start = round(cursor, 3)
            words_data = []
            for w in grupo:
                w_start = round(cursor, 3)
                cursor += tiempo_por_palabra
                w_end = round(min(cursor, duracion), 3)
                limpia = w.strip("¿?.,¡!")
                es_destacada = any(d.lower() == limpia.lower() for d in destacados)
                words_data.append(
                    {
                        "text": w,
                        "start": w_start,
                        "end": max(w_end, round(w_start + 0.05, 3)),
                        "highlight": es_destacada,
                    }
                )
            page_end = round(min(cursor + 0.15, duracion), 3)
            if idx == len(GUION_BLOQUES) - 1 and g_start + tam_grupo >= len(palabras):
                page_end = round(duracion, 3)
            pages.append(
                {
                    "start": page_start,
                    "end": max(page_end, round(page_start + 0.2, 3)),
                    "words": words_data,
                }
            )

    return {
        "duration": round(duracion, 3),
        "scenes": scenes,
        "pages": pages,
    }


def main():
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

    duracion = obtener_duracion_wav(SALIDA_WAV)
    captions = construir_captions(duracion)
    with open(SALIDA_JSON, "w", encoding="utf-8") as f:
        json.dump(captions, f, ensure_ascii=False, indent=2)
    print(f"Generado {SALIDA_JSON} con duración {duracion:.2f}s")


if __name__ == "__main__":
    main()
