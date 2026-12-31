import base64
import os
from google import genai
from google.genai import types

GUION = """
Pega aquí el texto o narración que quieres que lea la voz.
"""

NOMBRE_VOZ = "Achernar"
ESTILO_VOZ = "Lee con tono humano, natural, cercano y dinámico, enfatizando las ideas clave"
SALIDA_WAV = "public/voz.wav"


def obtener_bytes_audio(raw_data):
    if isinstance(raw_data, bytes):
        try:
            decoded = base64.b64decode(raw_data, validate=True)
            if decoded.startswith(b"RIFF") or len(decoded) > 0:
                return decoded
        except Exception:
            pass
        return raw_data
    if isinstance(raw_data, str):
        return base64.b64decode(raw_data)
    return bytes(raw_data)


def main():
    texto_limpio = GUION.strip()
    prompt_final = f"{ESTILO_VOZ}: {texto_limpio}"

    client = genai.Client()
    response = client.models.generate_content(
        model="gemini-3.8-flash-tts",
        contents=prompt_final,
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

    partes = response.candidates[0].content.parts
    audio_parte = next((p for p in partes if getattr(p, "inline_data", None)), None)
    if not audio_parte:
        raise RuntimeError("La respuesta no incluyó datos de audio inline_data.")

    audio_bytes = obtener_bytes_audio(audio_parte.inline_data.data)
    os.makedirs(os.path.dirname(SALIDA_WAV), exist_ok=True)
    with open(SALIDA_WAV, "wb") as f:
        f.write(audio_bytes)

    print(f"Audio generado en {SALIDA_WAV}")


if __name__ == "__main__":
    main()
