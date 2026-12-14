import io
import json
import os
import time
from pathlib import Path
from typing import List, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from groq import Groq
from pydantic import BaseModel

from config import (
    AVAILABLE_LLM_MODELS,
    CHUNK_OVERLAP,
    CHUNK_SIZE,
    EMBEDDING_MODEL,
    LANGUAGE_MODEL,
    SIMILARITY_THRESHOLD,
    TOP_K,
)
from utils.chunking import create_chunks
from utils.embeddings import build_vector_db
from utils.pdf_loader import load_pdf
from utils.prompts import create_prompt
from utils.retrieval import build_context, retrieve

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR / "frontend"

load_dotenv(BASE_DIR / ".env")

app = FastAPI(title="RAG Chatbot API")
app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")

KNOWLEDGE_BASE = {
    "filename": "",
    "pages_count": 0,
    "chunks_count": 0,
    "vector_db": [],
}


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    query: str
    model: Optional[str] = None
    api_key: Optional[str] = None
    history: List[ChatMessage] = []


def sse_event(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


@app.get("/")
def serve_index():
    return FileResponse(str(FRONTEND_DIR / "index.html"))


@app.get("/api/config")
def get_config():
    load_dotenv(BASE_DIR / ".env", override=True)
    return {
        "embedding_model": EMBEDDING_MODEL,
        "default_model": LANGUAGE_MODEL,
        "available_models": AVAILABLE_LLM_MODELS,
        "chunk_size": CHUNK_SIZE,
        "chunk_overlap": CHUNK_OVERLAP,
        "top_k": TOP_K,
        "similarity_threshold": SIMILARITY_THRESHOLD,
        "has_env_key": bool(os.getenv("GROQ_API_KEY", "").strip()),
        "knowledge_base": {
            "loaded": len(KNOWLEDGE_BASE["vector_db"]) > 0,
            "filename": KNOWLEDGE_BASE["filename"],
            "pages_count": KNOWLEDGE_BASE["pages_count"],
            "chunks_count": KNOWLEDGE_BASE["chunks_count"],
        },
    }


@app.post("/api/upload")
async def upload_pdf(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Please upload a valid PDF file.")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded PDF file is empty.")

    t0 = time.perf_counter()
    pages = load_pdf(io.BytesIO(raw_bytes))
    if not pages:
        raise HTTPException(
            status_code=422,
            detail="No selectable text found in this PDF. Scanned image PDFs require OCR first.",
        )

    chunks = create_chunks(pages, chunk_size=CHUNK_SIZE, overlap=CHUNK_OVERLAP)
    vector_db = build_vector_db(chunks)
    elapsed_ms = round((time.perf_counter() - t0) * 1000)

    KNOWLEDGE_BASE["filename"] = file.filename
    KNOWLEDGE_BASE["pages_count"] = len(pages)
    KNOWLEDGE_BASE["chunks_count"] = len(vector_db)
    KNOWLEDGE_BASE["vector_db"] = vector_db

    return {
        "filename": file.filename,
        "pages_count": len(pages),
        "chunks_count": len(vector_db),
        "elapsed_ms": elapsed_ms,
        "embedding_model": EMBEDDING_MODEL,
    }


@app.post("/api/chat")
def chat(req: ChatRequest):
    load_dotenv(BASE_DIR / ".env", override=True)
    query = req.query.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Query cannot be empty.")

    if not KNOWLEDGE_BASE["vector_db"]:
        raise HTTPException(status_code=400, detail="Please upload a PDF document first.")

    api_key = (req.api_key or "").strip() or os.getenv("GROQ_API_KEY", "").strip()
    model = (req.model or "").strip() or LANGUAGE_MODEL

    def event_stream():
        t_start = time.perf_counter()

        if not api_key:
            yield sse_event(
                "error",
                {"message": "Missing Groq API key. Enter it in the top bar or set GROQ_API_KEY in .env."},
            )
            return

        # Step 1 & 2: Embed Query & Vector Retrieval
        yield sse_event(
            "step",
            {
                "id": "embed",
                "status": "running",
                "title": "Embed Query",
                "detail": f"Encoding question with {EMBEDDING_MODEL} (384-d ONNX vector)...",
            },
        )
        yield sse_event(
            "step",
            {
                "id": "retrieve",
                "status": "running",
                "title": "Vector Search",
                "detail": f"Scanning {KNOWLEDGE_BASE['chunks_count']} PDF chunks via cosine similarity...",
            },
        )

        try:
            retrieved_chunks = retrieve(
                query,
                KNOWLEDGE_BASE["vector_db"],
                top_k=TOP_K,
                threshold=SIMILARITY_THRESHOLD,
            )
        except Exception as exc:
            yield sse_event("error", {"message": f"Retrieval error: {exc}"})
            return

        yield sse_event(
            "step",
            {
                "id": "embed",
                "status": "done",
                "title": "Embed Query",
                "detail": f"Encoded query into 384-d vector using {EMBEDDING_MODEL}.",
            },
        )

        pages_hit = sorted({c["page"] for c in retrieved_chunks})
        yield sse_event(
            "step",
            {
                "id": "retrieve",
                "status": "done",
                "title": "Vector Search",
                "detail": (
                    f"Matched {len(retrieved_chunks)} chunk(s) (threshold ≥ {SIMILARITY_THRESHOLD}) "
                    f"from page(s): {', '.join(map(str, pages_hit))}"
                    if retrieved_chunks
                    else f"No chunks exceeded similarity threshold ({SIMILARITY_THRESHOLD})."
                ),
            },
        )

        if not retrieved_chunks:
            fallback = "I could not find this information in the uploaded document."
            yield sse_event("token", {"text": fallback})
            yield sse_event(
                "done",
                {
                    "answer": fallback,
                    "references": [],
                    "elapsed_ms": round((time.perf_counter() - t_start) * 1000),
                },
            )
            return

        # Step 3: Prompt Assembly
        context = build_context(retrieved_chunks)
        system_prompt = create_prompt(context)
        yield sse_event(
            "step",
            {
                "id": "prompt",
                "status": "done",
                "title": "Build Grounded Prompt",
                "detail": f"Assembled {len(context):,} chars from {len(retrieved_chunks)} PDF excerpts with strict citation rules.",
            },
        )

        # Step 4: Groq LLM Streaming
        yield sse_event(
            "step",
            {
                "id": "generate",
                "status": "running",
                "title": "Groq LLM Generation",
                "detail": f"Streaming answer from {model} on Groq LPU...",
            },
        )

        history_messages = [
            {"role": m.role, "content": m.content}
            for m in req.history[-6:]
            if m.role in ("user", "assistant")
        ]

        answer_parts = []
        try:
            client = Groq(api_key=api_key)
            stream = client.chat.completions.create(
                model=model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    *history_messages,
                    {"role": "user", "content": query},
                ],
                stream=True,
            )
            for chunk in stream:
                delta = chunk.choices[0].delta.content
                if delta:
                    answer_parts.append(delta)
                    yield sse_event("token", {"text": delta})
        except Exception as exc:
            yield sse_event("error", {"message": f"Groq API error: {exc}"})
            return

        elapsed_ms = round((time.perf_counter() - t_start) * 1000)
        yield sse_event(
            "step",
            {
                "id": "generate",
                "status": "done",
                "title": "Groq LLM Generation",
                "detail": f"Completed via {model} in {elapsed_ms} ms.",
            },
        )

        references = [
            {
                "index": i + 1,
                "page": chunk["page"],
                "score": round(chunk["score"], 4),
                "text": chunk["text"],
            }
            for i, chunk in enumerate(retrieved_chunks)
        ]

        yield sse_event(
            "done",
            {
                "answer": "".join(answer_parts),
                "references": references,
                "elapsed_ms": elapsed_ms,
                "filename": KNOWLEDGE_BASE["filename"],
            },
        )

    return StreamingResponse(event_stream(), media_type="text/event-stream")
