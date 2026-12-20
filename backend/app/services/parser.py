import io
import re
from dataclasses import dataclass

from pypdf import PdfReader

from app.config import settings


@dataclass
class ParsedChunk:
    chunk_index: int
    section_title: str | None
    content: str


def detect_content_type(filename: str) -> str:
    lower = filename.lower()
    if lower.endswith(".pdf"):
        return "pdf"
    if lower.endswith(".md") or lower.endswith(".markdown"):
        return "md"
    return "txt"


def extract_text_from_bytes(filename: str, data: bytes) -> tuple[str, list[tuple[str | None, str]]]:
    """Return (full_raw_text, list of (section_title, section_text))."""
    ctype = detect_content_type(filename)
    if ctype == "pdf":
        reader = PdfReader(io.BytesIO(data))
        sections: list[tuple[str | None, str]] = []
        all_pages: list[str] = []
        for idx, page in enumerate(reader.pages, start=1):
            text = (page.extract_text() or "").strip()
            if text:
                title = f"Страница {idx}"
                sections.append((title, text))
                all_pages.append(f"## {title}\n\n{text}")
        return "\n\n".join(all_pages), sections

    text = data.decode("utf-8", errors="replace").replace("\r\n", "\n").strip()
    return text, split_markdown_sections(text)


def split_markdown_sections(text: str) -> list[tuple[str | None, str]]:
    heading_re = re.compile(r"^(#{1,3})\s+(.+?)\s*$", re.MULTILINE)
    matches = list(heading_re.finditer(text))
    if not matches:
        return [(None, text)] if text.strip() else []

    sections: list[tuple[str | None, str]] = []
    if matches[0].start() > 0:
        preamble = text[: matches[0].start()].strip()
        if preamble:
            sections.append((None, preamble))

    for i, match in enumerate(matches):
        title = match.group(2).strip()[:255]
        start = match.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        body = text[start:end].strip()
        if body:
            sections.append((title, body))
    return sections


def _split_long_block(text: str, max_chars: int, overlap: int) -> list[str]:
    if len(text) <= max_chars:
        return [text.strip()] if text.strip() else []

    chunks: list[str] = []
    start = 0
    total = len(text)
    while start < total:
        end = min(start + max_chars, total)
        if end < total:
            # Prefer breaking on sentence or whitespace boundary
            boundary = text.rfind("\n", start + max_chars // 2, end)
            if boundary == -1:
                boundary = text.rfind(". ", start + max_chars // 2, end)
                if boundary != -1:
                    boundary += 1
            if boundary == -1:
                boundary = text.rfind(" ", start + max_chars // 2, end)
            if boundary != -1:
                end = boundary
        piece = text[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= total:
            break
        start = max(end - overlap, start + 1)
    return chunks


def chunk_sections(
    sections: list[tuple[str | None, str]],
    chunk_size: int | None = None,
    chunk_overlap: int | None = None,
) -> list[ParsedChunk]:
    max_chars = chunk_size or settings.chunk_size
    overlap = chunk_overlap or settings.chunk_overlap

    result: list[ParsedChunk] = []
    idx = 0
    for section_title, body in sections:
        paragraphs = [p.strip() for p in re.split(r"\n{2,}", body) if p.strip()]
        buffer = ""
        for para in paragraphs:
            if not buffer:
                if len(para) <= max_chars:
                    buffer = para
                else:
                    for piece in _split_long_block(para, max_chars, overlap):
                        result.append(ParsedChunk(chunk_index=idx, section_title=section_title, content=piece))
                        idx += 1
            elif len(buffer) + 2 + len(para) <= max_chars:
                buffer = f"{buffer}\n\n{para}"
            else:
                result.append(ParsedChunk(chunk_index=idx, section_title=section_title, content=buffer))
                idx += 1
                tail = buffer[-overlap:].strip() if overlap > 0 and len(buffer) > overlap else ""
                candidate = f"{tail}\n\n{para}".strip() if tail else para
                if len(candidate) <= max_chars:
                    buffer = candidate
                else:
                    for piece in _split_long_block(para, max_chars, overlap):
                        result.append(ParsedChunk(chunk_index=idx, section_title=section_title, content=piece))
                        idx += 1
                    buffer = ""
        if buffer:
            result.append(ParsedChunk(chunk_index=idx, section_title=section_title, content=buffer))
            idx += 1

    return result
