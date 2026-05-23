import os
import json
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from typing import List
from dotenv import load_dotenv
import anthropic

import models
import schemas
from database import engine, get_db

# Load environment variables from .env file (using absolute path to prevent folder execution errors)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"), override=True)

# Initialize Anthropic Claude Client
# We retrieve ANTHROPIC_API_KEY from environment.
# Note: If no key is set yet, we allow initialization but will raise a clear exception upon endpoint call.
anthropic_api_key = os.getenv("ANTHROPIC_API_KEY")
anthropic_client = None
if anthropic_api_key:
    anthropic_client = anthropic.Anthropic(api_key=anthropic_api_key)

# Automatically create all SQLite database tables on startup if they don't exist
models.Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Tugas Paus Content Carousel API",
    description="Backend API foundation for the MVP Content Carousel application.",
    version="1.0.0"
)

# CORS Configuration allowing all origins (essential for local frontend access)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/api/slides", response_model=List[schemas.SlideResponse], summary="Retrieve all slides")
def read_slides(db: Session = Depends(get_db)):
    """
    Retrieve all carousel slides from the database,
    ordered in ascending order of `slide_number`.
    """
    slides = db.query(models.CarouselSlide).order_by(models.CarouselSlide.slide_number.asc()).all()
    return slides

@app.post("/api/slides", response_model=schemas.SlideResponse, status_code=status.HTTP_201_CREATED, summary="Create a new slide")
def create_slide(slide: schemas.SlideCreate, db: Session = Depends(get_db)):
    """
    Store a new slide in the SQLite database.
    
    Fields validated:
    - **slide_number**: Integer order
    - **background_color**: Option of 'blue' or 'white'
    - **meta_category**: String category tag
    - **main_title**: Primary slide title
    - **sub_text**: Supporting description text
    """
    db_slide = models.CarouselSlide(
        slide_number=slide.slide_number,
        background_color=slide.background_color,
        meta_category=slide.meta_category,
        main_title=slide.main_title,
        sub_text=slide.sub_text
    )
    db.add(db_slide)
    db.commit()
    db.refresh(db_slide)
    return db_slide

@app.put("/api/slides/{id}", response_model=schemas.SlideResponse, summary="Update slide by ID")
def update_slide(id: int, slide: schemas.SlideCreate, db: Session = Depends(get_db)):
    """
    Update an existing carousel slide by its unique ID.
    """
    db_slide = db.query(models.CarouselSlide).filter(models.CarouselSlide.id == id).first()
    if not db_slide:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Slide with ID {id} not found."
        )
    db_slide.slide_number = slide.slide_number
    db_slide.background_color = slide.background_color
    db_slide.meta_category = slide.meta_category
    db_slide.main_title = slide.main_title
    db_slide.sub_text = slide.sub_text
    db.commit()
    db.refresh(db_slide)
    return db_slide

@app.delete("/api/slides/{id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete slide by ID")
def delete_slide(id: int, db: Session = Depends(get_db)):
    """
    Delete a carousel slide from the database by its unique ID.
    Raises a 404 HTTP Exception if the slide does not exist.
    """
    db_slide = db.query(models.CarouselSlide).filter(models.CarouselSlide.id == id).first()
    if not db_slide:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Slide with ID {id} not found."
        )
    db.delete(db_slide)
    db.commit()
    return None

@app.post("/api/generate-slides", response_model=List[schemas.SlideResponse], summary="Generate slides using Anthropic Claude")
def generate_slides(req: schemas.SlideGenerateRequest, db: Session = Depends(get_db)):
    """
    Generate carousel slides based on a topic using Anthropic Claude.
    The generated slides are automatically stored in the SQLite database and returned.
    """
    global anthropic_client
    load_dotenv(os.path.join(BASE_DIR, ".env"), override=True)
    api_key = os.getenv("ANTHROPIC_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Anthropic API Key is not configured in backend/.env file. Please add ANTHROPIC_API_KEY=your_key"
        )
    
    if not anthropic_client:
        anthropic_client = anthropic.Anthropic(api_key=api_key)

    # System prompt tuned for Tugas Paus carousel style
    system_prompt = (
        "Kamu adalah content strategist profesional untuk brand edukasi Instagram bernama @tugaspaus. "
        "Tugas kamu adalah membuat konten carousel slide yang BOLD, PUNCHY, dan PROVOKATIF. "
        "Bahasa yang digunakan adalah Bahasa Indonesia yang kasual tapi tetap profesional.\n\n"
        "ATURAN KETAT:\n"
        "1. Respond HANYA dengan JSON array mentah. TANPA teks tambahan, TANPA markdown, TANPA ```json.\n"
        "2. Setiap slide WAJIB punya keys: \"slide_number\", \"background_color\", \"meta_category\", \"main_title\", \"sub_text\".\n"
        "3. SLIDE 1 adalah COVER slide. slide 1 WAJIB: background_color=\"blue\", sub_text HARUS string kosong \"\". "
        "main_title harus headline SUPER BOLD dan provokatif (maks 5 kata, UPPERCASE). Contoh: \"SKRIPSI IT ANTI MANGKRAK.\", \"KODING TANPA RIBET.\"\n"
        "4. Slide 2 dan seterusnya adalah CONTENT slides. Gunakan alternasi warna: \"white\", \"blue\", \"white\", dst.\n"
        "5. meta_category: label singkat UPPERCASE (maks 2 kata). Contoh: \"THE PROBLEM\", \"SOLUSI\", \"TIPS\", \"LANGKAH 1\".\n"
        "6. main_title: headline tebal UPPERCASE, maks 6 kata, harus catchy dan langsung ke inti.\n"
        "7. sub_text (slide 2+): penjelasan singkat 1-2 kalimat. Ringkas, jelas, actionable.\n"
        "8. Buat PERSIS sejumlah slide yang diminta user."
    )

    user_prompt = f"Buat {req.num_slides} slide carousel untuk topik: '{req.topic}'."

    try:
        # We use the configured Anthropic model from .env dynamically
        model_name = os.getenv("ANTHROPIC_MODEL", "claude-3-5-sonnet-latest")
        message = anthropic_client.messages.create(
            model=model_name,
            max_tokens=2000,
            temperature=0.7,
            system=system_prompt,
            messages=[
                {"role": "user", "content": user_prompt}
            ]
        )

        response_text = message.content[0].text.strip()
        
        # Clean potential markdown block formatting from the text
        if response_text.startswith("```"):
            lines = response_text.splitlines()
            if lines[0].startswith("```json") or lines[0].startswith("```"):
                lines = lines[1:]
            if lines[-1].strip() == "```":
                lines = lines[:-1]
            response_text = "\n".join(lines).strip()

        # Parse JSON
        generated_slides = json.loads(response_text)
        if not isinstance(generated_slides, list):
            raise ValueError("Response is not a JSON list")

        # Save to database
        created_slides = []
        for index, item in enumerate(generated_slides):
            db_slide = models.CarouselSlide(
                slide_number=item.get("slide_number", index + 1),
                background_color=item.get("background_color", "blue" if index % 2 == 0 else "white"),
                meta_category=item.get("meta_category", "AI TIPS"),
                main_title=item.get("main_title", "Generated Slide"),
                sub_text=item.get("sub_text", "")
            )
            db.add(db_slide)
            created_slides.append(db_slide)
        
        db.commit()
        
        # Refresh slides to get full info with IDs
        for s in created_slides:
            db.refresh(s)

        return db.query(models.CarouselSlide).order_by(models.CarouselSlide.slide_number.asc()).all()

    except json.JSONDecodeError as e:
        print("Failed to parse Claude JSON response:", response_text)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Claude response is not valid JSON. Error: {str(e)}"
        )
    except Exception as e:
        print("Error during Claude generation:", str(e))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate slides with Claude: {str(e)}"
        )

