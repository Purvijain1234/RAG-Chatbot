import numpy as np

from config import SIMILARITY_THRESHOLD, TOP_K
from utils.embeddings import get_embedding_model


def cosine_similarity(vec1, vec2):
    """Compute cosine similarity between two embedding vectors."""
    a = np.asarray(vec1, dtype=np.float32)
    b = np.asarray(vec2, dtype=np.float32)

    norm1 = np.linalg.norm(a)
    norm2 = np.linalg.norm(b)

    if norm1 == 0 or norm2 == 0:
        return 0.0

    return float(np.dot(a, b) / (norm1 * norm2))


def retrieve(query, vector_db, top_k=TOP_K, threshold=SIMILARITY_THRESHOLD):
    """Retrieve the top-k most relevant chunks above the similarity threshold."""
    if not vector_db:
        return []

    model = get_embedding_model()
    query_embedding = next(model.embed([query]))

    scored_chunks = [
        {
            "page": item["page"],
            "text": item["text"],
            "score": cosine_similarity(query_embedding, item["embedding"]),
        }
        for item in vector_db
    ]

    scored_chunks.sort(key=lambda x: x["score"], reverse=True)

    filtered = [item for item in scored_chunks if item["score"] >= threshold]
    return filtered[:top_k]


def build_context(retrieved_chunks):
    """Convert retrieved chunks into a prompt context string."""
    parts = [
        f"\n\n========== PAGE {chunk['page']} ==========\n{chunk['text']}"
        for chunk in retrieved_chunks
    ]
    return "".join(parts)
