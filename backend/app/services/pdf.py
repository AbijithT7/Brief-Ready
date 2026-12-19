"""Generate a paginated, searchable, client-ready Business Requirements Document PDF."""
from pathlib import Path
import re

from ..schemas.analysis import AnalysisResponse, ClarificationQuestionResponse
from ..schemas.scope_history import ScopeRequirement
from .deliverables import generate, is_exclusion
from .pdf_font import load_bold_font, load_font
from .project_document import PRIORITY_LABELS, build_brd, item_state
from .wording import deliverable_title

PAGE_WIDTH = 595
PAGE_HEIGHT = 842
LEFT = 52
RIGHT = PAGE_WIDTH - LEFT
TOP = 772
BOTTOM = 62
BODY_WIDTH = RIGHT - LEFT

INK = (0.09, 0.11, 0.14)
BODY_INK = (0.21, 0.24, 0.28)
MUTED = (0.42, 0.46, 0.52)
LINE = (0.86, 0.88, 0.91)
ACCENT = (0.13, 0.27, 0.40)
SURFACE = (0.965, 0.972, 0.982)

# Print version of the shared pixel PNG, composited in black on white.
LOGO_WIDTH, LOGO_HEIGHT = 1703, 383
LOGO_PATH = Path(__file__).resolve().parents[1] / "assets" / "briefready-logo.gray.zlib"


def _confirmed_items(analysis):
    return [
        item for item in analysis.items
        if item_state(analysis, item) == "approved"
        or (item_state(analysis, item) == "clarified" and item.user_status == "accepted")
    ]


def _eligible_checklist(analysis, *, for_pdf=False):
    from .deliverables import deliverable_status, generate

    saved = list(analysis.checklist or [])
    if not saved:
        return []
    allowed = {str(item.id): deliverable_status(analysis, item) for item in analysis.items}
    short_titles_by_id = {}
    if for_pdf:
        short_titles_by_id = {
            row["id"]: row["description"]
            for row in generate(analysis, short_titles=True)
            if not row.get("manual")
        }
    result = []

    for row in saved:
        if row.get("manual"):
            result.append({**row, "status": row.get("status", "approved")})
            continue
        refs = [str(ref) for ref in row.get("requirement_ids", [])]
        if refs and all(allowed.get(ref) is not None for ref in refs):
            status = "draft" if any(allowed.get(ref) == "draft" for ref in refs) else "approved"
            description = row["description"]
            if for_pdf and not row.get("edited"):
                description = short_titles_by_id.get(row["id"]) or deliverable_title(description)
            result.append({**row, "description": description, "status": status})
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
    """Structured text sections retained for Markdown deliverables export."""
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


def _snapshot_document(analysis, snapshot):
    items = [ScopeRequirement.model_validate(row) for row in snapshot.requirements]
    questions = [
        ClarificationQuestionResponse(
            id=answer.question_id, question=answer.question, answer=answer.answer,
            priority=answer.priority, related_item_id=item.id, user_status="accepted", resolution="resolved",
        )
        for item in items for answer in item.clarification_answers
    ]
    # The workspace checklist is mutable. Rebuild the deliverables from the selected snapshot.
    document = AnalysisResponse(
        analysis_id=analysis.analysis_id, project_name=analysis.project_name, project_type=analysis.project_type,
        updated_at=snapshot.approved_at,
        items=items, questions=questions, vague_terms=[],
    )
    document.checklist = generate(document, short_titles=True)
    return document


def render_pdf(analysis, *, snapshot=None, criteria=(), awaiting_revision=()) -> bytes:
    font = load_font()
    bold_font = load_bold_font() if font is not None else None
    if snapshot is None:
        brd = build_brd(analysis, _eligible_checklist(analysis, for_pdf=True))
    else:
        document = _snapshot_document(analysis, snapshot)
        brd = build_brd(document, document.checklist, scope_version=snapshot.version)

    pages: list[list[tuple]] = []
    page: list[tuple] = []
    y = TOP

    def measure(text: str, size: float, bold: bool = False) -> float:
        active = bold_font if (bold and bold_font is not None) else font
        if active:
            return sum(active.width(ch) for ch in str(text)) * size / 1000
        factor = 0.82 if bold else 0.78
        return sum(1 if ch in "MW@%ÆŒ" else factor for ch in _safe(str(text))) * size

    def wrap(text: str, max_width: float, size: float, bold: bool = False) -> list[str]:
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
                if measure(candidate, size, bold=bold) <= safe_width:
                    line = candidate
                    continue
                if line:
                    result.append(line)
                line = ""
                for ch in word:
                    if line and measure(line + ch, size, bold=bold) > safe_width:
                        result.append(line)
                        line = ""
                    line += ch
            if line:
                result.append(line)
        return result or [""]

    def quote_lines(quote: str, width: float, size: float):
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

    def truncate(text: str, max_width: float, size: float, bold: bool = False) -> str:
        text = " ".join(str(text).split())
        if measure(text, size, bold=bold) <= max_width:
            return text
        ellipsis = "..."
        while text and measure(text + ellipsis, size, bold=bold) > max_width:
            text = text[:-1]
        return (text.rstrip() + ellipsis) if text else ellipsis

    def add_rect(x, bottom_y, w, h, color):
        page.append(("rect", x, bottom_y, w, h, color))

    def add_line(x1, y1, x2, y2, color=LINE, width=0.6):
        page.append(("line", x1, y1, x2, y2, color, width))

    def add_text(x, baseline, text, size=10, bold=False, color=BODY_INK, original=None):
        page.append(("text", x, baseline, size, bold, color, str(text), original))

    def start_page():
        nonlocal page, y
        if page:
            pages.append(page)
        page = []
        y = TOP

    def ensure_space(height: float):
        if y - height < BOTTOM:
            start_page()

    # --- 1. Cover Page ---
    cover = brd["cover"]
    logo_h = round(106 * LOGO_HEIGHT / LOGO_WIDTH, 2)
    page.append(("mark", LEFT, 742, 106, logo_h))
    add_rect(LEFT, 720, 44, 2.5, ACCENT)

    y = 590
    add_text(LEFT, y, "BUSINESS REQUIREMENTS DOCUMENT", 9.5, True, ACCENT)
    y -= 34
    for title_line in wrap(cover["project_name"], BODY_WIDTH, 26, bold=True):
        add_text(LEFT, y, title_line, 26, True, INK)
        y -= 32
    y -= 6
    for sub_line in wrap(cover["subtitle"], BODY_WIDTH - 40, 11, bold=False):
        add_text(LEFT, y, sub_line, 11, False, MUTED)
        y -= 17

    # Cover metadata block
    meta_top = 248
    meta_bottom = 112
    add_rect(LEFT, meta_bottom, BODY_WIDTH, meta_top - meta_bottom, SURFACE)
    add_line(LEFT, meta_top, RIGHT, meta_top, ACCENT, 1.1)
    add_line(LEFT, meta_bottom, RIGHT, meta_bottom, LINE, 0.7)

    col1_x = LEFT + 18
    col2_x = LEFT + 262
    add_text(col1_x, 222, "DOCUMENT STATUS", 8, True, MUTED)
    add_text(col1_x, 206, truncate(cover["status"], 220, 10.5, bold=True), 10.5, True, INK)
    add_text(col2_x, 222, "DATE", 8, True, MUTED)
    add_text(col2_x, 206, cover["date"], 10.5, False, INK)

    add_line(col1_x, 186, RIGHT - 18, 186, LINE, 0.5)
    add_text(col1_x, 166, "PREPARED WITH", 8, True, MUTED)
    add_text(col1_x, 150, "BriefReady", 10.5, False, INK)
    add_text(col2_x, 166, "SCOPE SUMMARY", 8, True, MUTED)
    for idx, mline in enumerate(wrap(cover["metrics"], 212, 9.5)):
        if idx < 2:
            add_text(col2_x, 150 - idx * 14, mline, 9.5, False, INK)

    # Decide if there are body sections after Cover Page
    has_body = any([
        brd["functional_groups"],
        brd["non_functional"],
        brd["has_nfr_questions"],
        brd["exclusions"],
        brd["commercial"],
        brd["deliverables"],
        brd["outstanding"],
        brd["evidence"],
        snapshot,
    ])

    if has_body:
        start_page()
        section_num = 0

        def start_section(title_text: str, min_content_height: float = 76):
            nonlocal section_num, y
            section_num += 1
            heading_text = f"{section_num}. {title_text}"
            is_top = y >= TOP - 4
            top_gap = 0 if is_top else 12
            needed = top_gap + 30 + min_content_height
            if y - needed < BOTTOM:
                start_page()
                is_top = True
                top_gap = 0
            y -= top_gap
            if not is_top and y < TOP - 2:
                add_line(LEFT, y + 6, RIGHT, y + 6, LINE, 0.5)
            add_text(LEFT, y - 9, heading_text, 13.5, True, INK)
            add_rect(LEFT, y - 16, 28, 1.5, ACCENT)
            y -= 30

        def add_subhead(title_text: str, min_item_height: float = 46):
            nonlocal y
            if y - (18 + min_item_height) < BOTTOM:
                start_page()
            add_text(LEFT, y - 2, title_text, 10.5, True, ACCENT)
            y -= 17

        def render_entry(meta_left: str, meta_right: str, text: str, *, bold_body: bool = False):
            nonlocal y
            lines = wrap(text, BODY_WIDTH, 10, bold=bold_body)
            has_meta = bool(meta_left or meta_right)
            block_h = (12 if has_meta else 0) + 14 * len(lines) + 5
            if block_h <= 200:
                ensure_space(block_h)
            else:
                ensure_space(40)
            if has_meta:
                if meta_left:
                    add_text(LEFT, y, meta_left, 8.5, True, ACCENT)
                if meta_right:
                    rw = measure(meta_right, 8.5, bold=False)
                    add_text(RIGHT - rw, y, meta_right, 8.5, False, MUTED)
                y -= 12
            for line in lines:
                ensure_space(15)
                add_text(LEFT, y, line, 10, bold_body, INK if bold_body else BODY_INK)
                y -= 14
            y -= 5

        # 1. Project overview
        start_section("Project overview", 50)
        render_entry("Project type", "", analysis.project_type or "Website")
        if snapshot is not None:
            render_entry("Scope approval", "", f"Version {snapshot.version} approved at {snapshot.approved_at}.")
        for para in brd["overview"]:
            lines = wrap(para, BODY_WIDTH, 10)
            ensure_space(14.5 * len(lines) + 8)
            for line in lines:
                add_text(LEFT, y, line, 10, False, BODY_INK)
                y -= 14.5
            y -= 6

        # 2. Functional requirements
        if brd["functional_groups"]:
            start_section("Functional requirements", 60)
            use_subheads = len(brd["functional_groups"]) > 1 or "Core functionality" not in brd["functional_groups"]
            for group_name, entries in brd["functional_groups"].items():
                if use_subheads:
                    add_subhead(group_name, 34)
                for entry in entries:
                    render_entry(entry["ref"], entry["status"], entry["text"])
                y -= 4

        # 3. Non-functional requirements
        if brd["non_functional"] or brd["has_nfr_questions"]:
            start_section("Non-functional requirements", 48)
            if brd["non_functional"]:
                for entry in brd["non_functional"]:
                    meta_left = f"{entry['ref']} · {entry['group']}" if entry.get("group") else entry["ref"]
                    render_entry(meta_left, entry["status"], entry["text"])
            else:
                render_entry(
                    "",
                    "",
                    "No non-functional requirements have been confirmed yet. Open design, usability, and performance targets are tracked under Outstanding decisions.",
                )

        # 4. Scope exclusions
        if brd["exclusions"]:
            start_section("Scope exclusions", 44)
            for entry in brd["exclusions"]:
                render_entry(entry["ref"], entry["status"], entry["text"])

        # 5. Budget, timeline and client responsibilities
        if brd["commercial"]:
            start_section("Budget, timeline and client responsibilities", 76)
            for group_name, entries in brd["commercial"].items():
                add_subhead(group_name, 46)
                for entry in entries:
                    render_entry(entry["ref"], entry["status"], entry["text"])
                y -= 2

        # 6. Project deliverables
        if brd["deliverables"]:
            start_section("Project deliverables", 70)
            for category, rows in brd["deliverables"].items():
                add_subhead(category, 32)
                for row in rows:
                    mark = "[x]" if row["completed"] else "[ ]"
                    status_tag = row["status"] + (f" · {row['ref']}" if row["ref"] else "")
                    status_w = measure(status_tag, 8.5)
                    title_max = BODY_WIDTH - status_w - 30
                    t_lines = wrap(f"{mark}  {row['text']}", max(title_max, 180), 10, bold=True)
                    ensure_space(14 * len(t_lines) + 5)
                    add_text(RIGHT - status_w, y, status_tag, 8.5, False, MUTED)
                    for idx, line in enumerate(t_lines):
                        x_pos = LEFT if idx == 0 else LEFT + 18
                        add_text(x_pos, y, line, 10, True, INK)
                        y -= 14
                    y -= 3
                y -= 3

        # 7. Outstanding decisions
        if brd["outstanding"]:
            start_section("Outstanding decisions", 76)
            grouped_q: dict[str, list[dict]] = {}
            for row in brd["outstanding"]:
                grouped_q.setdefault(row["priority"], []).append(row)
            for priority in sorted(grouped_q):
                add_subhead(PRIORITY_LABELS.get(priority, priority), 44)
                for row in grouped_q[priority]:
                    meta_left = f"Linked requirement: {row['ref']}" if row["ref"] else "General scope decision"
                    render_entry(meta_left, priority, row["text"])
                y -= 2

        if snapshot is not None:
            start_section("Definition of Done", 55)
            for requirement in awaiting_revision:
                render_entry("Re-verification needed", "", requirement)
            for check in criteria:
                status = check.status.replace("_", " ").capitalize()
                render_entry(f"Criterion from scope version {check.scope_version}", status, check.title, bold_body=True)
                render_entry("Approved requirement", "", check.requirement.description)
                render_entry("Verification steps", "", check.verification_steps)
                render_entry("Expected result", "", check.expected_result)
                review = next((event for event in reversed(check.history) if event.action in {"approve", "reject"}), None)
                if review and check.status in {"passed", "failed"}:
                    render_entry("Human review", "", f"{status} at {review.at}. {review.note or ''}".strip())
                for evidence in check.evidence:
                    details = "\n".join(filter(None, (evidence.label, evidence.notes, evidence.url)))
                    render_entry("Verification evidence", "", details)
            if not criteria and not awaiting_revision:
                render_entry("", "", "No verification criteria were recorded for this scope version.")

        # Source evidence appendix
        if brd["evidence"]:
            start_section("Source evidence appendix", 64)
            for item_ev in brd["evidence"]:
                q_lines = list(quote_lines(item_ev["quote"], BODY_WIDTH - 16, 9.5))
                block_h = 11.5 + 13 * len(q_lines) + 5
                if block_h <= 180:
                    ensure_space(block_h)
                else:
                    ensure_space(32)
                add_text(LEFT, y, item_ev["ref"], 8.5, True, ACCENT)
                y -= 11.5
                for line, original in q_lines:
                    ensure_space(14)
                    add_line(LEFT + 3, y - 3, LEFT + 3, y + 9.5, ACCENT, 1.2)
                    add_text(LEFT + 14, y, line, 9.5, False, BODY_INK, original=original)
                    y -= 13
                y -= 4

    if not pages or page:
        pages.append(page)

    # Stamp consistent running headers (pages 2..N) and footers (all pages)
    page_total = len(pages)
    header_project = truncate(cover["project_name"], 300, 8, bold=True)
    for number, ops in enumerate(pages, 1):
        if number > 1:
            ops.append(("text", LEFT, 804, 8, True, MUTED, header_project, None))
            right_hdr = "Business Requirements Document"
            ops.append(("text", RIGHT - measure(right_hdr, 8), 804, 8, False, MUTED, right_hdr, None))
            ops.append(("line", LEFT, 795, RIGHT, 795, LINE, 0.5))

        ops.append(("line", LEFT, 46, RIGHT, 46, LINE, 0.5))
        footer_left = f"BriefReady · {cover['status']}" if number > 1 else "BriefReady"
        ops.append(("text", LEFT, 31, 8, False, MUTED, footer_left, None))
        page_label = f"Page {number} of {page_total}"
        ops.append(("text", RIGHT - measure(page_label, 8), 31, 8, False, MUTED, page_label, None))

    # Collect glyphs separately for regular vs bold TrueType fonts
    regular_chars = set("BriefReady Business Requirements Document Page 0123456789 of")
    bold_chars = set("BriefReady BUSINESS REQUIREMENTS DOCUMENT")
    for ops in pages:
        for op in ops:
            if op[0] == "text":
                is_bold = bool(op[4])
                if is_bold and bold_font is not None:
                    bold_chars.update(op[6])
                else:
                    regular_chars.update(op[6])

    objects = [
        b"",
        b"",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    ]
    reg_codes = None
    bold_codes = None
    f3_ref = ""
    f4_ref = ""
    if font:
        reg_objs, reg_codes = font.pdf_objects(regular_chars, 5, name="BriefReadySans")
        f3_ref = " /F3 5 0 R"
        objects.extend(reg_objs)
    if bold_font:
        bold_first = len(objects) + 1
        bold_objs, bold_codes = bold_font.pdf_objects(bold_chars, bold_first, name="BriefReadySansBold")
        f4_ref = f" /F4 {bold_first} 0 R"
        objects.extend(bold_objs)

    def literal(value: str) -> str:
        return value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    font_resource = "/F1 3 0 R /F2 4 0 R" + f3_ref + f4_ref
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
            kind = op[0]
            if kind == "mark":
                _, x, bottom_y, w, h = op
                commands.append(f"q {w} 0 0 {h} {x} {bottom_y} cm /BrandLogo Do Q")
            elif kind == "rect":
                _, x, bottom_y, w, h, color = op
                rgb = " ".join(f"{c:.3f}" for c in color)
                commands.append(f"{rgb} rg {x:.2f} {bottom_y:.2f} {w:.2f} {h:.2f} re f")
            elif kind == "line":
                _, x1, y1, x2, y2, color, width = op
                commands.append(
                    f"{color[0]:.3f} {color[1]:.3f} {color[2]:.3f} RG {width:.2f} w "
                    f"{x1:.2f} {y1:.2f} m {x2:.2f} {y2:.2f} l S"
                )
            else:
                _, x, baseline, size, bold, color, text, original = op
                if bold and bold_codes is not None:
                    value = "<" + "".join(f"{bold_codes[ch]:04X}" for ch in text) + ">"
                    font_name, font_style = "/F4", "0 Tr"
                elif reg_codes is not None:
                    value = "<" + "".join(f"{reg_codes[ch]:04X}" for ch in text) + ">"
                    font_name = "/F3"
                    font_style = "2 Tr" if bold else "0 Tr"
                else:
                    value = "(" + literal(_safe(text)) + ")"
                    font_name = "/F2" if bold else "/F1"
                    font_style = "0 Tr"
                rgb = " ".join(f"{channel:.3f}" for channel in color)
                if original is not None:
                    exact = original.encode("utf-16-be").hex().upper()
                    commands.append(f"/Span << /ActualText <FEFF{exact}> >> BDC")
                if font_style == "0 Tr":
                    commands.append(
                        f"{rgb} rg BT {font_style} {font_name} {size} Tf 1 0 0 1 {x:.2f} {baseline:.2f} Tm {value} Tj ET"
                    )
                else:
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
