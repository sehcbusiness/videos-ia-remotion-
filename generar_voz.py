import os
from google import genai
from google.genai import types

GUION = """
Pega aquí el texto o narración que quieres que lea la voz.
"""

NOMBRE_VOZ = "Achernar"
ESTILO_VOZ = "narrador humano natural, cercano y con buen ritmo, enfatizando las ideas clave"
SALIDA_WAV = "public/voz.wav"


def main():
    client = genai.Client(http_options={"api_version": "v1beta"})
    contenido = types.Content(
        parts=[
            types.Part.from_text(text=GUION.strip()),
            types.Part(
                speech_metadata=types.SpeechMetadata(
                    style=ESTILO_VOZ,
                )
            ),
        ]
    )
    response = client.models.generate_content(
        model="gemini-3.8-flash-tts",
        contents=contenido,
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
    audio_bytes = response.candidates[0].content.parts[0].inline_data.data
    os.makedirs(os.path.dirname(SALIDA_WAV), exist_ok=True)
    with open(SALIDA_WAV, "wb") as f:
        f.write(audio_bytes)
    print(f"Audio generado en {SALIDA_WAV}")


if __name__ == "__main__":
    main()
