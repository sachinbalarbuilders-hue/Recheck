/**
 * Pure-browser extraction, alignment, and word-level diff engine for Document Recheck.
 * Works in Chrome, Edge, iOS Safari, and Node.js with zero backend calls.
 */

const GUJ_DIGIT_MAP = {
  "૦": "0", "૧": "1", "૨": "2", "૩": "3", "૪": "4",
  "૫": "5", "૬": "6", "૭": "7", "૮": "8", "૯": "9",
};

const LEGACY_FONT_MARKERS = [
  "lmg", "terafont", "gopika", "shree", "harikrishna", "kruti",
  "avantika", "bharati", "bharti", "chanakya", "saral", "sulekh",
  "nilkanth", "radha", "akshar",
];

const UNICODE_GUJ_FONT_MARKERS = [
  "shruti", "nirmala", "noto", "kohinoor", "lohit", "mangal",
  "gujaratisangam", "hindvadodara", "anekgujarati", "baloo", "mukta",
];

const CRITICAL_LEGAL_TOKENS = new Set([
  "sq.ft", "sqft", "sq.mt", "sqmt", "sq.mtr", "sqmtr", "sq.yd", "sqyd",
  "acre", "acres", "hectare", "hectares", "guntha", "gunthas", "vigha", "bigha",
  "percent", "interest", "penalty", "indemnity", "liability", "encumbrance",
  "mortgage", "lien", "possession", "cancellation", "forfeit", "forfeiture",
  "not", "no", "never", "without", "except", "unless", "only", "sole",
  "days", "months", "years", "per",
  "વાર", "ચો.વાર", "ચો.મી.", "ચો.મી", "ચો.ફુટ", "ચો.ફૂટ", "ચો.ફુ.",
  "ગુંઠા", "વીઘા", "વિઘા", "હેક્ટર", "એકર", "મીટર", "ફુટ", "ફૂટ",
  "માસ", "મહિના", "દિવસ", "દિન", "વર્ષ", "ટકા",
  "હજાર", "લાખ", "કરોડ", "અબજ",
  "નહિ", "નહીં", "નથી", "ના", "સિવાય", "વગર", "માત્ર", "ફક્ત",
  "જવાબદારી", "હક્ક", "હક", "બોજો", "ગીરો", "કબજો", "રદ", "વ્યાજ", "દંડ",
]);

const PAGE_NUM_RE = /^(?:[-–—•|\[\]()]*\s*)?(?:(?:page|pg\.?|p\.?|પાન|પૃષ્ઠ|પાના)\s*(?:no\.?|નં\.?|નંબર)?\s*[:.\-]?\s*)?[0-9\u0AE6-\u0AEF]{1,4}(?:\s*(?:of|\/|માંથી)\s*[0-9\u0AE6-\u0AEF]{1,4})?(?:\s*[-–—•|\[\]()]*)$/i;

const CLAUSE_START_RE = /^(?:\(?\s*(?:[0-9\u0AE6-\u0AEF]{1,3}|[a-zA-Z]|[અ-હ])\s*[.)\]:]|•|▪|►|SCHEDULE|ANNEXURE|પરિશિષ્ટ|ચતુઃસીમા|નોંધ)/i;

const TOKEN_RE = /[₹$]?\s*[0-9\u0AE6-\u0AEF]+(?:[.,:/\-][0-9\u0AE6-\u0AEF]+)*(?:\/-)?|[\u0A80-\u0AFF\u200C\u200D]+(?:[.\-/][\u0A80-\u0AFF\u200C\u0AE6-\u0AEF0-9]+)*|[A-Za-z0-9]+(?:['’.\-/][A-Za-z0-9]+)*|[^\s]/gu;

export function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function normalizeText(text) {
  if (!text) return "";
  return String(text)
    .normalize("NFC")
    .replace(/\u00a0/g, " ")
    .replace(/[\u200b\ufeff]/g, "")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

export function normalizeForMatch(text) {
  return normalizeText(text).replace(/\s+/g, " ").trim();
}

export function toAsciiDigits(text) {
  return String(text || "").replace(/[૦-૯]/g, (d) => GUJ_DIGIT_MAP[d] || d);
}

export function tokenize(text) {
  const norm = normalizeText(text);
  return norm.match(TOKEN_RE) || [];
}

export function isNumberOrCodeToken(tok) {
  const cleaned = String(tok || "").trim();
  if (!cleaned) return false;
  if (/[0-9\u0AE6-\u0AEF]/.test(cleaned)) return true;
  return cleaned === "₹" || cleaned === "Rs" || cleaned === "Rs." || cleaned === "/-" || cleaned === "રૂ." || cleaned === "રૂ";
}

function joinTokens(tokens) {
  const noSpaceBefore = new Set([",", ".", ";", ":", "?", "!", ")", "]", "}", "।", "॥", "/-"]);
  const noSpaceAfter = new Set(["(", "[", "{"]);
  const out = [];
  for (const tok of tokens) {
    if (out.length === 0) {
      out.push(tok);
    } else if (noSpaceBefore.has(tok) || noSpaceAfter.has(out[out.length - 1])) {
      out.push(tok);
    } else {
      out.push(" " + tok);
    }
  }
  return out.join("");
}

/**
 * Myers O(ND) diff returning opcodes: { tag: "equal"|"delete"|"insert"|"replace", i1, i2, j1, j2 }
 */
export function diffOpcodes(a, b) {
  const nLen = a.length;
  const mLen = b.length;

  let prefix = 0;
  while (prefix < nLen && prefix < mLen && a[prefix] === b[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < nLen - prefix &&
    suffix < mLen - prefix &&
    a[nLen - 1 - suffix] === b[mLen - 1 - suffix]
  ) {
    suffix++;
  }

  const midA = a.slice(prefix, nLen - suffix);
  const midB = b.slice(prefix, mLen - suffix);

  const ops = [];
  if (prefix > 0) {
    ops.push({ tag: "equal", i1: 0, i2: prefix, j1: 0, j2: prefix });
  }

  if (midA.length === 0 && midB.length > 0) {
    ops.push({ tag: "insert", i1: prefix, i2: prefix, j1: prefix, j2: prefix + midB.length });
  } else if (midB.length === 0 && midA.length > 0) {
    ops.push({ tag: "delete", i1: prefix, i2: prefix + midA.length, j1: prefix, j2: prefix });
  } else if (midA.length > 0 && midB.length > 0) {
    const midOps = myersMiddleOps(midA, midB, prefix);
    for (const op of midOps) {
      ops.push(op);
    }
  }

  if (suffix > 0) {
    ops.push({
      tag: "equal",
      i1: nLen - suffix,
      i2: nLen,
      j1: mLen - suffix,
      j2: mLen,
    });
  }

  // Merge adjacent delete+insert into replace and adjacent same-tag ops
  const normalized = [];
  for (const op of ops) {
    const prev = normalized[normalized.length - 1];
    if (prev && prev.tag === "delete" && op.tag === "insert") {
      prev.tag = "replace";
      prev.j1 = op.j1;
      prev.j2 = op.j2;
    } else if (prev && prev.tag === "equal" && op.tag === "equal") {
      prev.i2 = op.i2;
      prev.j2 = op.j2;
    } else {
      normalized.push({ ...op });
    }
  }
  return normalized;
}

function myersMiddleOps(a, b, offset) {
  const N = a.length;
  const M = b.length;
  const max = N + M;
  const v = new Int32Array(2 * max + 1);
  const trace = [];

  for (let d = 0; d <= max; d++) {
    trace.push(new Int32Array(v));
    for (let k = -d; k <= d; k += 2) {
      const idx = k + max;
      let x;
      if (k === -d || (k !== d && v[idx - 1] < v[idx + 1])) {
        x = v[idx + 1];
      } else {
        x = v[idx - 1] + 1;
      }
      let y = x - k;
      while (x < N && y < M && a[x] === b[y]) {
        x++;
        y++;
      }
      v[idx] = x;
      if (x >= N && y >= M) {
        return backtrackMyers(trace, N, M, max, offset);
      }
    }
  }
  return [{ tag: "replace", i1: offset, i2: offset + N, j1: offset, j2: offset + M }];
}

function backtrackMyers(trace, N, M, max, offset) {
  let x = N;
  let y = M;
  const steps = [];

  for (let d = trace.length - 1; d >= 0; d--) {
    const v = trace[d];
    const k = x - y;
    const idx = k + max;
    let prevK;
    if (k === -d || (k !== d && v[idx - 1] < v[idx + 1])) {
      prevK = k + 1;
    } else {
      prevK = k - 1;
    }
    const prevX = v[prevK + max];
    const prevY = prevX - prevK;

    while (x > prevX && y > prevY) {
      steps.push({ tag: "equal", i1: offset + x - 1, i2: offset + x, j1: offset + y - 1, j2: offset + y });
      x--;
      y--;
    }

    if (d > 0) {
      if (x === prevX) {
        steps.push({ tag: "insert", i1: offset + prevX, i2: offset + prevX, j1: offset + prevY, j2: offset + y });
      } else {
        steps.push({ tag: "delete", i1: offset + prevX, i2: offset + x, j1: offset + prevY, j2: offset + prevY });
      }
    }
    x = prevX;
    y = prevY;
  }

  steps.reverse();
  const coalesced = [];
  for (const st of steps) {
    const prev = coalesced[coalesced.length - 1];
    if (prev && prev.tag === st.tag && prev.i2 === st.i1 && prev.j2 === st.j1) {
      prev.i2 = st.i2;
      prev.j2 = st.j2;
    } else {
      coalesced.push({ ...st });
    }
  }
  return coalesced;
}

export function sequenceSimilarity(a, b) {
  const lenSum = a.length + b.length;
  if (lenSum === 0) return 1.0;
  const ops = diffOpcodes(a, b);
  let matches = 0;
  for (const op of ops) {
    if (op.tag === "equal") matches += op.i2 - op.i1;
  }
  return (2 * matches) / lenSum;
}

function shouldMergeContinuation(prevText, nextText) {
  const p = prevText.trimEnd();
  const n = nextText.trimStart();
  if (p.length < 25 || !n) return false;
  const lastChar = p[p.length - 1];
  if (".।॥:;?!)\"'”".includes(lastChar)) return false;
  if (p.endsWith("/-")) return false;
  if (CLAUSE_START_RE.test(n)) return false;
  return true;
}

function normalizeHeaderFooterSig(text) {
  return normalizeForMatch(text).replace(/[0-9\u0AE6-\u0AEF]+/g, "#");
}

export function extractPdfBaseFonts(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  // Decode up to first 2 MB + last 512 KB as Latin-1 to read PDF font dictionaries cleanly
  const decoder = new TextDecoder("latin1");
  const head = decoder.decode(bytes.subarray(0, Math.min(bytes.length, 2 * 1024 * 1024)));
  const tail =
    bytes.length > 2 * 1024 * 1024
      ? decoder.decode(bytes.subarray(Math.max(0, bytes.length - 512 * 1024)))
      : "";
  const combined = head + "\n" + tail;
  const found = new Set();
  const re = /\/BaseFont\s*\/([^\s\/\[\]<>()]+)/g;
  let m;
  while ((m = re.exec(combined)) !== null) {
    // Strip subset prefix like "BAAAAA+Shruti" -> "Shruti"
    const rawName = m[1].replace(/^[A-Z]{6}\+/, "");
    if (rawName) found.add(rawName);
  }
  return found;
}

export function analyzeFontHealth(filename, fileType, totalPages, rawText, fontsSet) {
  let gujChars = 0;
  let asciiAlpha = 0;
  let digitChars = 0;
  let corruptChars = 0;
  let latinExtChars = 0;

  for (const ch of rawText) {
    const code = ch.charCodeAt(0);
    if (code >= 0x0a80 && code <= 0x0aff) gujChars++;
    else if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) asciiAlpha++;
    else if (code >= 48 && code <= 57) digitChars++;
    else if (
      code === 0xfffd ||
      (code >= 0xe000 && code <= 0xf8ff) ||
      (code >= 0x0000 && code <= 0x0008) ||
      (code >= 0x000e && code <= 0x001f)
    ) {
      corruptChars++;
    } else if (code >= 0x00c0 && code <= 0x024f) {
      latinExtChars++;
    }
  }
  const totalChars = rawText.replace(/\s+/g, "").length;
  const fonts = Array.from(fontsSet).sort();

  if (fileType === "docx") {
    return {
      filename,
      file_type: "docx",
      total_pages: totalPages,
      total_chars: totalChars,
      gujarati_chars: gujChars,
      ascii_alpha_chars: asciiAlpha,
      digit_chars: digitChars,
      fonts,
      status: "unicode_ok",
      message: `Word (.docx) Unicode text extracted cleanly (${gujChars.toLocaleString()} Gujarati chars, ${asciiAlpha.toLocaleString()} English chars).`,
    };
  }

  const lowerFonts = fonts.join(" ").toLowerCase();
  const hasLegacyMarker = LEGACY_FONT_MARKERS.some((m) => lowerFonts.includes(m));
  const hasUnicodeGujMarker = UNICODE_GUJ_FONT_MARKERS.some((m) => lowerFonts.includes(m));
  const fontHint = fonts.length ? ` Detected fonts: ${fonts.slice(0, 6).join(", ")}.` : "";

  if (corruptChars >= 5 || (totalChars > 0 && corruptChars / totalChars > 0.015)) {
    return {
      filename,
      file_type: "pdf",
      total_pages: totalPages,
      total_chars: totalChars,
      gujarati_chars: gujChars,
      ascii_alpha_chars: asciiAlpha,
      digit_chars: digitChars,
      fonts,
      status: "legacy_font_suspected",
      message:
        "Broken PDF text encoding detected (unmapped glyphs / Print-to-PDF output). Export directly from Word using 'Save As -> PDF' with Unicode Gujarati (Shruti / Nirmala UI) instead of Print-to-PDF." +
        fontHint,
    };
  }

  if (totalChars < 40 && totalPages >= 1) {
    return {
      filename,
      file_type: "pdf",
      total_pages: totalPages,
      total_chars: totalChars,
      gujarati_chars: gujChars,
      ascii_alpha_chars: asciiAlpha,
      digit_chars: digitChars,
      fonts,
      status: "scanned_empty",
      message:
        "Almost no selectable text was found in this PDF. It appears to be a scanned/image PDF rather than a digital text PDF.",
    };
  }

  // Analyze ASCII/Latin-Extended tokens when zero Gujarati Unicode characters were extracted
  let gibberishScore = 0;
  let checkedWords = 0;
  if (gujChars < 20) {
    const words = rawText.split(/\s+/).filter(Boolean).slice(0, 600);
    for (const w of words) {
      if (w.length < 2) continue;
      checkedWords++;
      const hasDigitMix = /[A-Za-z][0-9]|[0-9][A-Za-z]/.test(w) && !/^\d+(?:st|nd|rd|th|rs|km|m|ft)$/i.test(w);
      const hasSymbolMix = /[A-Za-z0-9][\[\]{}^~`|\\<>@#$%_+=*][A-Za-z0-9]|[\[\]{}^~`|\\<>]/.test(w);
      const alphaOnly = w.replace(/[^A-Za-z]/g, "");
      const weirdCaps = alphaOnly.length >= 3 && /[a-z][A-Z]/.test(alphaOnly);
      const noVowel = alphaOnly.length >= 4 && !/[aeiouyAEIOUY]/.test(alphaOnly);
      if (hasDigitMix || hasSymbolMix || weirdCaps || noVowel) {
        gibberishScore++;
      }
    }
  }
  const gibberishRatio = checkedWords > 0 ? gibberishScore / checkedWords : 0;

  if (
    (hasLegacyMarker && gujChars < 30) ||
    (gujChars < 20 && latinExtChars >= 8) ||
    (!hasUnicodeGujMarker && gujChars === 0 && (gibberishScore >= 8 || gibberishRatio >= 0.12))
  ) {
    return {
      filename,
      file_type: "pdf",
      total_pages: totalPages,
      total_chars: totalChars,
      gujarati_chars: gujChars,
      ascii_alpha_chars: asciiAlpha,
      digit_chars: digitChars,
      fonts,
      status: "legacy_font_suspected",
      message:
        "Legacy non-Unicode Gujarati font or broken encoding detected (e.g., LMG / Terafont / Gopika / Shree-Guj / Print-to-PDF). Raw text looks garbled, so comparison results are unreliable unless the PDF is saved with Unicode Gujarati." +
        fontHint,
    };
  }

  return {
    filename,
    file_type: "pdf",
    total_pages: totalPages,
    total_chars: totalChars,
    gujarati_chars: gujChars,
    ascii_alpha_chars: asciiAlpha,
    digit_chars: digitChars,
    fonts,
    status: "unicode_ok",
    message: `Digital Unicode PDF extracted cleanly (${gujChars.toLocaleString()} Gujarati chars, ${asciiAlpha.toLocaleString()} English chars across ${totalPages} pages).`,
  };
}

/**
 * Extract structured paragraph blocks from a PDF using PDF.js.
 */
export async function extractPdfBlocks(arrayBuffer, filename, pdfjsLib, stripHeadersFooters = true) {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useSystemFonts: true,
    disableFontFace: true,
  });
  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;
  const fonts = extractPdfBaseFonts(arrayBuffer);
  const rawPages = [];
  const allRawParts = [];

  for (let pageNo = 1; pageNo <= totalPages; pageNo++) {
    const page = await pdfDoc.getPage(pageNo);
    const viewport = page.getViewport({ scale: 1.0 });
    const pHeight = viewport.height || 842;
    const tc = await page.getTextContent();

    if (tc.styles) {
      for (const st of Object.values(tc.styles)) {
        if (st && st.fontFamily) fonts.add(st.fontFamily);
      }
    }

    // Collect text spans with normalized top-down Y coordinates
    const spans = [];
    for (const item of tc.items || []) {
      if (!item || typeof item.str !== "string") continue;
      const text = item.str;
      if (!text.trim() && !item.hasEOL) continue;
      const tr = item.transform || [1, 0, 0, 11, 0, 0];
      const fontSize = Math.abs(tr[3]) || item.height || 11;
      const x = tr[4] || 0;
      const topY = pHeight - (tr[5] || 0) - fontSize;
      spans.push({
        str: text,
        x,
        width: item.width || 0,
        topY,
        bottomY: topY + fontSize,
        fontSize,
        hasEOL: Boolean(item.hasEOL),
      });
    }

    // Sort spans top-to-bottom (3pt band), left-to-right
    spans.sort((a, b) => {
      if (Math.abs(a.topY - b.topY) <= 3.5) return a.x - b.x;
      return a.topY - b.topY;
    });

    // Group spans into visual lines
    const lines = [];
    for (const sp of spans) {
      if (!sp.str.trim()) continue;
      const curLine = lines[lines.length - 1];
      if (curLine && Math.abs(sp.topY - curLine.topY) <= Math.max(3.5, curLine.fontSize * 0.45)) {
        const gap = sp.x - curLine.endX;
        const needSpace =
          gap > Math.max(2.2, curLine.fontSize * 0.2) &&
          !curLine.text.endsWith(" ") &&
          !sp.str.startsWith(" ");
        curLine.text += (needSpace ? " " : "") + sp.str;
        curLine.endX = Math.max(curLine.endX, sp.x + sp.width);
        curLine.bottomY = Math.max(curLine.bottomY, sp.bottomY);
      } else {
        lines.push({
          text: sp.str,
          x0: sp.x,
          endX: sp.x + sp.width,
          topY: sp.topY,
          bottomY: sp.bottomY,
          fontSize: sp.fontSize,
        });
      }
    }

    // Group visual lines into paragraph blocks
    const pageItems = [];
    for (const ln of lines) {
      const cleanLine = normalizeText(ln.text);
      if (!cleanLine) continue;
      allRawParts.push(cleanLine);

      const prevBlk = pageItems[pageItems.length - 1];
      if (prevBlk) {
        const vGap = ln.topY - prevBlk.y1;
        const sameCol = Math.abs(ln.x0 - prevBlk.x0) <= 28;
        if (
          sameCol &&
          vGap >= -8 &&
          vGap <= Math.max(12, ln.fontSize * 1.1) &&
          shouldMergeContinuation(prevBlk.text, cleanLine)
        ) {
          prevBlk.text = normalizeText(`${prevBlk.text} ${cleanLine}`);
          prevBlk.y1 = Math.max(prevBlk.y1, ln.bottomY);
          continue;
        }
      }

      pageItems.push({
        page: pageNo,
        text: cleanLine,
        x0: ln.x0,
        y0: ln.topY,
        y1: ln.bottomY,
        pHeight,
      });
    }

    rawPages.push(pageItems);
  }

  // Repeating header/footer stripping
  const edgeSigCounts = new Map();
  if (stripHeadersFooters && totalPages >= 3) {
    for (const pageItems of rawPages) {
      const seen = new Set();
      for (const item of pageItems) {
        const isEdge = item.y0 < item.pHeight * 0.10 || item.y1 > item.pHeight * 0.90;
        if (isEdge) {
          const sig = normalizeHeaderFooterSig(item.text);
          if (sig && sig.length <= 120) seen.add(sig);
        }
      }
      for (const sig of seen) {
        edgeSigCounts.set(sig, (edgeSigCounts.get(sig) || 0) + 1);
      }
    }
  }

  const repeatThreshold = totalPages >= 3 ? Math.max(3, Math.floor(totalPages * 0.35)) : 9999;
  const filtered = [];
  for (const pageItems of rawPages) {
    for (const item of pageItems) {
      const isEdge = item.y0 < item.pHeight * 0.10 || item.y1 > item.pHeight * 0.90;
      if (stripHeadersFooters) {
        if (PAGE_NUM_RE.test(item.text) && (isEdge || totalPages >= 3)) continue;
        if (isEdge && (edgeSigCounts.get(normalizeHeaderFooterSig(item.text)) || 0) >= repeatThreshold) {
          continue;
        }
      }
      filtered.push(item);
    }
  }

  // Cross-page continuation merging
  const merged = [];
  let prevItem = null;
  for (const item of filtered) {
    if (merged.length > 0 && prevItem) {
      const samePage = item.page === prevItem.page;
      const sameCol = Math.abs(item.x0 - prevItem.x0) <= 28;
      const vGap = item.y0 - prevItem.y1;
      const merge = samePage
        ? sameCol && vGap >= -8 && vGap <= 18 && shouldMergeContinuation(merged[merged.length - 1].text, item.text)
        : shouldMergeContinuation(merged[merged.length - 1].text, item.text);

      if (merge) {
        const prev = merged[merged.length - 1];
        const newText = `${prev.text} ${item.text}`;
        const firstP = prev.page_label.split("–")[0];
        prev.page_label = String(item.page) === firstP ? firstP : `${firstP}–${item.page}`;
        prev.text = newText;
        prev.norm_key = normalizeForMatch(newText);
        prevItem = item;
        continue;
      }
    }

    merged.push({
      index: merged.length,
      page_label: String(item.page),
      text: item.text,
      norm_key: normalizeForMatch(item.text),
    });
    prevItem = item;
  }

  const fontReport = analyzeFontHealth(filename, "pdf", totalPages, allRawParts.join("\n"), fonts);
  return { blocks: merged, fontReport };
}

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractParagraphTextFromXmlFragment(xmlFrag) {
  const withBreaks = xmlFrag
    .replace(/<w:br\b[^>]*\/>/g, "\n")
    .replace(/<w:tab\b[^>]*\/>/g, " ");
  const pieces = [];
  const tRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
  let m;
  while ((m = tRe.exec(withBreaks)) !== null) {
    pieces.push(decodeXmlEntities(m[1]));
  }
  return normalizeText(pieces.join(""));
}

/**
 * Extract ordered paragraphs and table rows from a DOCX ArrayBuffer using JSZip,
 * preserving exact Word page numbers via rendered/explicit page breaks.
 */
export async function extractDocxBlocks(arrayBuffer, filename, JSZipLib) {
  const zip = await JSZipLib.loadAsync(arrayBuffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("Invalid .docx file: word/document.xml not found.");
  }
  const xmlText = await docFile.async("string");
  const blocks = [];
  const allParts = [];

  const bodyMatch = xmlText.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/);
  const bodyXml = bodyMatch ? bodyMatch[1] : xmlText;

  // Prefer Word's rendered page break markers when present (avoids double-counting alongside manual breaks)
  const useRenderedBreaks = /<w:lastRenderedPageBreak\b/.test(bodyXml);
  let currentPage = 1;
  let sawManualBreakInEmptyPara = false;

  const topRe = /<w:(p|tbl)\b[^>]*>[\s\S]*?<\/w:\1>/g;
  let topMatch;
  while ((topMatch = topRe.exec(bodyXml)) !== null) {
    const tag = topMatch[1];
    const frag = topMatch[0];
    if (tag === "p") {
      const hasRendered = /<w:lastRenderedPageBreak\b/.test(frag);
      const hasExplicit = /<w:br\b[^>]*w:type=["']page["']/.test(frag);
      const hasBreakBefore = /<w:pageBreakBefore\b(?![^>]*w:val=["'](?:false|0)["'])/.test(frag);
      const txt = extractParagraphTextFromXmlFragment(frag);

      if (useRenderedBreaks) {
        if (hasRendered || (hasBreakBefore && !sawManualBreakInEmptyPara)) {
          currentPage++;
        }
        sawManualBreakInEmptyPara = hasExplicit && !txt;
        if (txt) {
          allParts.push(txt);
          blocks.push({
            index: blocks.length,
            page_label: String(currentPage),
            text: txt,
            norm_key: normalizeForMatch(txt),
          });
        }
      } else {
        if (hasBreakBefore) currentPage++;
        if (txt) {
          allParts.push(txt);
          blocks.push({
            index: blocks.length,
            page_label: String(currentPage),
            text: txt,
            norm_key: normalizeForMatch(txt),
          });
        }
        if (hasExplicit) currentPage++;
      }
    } else if (tag === "tbl") {
      if (useRenderedBreaks && /<w:lastRenderedPageBreak\b/.test(frag)) {
        currentPage++;
      }
      const trRe = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
      let trM;
      while ((trM = trRe.exec(frag)) !== null) {
        const tcRe = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
        let tcM;
        const cells = [];
        while ((tcM = tcRe.exec(trM[1])) !== null) {
          const cellParas = [];
          const pRe = /<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
          let pM;
          while ((pM = pRe.exec(tcM[1])) !== null) {
            const pt = extractParagraphTextFromXmlFragment(pM[0]);
            if (pt) cellParas.push(pt);
          }
          const cellText = cellParas.join(" ").replace(/\n/g, " ").trim();
          if (cellText) cells.push(cellText);
        }
        if (cells.length > 0) {
          const rowTxt = cells.join(" | ");
          allParts.push(rowTxt);
          blocks.push({
            index: blocks.length,
            page_label: String(currentPage),
            text: rowTxt,
            norm_key: normalizeForMatch(rowTxt),
          });
        }
      }
    }
  }

  // Fallback estimate if the DOCX had zero page-break markers across many paragraphs
  let totalPages = currentPage;
  if (totalPages === 1 && blocks.length > 22) {
    let charBudget = 0;
    for (let i = 0; i < blocks.length; i++) {
      const est = Math.max(1, Math.floor(charBudget / 1800) + 1);
      blocks[i].page_label = `~${est}`;
      charBudget += blocks[i].text.length + 80;
      totalPages = Math.max(totalPages, est);
    }
  }

  const fontReport = analyzeFontHealth(filename, "docx", totalPages, allParts.join("\n"), new Set());
  return { blocks, fontReport };
}

export async function extractDocument(arrayBuffer, filename, libs, stripHeadersFooters = true) {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".docx")) {
    return extractDocxBlocks(arrayBuffer, filename, libs.JSZip);
  }
  if (lower.endsWith(".pdf")) {
    return extractPdfBlocks(arrayBuffer, filename, libs.pdfjsLib, stripHeadersFooters);
  }
  throw new Error("Unsupported file format. Please select .pdf or .docx files.");
}

function renderWordDiff(mTokens, dTokens, ignoreDigitScript) {
  const mCmp = ignoreDigitScript ? mTokens.map(toAsciiDigits) : mTokens;
  const dCmp = ignoreDigitScript ? dTokens.map(toAsciiDigits) : dTokens;
  const ops = diffOpcodes(mCmp, dCmp);

  const mParts = [];
  const dParts = [];
  const changedM = [];
  const changedD = [];
  const changedNumbers = [];

  for (const op of ops) {
    const mSlice = mTokens.slice(op.i1, op.i2);
    const dSlice = dTokens.slice(op.j1, op.j2);
    const mTxt = escapeHtml(joinTokens(mSlice));
    const dTxt = escapeHtml(joinTokens(dSlice));

    if (op.tag === "equal") {
      mParts.push(mTxt);
      dParts.push(dTxt);
    } else if (op.tag === "delete") {
      mParts.push(`<del class="diff-del">${mTxt}</del>`);
      changedM.push(...mSlice);
      const nums = mSlice.filter(isNumberOrCodeToken);
      if (nums.length) changedNumbers.push({ master: nums.join(" "), draft: "— (Removed)" });
    } else if (op.tag === "insert") {
      dParts.push(`<ins class="diff-ins">${dTxt}</ins>`);
      changedD.push(...dSlice);
      const nums = dSlice.filter(isNumberOrCodeToken);
      if (nums.length) changedNumbers.push({ master: "— (Added)", draft: nums.join(" ") });
    } else if (op.tag === "replace") {
      mParts.push(`<del class="diff-del">${mTxt}</del>`);
      dParts.push(`<ins class="diff-ins">${dTxt}</ins>`);
      changedM.push(...mSlice);
      changedD.push(...dSlice);
      const mNums = mSlice.filter(isNumberOrCodeToken);
      const dNums = dSlice.filter(isNumberOrCodeToken);
      if (mNums.length || dNums.length) {
        changedNumbers.push({
          master: mNums.length ? mNums.join(" ") : "—",
          draft: dNums.length ? dNums.join(" ") : "—",
        });
      }
    }
  }

  return {
    masterHtml: mParts.join(" "),
    draftHtml: dParts.join(" "),
    changedM,
    changedD,
    changedNumbers,
  };
}

function classifyModifiedBlock(mTokens, dTokens, changedM, changedD, similarity) {
  const allChanged = [...changedM, ...changedD].filter((t) => /[\w\u0A80-\u0AFF]/.test(t));
  if (allChanged.length === 0) {
    return { category: "data_change", note: "Punctuation or spacing edit only." };
  }

  for (const tok of allChanged) {
    const clean = tok.toLowerCase().replace(/^[.,:;()\[\]]+|[.,:;()\[\]]+$/g, "");
    if (CRITICAL_LEGAL_TOKENS.has(clean)) {
      return {
        category: "clause_alert",
        note: "Critical legal term, negation, or area/time unit changed.",
      };
    }
  }

  const nonNumeric = allChanged.filter((t) => !isNumberOrCodeToken(t));
  const totalWords = Math.max(mTokens.length, dTokens.length, 1);
  const changedRatio = allChanged.length / totalWords;

  if (nonNumeric.length === 0 && similarity >= 0.6) {
    return { category: "data_change", note: "Numbers, dates, or survey/amount values updated." };
  }

  if (similarity >= 0.82 && nonNumeric.length <= 6 && changedRatio <= 0.2) {
    return { category: "data_change", note: "Short customer/property field update inside clause." };
  }

  return {
    category: "clause_alert",
    note: "Standard clause wording altered or multiple words added/removed.",
  };
}

function subalignReplaceBlocks(mSlice, dSlice) {
  if (mSlice.length === 1 && dSlice.length === 1) {
    const sim = sequenceSimilarity(Array.from(mSlice[0].norm_key), Array.from(dSlice[0].norm_key));
    if (sim >= 0.30) return [[mSlice[0], dSlice[0], sim]];
    return [[mSlice[0], null, 0], [null, dSlice[0], 0]];
  }

  const mLen = mSlice.length;
  const dLen = dSlice.length;
  const scores = Array.from({ length: mLen }, (_, i) =>
    Array.from({ length: dLen }, (_, j) =>
      sequenceSimilarity(Array.from(mSlice[i].norm_key), Array.from(dSlice[j].norm_key))
    )
  );

  const dp = Array.from({ length: mLen + 1 }, () => new Float64Array(dLen + 1));
  const choice = Array.from({ length: mLen + 1 }, () => new Array(dLen + 1).fill(null));

  for (let i = mLen - 1; i >= 0; i--) {
    for (let j = dLen - 1; j >= 0; j--) {
      let bestVal = dp[i + 1][j];
      let bestAct = "del";
      if (dp[i][j + 1] > bestVal) {
        bestVal = dp[i][j + 1];
        bestAct = "ins";
      }
      const sim = scores[i][j];
      if (sim >= 0.42 && sim + dp[i + 1][j + 1] > bestVal) {
        bestVal = sim + dp[i + 1][j + 1];
        bestAct = "pair";
      }
      dp[i][j] = bestVal;
      choice[i][j] = bestAct;
    }
  }

  const pairs = [];
  let i = 0;
  let j = 0;
  while (i < mLen && j < dLen) {
    const act = choice[i][j];
    if (act === "del") {
      pairs.push([mSlice[i++], null, 0]);
    } else if (act === "ins") {
      pairs.push([null, dSlice[j++], 0]);
    } else {
      pairs.push([mSlice[i], dSlice[j], scores[i][j]]);
      i++;
      j++;
    }
  }
  while (i < mLen) pairs.push([mSlice[i++], null, 0]);
  while (j < dLen) pairs.push([null, dSlice[j++], 0]);
  return pairs;
}

function appendUnmatchedBlock(rows, watchlist, counts, block, kind) {
  const rowId = rows.length + 1;
  const nums = tokenize(block.text).filter(isNumberOrCodeToken);
  const esc = escapeHtml(block.text);

  if (kind === "deleted") {
    const numItems = nums.length ? [{ master: nums.join(" "), draft: "— (Deleted)" }] : [];
    const row = {
      row_id: rowId,
      status: "deleted",
      category: "deleted_clause",
      master_page: block.page_label,
      draft_page: "—",
      master_text: block.text,
      draft_text: "",
      master_html: `<del class="diff-del">${esc}</del>`,
      draft_html: '<span class="empty-marker">— Removed in Updated Document —</span>',
      similarity: 0,
      changed_numbers: numItems,
      notes: "Paragraph present in Original was removed in Updated document.",
    };
    rows.push(row);
    counts.deleted_clause++;
    for (const n of numItems) {
      watchlist.push({
        row_id: rowId,
        master_page: row.master_page,
        draft_page: row.draft_page,
        master: n.master,
        draft: n.draft,
        category: row.category,
        snippet: block.text.slice(0, 110) + (block.text.length > 110 ? "…" : ""),
      });
    }
  } else {
    const numItems = nums.length ? [{ master: "— (Added)", draft: nums.join(" ") }] : [];
    const row = {
      row_id: rowId,
      status: "added",
      category: "added_clause",
      master_page: "—",
      draft_page: block.page_label,
      master_text: "",
      draft_text: block.text,
      master_html: '<span class="empty-marker">— Not in Original —</span>',
      draft_html: `<ins class="diff-ins">${esc}</ins>`,
      similarity: 0,
      changed_numbers: numItems,
      notes: "New paragraph added in Updated document.",
    };
    rows.push(row);
    counts.added_clause++;
    for (const n of numItems) {
      watchlist.push({
        row_id: rowId,
        master_page: row.master_page,
        draft_page: row.draft_page,
        master: n.master,
        draft: n.draft,
        category: row.category,
        snippet: block.text.slice(0, 110) + (block.text.length > 110 ? "…" : ""),
      });
    }
  }
}

export async function compareDocuments(
  masterBuffer,
  masterName,
  draftBuffer,
  draftName,
  libs,
  options = {}
) {
  const started = performance.now();
  const stripHeaders = options.stripHeaders !== false;
  const ignoreDigitScript = Boolean(options.ignoreDigitScript);

  const [mRes, dRes] = await Promise.all([
    extractDocument(masterBuffer, masterName, libs, stripHeaders),
    extractDocument(draftBuffer, draftName, libs, stripHeaders),
  ]);

  const mBlocks = mRes.blocks;
  const dBlocks = dRes.blocks;

  const mKeys = mBlocks.map((b) => (ignoreDigitScript ? toAsciiDigits(b.norm_key) : b.norm_key));
  const dKeys = dBlocks.map((b) => (ignoreDigitScript ? toAsciiDigits(b.norm_key) : b.norm_key));

  const ops = diffOpcodes(mKeys, dKeys);
  const rows = [];
  const watchlist = [];
  const counts = {
    total_clauses: 0,
    identical: 0,
    data_change: 0,
    clause_alert: 0,
    added_clause: 0,
    deleted_clause: 0,
  };

  for (const op of ops) {
    if (op.tag === "equal") {
      for (let off = 0; off < op.i2 - op.i1; off++) {
        const mb = mBlocks[op.i1 + off];
        const db = dBlocks[op.j1 + off];
        rows.push({
          row_id: rows.length + 1,
          status: "equal",
          category: "identical",
          master_page: mb.page_label,
          draft_page: db.page_label,
          master_text: mb.text,
          draft_text: db.text,
          master_html: escapeHtml(mb.text),
          draft_html: escapeHtml(db.text),
          similarity: 1.0,
          changed_numbers: [],
          notes: "Unchanged",
        });
        counts.identical++;
      }
    } else if (op.tag === "delete") {
      for (let idx = op.i1; idx < op.i2; idx++) {
        appendUnmatchedBlock(rows, watchlist, counts, mBlocks[idx], "deleted");
      }
    } else if (op.tag === "insert") {
      for (let idx = op.j1; idx < op.j2; idx++) {
        appendUnmatchedBlock(rows, watchlist, counts, dBlocks[idx], "added");
      }
    } else if (op.tag === "replace") {
      const pairs = subalignReplaceBlocks(
        mBlocks.slice(op.i1, op.i2),
        dBlocks.slice(op.j1, op.j2)
      );
      for (const [mb, db] of pairs) {
        if (mb && !db) {
          appendUnmatchedBlock(rows, watchlist, counts, mb, "deleted");
        } else if (!mb && db) {
          appendUnmatchedBlock(rows, watchlist, counts, db, "added");
        } else if (mb && db) {
          const rowId = rows.length + 1;
          const mToks = tokenize(mb.text);
          const dToks = tokenize(db.text);
          const wd = renderWordDiff(mToks, dToks, ignoreDigitScript);
          const mCmp = ignoreDigitScript ? mToks.map(toAsciiDigits) : mToks;
          const dCmp = ignoreDigitScript ? dToks.map(toAsciiDigits) : dToks;
          const sim = sequenceSimilarity(mCmp, dCmp);

          if (wd.changedM.length === 0 && wd.changedD.length === 0) {
            rows.push({
              row_id: rowId,
              status: "equal",
              category: "identical",
              master_page: mb.page_label,
              draft_page: db.page_label,
              master_text: mb.text,
              draft_text: db.text,
              master_html: escapeHtml(mb.text),
              draft_html: escapeHtml(db.text),
              similarity: 1.0,
              changed_numbers: [],
              notes: "Unchanged",
            });
            counts.identical++;
            continue;
          }

          const cls = classifyModifiedBlock(mToks, dToks, wd.changedM, wd.changedD, sim);
          rows.push({
            row_id: rowId,
            status: "modified",
            category: cls.category,
            master_page: mb.page_label,
            draft_page: db.page_label,
            master_text: mb.text,
            draft_text: db.text,
            master_html: wd.masterHtml,
            draft_html: wd.draftHtml,
            similarity: Math.round(sim * 1000) / 1000,
            changed_numbers: wd.changedNumbers,
            notes: cls.note,
          });
          counts[cls.category]++;
          for (const n of wd.changedNumbers) {
            watchlist.push({
              row_id: rowId,
              master_page: mb.page_label,
              draft_page: db.page_label,
              master: n.master,
              draft: n.draft,
              category: cls.category,
              snippet: db.text.slice(0, 110) + (db.text.length > 110 ? "…" : ""),
            });
          }
        }
      }
    }
  }

  counts.total_clauses = rows.length;
  counts.total_changes =
    counts.data_change + counts.clause_alert + counts.added_clause + counts.deleted_clause;
  counts.high_risk_count = counts.clause_alert + counts.added_clause + counts.deleted_clause;

  return {
    master_info: mRes.fontReport,
    draft_info: dRes.fontReport,
    summary: counts,
    rows,
    number_watchlist: watchlist,
    elapsed_ms: Math.round((performance.now() - started) * 10) / 10,
    generated_at: new Date().toLocaleString(),
  };
}
