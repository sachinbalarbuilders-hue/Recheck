"""Core extraction, normalization, alignment, and diff engine for Sale Deeds.

Supports multi-page (20+) Gujarati & English digital PDFs and DOCX templates.
Runs 100% locally and deterministically without external AI calls.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, asdict
import difflib
import html
import io
import os
import re
import unicodedata
from typing import Iterable, Optional

import docx
import pymupdf as fitz  # PyMuPDF


GUJARATI_DIGITS = str.maketrans("૦૧૨૩૪૫૬૭૮૯", "0123456789")

# Legacy non-Unicode Gujarati font family markers frequently used in Indian DTP/advocate PDFs
LEGACY_GUJARATI_FONT_MARKERS = (
    "lmg",
    "terafont",
    "gopika",
    "shree",
    "harikrishna",
    "kruti",
    "avantika",
    "bharati",
    "bharti",
    "chanakya",
    "saral",
    "sulekh",
    "nilkanth",
    "radha",
    "akshar",
)

UNICODE_GUJARATI_FONT_MARKERS = (
    "shruti",
    "nirmala",
    "noto",
    "kohinoor",
    "lohit",
    "mangal",
    "gujaratisangam",
    "hindvadodara",
    "anekgujarati",
    "baloo",
    "mukta",
)

# High-risk unit, negation, and legal-term tokens that must always trigger a clause alert
CRITICAL_LEGAL_TOKENS = {
    # English units & legal modifiers
    "sq.ft", "sqft", "sq.mt", "sqmt", "sq.mtr", "sqmtr", "sq.yd", "sqyd",
    "acre", "acres", "hectare", "hectares", "guntha", "gunthas", "vigha", "bigha",
    "percent", "interest", "penalty", "indemnity", "liability", "encumbrance",
    "mortgage", "lien", "possession", "cancellation", "forfeit", "forfeiture",
    "not", "no", "never", "without", "except", "unless", "only", "sole",
    "days", "months", "years", "per",
    # Gujarati units & legal modifiers
    "વાર", "ચો.વાર", "ચો.મી.", "ચો.મી", "ચો.ફુટ", "ચો.ફૂટ", "ચો.ફુ.",
    "ગુંઠા", "વીઘા", "વિઘા", "હેક્ટર", "એકર", "મીટર", "ફુટ", "ફૂટ",
    "માસ", "મહિના", "દિવસ", "દિન", "વર્ષ", "ટકા",
    "હજાર", "લાખ", "કરોડ", "અબજ",
    "નહિ", "નહીં", "નથી", "ના", "સિવાય", "વગર", "માત્ર", "ફક્ત",
    "જવાબદારી", "હક્ક", "હક", "બોજો", "ગીરો", "કબજો", "રદ", "વ્યાજ", "દંડ",
}

PAGE_NUM_RE = re.compile(
    r"^(?:[-–—•|\[\]()]*\s*)?"
    r"(?:(?:page|pg\.?|p\.?|પાન|પૃષ્ઠ|પાના)\s*(?:no\.?|નં\.?|નંબર)?\s*[:.\-]?\s*)?"
    r"[0-9\u0AE6-\u0AEF]{1,4}"
    r"(?:\s*(?:of|/|માંથી)\s*[0-9\u0AE6-\u0AEF]{1,4})?"
    r"(?:\s*[-–—•|\[\]()]*)$",
    re.IGNORECASE,
)

# Tokenizer keeping Gujarati Unicode clusters + matras + virama intact as single words
TOKEN_RE = re.compile(
    r"[₹$]?\s*[0-9\u0AE6-\u0AEF]+(?:[.,:/\-][0-9\u0AE6-\u0AEF]+)*(?:/-)?"
    r"|[\u0A80-\u0AFF\u200C\u200D]+(?:[.\-/][\u0A80-\u0AFF\u200C\u0AE6-\u0AEF0-9]+)*"
    r"|[A-Za-z0-9]+(?:['’.\-/][A-Za-z0-9]+)*"
    r"|[^\s]",
    re.UNICODE,
)

CLAUSE_START_RE = re.compile(
    r"^(?:\(?\s*(?:[0-9\u0AE6-\u0AEF]{1,3}|[a-zA-Z]|[અ-હ])\s*[.)\]:]"
    r"|•|▪|►|SCHEDULE|ANNEXURE|પરિશિષ્ટ|ચતુઃસીમા|નોંધ)",
    re.IGNORECASE,
)


@dataclass
class DocBlock:
    index: int
    page_label: str
    text: str
    norm_key: str


@dataclass
class FontReport:
    filename: str
    file_type: str
    total_pages: int
    total_chars: int
    gujarati_chars: int
    ascii_alpha_chars: int
    digit_chars: int
    fonts: list[str]
    status: str  # "unicode_ok" | "scanned_empty" | "legacy_font_suspected"
    message: str


@dataclass
class DiffRow:
    row_id: int
    status: str        # "equal" | "modified" | "added" | "deleted"
    category: str      # "identical" | "data_change" | "clause_alert" | "added_clause" | "deleted_clause"
    master_page: str
    draft_page: str
    master_text: str
    draft_text: str
    master_html: str
    draft_html: str
    similarity: float
    changed_numbers: list[dict]
    notes: str


def normalize_text(text: str) -> str:
    """Normalize Unicode NFC and invisible spacing differences."""
    if not text:
        return ""
    text = unicodedata.normalize("NFC", text)
    text = text.replace("\u00a0", " ").replace("\u200b", "").replace("\ufeff", "")
    text = text.replace("“", '"').replace("”", '"').replace("‘", "'").replace("’", "'")
    text = text.replace("–", "-").replace("—", "-")
    text = re.sub(r"[ \t\r\f\v]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    return text.strip()


def normalize_for_match(text: str) -> str:
    """Canonical key used for paragraph alignment across documents."""
    t = normalize_text(text)
    t = re.sub(r"\s+", " ", t).strip()
    return t


def tokenize(text: str) -> list[str]:
    """Split text into Gujarati-safe word, number, and punctuation tokens."""
    return TOKEN_RE.findall(normalize_text(text))


def is_number_or_code_token(tok: str) -> bool:
    """Return True if token represents a number, currency amount, date, or plot/survey code."""
    cleaned = tok.strip()
    if not cleaned:
        return False
    if any("0" <= ch <= "9" or "\u0AE6" <= ch <= "\u0AEF" for ch in cleaned):
        return True
    if cleaned in {"₹", "Rs", "Rs.", "/-", "રૂ.", "રૂ"}:
        return True
    return False


def to_ascii_digits(text: str) -> str:
    return text.translate(GUJARATI_DIGITS)


def analyze_font_health(
    filename: str,
    file_type: str,
    total_pages: int,
    raw_text: str,
    fonts: set[str],
) -> FontReport:
    """Detect scanned PDFs or legacy non-Unicode Gujarati fonts."""
    guj_chars = sum(1 for ch in raw_text if "\u0A80" <= ch <= "\u0AFF")
    ascii_alpha = sum(1 for ch in raw_text if ("a" <= ch <= "z") or ("A" <= ch <= "Z"))
    digit_chars = sum(1 for ch in raw_text if ("0" <= ch <= "9") or ("\u0AE6" <= ch <= "\u0AEF"))
    total_chars = len(re.sub(r"\s+", "", raw_text))
    sorted_fonts = sorted(fonts)

    if file_type == "docx":
        return FontReport(
            filename=filename,
            file_type="docx",
            total_pages=total_pages,
            total_chars=total_chars,
            gujarati_chars=guj_chars,
            ascii_alpha_chars=ascii_alpha,
            digit_chars=digit_chars,
            fonts=sorted_fonts,
            status="unicode_ok",
            message="Word (.docx) Unicode text extracted cleanly.",
        )

    if total_chars < 40 and total_pages >= 1:
        return FontReport(
            filename=filename,
            file_type="pdf",
            total_pages=total_pages,
            total_chars=total_chars,
            gujarati_chars=guj_chars,
            ascii_alpha_chars=ascii_alpha,
            digit_chars=digit_chars,
            fonts=sorted_fonts,
            status="scanned_empty",
            message=(
                "Almost no selectable text was found in this PDF. It appears to be a scanned/image PDF "
                "rather than a digital text PDF."
            ),
        )

    lower_fonts = " ".join(f.lower() for f in sorted_fonts)
    has_legacy_marker = any(m in lower_fonts for m in LEGACY_GUJARATI_FONT_MARKERS)
    has_unicode_guj_marker = any(m in lower_fonts for m in UNICODE_GUJARATI_FONT_MARKERS)

    # Suspicious symbol-in-word pattern typical of LMG-Arun / Terafont / Gopika ASCII encoding
    weird_symbol_hits = len(re.findall(r"[A-Za-z][\[\]{}^~`|\\<>][A-Za-z]", raw_text))

    if (has_legacy_marker and guj_chars < 30) or (
        not has_unicode_guj_marker and guj_chars == 0 and weird_symbol_hits >= 10
    ):
        return FontReport(
            filename=filename,
            file_type="pdf",
            total_pages=total_pages,
            total_chars=total_chars,
            gujarati_chars=guj_chars,
            ascii_alpha_chars=ascii_alpha,
            digit_chars=digit_chars,
            fonts=sorted_fonts,
            status="legacy_font_suspected",
            message=(
                "Legacy non-Unicode Gujarati font detected (e.g., LMG / Terafont / Gopika / Shree-Guj). "
                "Text extraction may appear as garbled ASCII characters unless converted to Unicode."
            ),
        )

    return FontReport(
        filename=filename,
        file_type="pdf",
        total_pages=total_pages,
        total_chars=total_chars,
        gujarati_chars=guj_chars,
        ascii_alpha_chars=ascii_alpha,
        digit_chars=digit_chars,
        fonts=sorted_fonts,
        status="unicode_ok",
        message=(
            f"Digital Unicode PDF extracted cleanly ({guj_chars:,} Gujarati chars, "
            f"{ascii_alpha:,} English chars across {total_pages} pages)."
        ),
    )


def _normalize_header_footer_sig(text: str) -> str:
    sig = normalize_for_match(text)
    sig = re.sub(r"[0-9\u0AE6-\u0AEF]+", "#", sig)
    return sig


def _should_merge_continuation(prev_text: str, next_text: str) -> bool:
    """Detect when a single paragraph wrapped across lines or a page break."""
    p = prev_text.rstrip()
    n = next_text.lstrip()
    if len(p) < 25 or not n:
        return False
    if p[-1] in ".।॥:;?!)\"'”":
        return False
    if p.endswith("/-"):
        return False
    if CLAUSE_START_RE.match(n):
        return False
    return True


def extract_pdf_blocks(
    file_bytes: bytes,
    filename: str = "document.pdf",
    strip_headers_footers: bool = True,
) -> tuple[list[DocBlock], FontReport]:
    """Extract ordered paragraph blocks and font diagnostics from a PDF."""
    doc = fitz.open(stream=file_bytes, filetype="pdf")
    total_pages = len(doc)
    fonts: set[str] = set()
    raw_pages: list[list[dict]] = []
    all_raw_text_parts: list[str] = []

    for page_idx in range(total_pages):
        page = doc[page_idx]
        p_height = float(page.rect.height or 842.0)
        page_dict = page.get_text("dict")
        page_items: list[dict] = []

        for blk in page_dict.get("blocks", []):
            if blk.get("type") != 0:
                continue
            lines_out: list[str] = []
            for line in blk.get("lines", []):
                spans_sorted = sorted(line.get("spans", []), key=lambda s: s.get("bbox", [0])[0])
                span_texts: list[str] = []
                for sp in spans_sorted:
                    f_name = sp.get("font", "")
                    if f_name:
                        fonts.add(f_name)
                    txt = sp.get("text", "")
                    if txt:
                        span_texts.append(txt)
                line_str = "".join(span_texts).strip()
                if line_str:
                    lines_out.append(line_str)

            if not lines_out:
                continue

            # Join wrapped lines inside a PDF text block cleanly
            joined = ""
            for ln in lines_out:
                if not joined:
                    joined = ln
                elif joined.endswith("-") and len(joined) >= 2 and joined[-2].isascii() and ln[0].isascii():
                    joined = joined[:-1] + ln
                else:
                    joined = f"{joined} {ln}"

            joined = normalize_text(joined)
            if not joined:
                continue

            bbox = blk.get("bbox", (0, 0, 0, 0))
            all_raw_text_parts.append(joined)
            page_items.append(
                {
                    "page": page_idx + 1,
                    "text": joined,
                    "y0": float(bbox[1]),
                    "y1": float(bbox[3]),
                    "x0": float(bbox[0]),
                    "p_height": p_height,
                }
            )

        # Reading order sort: top-to-bottom with 4pt tolerance, then left-to-right
        page_items.sort(key=lambda item: (round(item["y0"] / 4.0) * 4.0, item["x0"]))
        raw_pages.append(page_items)

    doc.close()

    # Identify repeating edge headers/footers across pages
    edge_sig_counts: Counter[str] = Counter()
    if strip_headers_footers and total_pages >= 3:
        for page_items in raw_pages:
            seen_on_page: set[str] = set()
            for item in page_items:
                is_edge = (
                    item["y0"] < item["p_height"] * 0.10
                    or item["y1"] > item["p_height"] * 0.90
                )
                if is_edge:
                    sig = _normalize_header_footer_sig(item["text"])
                    if sig and len(sig) <= 120:
                        seen_on_page.add(sig)
            for sig in seen_on_page:
                edge_sig_counts[sig] += 1

    repeat_threshold = max(3, int(total_pages * 0.35)) if total_pages >= 3 else 9999

    filtered_blocks: list[dict] = []
    for page_items in raw_pages:
        for item in page_items:
            txt = item["text"]
            is_edge = (
                item["y0"] < item["p_height"] * 0.10
                or item["y1"] > item["p_height"] * 0.90
            )
            if strip_headers_footers:
                if PAGE_NUM_RE.match(txt) and is_edge:
                    continue
                if total_pages >= 3 and PAGE_NUM_RE.match(txt):
                    continue
                if is_edge and edge_sig_counts[_normalize_header_footer_sig(txt)] >= repeat_threshold:
                    continue
            filtered_blocks.append(item)

    # Merge paragraphs split by soft vertical gaps on the same page OR across a page break
    merged: list[DocBlock] = []
    prev_item: Optional[dict] = None
    for item in filtered_blocks:
        if merged and prev_item is not None:
            same_page = item["page"] == prev_item["page"]
            same_column = abs(item["x0"] - prev_item["x0"]) <= 28.0
            vertical_gap = item["y0"] - prev_item["y1"]
            should_merge = False

            if same_page:
                if (
                    same_column
                    and -8.0 <= vertical_gap <= 18.0
                    and _should_merge_continuation(merged[-1].text, item["text"])
                ):
                    should_merge = True
            else:
                if _should_merge_continuation(merged[-1].text, item["text"]):
                    should_merge = True

            if should_merge:
                prev = merged[-1]
                new_text = f"{prev.text} {item['text']}"
                first_p = prev.page_label.split("–")[0]
                page_lbl = first_p if str(item["page"]) == first_p else f"{first_p}–{item['page']}"
                merged[-1] = DocBlock(
                    index=prev.index,
                    page_label=page_lbl,
                    text=new_text,
                    norm_key=normalize_for_match(new_text),
                )
                prev_item = item
                continue

        merged.append(
            DocBlock(
                index=len(merged),
                page_label=str(item["page"]),
                text=item["text"],
                norm_key=normalize_for_match(item["text"]),
            )
        )
        prev_item = item

    raw_text = "\n".join(all_raw_text_parts)
    font_report = analyze_font_health(filename, "pdf", total_pages, raw_text, fonts)
    return merged, font_report


def _iter_docx_block_items(parent: docx.document.Document) -> Iterable[tuple[str, object]]:
    """Yield ('p', Paragraph) or ('tbl', Table) in exact document order."""
    body = parent.element.body
    for child in body.iterchildren():
        tag = child.tag.rsplit("}", 1)[-1]
        if tag == "p":
            yield ("p", docx.text.paragraph.Paragraph(child, parent))
        elif tag == "tbl":
            yield ("tbl", docx.table.Table(child, parent))


def extract_docx_blocks(file_bytes: bytes, filename: str = "master.docx") -> tuple[list[DocBlock], FontReport]:
    """Extract ordered paragraphs and table rows from a DOCX file."""
    doc = docx.Document(io.BytesIO(file_bytes))
    blocks: list[DocBlock] = []
    all_parts: list[str] = []

    for kind, obj in _iter_docx_block_items(doc):
        if kind == "p":
            txt = normalize_text(obj.text)
            if txt:
                all_parts.append(txt)
                blocks.append(
                    DocBlock(
                        index=len(blocks),
                        page_label="DOCX",
                        text=txt,
                        norm_key=normalize_for_match(txt),
                    )
                )
        elif kind == "tbl":
            for row in obj.rows:
                cells = [normalize_text(c.text).replace("\n", " ") for c in row.cells]
                cells = [c for c in cells if c]
                if cells:
                    row_txt = " | ".join(cells)
                    all_parts.append(row_txt)
                    blocks.append(
                        DocBlock(
                            index=len(blocks),
                            page_label="DOCX",
                            text=row_txt,
                            norm_key=normalize_for_match(row_txt),
                        )
                    )

    raw_text = "\n".join(all_parts)
    font_report = analyze_font_health(filename, "docx", max(1, len(blocks) // 18 + 1), raw_text, set())
    return blocks, font_report


def extract_document(
    file_bytes: bytes,
    filename: str,
    strip_headers_footers: bool = True,
) -> tuple[list[DocBlock], FontReport]:
    """Dispatch extraction based on file extension."""
    ext = os.path.splitext(filename.lower())[1]
    if ext == ".docx":
        return extract_docx_blocks(file_bytes, filename)
    if ext == ".pdf":
        return extract_pdf_blocks(file_bytes, filename, strip_headers_footers=strip_headers_footers)
    raise ValueError(f"Unsupported file format '{ext}'. Please upload .pdf or .docx files.")


def _join_tokens(tokens: list[str]) -> str:
    """Join tokens with natural spacing around punctuation."""
    no_space_before = {",", ".", ";", ":", "?", "!", ")", "]", "}", "।", "॥", "/-"}
    no_space_after = {"(", "[", "{"}
    out: list[str] = []
    for tok in tokens:
        if not out:
            out.append(tok)
        elif tok in no_space_before or out[-1] in no_space_after:
            out.append(tok)
        else:
            out.append(" " + tok)
    return "".join(out)


def _render_word_diff(
    m_tokens: list[str],
    d_tokens: list[str],
    ignore_digit_script: bool = False,
) -> tuple[str, str, list[str], list[str], list[dict]]:
    """Build highlighted HTML diff and extract changed tokens + changed numbers."""
    if ignore_digit_script:
        m_cmp = [to_ascii_digits(t) for t in m_tokens]
        d_cmp = [to_ascii_digits(t) for t in d_tokens]
    else:
        m_cmp = m_tokens
        d_cmp = d_tokens

    matcher = difflib.SequenceMatcher(None, m_cmp, d_cmp, autojunk=False)
    m_parts: list[str] = []
    d_parts: list[str] = []
    changed_m_tokens: list[str] = []
    changed_d_tokens: list[str] = []
    changed_numbers: list[dict] = []

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        m_slice = m_tokens[i1:i2]
        d_slice = d_tokens[j1:j2]
        m_txt = html.escape(_join_tokens(m_slice))
        d_txt = html.escape(_join_tokens(d_slice))

        if tag == "equal":
            m_parts.append(m_txt)
            d_parts.append(d_txt)
        elif tag == "delete":
            m_parts.append(f'<del class="diff-del">{m_txt}</del>')
            changed_m_tokens.extend(m_slice)
            nums = [t for t in m_slice if is_number_or_code_token(t)]
            if nums:
                changed_numbers.append({"master": " ".join(nums), "draft": "— (Removed)"})
        elif tag == "insert":
            d_parts.append(f'<ins class="diff-ins">{d_txt}</ins>')
            changed_d_tokens.extend(d_slice)
            nums = [t for t in d_slice if is_number_or_code_token(t)]
            if nums:
                changed_numbers.append({"master": "— (Added)", "draft": " ".join(nums)})
        elif tag == "replace":
            m_parts.append(f'<del class="diff-del">{m_txt}</del>')
            d_parts.append(f'<ins class="diff-ins">{d_txt}</ins>')
            changed_m_tokens.extend(m_slice)
            changed_d_tokens.extend(d_slice)
            m_nums = [t for t in m_slice if is_number_or_code_token(t)]
            d_nums = [t for t in d_slice if is_number_or_code_token(t)]
            if m_nums or d_nums:
                changed_numbers.append(
                    {
                        "master": " ".join(m_nums) if m_nums else "—",
                        "draft": " ".join(d_nums) if d_nums else "—",
                    }
                )

    return " ".join(m_parts), " ".join(d_parts), changed_m_tokens, changed_d_tokens, changed_numbers


def _classify_modified_block(
    m_tokens: list[str],
    d_tokens: list[str],
    changed_m_tokens: list[str],
    changed_d_tokens: list[str],
    similarity: float,
) -> tuple[str, str]:
    """Classify a modified paragraph as expected data fill vs high-risk clause alteration."""
    all_changed = [t for t in (changed_m_tokens + changed_d_tokens) if re.search(r"[\w\u0A80-\u0AFF]", t)]
    if not all_changed:
        return "data_change", "Punctuation or spacing edit only."

    lowered_changed = {t.lower().strip(".,:;()[]") for t in all_changed}
    if lowered_changed & CRITICAL_LEGAL_TOKENS:
        return (
            "clause_alert",
            "Critical legal term, negation, or area/time unit changed.",
        )

    non_numeric_changed = [t for t in all_changed if not is_number_or_code_token(t)]
    total_words = max(len(m_tokens), len(d_tokens), 1)
    changed_ratio = len(all_changed) / total_words

    # Purely numeric / code / date changes inside an otherwise identical clause
    if not non_numeric_changed and similarity >= 0.60:
        return "data_change", "Numbers, dates, or survey/amount values updated."

    # Small customer name / address slot change inside a long standard clause
    if similarity >= 0.82 and len(non_numeric_changed) <= 6 and changed_ratio <= 0.20:
        return "data_change", "Short customer/property field update inside clause."

    return (
        "clause_alert",
        "Standard clause wording altered or multiple words added/removed.",
    )


def _subalign_replace_blocks(
    m_slice: list[DocBlock],
    d_slice: list[DocBlock],
) -> list[tuple[Optional[DocBlock], Optional[DocBlock], float]]:
    """Align blocks within a replace chunk so inserted paragraphs do not misalign neighbors."""
    if len(m_slice) == 1 and len(d_slice) == 1:
        sim = difflib.SequenceMatcher(
            None, m_slice[0].norm_key, d_slice[0].norm_key, autojunk=False
        ).ratio()
        if sim >= 0.30:
            return [(m_slice[0], d_slice[0], sim)]
        return [(m_slice[0], None, 0.0), (None, d_slice[0], 0.0)]

    # Dynamic programming / greedy best matching preserving document order
    m_len, d_len = len(m_slice), len(d_slice)
    scores = [
        [
            difflib.SequenceMatcher(None, m_slice[i].norm_key, d_slice[j].norm_key, autojunk=False).ratio()
            for j in range(d_len)
        ]
        for i in range(m_len)
    ]

    # DP table maximizing total matched similarity (threshold 0.42)
    dp = [[0.0] * (d_len + 1) for _ in range(m_len + 1)]
    choice = [[None] * (d_len + 1) for _ in range(m_len + 1)]

    for i in range(m_len - 1, -1, -1):
        for j in range(d_len - 1, -1, -1):
            best_val = dp[i + 1][j]
            best_act = ("del", i, None)
            if dp[i][j + 1] > best_val:
                best_val = dp[i][j + 1]
                best_act = ("ins", None, j)
            sim = scores[i][j]
            if sim >= 0.42 and sim + dp[i + 1][j + 1] > best_val:
                best_val = sim + dp[i + 1][j + 1]
                best_act = ("pair", i, j)
            dp[i][j] = best_val
            choice[i][j] = best_act

    pairs: list[tuple[Optional[DocBlock], Optional[DocBlock], float]] = []
    i, j = 0, 0
    while i < m_len and j < d_len:
        act = choice[i][j]
        if act is None or act[0] == "del":
            pairs.append((m_slice[i], None, 0.0))
            i += 1
        elif act[0] == "ins":
            pairs.append((None, d_slice[j], 0.0))
            j += 1
        else:
            pairs.append((m_slice[i], d_slice[j], scores[i][j]))
            i += 1
            j += 1
    while i < m_len:
        pairs.append((m_slice[i], None, 0.0))
        i += 1
    while j < d_len:
        pairs.append((None, d_slice[j], 0.0))
        j += 1

    return pairs


def _append_unmatched_block(
    rows: list[DiffRow],
    number_watchlist: list[dict],
    counts: dict,
    block: DocBlock,
    kind: str,  # "deleted" or "added"
) -> None:
    """Append a deleted or added paragraph row and record any numbers inside it."""
    row_id = len(rows) + 1
    toks = tokenize(block.text)
    nums = [t for t in toks if is_number_or_code_token(t)]
    esc_text = html.escape(block.text)

    if kind == "deleted":
        num_items = [{"master": " ".join(nums), "draft": "— (Deleted)"}] if nums else []
        row = DiffRow(
            row_id=row_id,
            status="deleted",
            category="deleted_clause",
            master_page=block.page_label,
            draft_page="—",
            master_text=block.text,
            draft_text="",
            master_html=f'<del class="diff-del">{esc_text}</del>',
            draft_html='<span class="empty-marker">— Removed in Advocate Draft —</span>',
            similarity=0.0,
            changed_numbers=num_items,
            notes="Paragraph present in Master was removed in Advocate Draft.",
        )
        counts["deleted_clause"] += 1
    else:
        num_items = [{"master": "— (Added)", "draft": " ".join(nums)}] if nums else []
        row = DiffRow(
            row_id=row_id,
            status="added",
            category="added_clause",
            master_page="—",
            draft_page=block.page_label,
            master_text="",
            draft_text=block.text,
            master_html='<span class="empty-marker">— Not in Master —</span>',
            draft_html=f'<ins class="diff-ins">{esc_text}</ins>',
            similarity=0.0,
            changed_numbers=num_items,
            notes="New paragraph added in Advocate Draft.",
        )
        counts["added_clause"] += 1

    rows.append(row)
    for n in num_items:
        number_watchlist.append(
            {
                "row_id": row_id,
                "master_page": row.master_page,
                "draft_page": row.draft_page,
                "master": n["master"],
                "draft": n["draft"],
                "category": row.category,
                "snippet": block.text[:110] + ("…" if len(block.text) > 110 else ""),
            }
        )


def compare_documents(
    master_bytes: bytes,
    master_name: str,
    draft_bytes: bytes,
    draft_name: str,
    strip_headers_footers: bool = True,
    ignore_digit_script: bool = False,
) -> dict:
    """Compare Master Sale Deed vs Advocate Draft and return structured diff report."""
    m_blocks, m_font = extract_document(
        master_bytes, master_name, strip_headers_footers=strip_headers_footers
    )
    d_blocks, d_font = extract_document(
        draft_bytes, draft_name, strip_headers_footers=strip_headers_footers
    )

    m_keys = [to_ascii_digits(b.norm_key) if ignore_digit_script else b.norm_key for b in m_blocks]
    d_keys = [to_ascii_digits(b.norm_key) if ignore_digit_script else b.norm_key for b in d_blocks]

    matcher = difflib.SequenceMatcher(None, m_keys, d_keys, autojunk=False)
    rows: list[DiffRow] = []
    number_watchlist: list[dict] = []

    counts = {
        "total_clauses": 0,
        "identical": 0,
        "data_change": 0,
        "clause_alert": 0,
        "added_clause": 0,
        "deleted_clause": 0,
    }

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for offset in range(i2 - i1):
                mb = m_blocks[i1 + offset]
                db = d_blocks[j1 + offset]
                rows.append(
                    DiffRow(
                        row_id=len(rows) + 1,
                        status="equal",
                        category="identical",
                        master_page=mb.page_label,
                        draft_page=db.page_label,
                        master_text=mb.text,
                        draft_text=db.text,
                        master_html=html.escape(mb.text),
                        draft_html=html.escape(db.text),
                        similarity=1.0,
                        changed_numbers=[],
                        notes="Unchanged",
                    )
                )
                counts["identical"] += 1
        elif tag == "delete":
            for mb in m_blocks[i1:i2]:
                _append_unmatched_block(rows, number_watchlist, counts, mb, "deleted")
        elif tag == "insert":
            for db in d_blocks[j1:j2]:
                _append_unmatched_block(rows, number_watchlist, counts, db, "added")
        elif tag == "replace":
            aligned = _subalign_replace_blocks(m_blocks[i1:i2], d_blocks[j1:j2])
            for mb, db, _sim in aligned:
                if mb is not None and db is None:
                    _append_unmatched_block(rows, number_watchlist, counts, mb, "deleted")
                elif mb is None and db is not None:
                    _append_unmatched_block(rows, number_watchlist, counts, db, "added")
                elif mb is not None and db is not None:
                    row_id = len(rows) + 1
                    m_toks = tokenize(mb.text)
                    d_toks = tokenize(db.text)
                    m_html, d_html, ch_m, ch_d, ch_nums = _render_word_diff(
                        m_toks, d_toks, ignore_digit_script=ignore_digit_script
                    )
                    tok_sim = difflib.SequenceMatcher(
                        None,
                        [to_ascii_digits(t) if ignore_digit_script else t for t in m_toks],
                        [to_ascii_digits(t) if ignore_digit_script else t for t in d_toks],
                        autojunk=False,
                    ).ratio()

                    if not ch_m and not ch_d:
                        rows.append(
                            DiffRow(
                                row_id=row_id,
                                status="equal",
                                category="identical",
                                master_page=mb.page_label,
                                draft_page=db.page_label,
                                master_text=mb.text,
                                draft_text=db.text,
                                master_html=html.escape(mb.text),
                                draft_html=html.escape(db.text),
                                similarity=1.0,
                                changed_numbers=[],
                                notes="Unchanged",
                            )
                        )
                        counts["identical"] += 1
                        continue

                    category, note = _classify_modified_block(
                        m_toks, d_toks, ch_m, ch_d, tok_sim
                    )
                    rows.append(
                        DiffRow(
                            row_id=row_id,
                            status="modified",
                            category=category,
                            master_page=mb.page_label,
                            draft_page=db.page_label,
                            master_text=mb.text,
                            draft_text=db.text,
                            master_html=m_html,
                            draft_html=d_html,
                            similarity=round(tok_sim, 3),
                            changed_numbers=ch_nums,
                            notes=note,
                        )
                    )
                    counts[category] += 1
                    for n in ch_nums:
                        number_watchlist.append(
                            {
                                "row_id": row_id,
                                "master_page": mb.page_label,
                                "draft_page": db.page_label,
                                "master": n["master"],
                                "draft": n["draft"],
                                "category": category,
                                "snippet": db.text[:110] + ("…" if len(db.text) > 110 else ""),
                            }
                        )

    counts["total_clauses"] = len(rows)
    counts["total_changes"] = (
        counts["data_change"]
        + counts["clause_alert"]
        + counts["added_clause"]
        + counts["deleted_clause"]
    )
    counts["high_risk_count"] = (
        counts["clause_alert"] + counts["added_clause"] + counts["deleted_clause"]
    )

    return {
        "master_info": asdict(m_font),
        "draft_info": asdict(d_font),
        "summary": counts,
        "rows": [asdict(r) for r in rows],
        "number_watchlist": number_watchlist,
    }
