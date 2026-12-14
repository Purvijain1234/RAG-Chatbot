from functools import lru_cache

from fastembed import TextEmbedding

from config import EMBEDDING_MODEL


@lru_cache(maxsize=1)
def get_embedding_model():
    """Load and cache the lightweight FastEmbed ONNX model."""
    return TextEmbedding(model_name=EMBEDDING_MODEL)


def build_vector_db(chunks, batch_size=16):
    """Embed text chunks in batches and return the in-memory vector store."""
    if not chunks:
        return []

    model = get_embedding_model()
    vector_db = []
    total = len(chunks)

    for start in range(0, total, batch_size):
        batch = chunks[start : start + batch_size]
        texts = [item["text"] for item in batch]
        embeddings = list(model.embed(texts))

        for item, embedding in zip(batch, embeddings):
            vector_db.append(
                {
                    "page": item["page"],
                    "text": item["text"],
                    "embedding": embedding,
                }
            )

    return vector_db
