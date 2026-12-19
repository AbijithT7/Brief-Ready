from io import BytesIO
from zipfile import ZipFile

import pytest
from pypdf import PdfReader, PdfWriter

from app.models import Analysis
from app.services.pdf import render_pdf


def upload(client, filename, raw, **kwargs):
    return client.post("/api/attachments/extract", params={"filename": filename}, content=raw,
                       headers={"Content-Type": "application/octet-stream", **kwargs})


def test_supported_reference_files_extract_without_creating_a_brief(client):
    txt = "Use the original café artwork.\r\nAdd accessible labels."
    assert upload(client, "notes.TXT", txt.encode("utf-8-sig")).json() == {"text": txt}
    document = BytesIO()
    with ZipFile(document, "w") as archive:
        archive.writestr("word/document.xml", """<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body><w:p><w:r><w:t>Export</w:t><w:tab/><w:t>as CSV.</w:t></w:r></w:p>
        <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Include depot names.</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
        </w:body></w:document>""")
    docx = upload(client, "handoff.docx", document.getvalue())
    assert docx.json() == {"text": "Export\tas CSV.\nInclude depot names."}
    assert docx.headers["cache-control"] == "no-store"
    pdf = render_pdf(Analysis(project_name="PDF extraction evidence", source_text="Retain the requirements.",
                             items=[], questions=[], vague_terms=[], checklist=[]))
    reply = upload(client, "plan.pdf", pdf)
    assert reply.status_code == 200, reply.text
    assert "PDF extraction evidence" in reply.json()["text"]
    assert client.get("/api/analyses").json() == []


@pytest.mark.parametrize(("filename", "raw", "reason"), [
    ("diagram.png", b"fake", "OCR"),
    ("broken.pdf", b"%PDF-1.7\ninvalid", "Could not read"),
    ("broken.docx", b"broken", "Could not read"),
    ("large.txt", b"x" * 1_000_001, "1 MB"),
    ("empty.txt", b"", "empty"),
    ("binary.txt", b"utf8\x00junk", "unreadable"),
    ("legacy.txt", b"\xff", "Could not read"),
])
def test_bad_reference_files_return_a_reason(client, filename, raw, reason):
    response = upload(client, filename, raw)
    assert response.status_code == 422
    assert reason in str(response.json()["detail"])


def test_pdf_without_a_text_layer_reports_ocr_is_unavailable(client):
    pdf = PdfWriter()
    pdf.add_blank_page(width=100, height=100)
    output = BytesIO()
    pdf.write(output)
    response = upload(client, "scan.pdf", output.getvalue())
    assert response.status_code == 422
    assert "OCR is unavailable" in response.json()["detail"]


def test_text_pdf_can_include_a_blank_page(client):
    text_pdf = render_pdf(Analysis(project_name="Evidence after a blank page", items=[], questions=[],
                                   vague_terms=[], checklist=[]))
    pdf = PdfWriter()
    pdf.add_blank_page(width=100, height=100)
    pdf.append(PdfReader(BytesIO(text_pdf)))
    output = BytesIO()
    pdf.write(output)
    response = upload(client, "notes.pdf", output.getvalue())
    assert response.status_code == 200, response.text
    assert "Evidence after a blank page" in response.json()["text"]


def test_attachment_and_saved_source_are_owner_scoped(client):
    from .conftest import authenticate

    assert upload(client, "private.txt", b"private", Authorization="Bearer invalid").status_code == 401
    first = client.post("/api/analyse", json={
        "project_name": "Private reference",
        "source_text": "Build a gallery.\n\n[Attachment 1: private.txt]\nMake the studio schedule available.",
    })
    assert first.status_code == 201
    path = f"/api/analyses/{first.json()['analysis_id']}"
    assert "[Attachment 1: private.txt]" in client.get(path).json()["source_text"]
    authenticate(client)
    assert client.get(path).status_code == 404
    assert client.get(path + "/export.pdf").status_code == 404
    assert client.post(path + "/assistant", json={"question": "Explain the requirements"}).status_code == 404
