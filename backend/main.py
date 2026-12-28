import os
import json
from datetime import datetime
from pathlib import Path
from typing import List, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel

# Load environment variables from .env
load_dotenv()

# Initialize the Gemini client using your API key
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if not GEMINI_API_KEY:
    raise ValueError("GEMINI_API_KEY is missing in your .env file!")

client = genai.Client(api_key=GEMINI_API_KEY)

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


def save_to_history(entry: dict):
    """Saves a new analysis record into backend/medical_history.json."""
    history = []
    if HISTORY_FILE.exists():
        try:
            with open(HISTORY_FILE, "r", encoding="utf-8") as f:
                history = json.load(f)
        except json.JSONDecodeError:
            history = []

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
        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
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