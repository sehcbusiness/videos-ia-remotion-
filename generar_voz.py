import os
import wave
from google import genai
from google.genai import types

GUION = """
Pega aquí el guion o texto que quieres que lea la voz.
"""

INSTRUCCION_VOZ = (
    "Lee como un narrador humano natural, cercano y con buen ritmo, "
    "enfatizando las ideas clave sin sonar robótico ni plano: "
)
NOMBRE_VOZ = "Achernar"
SALIDA_WAV = "public/voz.wav"


def guardar_wav(ruta, pcm_bytes, canales=1, ancho_muestra=2, tasa_muestreo=24000):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with wave.open(ruta, "wb") as wf:
        wf.setnchannels(canales)
        wf.setsampwidth(ancho_muestra)
        wf.setframerate(tasa_muestreo)
        wf.writeframes(pcm_bytes)


def main():
    client = genai.Client()
    prompt = f"{INSTRUCCION_VOZ}{GUION.strip()}"
    response = client.models.generate_content(
        model="gemini-2.5-flash-preview-tts",
        contents=prompt,
        config=types.GenerateContentConfig(
            response_modalities=["AUDIO"],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(
                        voice_name=NOMBRE_VOZ
                    )
                )
            ),
        ),
    )
    data = response.candidates[0].content.parts[0].inline_data.data
    guardar_wav(SALIDA_WAV, data)
    print(f"Audio generado en {SALIDA_WAV}")


if __name__ == "__main__":
    main()
