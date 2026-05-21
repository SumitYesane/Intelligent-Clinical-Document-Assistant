# MedDoc AI

MedDoc AI is a premium full-stack clinical document assistant that turns uploaded PDF and TXT records into a searchable, citation-backed AI workspace. It combines a React + TypeScript frontend, a FastAPI backend, ChromaDB vector search, local embeddings, and Gemini-powered RAG responses with optional streaming.

## Highlights
- Upload and index clinical PDFs and TXT files
- Multi-document document library with delete and refresh support
- Grounded clinical Q&A with conversation continuity
- Streaming assistant responses over SSE
- Citation-aware answers sourced from uploaded documents
- Docker-based local setup for frontend, backend, and ChromaDB
- Portfolio-style product UI with dashboard, upload, conversation, and status views

## Tech Stack
- Frontend: React, TypeScript, Vite, Axios
- Backend: FastAPI, Pydantic, Uvicorn
- Vector DB: ChromaDB
- AI / RAG: Gemini, LangChain, sentence-transformers
- Document parsing: PyMuPDF
- Dev environment: Docker Compose

## Project Structure
```text
.
|- backend/             FastAPI API, ingestion, RAG, document metadata store
|- frontend/            React + TypeScript UI
|- chroma/              Local Chroma persistence volume
|- docker-compose.yml
|- .env.example
`- README.md
```

## Features

### 1. Upload Flow
- Supports PDF and TXT files
- Validates empty files, unsupported formats, and 10 MB limits
- Handles ingestion failures gracefully
- Adds uploaded files to the document library after success

### 2. Document Library
- Lists indexed documents with chunk counts and status
- Delete with confirmation
- Refresh support
- Empty state and error feedback

### 3. Chat Experience
- Ask questions over uploaded documents
- Streaming and non-streaming responses
- Conversation ID preserved across follow-up prompts
- Default prompt suggestions for faster testing
- Lightweight source summary with hover details

### 4. Backend Reliability
- Normalized API error responses
- Chroma availability checks
- Gemini API key validation
- Corrupted PDF rejection
- Safer query handling and fallback behavior

## Architecture
```text
Browser
  -> React + Vite frontend (:5173)
  -> FastAPI backend (:8000)
  -> ChromaDB (:8001)
  -> Gemini-backed RAG generation
```

## Environment Variables
Copy `.env.example` to `.env` and set the required values.

```env
GEMINI_API_KEY=
GEMINI_MODEL_NAME=gemini-2.5-flash
CHROMA_HOST=localhost
CHROMA_PORT=8001
CHROMA_COLLECTION_NAME=medical_documents
EMBEDDING_MODEL_NAME=all-MiniLM-L6-v2
APP_ENV=development
VITE_API_URL=http://localhost:8000
QUERY_TIMEOUT_SECONDS=45
CITATION_RELEVANCE_THRESHOLD=0.35
```

## Quick Start With Docker
1. Create your env file:
   `cp .env.example .env`
2. Add your `GEMINI_API_KEY`
3. Start the app:
   `docker compose up --build`
4. Open:
   `http://localhost:5173`

## Local Development

### Backend
1. Create and configure `.env`
2. Install dependencies:
   ```bash
   cd backend
   pip install -r requirements.txt
   ```
3. Start ChromaDB locally on port `8001`
4. Run the API:
   ```bash
   cd backend
   uvicorn main:app --host 0.0.0.0 --port 8000 --reload
   ```

### Frontend
```bash
cd frontend
npm install
npm run dev -- --host
```

Open `http://localhost:5173`

## Frontend Scripts
```bash
cd frontend
npm install
npm run build
```

## Docker Notes
- Docker persists Chroma data in `./chroma`
- In Docker, the frontend uses `/api` through the Vite proxy
- The backend container talks to Chroma through the service hostname `chromadb`

## Why This Project Stands Out
- Real document ingestion instead of mock data
- End-to-end RAG application structure
- Clear error handling and resilient UI behavior
- Premium portfolio presentation rather than a basic demo chatbot
- Practical SaaS workflow for upload, retrieval, and grounded answers

## Current Limitations
- OCR for scanned/image-based PDFs is not implemented
- Conversation history is in-memory
- Retrieval quality depends on chunk quality and embedding quality
- Not intended for clinical decision-making or medical advice

## Recommended GitHub Push Checklist
- Keep `.env` out of version control
- Keep `node_modules`, logs, local Chroma data, and build artifacts ignored
- Include `.env.example` so setup stays easy for reviewers
- Run `npm run build` before pushing frontend changes

## Demo Commands
```bash
cd frontend
npm install
npm run build
cd ..
docker compose up --build
```
