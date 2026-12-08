from pathlib import Path
import tempfile

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from faster_whisper import WhisperModel

app = FastAPI(title="Transcription locale")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

model = None


def get_model():
    global model
    if model is None:
        # Modèle multilingue : bon compromis qualité/vitesse sur CPU.
        model = WhisperModel("small", device="cpu", compute_type="int8")
    return model


@app.get("/health")
def health():
    return {"status": "ok", "engine": "faster-whisper"}


@app.post("/transcribe")
async def transcribe(file: UploadFile = File(...)):
    suffix = Path(file.filename or "audio.mp3").suffix or ".mp3"
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp:
            temp_path = temp.name
            while chunk := await file.read(1024 * 1024):
                temp.write(chunk)

        engine = get_model()
        segments, info = engine.transcribe(
            temp_path,
            language="fr",
            task="transcribe",
            vad_filter=True,
            beam_size=5,
        )
        text = "\n".join(segment.text.strip() for segment in segments if segment.text.strip())
        if not text:
            raise HTTPException(status_code=422, detail="Aucune parole détectée dans le fichier.")
        return {"text": text, "language": info.language, "duration": info.duration}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Erreur de transcription : {exc}")
    finally:
        if temp_path:
            Path(temp_path).unlink(missing_ok=True)
        await file.close()


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8765, log_level="info")
