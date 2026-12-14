from config import CHUNK_OVERLAP, CHUNK_SIZE


def create_chunks(pages, chunk_size=CHUNK_SIZE, overlap=CHUNK_OVERLAP):
    """Split extracted PDF pages into overlapping word-boundary chunks."""
    if chunk_size <= 0:
        raise ValueError("chunk_size must be positive")
    if overlap < 0 or overlap >= chunk_size:
        raise ValueError("overlap must be >= 0 and < chunk_size")

    chunks = []
    step = chunk_size - overlap

    for page in pages:
        text = page["text"]
        start = 0

        while start < len(text):
            end = min(start + chunk_size, len(text))

            # Avoid cutting a word in half unless it's an abnormally long token
            while end < len(text) and text[end] != " " and (end - start) < chunk_size + 100:
                end += 1

            chunk = text[start:end].strip()
            if chunk:
                chunks.append(
                    {
                        "page": page["page"],
                        "text": chunk,
                    }
                )

            if end >= len(text):
                break
            start += step

    return chunks
