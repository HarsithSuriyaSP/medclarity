import os
import json
import logging
import time
from datetime import datetime
from pathlib import Path
from typing import List, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

# Load environment variables from .env
load_dotenv()

# Initialize the Gemini client using your API key
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if not GEMINI_API_KEY:
    raise ValueError("GEMINI_API_KEY is missing in your .env file!")

client = genai.Client(api_key=GEMINI_API_KEY)

logger = logging.getLogger("medclarity.gemini")
DEFAULT_FALLBACK_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.6-flash",
    "gemini-3.8-flash",
]
configured_models = os.getenv("GEMINI_FALLBACK_MODELS", "")
GEMINI_MODELS = list(dict.fromkeys(
    model.strip() for model in (configured_models.split(",") if configured_models else DEFAULT_FALLBACK_MODELS)
    if model.strip()
)) or DEFAULT_FALLBACK_MODELS
RETRIES_PER_MODEL = 2
RETRY_BACKOFF_SECONDS = 0.5


class GeminiGenerationError(RuntimeError):
    """Raised when every configured Gemini model fails to generate a response."""


def _is_transient_gemini_error(error: Exception) -> bool:
    """Recognize common Gemini throttling, availability, and transport failures."""
    status_code = getattr(error, "status_code", None) or getattr(error, "code", None)
    response = getattr(error, "response", None)
    if status_code is None and response is not None:
        status_code = getattr(response, "status_code", None)
    try:
        if int(status_code) in {408, 429, 500, 502, 503, 504}:
            return True
    except (TypeError, ValueError):
        pass

    message = str(error).lower()
    transient_markers = (
        "503", "unavailable", "429", "resource_exhausted", "rate limit",
        "too many requests", "timeout", "timed out", "connection reset",
        "connection error", "temporarily", "internal server error",
    )
    return any(marker in message for marker in transient_markers)


def generate_with_fallback(contents, config=None):
    """Generate content with short retries per model, then fall back in order."""
    failures = []
    for model in GEMINI_MODELS:
        for attempt in range(RETRIES_PER_MODEL):
            try:
                response = client.models.generate_content(
                    model=model,
                    contents=contents,
                    config=config,
                )
                print(f"[MedClarity] Gemini generation succeeded with model {model}")
                return response
            except Exception as error:
                failures.append(f"{model}: {error}")
                if _is_transient_gemini_error(error) and attempt + 1 < RETRIES_PER_MODEL:
                    delay = RETRY_BACKOFF_SECONDS * (attempt + 1)
                    logger.warning(
                        "Gemini model %s returned a transient error; retrying in %.1fs (%d/%d)",
                        model, delay, attempt + 1, RETRIES_PER_MODEL,
                    )
                    time.sleep(delay)
                    continue
                logger.warning("Gemini model %s failed; trying the next configured model", model)
                break

    logger.error("All configured Gemini models failed: %s", " | ".join(failures))
    raise GeminiGenerationError(
        "Gemini is temporarily unavailable or all configured models failed. Please try again shortly."
    )

# Initialize FastAPI app
app = FastAPI(title="MedClarity API")

# Enable CORS so React (running on port 5173) can talk to FastAPI (running on port 8000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/models")
def get_configured_models():
    """Expose the Gemini model fallback order currently configured by the server."""
    return {"models": GEMINI_MODELS}

# Path to save medical history locally
HISTORY_FILE = Path(__file__).parent / "medical_history.json"


# Define the exact structure we want Gemini to return
class MedicineItem(BaseModel):
    medicine_name: str
    purpose: str
    dosage_timing: str
    before_or_after_food: str
    warnings: str
    doctor_questions: List[str]


class AnalysisResponse(BaseModel):
    summary: str
    disclaimer: str
    medicines: List[MedicineItem]


class DietRequest(BaseModel):
    language: str = "English"


class DietPlan(BaseModel):
    breakfast: str
    lunch: str
    dinner: str
    foods_to_avoid: List[str] = Field(description="Foods to avoid or limit, with brief reasons")


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    language: str = "English"


class ChatResponse(BaseModel):
    answer: str


class SymptomRequest(BaseModel):
    symptom: str = Field(min_length=1, max_length=1000)
    severity: int = Field(ge=1, le=10)
    mood: Optional[str] = Field(default=None, max_length=100)
    notes: Optional[str] = Field(default=None, max_length=2000)


class SideEffectRequest(BaseModel):
    language: str = "English"


class SideEffectCheck(BaseModel):
    follow_up_questions: List[str] = Field(min_length=2, max_length=3)
    consult_doctor: bool
    guidance: str


def load_history() -> list:
    """Read saved analysis records, treating a missing or malformed file as empty."""
    if not HISTORY_FILE.exists():
        return []
    try:
        with open(HISTORY_FILE, "r", encoding="utf-8") as f:
            records = json.load(f)
        return records if isinstance(records, list) else []
    except (json.JSONDecodeError, OSError):
        return []


def history_context() -> str:
    return json.dumps(load_history(), ensure_ascii=False, indent=2)


def latest_analysis(history: list) -> dict:
    """Return the newest prescription analysis, skipping appended symptom logs."""
    return next(
        (record for record in reversed(history)
         if isinstance(record, dict) and isinstance(record.get("analysis"), dict)),
        {},
    )


def save_to_history(entry: dict):
    """Saves a new analysis record into backend/medical_history.json."""
    history = load_history()

    history.append(entry)
    with open(HISTORY_FILE, "w", encoding="utf-8") as f:
        json.dump(history, f, indent=2, ensure_ascii=False)


@app.get("/")
def health_check():
    """Simple route to verify the backend is running."""
    return {"status": "MedClarity backend is running!"}


@app.post("/api/analyze")
async def analyze_document(
    language: str = Form("English"),
    text_input: Optional[str] = Form(None),
    file: Optional[UploadFile] = File(None),
):
    """Accepts a prescription/lab report image or text + language, returns structured JSON."""
    if not file and not (text_input and text_input.strip()):
        raise HTTPException(
            status_code=400,
            detail="Please upload a prescription/lab report image or enter some text.",
        )

    prompt = f"""
You are MedClarity, a compassionate medical assistant that helps patients understand prescriptions and lab reports.
Analyze the provided prescription, lab report, or medical text.

IMPORTANT RULES:
1. Write ALL values in clear, simple {language} suitable for elderly patients and non-native English speakers.
2. For each medicine or lab item found, fill out:
   - medicine_name: Name of the medicine or test
   - purpose: What it is used for in plain language
   - dosage_timing: When and how much to take (or test result status if lab report)
   - before_or_after_food: Whether to take before food, after food, with food, or "Not applicable"
   - warnings: Key side effects, precautions, or storage notes
   - doctor_questions: 1 to 2 helpful questions the patient can ask their doctor
3. Always include a clear disclaimer that MedClarity is an informational aid and not a substitute for professional medical advice.
"""

    contents = [prompt]

    # If the user pasted text, add it to the Gemini request
    if text_input and text_input.strip():
        contents.append(f"Patient/Document Text:\n{text_input.strip()}")

    # If the user uploaded an image, read its bytes and attach it
    filename = None
    if file:
        filename = file.filename
        image_bytes = await file.read()
        mime_type = file.content_type or "image/jpeg"
        contents.append(
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type)
        )

    try:
        response = generate_with_fallback(
            contents=contents,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=AnalysisResponse,
                temperature=0.2,
            ),
        )

        parsed_result = json.loads(response.text)

        # Build the record to save into medical_history.json
        record = {
            "id": datetime.now().strftime("%Y%m%d_%H%M%S"),
            "timestamp": datetime.now().isoformat(),
            "language": language,
            "source_file": filename,
            "input_text": text_input.strip() if text_input else None,
            "analysis": parsed_result,
        }
        save_to_history(record)

        return record

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI Analysis failed: {str(e)}")


@app.post("/api/diet", response_model=DietPlan)
async def create_diet_plan(request: DietRequest):
    """Create a culturally relevant meal plan from the latest saved medicine analysis."""
    history = load_history()
    if not history:
        raise HTTPException(status_code=404, detail="No saved medical history found. Analyze a prescription first.")

    latest = latest_analysis(history)
    if not latest:
        raise HTTPException(status_code=404, detail="No saved medical analysis found. Analyze a prescription first.")
    analysis = latest.get("analysis", {}) if isinstance(latest, dict) else {}
    medicines = analysis.get("medicines", []) if isinstance(analysis, dict) else []
    if not medicines:
        raise HTTPException(status_code=404, detail="No medicines found in the latest saved medical history.")

    context = {
        "summary": analysis.get("summary", ""),
        "medicines": medicines,
        "source_text": latest.get("input_text", ""),
    }
    prompt = f"""Create a simple, culturally relevant one-day food suggestion for a patient.
Use the saved medication and condition context below. Write all values in {request.language}.
Do not change medication instructions or claim that food treats a condition. Avoid unsupported interaction claims; if a restriction is uncertain, say to ask a doctor or pharmacist.
Return concise meal suggestions for breakfast, lunch, and dinner, plus foods_to_avoid as a list with brief reasons. Include ordinary, accessible foods appropriate to the patient's context where it can be inferred. This is general information, not a personalized clinical diet prescription.

Saved context:
{json.dumps(context, ensure_ascii=False)}"""

    try:
        response = generate_with_fallback(
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=DietPlan,
                temperature=0.3,
            ),
        )
        return json.loads(response.text)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Diet plan generation failed: {str(e)}")


@app.post("/api/chat", response_model=ChatResponse)
async def chat_about_medicines(request: ChatRequest):
    """Answer a medicine question using the user's saved history as the source of context."""
    if not request.question.strip():
        raise HTTPException(status_code=400, detail="Please enter a question.")
    history = load_history()
    if not history:
        raise HTTPException(status_code=404, detail="No saved medical history found. Analyze a prescription first.")

    prompt = f"""You are MedClarity, a careful assistant for questions about a patient's medicines and how to take them.
Answer in clear, simple {request.language}. Use the saved medical history as the grounding source. Answer only what the records support; if a detail is missing or unclear, say so and recommend asking the prescribing doctor or pharmacist. Never invent a dose, recommend starting/stopping/changing a medicine, or provide emergency diagnosis. For potentially urgent symptoms, advise seeking urgent medical care. Keep the answer practical and concise.

Saved medical history:
{history_context()}

Patient question:
{request.question.strip()}"""

    try:
        response = generate_with_fallback(
            contents=prompt,
            config=types.GenerateContentConfig(temperature=0.2),
        )
        return {"answer": response.text or "I couldn't generate an answer. Please try again."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Chat response failed: {str(e)}")


@app.post("/api/symptoms")
async def save_symptom_log(request: SymptomRequest):
    """Save a daily symptom and mood check-in in the existing medical history file."""
    record = {
        "id": datetime.now().strftime("symptom_%Y%m%d_%H%M%S_%f"),
        "type": "symptom_log",
        "timestamp": datetime.now().isoformat(),
        "symptom": request.symptom.strip(),
        "severity": request.severity,
        "mood": request.mood.strip() if request.mood and request.mood.strip() else None,
        "notes": request.notes.strip() if request.notes and request.notes.strip() else None,
    }
    if not record["symptom"]:
        raise HTTPException(status_code=400, detail="Please describe at least one symptom.")
    try:
        save_to_history(record)
        return {"saved": True, "log": record}
    except OSError as e:
        raise HTTPException(status_code=500, detail=f"Could not save symptom log: {str(e)}")


@app.post("/api/check-side-effects", response_model=SideEffectCheck)
async def check_side_effects(request: SideEffectRequest):
    """Compare logged symptoms with medicines and return cautious check-in questions."""
    history = load_history()
    latest = latest_analysis(history)
    analysis = latest.get("analysis", {}) if latest else {}
    medicines = analysis.get("medicines", []) if isinstance(analysis, dict) else []
    if not medicines:
        raise HTTPException(status_code=404, detail="No saved medicines found. Analyze a prescription first.")
    symptom_logs = [record for record in history if isinstance(record, dict) and record.get("type") == "symptom_log"]
    if not symptom_logs:
        raise HTTPException(status_code=400, detail="Save a symptom check-in before checking for possible side effects.")

    prompt = f"""You are MedClarity, a cautious medication side-effect check-in assistant. Review the saved active medicine analysis and symptom logs. Reply in {request.language}.
Return exactly 2 or 3 short follow_up_questions that clarify timing, severity, and relevant context. Set consult_doctor true when symptoms may need clinician review, are worsening/persistent, or plausibly relate to a medicine. Set it false only when the records do not indicate a need for clinician review. Provide concise guidance in plain language. Do not diagnose, assert that a medicine caused a symptom, or recommend changing/stopping medicines. If symptoms suggest an emergency, set consult_doctor true and clearly advise urgent medical care in guidance.

Saved active medicine analysis:
{json.dumps({"summary": analysis.get("summary", ""), "medicines": medicines}, ensure_ascii=False)}

Logged symptoms (newest last):
{json.dumps(symptom_logs, ensure_ascii=False)}"""
    try:
        response = generate_with_fallback(
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=SideEffectCheck,
                temperature=0.2,
            ),
        )
        return json.loads(response.text)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Side-effect check failed: {str(e)}")
