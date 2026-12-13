"""Generate a paginated, searchable, print-friendly project brief PDF."""
from pathlib import Path
import re

from .deliverables import is_exclusion
from .pdf_font import load_font
from .project_document import item_state, sections

PAGE_WIDTH = 595
PAGE_HEIGHT = 842
LEFT = 48
RIGHT = PAGE_WIDTH - LEFT
BOTTOM = 54
BODY_WIDTH = RIGHT - LEFT

INK = (0.09, 0.10, 0.12)
BODY_INK = (0.18, 0.20, 0.23)
MUTED = (0.40, 0.43, 0.48)
LINE = (0.85, 0.87, 0.90)
ACCENT = (0.18, 0.33, 0.41)
# Print version of the shared pixel PNG, composited in black on white.
LOGO_WIDTH, LOGO_HEIGHT = 1703, 383
LOGO_PATH = Path(__file__).resolve().parents[1] / 'assets' / 'briefready-logo.gray.zlib'


def _confirmed_items(analysis):
    return [item for item in analysis.items if item_state(analysis, item) == "approved"
            or (item_state(analysis, item) == "clarified" and item.user_status == "accepted")]



def _eligible_checklist(analysis, *, for_pdf=False):
    from .deliverables import deliverable_status, generate

    allowed = {str(item.id): deliverable_status(analysis, item) for item in analysis.items}
    generated = generate(analysis, short_titles=for_pdf)
    rows = generated
    if for_pdf and analysis.checklist:
        titles = {row["id"]: row["description"] for row in generated}
        rows = [
            {**row, "description": titles.get(row["id"], row["description"])}
            if not row.get("edited") and not row.get("manual") else row
            for row in analysis.checklist
        ]
    result = []

    for row in rows:
        if row.get("manual"):
            result.append({**row, "status": row.get("status", "approved")})
            continue
        refs = [str(ref) for ref in row.get("requirement_ids", [])]
        if refs and all(allowed.get(ref) is not None for ref in refs):
            status = "draft" if any(allowed.get(ref) == "draft" for ref in refs) else "approved"
            result.append({**row, "status": status})
    return result


def _requirement_numbers(confirmed):
    return {str(item.id): idx for idx, item in enumerate(confirmed, 1)}


def _exclusions(analysis):
    return [
        item
        for item in analysis.items
        if item.user_status != "rejected" and is_exclusion(item)
    ]


def _unresolved_items(analysis, confirmed):
    confirmed_ids = {item.id for item in confirmed}
    return [
        item
        for item in analysis.items
        if item.user_status != "rejected"
        and not is_exclusion(item)
        and item.id not in confirmed_ids
    ]


def document_sections(analysis):
    """Return structured text sections (also used by Markdown checklist export)."""
    confirmed = _confirmed_items(analysis)
    req_numbers = _requirement_numbers(confirmed)
    resolved_questions = [q for q in analysis.questions if q.resolution == "resolved"]
    open_questions = [q for q in analysis.questions if q.resolution != "resolved"]
    exclusions = _exclusions(analysis)
    unresolved_items = _unresolved_items(analysis, confirmed)

    def descriptions(categories):
        return [
            item.description
            for item in confirmed
            if (item.category or "").lower() in categories
        ]

    yield "Executive summary", [
        f"{analysis.project_name}: {len(confirmed)} approved requirements have confirmed "
        f"source evidence or resolved answers, {len(resolved_questions)} clarifications are resolved, "
        f"and {len(open_questions)} questions remain unresolved."
    ]
    yield "Project objectives", descriptions({"objective", "goal", "project_goal"}) or [
        "No standalone objectives were stated; use the approved requirements below to confirm project goals at kickoff."
    ]
    yield "Approved requirements", [
        f"{number}. {item.description}" for number, item in enumerate(confirmed, 1)
    ]
    yield "Project scope", descriptions(
        {"scope", "deliverable", "feature", "requirement", "design", "usability", "acceptance_criterion"}
    )
    yield "Exclusions", [item.description for item in exclusions]
    yield "Resolved clarifications", [
        f"{q.question}\nAnswer: {q.answer}" for q in resolved_questions
    ]
    yield "Outstanding questions and uncertainties", [
        f"[{q.priority.value if hasattr(q.priority, 'value') else q.priority}] {q.question}"
        + (f"\nUnresolved answer: {q.answer}" if q.answer else "")
        for q in open_questions
    ] + [item.description for item in unresolved_items]
    yield "Budget and timeline", descriptions({"budget", "timeline", "deadline"})

    checklist = _eligible_checklist(analysis)
    categories = sorted({row.get("category", "General") for row in checklist})
    for category in categories:
        entries = []
        for row in checklist:
            if row.get("category", "General") != category:
                continue
            refs = [
                f"Req #{req_numbers[str(rid)]}"
                for rid in row.get("requirement_ids", [])
                if str(rid) in req_numbers
            ]
            trace = (
                f" ({', '.join(refs)})"
                if refs
                else (" (Manual item)" if row.get("manual") else "")
            )
            state_label = " [Draft]" if row.get("status") == "draft" else ""
            mark = "x" if row.get("completed") else " "
            entries.append(f"[{mark}] {row['description']}{state_label}{trace}")
        yield f"Deliverables / {category}", entries
    if not checklist:
        yield "Deliverable checklist", []
    yield "Source evidence", [
        f"Req #{number}: {item.evidence_quote}"
        for number, item in enumerate(confirmed, 1)
        if item.evidence_quote
    ]


def _safe(text: str) -> str:
    return text.encode("cp1252", errors="backslashreplace").decode("cp1252")


def render_pdf(analysis) -> bytes:
    font = load_font()
    pages: list[list[tuple]] = []
    page: list[tuple] = []
    y = 0.0

    def add_line(x1, y1, x2, y2, color=LINE, width=0.65):
        page.append(("line", x1, y1, x2, y2, color, width))

    def add_text(x, baseline, text, size=10, bold=False, color=BODY_INK, original=None):
        page.append(("text", x, baseline, size, bold, color, str(text), original))

    def measure(text, size):
        if font:
            return sum(font.width(ch) for ch in str(text)) * size / 1000
        return sum(1 if ch in 'MW@%ÆŒ' else 0.78 for ch in _safe(str(text))) * size

    def wrap(text, max_width, size):
        result = []
        safe_width = max(max_width, 40)
        for paragraph in str(text).splitlines() or [""]:
            words = paragraph.split()
            if not words:
                result.append("")
                continue
            line = ""
            for word in words:
                candidate = f"{line} {word}".strip()
                if measure(candidate, size) <= safe_width:
                    line = candidate
                    continue
                if line:
                    result.append(line)
                line = ""
                for ch in word:
                    if line and measure(line + ch, size) > safe_width:
                        result.append(line)
                        line = ""
                    line += ch
            if line:
                result.append(line)
        return result or [""]

    def quote_lines(quote, width, size):
        for source_line in quote.splitlines(keepends=True):
            line = ""
            text = source_line.rstrip("\r\n\v\f\x1c\x1d\x1e\x85\u2028\u2029")
            ending = source_line[len(text):]
            for token in re.findall(r"\s+|\S+", text):
                if line and measure((line + token).expandtabs(4), size) > width:
                    yield line.expandtabs(4), line
                    line = ""
                for char in token:
                    if line and measure((line + char).expandtabs(4), size) > width:
                        yield line.expandtabs(4), line
                        line = ""
                    line += char
            yield line.expandtabs(4), line + ending

    def start_page():
        nonlocal page, y
        if page:
            pages.append(page)
        page = []
        y = PAGE_HEIGHT - 52

    def ensure_space(height):
        if y - height < BOTTOM:
            start_page()

    def draw_title():
        nonlocal y
        page.append(("mark", LEFT, y - 14))
        y -= 38
        add_text(LEFT, y, "Business requirements document", 10, False, ACCENT)
        y -= 30
        for line in wrap(analysis.project_name, BODY_WIDTH - 2, 26):
            ensure_space(28)
            add_text(LEFT, y, line, 26, True, INK)
            y -= 31
        y -= 12

    start_page()
    draw_title()
    previous_section = ""
    for heading, rows in sections(analysis, _eligible_checklist(analysis, for_pdf=True)):
        section, _, group = heading.partition(" / ")
        evidence = section.startswith("Appendix")
        deliverables = section == "Deliverables"
        section_height = 30 if section != previous_section else 0
        group_lines = wrap(group, BODY_WIDTH - 2, 10.5) if group else []
        group_height = 16 * len(group_lines) + (6 if group else 0)
        inset = 14 if evidence else 0
        width = BODY_WIDTH - inset - 2
        for index, (label, content) in enumerate(rows):
            label = " · ".join(part for part in label.split(" · ") if part != "Approved")
            labels = wrap(label, width, 8.5) if label else []
            lines = (list(quote_lines(content, width, 10.5)) if evidence
                     else [(line, None) for line in wrap(content, width, 10.5)])
            row_height = 12 * len(labels) + 15 * len(lines)
            keep_height = row_height if row_height <= 120 else 12 * min(len(labels), 2) + 30
            ensure_space(keep_height + (section_height + group_height if index == 0 else 0))
            if index == 0:
                if section_height:
                    add_line(LEFT, y, RIGHT, y, LINE)
                    title = "Requirements" if section == "Functional requirements" else section
                    add_text(LEFT, y - 17, title, 13, True, INK)
                    y -= section_height
                for line in group_lines:
                    add_text(LEFT, y, line, 10.5, True, ACCENT)
                    y -= 16
                if group:
                    y -= 6
            for label_index, line in enumerate(labels):
                ensure_space(16 if label_index == len(labels) - 1 else 4)
                add_text(LEFT, y, line, 8.5, False, MUTED)
                y -= 12
            for line, original in lines:
                ensure_space(4)
                if evidence:
                    add_line(LEFT, y - 4, LEFT, y + 11)
                add_text(LEFT + inset, y, line, 10.5, deliverables, original=original)
                y -= 15
            y -= 7
        previous_section = section
        y -= 9

    if not pages or page:
        pages.append(page)

    page_total = len(pages)
    for number, ops in enumerate(pages, 1):
        ops.append(("line", LEFT, 42, RIGHT, 42, LINE, 0.65))
        ops.append(("text", LEFT, 27, 8, False, MUTED, "BriefReady", None))
        page_label = f"Page {number} of {page_total}"
        ops.append(("text", RIGHT - measure(page_label, 8), 27, 8, False, MUTED, page_label, None))

    characters = {
        ch
        for ops in pages
        for op in ops
        if op[0] == "text"
        for ch in op[6]
    } | set("BriefReady PROJECT BRIEF Page 0123456789 of")
    objects = [
        b"",
        b"",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    ]
    codes = None
    if font:
        embedded, codes = font.pdf_objects(characters, 5)
        objects.extend(embedded)

    def literal(value):
        return value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    font_resource = "/F1 3 0 R /F2 4 0 R" + (" /F3 5 0 R" if font else "")
    logo = LOGO_PATH.read_bytes()
    logo_id = len(objects) + 1
    objects.append(
        f"<< /Type /XObject /Subtype /Image /Width {LOGO_WIDTH} /Height {LOGO_HEIGHT} "
        f"/ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length {len(logo)} >>\nstream\n".encode()
        + logo + b"\nendstream"
    )
    page_ids = []
    for ops in pages:
        commands = []
        for op in ops:
            if op[0] == "mark":
                _, x, bottom = op
                commands.append(f"q 78 0 0 {78 * LOGO_HEIGHT / LOGO_WIDTH:.2f} {x} {bottom} cm /BrandLogo Do Q")
            elif op[0] == "line":
                _, x1, y1, x2, y2, color, width = op
                commands.append(
                    f"{color[0]:.3f} {color[1]:.3f} {color[2]:.3f} RG {width:.2f} w "
                    f"{x1:.2f} {y1:.2f} m {x2:.2f} {y2:.2f} l S"
                )
            else:
                _, x, baseline, size, bold, color, text, original = op
                value = (
                    "<" + "".join(f"{codes[ch]:04X}" for ch in text) + ">"
                    if codes
                    else "(" + literal(_safe(text)) + ")"
                )
                if codes:
                    font_name = "/F3"
                    font_style = "2 Tr" if bold else "0 Tr"
                else:
                    font_name = "/F2" if bold else "/F1"
                    font_style = "0 Tr"
                rgb = " ".join(f"{channel:.3f}" for channel in color)
                if original is not None:
                    exact = original.encode("utf-16-be").hex().upper()
                    commands.append(f"/Span << /ActualText <FEFF{exact}> >> BDC")
                commands.append(
                    f"{rgb} rg {rgb} RG 0.28 w "
                    f"BT {font_style} {font_name} {size} Tf 1 0 0 1 {x:.2f} {baseline:.2f} Tm {value} Tj ET"
                )
                if original is not None:
                    commands.append("EMC")
        content = "\n".join(commands).encode("cp1252")
        page_id = len(objects) + 1
        stream_id = page_id + 1
        page_ids.append(page_id)
        objects.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PAGE_WIDTH} {PAGE_HEIGHT}] "
            f"/Resources << /Font << {font_resource} >> /XObject << /BrandLogo {logo_id} 0 R >> >> /Contents {stream_id} 0 R >>".encode()
        )
        objects.append(
            f"<< /Length {len(content)} >>\nstream\n".encode() + content + b"\nendstream"
        )

    objects[0] = b"<< /Type /Catalog /Pages 2 0 R >>"
    objects[1] = (
        f"<< /Type /Pages /Count {len(page_ids)} /Kids "
        f"[{' '.join(str(pid) + ' 0 R' for pid in page_ids)}] >>"
    ).encode()
    output = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for number, obj in enumerate(objects, 1):
        offsets.append(len(output))
        output.extend(f"{number} 0 obj\n".encode() + obj + b"\nendobj\n")
    xref = len(output)
    output.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode())
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode())
    output.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF".encode()
    )
    return bytes(output)
