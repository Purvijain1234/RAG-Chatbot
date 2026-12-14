const state = {
  kbLoaded: false,
  history: [],
  config: null,
};

const els = {
  navTabs: document.querySelectorAll(".nav-tab"),
  views: {
    workspace: document.getElementById("view-workspace"),
    architecture: document.getElementById("view-architecture"),
  },
  modelSelect: document.getElementById("modelSelect"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  envKeyBadge: document.getElementById("envKeyBadge"),
  uploadDropzone: document.getElementById("uploadDropzone"),
  pdfFileInput: document.getElementById("pdfFileInput"),
  browseBtn: document.getElementById("browseBtn"),
  replacePdfBtn: document.getElementById("replacePdfBtn"),
  uploadTitle: document.getElementById("uploadTitle"),
  uploadSubtitle: document.getElementById("uploadSubtitle"),
  uploadStatus: document.getElementById("uploadStatus"),
  kbStats: document.getElementById("kbStats"),
  statFile: document.getElementById("statFile"),
  statPages: document.getElementById("statPages"),
  statChunks: document.getElementById("statChunks"),
  executionPanel: document.getElementById("executionPanel"),
  executionTimer: document.getElementById("executionTimer"),
  chatMessages: document.getElementById("chatMessages"),
  chatForm: document.getElementById("chatForm"),
  chatInput: document.getElementById("chatInput"),
  sendBtn: document.getElementById("sendBtn"),
  wfNodes: document.querySelectorAll(".wf-node"),
  inspectorTitle: document.getElementById("inspectorTitle"),
  inspectorFile: document.getElementById("inspectorFile"),
  inspectorDesc: document.getElementById("inspectorDesc"),
  inspectorMeta: document.getElementById("inspectorMeta"),
};

const NODE_DOCS = {
  upload: {
    tag: "Trigger",
    type: "ingest",
    title: "PDF Upload",
    file: "Rag_Chatbot/server.py -> POST /api/upload",
    desc: "Receives the uploaded PDF file from the upload dropzone, validates that it is a non-empty PDF, and hands the raw bytes stream to the extractor.",
    meta: ["Endpoint: /api/upload", "Format: multipart/form-data"],
  },
  extract: {
    tag: "Parser",
    type: "ingest",
    title: "PyMuPDF Extractor",
    file: "Rag_Chatbot/utils/pdf_loader.py -> load_pdf()",
    desc: "Opens the PDF in memory using PyMuPDF, extracts text page-by-page, normalizes hyphenated line breaks and whitespace, and preserves 1-based page numbers for citations.",
    meta: ["Library: pymupdf", "Preserves: Page numbers"],
  },
  chunk: {
    tag: "Transform",
    type: "ingest",
    title: "Word-Boundary Text Chunker",
    file: "Rag_Chatbot/utils/chunking.py -> create_chunks()",
    desc: "Splits each page into overlapping chunks without cutting words in half so semantic context is preserved across chunk boundaries.",
    meta: ["CHUNK_SIZE: 1200 chars", "CHUNK_OVERLAP: 250 chars"],
  },
  embed_doc: {
    tag: "ONNX",
    type: "ingest",
    title: "FastEmbed Indexer",
    file: "Rag_Chatbot/utils/embeddings.py -> build_vector_db()",
    desc: "Encodes document chunks in batches using a lightweight local ONNX model (no Ollama or PyTorch required), producing 384-dimensional normalized vectors.",
    meta: ["Model: BAAI/bge-small-en-v1.5", "Batch Size: 16"],
  },
  vectordb: {
    tag: "Store",
    type: "ingest",
    title: "In-Memory Vector Store",
    file: "Rag_Chatbot/server.py -> KNOWLEDGE_BASE",
    desc: "Stores each chunk's text, page number, and 384-d embedding vector in memory for instant cosine similarity lookup during Q&A.",
    meta: ["Dimensions: 384", "Storage: In-Memory"],
  },
  query: {
    tag: "Trigger",
    type: "query",
    title: "User Question",
    file: "Rag_Chatbot/server.py -> POST /api/chat",
    desc: "Accepts the user's question, selected Groq model, API key, and recent chat history, then opens a Server-Sent Events (SSE) stream to report live progress.",
    meta: ["Transport: SSE (text/event-stream)", "History: Last 6 turns"],
  },
  embed_query: {
    tag: "ONNX",
    type: "query",
    title: "Query Embedder",
    file: "Rag_Chatbot/utils/retrieval.py -> retrieve()",
    desc: "Converts the incoming question into a 384-d embedding vector using the exact same FastEmbed ONNX model used during document indexing.",
    meta: ["Model: BAAI/bge-small-en-v1.5", "Output: 384-d float vector"],
  },
  retrieve: {
    tag: "Search",
    type: "query",
    title: "Cosine Similarity Retriever",
    file: "Rag_Chatbot/utils/retrieval.py -> cosine_similarity()",
    desc: "Computes cosine similarity between the query vector and every indexed PDF chunk, filters out weak matches below the threshold, and returns the top-k chunks.",
    meta: ["TOP_K: 5", "SIMILARITY_THRESHOLD: 0.45"],
  },
  prompt: {
    tag: "Prompt",
    type: "query",
    title: "Grounded Context Assembler",
    file: "Rag_Chatbot/utils/prompts.py -> create_prompt()",
    desc: "Formats the matched PDF excerpts with explicit PAGE headers and instructs the LLM to answer strictly from the uploaded document without guessing.",
    meta: ["Strict Grounding: Enabled", "Page Citations: Required"],
  },
  groq: {
    tag: "LLM",
    type: "query",
    title: "Groq LPU Streaming Chat",
    file: "Rag_Chatbot/server.py -> Groq.chat.completions.create()",
    desc: "Streams the grounded answer token-by-token from Groq's high-speed inference API using the selected Groq LLM.",
    meta: ["Provider: Groq API", "Streaming: Enabled"],
  },
  cite: {
    tag: "Output",
    type: "query",
    title: "Answer + Actual PDF References",
    file: "Rag_Chatbot/frontend/app.js",
    desc: "Displays the streamed response alongside reference cards showing the exact PDF page numbers, cosine similarity scores, and actual text excerpts from your PDF.",
    meta: ["Shows: Page #, Score, Excerpt"],
  },
};

// Tab switching
els.navTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    els.navTabs.forEach((t) => {
      t.classList.remove("active");
      t.setAttribute("aria-selected", "false");
    });
    tab.classList.add("active");
    tab.setAttribute("aria-selected", "true");

    const target = tab.dataset.view;
    Object.entries(els.views).forEach(([key, view]) => {
      view.classList.toggle("active", key === target);
    });
  });
});

// Node Inspector
function showNodeInspector(nodeKey) {
  const doc = NODE_DOCS[nodeKey];
  if (!doc) return;
  els.wfNodes.forEach((n) => n.classList.toggle("active", n.dataset.node === nodeKey));
  els.inspectorTitle.textContent = doc.title;
  els.inspectorFile.textContent = doc.file;
  els.inspectorDesc.textContent = doc.desc;
  els.inspectorMeta.innerHTML = doc.meta
    .map((m) => `<span class="meta-chip">${m}</span>`)
    .join("");
}

els.wfNodes.forEach((node) => {
  node.addEventListener("click", () => showNodeInspector(node.dataset.node));
});
showNodeInspector("upload");

// Load config from backend
async function loadConfig() {
  const res = await fetch("/api/config");
  const cfg = await res.json();
  state.config = cfg;

  els.modelSelect.innerHTML = cfg.available_models
    .map((m) => `<option value="${m}" ${m === cfg.default_model ? "selected" : ""}>${m}</option>`)
    .join("");

  if (cfg.has_env_key) {
    els.envKeyBadge.classList.remove("hidden");
  }

  if (cfg.knowledge_base?.loaded) {
    setKnowledgeBaseLoaded(cfg.knowledge_base);
  }
}

function setKnowledgeBaseLoaded({ filename, pages_count, chunks_count }) {
  state.kbLoaded = true;
  els.uploadDropzone.classList.add("loaded");
  els.uploadTitle.textContent = "Knowledge Base Ready";
  els.uploadSubtitle.textContent = "PDF indexed with FastEmbed ONNX. Ask questions below or replace the PDF anytime.";
  els.kbStats.classList.remove("hidden");
  els.statFile.textContent = filename;
  els.statPages.textContent = pages_count;
  els.statChunks.textContent = chunks_count;
  els.chatInput.disabled = false;
  els.sendBtn.disabled = false;
  els.chatInput.placeholder = `Ask a question about ${filename}...`;
}

// Upload handling
async function handleFileUpload(file) {
  if (!file) return;
  els.uploadStatus.className = "upload-status";
  els.uploadStatus.classList.remove("hidden");
  els.uploadStatus.textContent = `Extracting & embedding "${file.name}"...`;

  const formData = new FormData();
  formData.append("file", file);

  try {
    const res = await fetch("/api/upload", { method: "POST", body: formData });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || "Upload failed");
    }
    state.history = [];
    els.chatMessages.innerHTML = "";
    setKnowledgeBaseLoaded(data);
    els.uploadStatus.textContent = `Indexed ${data.chunks_count} chunks from ${data.pages_count} page(s) in ${data.elapsed_ms} ms.`;
  } catch (err) {
    els.uploadStatus.className = "upload-status error";
    els.uploadStatus.textContent = err.message;
  }
}

els.browseBtn.addEventListener("click", () => els.pdfFileInput.click());
els.replacePdfBtn.addEventListener("click", () => els.pdfFileInput.click());
els.pdfFileInput.addEventListener("change", (e) => handleFileUpload(e.target.files[0]));

els.uploadDropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  els.uploadDropzone.classList.add("dragover");
});
els.uploadDropzone.addEventListener("dragleave", () => {
  els.uploadDropzone.classList.remove("dragover");
});
els.uploadDropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  els.uploadDropzone.classList.remove("dragover");
  handleFileUpload(e.dataTransfer.files[0]);
});

// Execution Trace helpers
function resetTrace() {
  els.executionPanel.classList.remove("hidden");
  els.executionTimer.textContent = "Running...";
  document.querySelectorAll(".trace-node").forEach((node) => {
    node.classList.remove("running", "done");
    node.querySelector(".node-detail").textContent = "Pending...";
  });
}

function updateTraceStep({ id, status, detail }) {
  const node = document.querySelector(`.trace-node[data-step="${id}"]`);
  if (!node) return;
  node.classList.remove("running", "done");
  if (status) node.classList.add(status);
  if (detail) node.querySelector(".node-detail").textContent = detail;
}

function appendMessage(role, text = "") {
  const empty = els.chatMessages.querySelector(".empty-chat");
  if (empty) empty.remove();

  const wrapper = document.createElement("div");
  wrapper.className = `msg ${role}`;

  const roleEl = document.createElement("div");
  roleEl.className = "msg-role";
  roleEl.textContent = role === "user" ? "You" : "Groq RAG Assistant";

  const bodyEl = document.createElement("div");
  bodyEl.className = "msg-body";
  bodyEl.textContent = text;

  wrapper.appendChild(roleEl);
  wrapper.appendChild(bodyEl);
  els.chatMessages.appendChild(wrapper);
  els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  return { wrapper, bodyEl };
}

function renderReferences(wrapper, references) {
  if (!references || references.length === 0) return;

  const box = document.createElement("div");
  box.className = "refs-box";
  box.innerHTML = `<div class="refs-title">Actual PDF References (${references.length})</div>`;

  const grid = document.createElement("div");
  grid.className = "refs-grid";

  references.forEach((ref) => {
    const card = document.createElement("div");
    card.className = "ref-card";
    const preview = ref.text.length > 260 ? `${ref.text.slice(0, 260)}...` : ref.text;
    card.innerHTML = `
      <div class="ref-meta">
        <span class="ref-page">Ref #${ref.index} · Page ${ref.page}</span>
        <span class="ref-score">sim ${ref.score.toFixed(3)}</span>
      </div>
      <p class="ref-text"></p>
    `;
    card.querySelector(".ref-text").textContent = preview;
    grid.appendChild(card);
  });

  box.appendChild(grid);
  wrapper.appendChild(box);
  els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
}

// Chat SSE submission
els.chatForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const query = els.chatInput.value.trim();
  if (!query || !state.kbLoaded) return;

  els.chatInput.value = "";
  els.chatInput.disabled = true;
  els.sendBtn.disabled = true;

  appendMessage("user", query);
  const assistantMsg = appendMessage("assistant", "");
  resetTrace();

  let fullAnswer = "";

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query,
        model: els.modelSelect.value,
        api_key: els.apiKeyInput.value.trim() || null,
        history: state.history,
      }),
    });

    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.detail || "Chat request failed");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split("\n\n");
      buffer = frames.pop() || "";

      for (const frame of frames) {
        const lines = frame.split("\n");
        let eventName = "message";
        let dataStr = "";

        for (const line of lines) {
          if (line.startsWith("event: ")) eventName = line.slice(7).trim();
          else if (line.startsWith("data: ")) dataStr += line.slice(6);
        }
        if (!dataStr) continue;

        const payload = JSON.parse(dataStr);
        if (eventName === "step") {
          updateTraceStep(payload);
        } else if (eventName === "token") {
          fullAnswer += payload.text;
          assistantMsg.bodyEl.textContent = fullAnswer;
          els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
        } else if (eventName === "done") {
          els.executionTimer.textContent = `Completed in ${payload.elapsed_ms} ms`;
          renderReferences(assistantMsg.wrapper, payload.references);
          state.history.push({ role: "user", content: query });
          state.history.push({ role: "assistant", content: payload.answer });
        } else if (eventName === "error") {
          assistantMsg.bodyEl.textContent = `Error: ${payload.message}`;
          els.executionTimer.textContent = "Failed";
        }
      }
    }
  } catch (err) {
    assistantMsg.bodyEl.textContent = `Error: ${err.message}`;
    els.executionTimer.textContent = "Failed";
  } finally {
    els.chatInput.disabled = false;
    els.sendBtn.disabled = false;
    els.chatInput.focus();
  }
});

loadConfig();
