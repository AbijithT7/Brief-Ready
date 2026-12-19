"""Read text from intake attachments without retaining the uploaded bytes."""

from io import BytesIO
from pathlib import PurePath
from xml.etree import ElementTree
from zipfile import ZipFile

from pypdf import PdfReader


MAX_FILE_BYTES = 1_000_000
_WORD = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


class AttachmentError(ValueError):
    pass


def _pdf_text(raw: bytes, max_text: int) -> str:
    if not raw.startswith(b"%PDF-"):
        raise AttachmentError("This file is not a readable PDF.")
    pdf = PdfReader(BytesIO(raw), strict=True)
    if pdf.is_encrypted:
        raise AttachmentError("Remove the PDF password before attaching it.")
    if len(pdf.pages) > 50:
        raise AttachmentError("Attach a PDF with no more than 50 pages.")
    pages = []
    total = 0
    for page in pdf.pages:
        content = page.get_contents()
        if content is None:
            continue
        data = content.get_data()
        if len(data) > 2_000_000:
            raise AttachmentError("A PDF page is too large to process.")
        if not data.strip():
            continue
        text = page.extract_text()
        if not text.strip():
            raise AttachmentError("A PDF page has no selectable text. Use a text PDF or paste its text. OCR is unavailable.")
        total += len(text) + (2 if pages else 0)
        if total > max_text:
            raise AttachmentError("The extracted text exceeds the request length limit.")
        pages.append(text)
    if not pages:
        raise AttachmentError("No selectable text was found. Use a text PDF or paste its text. OCR is unavailable.")
    return "\n\n".join(pages)


def _docx_text(raw: bytes) -> str:
    with ZipFile(BytesIO(raw)) as archive:
        entry = archive.getinfo("word/document.xml")
        if entry.file_size > 2_000_000:
            raise AttachmentError("The Word document is too large to process.")
        with archive.open(entry) as stream:
            data = stream.read(2_000_001)
        if len(data) > 2_000_000:
            raise AttachmentError("The Word document is too large to process.")
        xml = data.decode("utf-8-sig")
    if "<!DOCTYPE" in xml or "<!ENTITY" in xml:
        raise AttachmentError("This Word document uses unsupported XML declarations.")
    root = ElementTree.fromstring(xml)
    body = root.find(_WORD + "body")
    if body is None:
        raise AttachmentError("This Word document has no readable body.")
    paragraphs = []
    for paragraph in body.iter(_WORD + "p"):
        parts = []
        for node in paragraph.iter():
            if node.tag == _WORD + "t":
                parts.append(node.text or "")
            elif node.tag in (_WORD + "br", _WORD + "cr", _WORD + "tab"):
                parts.append("\t" if node.tag == _WORD + "tab" else "\n")
        paragraphs.append("".join(parts))
    return "\n".join(paragraphs)


def extract_attachment(filename: str, raw: bytes, max_text: int) -> str:
    extension = PurePath(filename).suffix.lower()
    if extension not in {".txt", ".pdf", ".docx"}:
        raise AttachmentError("Attach a text PDF, DOCX, or UTF-8 TXT file. Images and OCR are unsupported.")
    if len(raw) > MAX_FILE_BYTES:
        raise AttachmentError("The file exceeds the 1 MB attachment limit.")
    if not raw:
        raise AttachmentError("The file is empty.")
    try:
        if extension == ".pdf":
            text = _pdf_text(raw, max_text)
        elif extension == ".docx":
            text = _docx_text(raw)
        else:
            text = raw.decode("utf-8-sig")
    except AttachmentError:
        raise
    except Exception:
        raise AttachmentError(f"Could not read this {extension[1:].upper()} file. Check its format or replace it.") from None
    if any(not ch.isprintable() and not ch.isspace() for ch in text):
        raise AttachmentError("The file contains unreadable text characters.")
    if not text.strip():
        raise AttachmentError("No readable text was found in this file.")
    if len(text) > max_text:
        raise AttachmentError("The extracted text exceeds the request length limit.")
    return text
