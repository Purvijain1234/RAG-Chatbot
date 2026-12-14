# RAG Chatbot (Groq + FastEmbed)

A lightweight, local-embedding Retrieval-Augmented Generation (RAG) web application for chatting with PDF documents, powered by **FastAPI**, **FastEmbed** (`BAAI/bge-small-en-v1.5` ONNX), **PyMuPDF**, and **Groq**.

**Live Demo:** https://rag-chatbot-sklm.onrender.com

## Features

- **PDF Upload & Indexing**: Drag-and-drop any PDF to extract pages, split into overlapping word-boundary chunks, and generate 384-d embeddings locally without Ollama or PyTorch.
- **Live Pipeline Execution Trace**: Watch each step run in real time (`Embed Query` → `Vector Search` → `Grounded Prompt` → `Groq LLM`) via Server-Sent Events (SSE).
- **Grounded Answers + PDF References**: Streams responses from Groq alongside exact PDF page numbers, cosine similarity scores, and source excerpts.
- **Interactive RAG Pipeline Flow**: Visualizes both the ingestion workflow and the query/generation workflow with a clickable node inspector.

## Screenshots

### Chat & PDF Upload Interface
![Chat and Upload UI](assets/chat-upload-ui.png)

### RAG Pipeline & Project Working
![RAG Pipeline Flow](assets/rag-pipeline-flow.jpg)

## Project Structure

```text
RAG/
├── Rag_Chatbot/
│   ├── frontend/
│   │   ├── index.html
│   │   ├── styles.css
│   │   └── app.js
│   ├── utils/
│   │   ├── chunking.py
│   │   ├── embeddings.py
│   │   ├── pdf_loader.py
│   │   ├── prompts.py
│   │   └── retrieval.py
│   ├── config.py
│   ├── requirements.txt
│   ├── server.py
│   └── .env.example
├── app1.py              # Early Streamlit prototype (.txt)
├── app2.py              # Styled Streamlit prototype (.txt)
├── rag.ipynb            # Initial notebook prototype
└── cat-facts.txt        # Sample dataset for notebook/prototypes
```

## Setup & Run

1. **Install dependencies**:
   ```bash
   cd Rag_Chatbot
   pip install -r requirements.txt
   ```

2. **Configure your Groq API key**:
   Copy `Rag_Chatbot/.env.example` to `Rag_Chatbot/.env` and add your key from [console.groq.com](https://console.groq.com):
   ```env
   GROQ_API_KEY=your_groq_api_key_here
   ```
   *(Alternatively, you can paste the key directly in the top bar of the UI.)*

3. **Start the server**:
   ```bash
   cd Rag_Chatbot
   python -m uvicorn server:app --host 127.0.0.1 --port 8000
   ```

4. Open **http://127.0.0.1:8000** in your browser.
