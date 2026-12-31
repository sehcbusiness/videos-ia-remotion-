import os
import shutil

SALIDA_WAV = "public/voz.wav"
RESPALDO_WAV = "voz_base.wav"


def main():
    os.makedirs(os.path.dirname(SALIDA_WAV), exist_ok=True)
    if os.path.exists(SALIDA_WAV) and os.path.getsize(SALIDA_WAV) > 0:
        print(f"Usando audio existente en {SALIDA_WAV}")
        return
    if os.path.exists(RESPALDO_WAV) and os.path.getsize(RESPALDO_WAV) > 0:
        shutil.copyfile(RESPALDO_WAV, SALIDA_WAV)
        print(f"Copiado respaldo a {SALIDA_WAV}")
        return
    raise FileNotFoundError(
        "No se encontró public/voz.wav. Sube tu archivo public/voz.wav al repositorio para continuar."
    )


if __name__ == "__main__":
    main()
 
