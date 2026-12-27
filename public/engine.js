/**
 * Pure-browser extraction, alignment, and word-level diff engine for Document Recheck.
 * Works in Chrome, Edge, iOS Safari, and Node.js with zero backend calls.
 */

const GUJ_DIGIT_MAP = {
  "૦": "0", "૧": "1", "૨": "2", "૩": "3", "૪": "4",
  "૫": "5", "૬": "6", "૭": "7", "૮": "8", "૯": "9",
};

const LEGACY_FONT_MARKERS = [
  "lmg", "terafont", "chandan", "varun", "gopika", "shree", "harikrishna", "kruti",
  "avantika", "bharati", "bharti", "chanakya", "saral", "sulekh",
  "nilkanth", "radha", "akshar",
];

// Verified character map extracted directly from TERAFONT-CHANDAN.ttf
const TERAFONT_CHANDAN_MAP = {
  // Digits
  "!": "૧",
  "\u00FE": "૨",
  "#": "૩",
  "$": "૪",
  "&": "૬",
  "*": "૭",
  "(": "૮",
  ")": "૯",
  "_": "૦",

  // Punctuation
  "2": "×",
  "4": ",",
  "@": "%",
  "P": ".",
  "c": "'",
  "f": ")",
  "m": "?",
  "o": ":",
  "q": "/",
  "s": "(",
  "v": "-",
  "\u00AC": '"',
  "\u00B2": "÷",
  "\u00B3": ".",
  "\u00B4": "+",
  "\u00B7": "*",
  "\u00B8": ";",
  "\u00F2": "[",
  "\u00F3": "]",
  "\u02DC": ",",
  "\u2014": "'",
  "\u2219": "*",

  // Independent vowels
  "V": "અ",
  ".": "ઈ",
  ">": "ઈ",
  "\u00AE": "ઈ",
  "p": "ઉ",
  "\u00B5": "ઊ",
  "\u00E9": "ઊ",
  "\u00EA": "ઊં",
  "\u00EB": "ઉં",
  "k": "ઋ",

  // Half consonants (collapse ્ + ા -> full consonant in post-pass)
  "%": "પ્",
  "1": "ક્ષ્",
  ":": "સ્",
  "<": "લ્",
  "Q": "ષ્",
  "`": "શ્",
  "b": "ખ્",
  "d": "મ્",
  "e": "ભ્",
  "g": "ન્",
  "j": "વ્",
  "r": "ચ્",
  "t": "ત્",
  "u": "ગ્",
  "w": "ધ્",
  "x": "શ્",
  "y": "થ્",
  "\u009D": "થ્",
  "\u00BE": "ન્",
  "\u00D1": "લ્",

  // Full consonants
  "+": "ત્ર",
  ",": "લ",
  "-": "ઢ",
  "/": "ળ",
  "0": "ડ",
  "3": "ઘ",
  "5": "પ",
  "6": "ણ",
  "7": "જ્ઞ",
  "8": "ટ",
  "9": "ઠ",
  ";": "સ",
  "?": "ળ",
  "A": "બ",
  "B": "ખ",
  "C": "હ",
  "D": "મ",
  "E": "ભ",
  "G": "ન",
  "H": "જ",
  "I": "ય",
  "J": "વ",
  "K": "છ",
  "N": "દ",
  "O": "ફ",
  "R": "ચ",
  "S": "ક",
  "T": "ત",
  "U": "ગ",
  "W": "ધ",
  "X": "શ",
  "Y": "થ",
  "Z": "ર",
  "^": "ણ",
  "a": "બ",
  "h": "ઝ",
  "i": "ટ",
  "n": "દ્ય",
  "z": "શ્ર",
  "\u00A1": "દ",
  "\u00A8": "ઝ",
  "\u00A9": "ક",
  "\u00AB": "જ",
  "\u00B9": "દ",
  "\u00BC": "ર",
  "\u00BF": "ત્ત",
  "\u00C6": "શ્ર",
  "\u00C7": "શ્ર",
  "\u00C9": "ક",
  "\u00CA": "ક",
  "\u00CB": "ફ",
  "\u00CC": "ક",
  "\u00D8": "ષ",
  "\u00D9": "ક્ષ",
  "\u00DB": "દ",
  "\u00DC": "ઝ",
  "\u00DF": "જ",
  "\u00EC": "હ",
  "\u00F1": "હ",
  "\u0161": "શ",
  "\u2013": "ય",

  // Pre-base short-i sentinels (moved after following consonant cluster)
  "l": "\uE100",
  "\u00C2": "\uE100",
  "\u00C3": "\uE101",

  // Vowel signs & modifiers
  "F": "ા",
  "\u00D7": "ા",
  "L": "ી",
  "\u00C4": "ીં",
  "]": "ુ",
  "\u00D5": "ુ",
  "}": "ૂ",
  "\u00D6": "ૂ",
  "'": "ૃ",
  "\u00B0": "ૃ",
  "[": "ે",
  "{": "ૈ",
  "M": "ો",
  "\u00C1": "ૌ",
  "\\": "ં",
  "\u009E": "ૈં",
  "\u00A5": "ઁ",
  "\u00B6": "ૅ",
  "=": "્ર",
  "|": "્ર",
  "\u2122": "્ર",
  "\u0178": "્",
  '"': "\uE102", // reph (moves before preceding cluster)
  "\u00C5": "\uE103", // reph + anusvara

  // Conjuncts & precomposed forms
  "\u00C0": "્ત",
  "~": "રૂ",
  "\u00AD": "રુ",
  "\u00AA": "ણુ",
  "\u00A4": "ક્લ",
  "\u00A3": "દ્વ",
  "\u00E2": "દ્ધ",
  "\u00E3": "દ્ર",
  "\u00E4": "દ્વ",
  "\u00E5": "દ્દ",
  "\u00CF": "દૃ",
  "\u00D0": "ધ્ય",
  "\u00D2": "જી",
  "\u00D3": "ક્ષ્ય",
  "\u00D4": "જા",
  "\u00DD": "પ્ર",
  "\u00DE": "ક્ક",
  "\u00E0": "સ્ત્ર",
  "\u00E6": "હ્ય",
  "\u00ED": "હ્લ",
  "\u00EE": "હ્ન",
  "\u00EF": "હ્મ",
  "\u00F0": "હ્વ",
  "\u00CE": "ટ્ટ",
  "\u00F4": "ટ્ઠ",
  "\u00F8": "ટ્ઠ",
  "\u00FC": "શ્ચ",
  "\u00FD": "હૃ",
  "\u203A": "ૐ",
};

/**
 * Convert legacy Terafont (Chandan / Varun) ASCII/Windows-1252 text to Unicode Gujarati.
 */
export function convertTerafontToUnicode(text, variant = "chandan") {
  if (!text) return "";
  let out = "";
  for (const ch of text) {
    if (variant === "varun") {
      if (ch === "\u00C0") {
        out += "ત્ય";
        continue;
      }
      if (ch === "\u00C9") {
        out += "ક્ત";
        continue;
      }
    }
    out += Object.prototype.hasOwnProperty.call(TERAFONT_CHANDAN_MAP, ch)
      ? TERAFONT_CHANDAN_MAP[ch]
      : ch;
  }

  // Collapse half-consonant + aa-matra into full consonant (e.g. Q + F -> ષ, e + F -> ભ)
  out = out.replace(/\u0ACD\u0ABE/g, "");

  // Independent vowel combinations built from અ (V)
  out = out
    .replace(/અા/g, "આ")
    .replace(/આે/g, "ઓ")
    .replace(/આૈ/g, "ઔ")
    .replace(/અે/g, "એ")
    .replace(/અૈ/g, "ઐ")
    .replace(/અો/g, "ઓ")
    .replace(/અૌ/g, "ઔ")
    .replace(/ઓૈ/g, "ઔ");

  // Combine stacked matra strokes
  out = out
    .replace(/ાે/g, "ો")
    .replace(/ાૈ/g, "ૌ")
    .replace(/ેે/g, "ૈ");

  // Move pre-base short-i after the following consonant cluster
  const clusterRe = "((?:[\\u0A95-\\u0AB9]\\u0ACD)*[\\u0A95-\\u0AB9])";
  out = out.replace(new RegExp(`\\uE100${clusterRe}`, "g"), "$1િ");
  out = out.replace(new RegExp(`\\uE101${clusterRe}`, "g"), "$1િં");
  out = out.replace(/\uE100/g, "િ").replace(/\uE101/g, "િં");

  // Move ra-kar (્ર) placed after vowel matras back onto the consonant (e.g. ગે્ર -> ગ્રે)
  out = out.replace(/([\u0A95-\u0AB9])([\u0ABE-\u0ACC]+)\u0ACD\u0AB0/g, "$1\u0ACD\u0AB0$2");

  // Fix anusvara typed before vowel matra (e.g. જેનંુ -> જેનું)
  out = out.replace(/([\u0A81-\u0A83])([\u0ABE-\u0ACC\u0AC5\u0AC9]+)/g, "$2$1");

  // Convert visual letter lookalikes પ (5) / ર (Z) to digits ૫ / ૨ when directly inside numeric sequences
  for (let pass = 0; pass < 6; pass++) {
    out = out
      .replace(/(?<=[\u0AE6-\u0AEF][.,]?)[પ]/g, "૫")
      .replace(/[પ](?=[.,]?[\u0AE6-\u0AEF])/g, "૫")
      .replace(/(?<=[\u0AE6-\u0AEF][.,]?)[ર]/g, "૨")
      .replace(/[ર](?=[.,]?[\u0AE6-\u0AEF])/g, "૨");
  }
  out = out
    .replace(/(^|\s)ર(?=[%\/])/g, "$1૨")
    .replace(/(^|\s)પ(?=[%\/])/g, "$1૫")
    .replace(/(?<=[\u0AE6-\u0AEF]\/)[પર]+/g, (m) => m.replace(/પ/g, "૫").replace(/ર/g, "૨"))
    .replace(/(^|[\s\/(])(?:રપ|રર|પપ)(?=$|[\s.,)/-])/g, (m, pfx) =>
      pfx + m.slice(pfx.length).replace(/પ/g, "૫").replace(/ર/g, "૨")
    )
    .replace(/(ઉ\.આ\.વ\.\s*)([પર\u0AE6-\u0AEF]+)/g, (_, pfx, num) => pfx + num.replace(/પ/g, "૫").replace(/ર/g, "૨"))
    .replace(/([\u0AE6-\u0AEF]\/)([પર\u0AE6-\u0AEF]+)/g, (_, pfx, num) => pfx + num.replace(/પ/g, "૫").replace(/ર/g, "૨"))
    .replace(/(^|[.\n]\s*)ર\.(?=\s)/g, "$1૨.")
    .replace(/(^|[.\n]\s*)પ\.(?=\s)/g, "$1૫.")
    .replace(/([-\u2013])ર(?=\s|$|[.,)])/g, "$1૨")
    .replace(/([-\u2013])પ(?=\s|$|[.,)])/g, "$1૫");

  // Collapse visual double single-quote '' into "
  out = out.replace(/''/g, '"');

  // Move reph before the preceding consonant cluster + matras
  const syllWithMarks = "((?:[\\u0A95-\\u0AB9]\\u0ACD)*[\\u0A95-\\u0AB9][\\u0ABE-\\u0ACD]*)";
  out = out.replace(new RegExp(`${syllWithMarks}\\uE102`, "g"), "ર્$1");
  out = out.replace(new RegExp(`${syllWithMarks}\\uE103`, "g"), "ર્$1ં");
  out = out.replace(/\uE102/g, "ર્").replace(/\uE103/g, "ર્ં");

  return out.normalize("NFC");
}

export function convertTerafontChandanToUnicode(text) {
  return convertTerafontToUnicode(text, "chandan");
}

function isLikelyTerafontToken(token) {
  if (!token || /[\u0A80-\u0AFF]/.test(token)) return false;
  // Pure clean English words (all lowercase/TitleCase with vowels and no weird symbols/digits inside)
  if (/^[A-Za-z]+$/.test(token) && token.length >= 2) {
    const hasWeirdCaps = /[a-z][A-Z]/.test(token) || (token === token.toUpperCase() && token.length >= 3 && !/^(PDF|DOCX|NOC|TDS|RTGS|NEFT|UPI|PAN|GST|FSI|BU|NA|TP|FP)$/.test(token));
    const noVowel = token.length >= 4 && !/[aeiouyAEIOUY]/.test(token);
    if (!hasWeirdCaps && !noVowel) return false;
  }
  if (/^[0-9.,:/\-₹$%]+$/.test(token)) return false;
  return /[A-Za-z\[\]{}\\^~`_!@#$%&*()+|,./?<>]/.test(token);
}

function convertMixedLineFromTerafont(line, convertAllNonGuj, variant = "chandan") {
  if (!line) return "";
  if (convertAllNonGuj) {
    // Convert contiguous non-Gujarati chunks so existing Unicode Gujarati stays untouched
    return line.replace(/[^\u0A80-\u0AFF]+/g, (chunk) => convertTerafontToUnicode(chunk, variant));
  }
  return line
    .split(/(\s+)/)
    .map((part) => {
      if (!part || /^\s+$/.test(part) || /[\u0A80-\u0AFF]/.test(part)) return part;
      return isLikelyTerafontToken(part) ? convertTerafontToUnicode(part, variant) : part;
    })
    .join("");
}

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

function isFontBucketTerafont(bucketText) {
  const compact = bucketText.replace(/\s+/g, "");
  if (!compact || compact.length < 3) return false;
  if (/^[0-9.,:/\-()₹$%\s]+$/.test(bucketText)) return false;

  const gujCount = (compact.match(/[\u0A80-\u0AFF]/g) || []).length;
  if (gujCount / compact.length >= 0.08) return false;

  // Split on whitespace and slashes to inspect real words vs RERA/PAN/ID paths
  const tokens = bucketText.trim().split(/[\s/]+/).filter(Boolean);
  let terafontHits = 0;
  let checked = 0;
  for (const rawTok of tokens.slice(0, 600)) {
    const t = rawTok.replace(/^[().,:;]+|[().,:;]+$/g, "");
    if (!t || /^[0-9.,:/\-]+$/.test(t)) continue;
    // Skip standard PAN / RERA / alphanumeric IDs like ABHPB3212D, PAA16343
    if (/^[A-Z]{2,6}[0-9]{3,}[A-Z0-9]*$/.test(t)) continue;
    checked++;
    const hasTerafontPattern =
      /[A-Za-z][\[\]{}\\^~`]|[0-9][A-Za-z]|[A-Za-z][0-9]/.test(rawTok) ||
      /[a-z][A-Z]/.test(t) ||
      (t.length >= 3 &&
        !/[aeiouyAEIOUY]/.test(t) &&
        !/^(PAN|NO|PR|GJ|RS|SQ|FT|MT|NOC|TDS|BU|NA|TP|FP|GST|FSI|UPI|UTR|RTGS|NEFT|VAPI|VALSAD)$/i.test(t));
    if (hasTerafontPattern) terafontHits++;
  }
  if (checked === 0) return false;
  return terafontHits >= 2 && terafontHits / checked >= 0.35;
}

/**
 * Extract structured paragraph blocks from a PDF using PDF.js.
 */
export async function extractPdfBlocks(
  arrayBuffer,
  filename,
  pdfjsLib,
  stripHeadersFooters = true,
  terafontMode = "auto"
) {
  const fonts = extractPdfBaseFonts(arrayBuffer);
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useSystemFonts: true,
    disableFontFace: true,
  });
  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;
  const rawPages = [];
  const allRawParts = [];
  const fontBuckets = new Map();

  for (let pageNo = 1; pageNo <= totalPages; pageNo++) {
    const page = await pdfDoc.getPage(pageNo);
    const viewport = page.getViewport({ scale: 1.0 });
    const pWidth = viewport.width || 595;
    const pHeight = viewport.height || 842;
    const tc = await page.getTextContent();

    if (tc.styles) {
      for (const st of Object.values(tc.styles)) {
        if (st && st.fontFamily) fonts.add(st.fontFamily);
      }
    }

    // Collect text spans with normalized top-down Y coordinates and fontName IDs
    const spans = [];
    for (const item of tc.items || []) {
      if (!item || typeof item.str !== "string") continue;
      const text = item.str;
      if (!text.trim() && !item.hasEOL) continue;
      const fontId = item.fontName || "";
      if (fontId && text.trim()) {
        fontBuckets.set(fontId, (fontBuckets.get(fontId) || "") + " " + text);
      }
      const tr = item.transform || [1, 0, 0, 11, 0, 0];
      const fontSize = Math.abs(tr[3]) || item.height || 11;
      const [vx, baselineY] = viewport.convertToViewportPoint(tr[4] || 0, tr[5] || 0);
      const [vx2] = viewport.convertToViewportPoint((tr[4] || 0) + (item.width || 0), tr[5] || 0);
      const x = Math.min(vx, vx2);
      const spWidth = Math.max(Math.abs(vx2 - vx), item.width || 0);
      const topY = baselineY - fontSize;
      spans.push({
        str: text,
        fontId,
        x,
        width: spWidth,
        baselineY,
        topY,
        bottomY: baselineY + fontSize * 0.22,
        fontSize,
        hasEOL: Boolean(item.hasEOL),
      });
    }

    // Sort spans top-to-bottom by baseline (3.5pt band), left-to-right
    spans.sort((a, b) => {
      if (Math.abs(a.baselineY - b.baselineY) <= 3.5) return a.x - b.x;
      return a.baselineY - b.baselineY;
    });

    // Group spans into visual lines by baseline, preserving per-font segments
    const lines = [];
    for (const sp of spans) {
      if (!sp.str.trim()) continue;
      const curLine = lines[lines.length - 1];
      if (
        curLine &&
        Math.abs(sp.baselineY - curLine.baselineY) <= Math.max(3.5, curLine.fontSize * 0.4)
      ) {
        const gap = sp.x - curLine.endX;
        const lastSeg = curLine.segments[curLine.segments.length - 1];
        const fontChanged = Boolean(lastSeg && lastSeg.fontId !== sp.fontId);
        const needSpace =
          (gap > Math.max(1.3, curLine.fontSize * 0.13) || (fontChanged && gap > -1.5)) &&
          !curLine.text.endsWith(" ") &&
          !sp.str.startsWith(" ");
        const prefix = needSpace ? " " : "";
        curLine.text += prefix + sp.str;
        if (lastSeg && lastSeg.fontId === sp.fontId) {
          lastSeg.text += prefix + sp.str;
        } else {
          curLine.segments.push({ fontId: sp.fontId, text: prefix + sp.str });
        }
        curLine.endX = Math.max(curLine.endX, sp.x + sp.width);
        curLine.bottomY = Math.max(curLine.bottomY, sp.bottomY);
      } else {
        lines.push({
          text: sp.str,
          segments: [{ fontId: sp.fontId, text: sp.str }],
          x0: sp.x,
          endX: sp.x + sp.width,
          baselineY: sp.baselineY,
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
          prevBlk.segments.push({ fontId: "__SPACE__", text: " " }, ...ln.segments);
          prevBlk.x0 = Math.min(prevBlk.x0, ln.x0);
          prevBlk.x1 = Math.max(prevBlk.x1, ln.endX);
          prevBlk.y0 = Math.min(prevBlk.y0, ln.topY);
          prevBlk.y1 = Math.max(prevBlk.y1, ln.bottomY);
          prevBlk.lines.push({
            page: pageNo,
            text: cleanLine,
            segments: ln.segments,
            x0: ln.x0,
            x1: ln.endX,
            y0: ln.topY,
            y1: ln.bottomY,
            pWidth,
            pHeight,
          });
          continue;
        }
      }

      pageItems.push({
        page: pageNo,
        text: cleanLine,
        segments: [...ln.segments],
        x0: ln.x0,
        x1: ln.endX,
        y0: ln.topY,
        y1: ln.bottomY,
        pWidth,
        pHeight,
        lines: [
          {
            page: pageNo,
            text: cleanLine,
            segments: ln.segments,
            x0: ln.x0,
            x1: ln.endX,
            y0: ln.topY,
            y1: ln.bottomY,
            pWidth,
            pHeight,
          },
        ],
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
  const preFontReport = analyzeFontHealth(filename, "pdf", totalPages, allRawParts.join("\n"), fonts);

  // Classify each PDF font bucket cleanly (separates TERAFONT-VARUN from Calibri/Arishnaweb)
  const lowerFonts = Array.from(fonts).join(" ").toLowerCase();
  const hasTerafontName =
    lowerFonts.includes("terafont") || lowerFonts.includes("chandan") || lowerFonts.includes("varun");
  const terafontVariant = lowerFonts.includes("varun") && !lowerFonts.includes("chandan") ? "varun" : "chandan";
  const shouldConvertTerafont =
    terafontMode === "force" ||
    (terafontMode === "auto" && (hasTerafontName || preFontReport.status === "legacy_font_suspected"));

  const terafontFontIds = new Set();
  if (shouldConvertTerafont) {
    for (const [fId, bText] of fontBuckets.entries()) {
      if (terafontMode === "force" || isFontBucketTerafont(bText)) {
        terafontFontIds.add(fId);
      }
    }
  }
  const convertAllNonGuj = hasTerafontName && !/arial|times|calibri|helvetica|arishna/i.test(lowerFonts);

  const toNormRect = (item) => {
    const pw = item.pWidth || 595;
    const ph = item.pHeight || 842;
    const x0 = Math.max(0, item.x0 - 4);
    const y0 = Math.max(0, item.y0 - 2);
    const x1 = Math.min(pw, Math.max(item.x1 || item.x0 + 20, item.x0 + 16) + 4);
    const y1 = Math.min(ph, Math.max(item.y1, item.y0 + 10) + 2);
    return {
      page: item.page,
      x: Math.round((x0 / pw) * 10000) / 10000,
      y: Math.round((y0 / ph) * 10000) / 10000,
      w: Math.round(((x1 - x0) / pw) * 10000) / 10000,
      h: Math.round(((y1 - y0) / ph) * 10000) / 10000,
    };
  };

  const convertItemSegments = (segments, rawText) => {
    if (!shouldConvertTerafont) return rawText;
    if (terafontFontIds.size > 0) {
      return normalizeText(
        segments
          .map((seg) =>
            terafontFontIds.has(seg.fontId)
              ? convertTerafontToUnicode(seg.text, terafontVariant)
              : seg.text
          )
          .join("")
      );
    }
    return normalizeText(convertMixedLineFromTerafont(rawText, convertAllNonGuj, terafontVariant));
  };

  const filtered = [];
  const convertedParts = [];
  for (const pageItems of rawPages) {
    for (const item of pageItems) {
      const isEdge = item.y0 < item.pHeight * 0.10 || item.y1 > item.pHeight * 0.90;
      if (stripHeadersFooters) {
        if (PAGE_NUM_RE.test(item.text) && (isEdge || totalPages >= 3)) continue;
        if (isEdge && (edgeSigCounts.get(normalizeHeaderFooterSig(item.text)) || 0) >= repeatThreshold) {
          continue;
        }
      }
      const finalText = convertItemSegments(item.segments, item.text);
      const lineBoxes = (item.lines || []).map((ln) => ({
        ...toNormRect(ln),
        text: convertItemSegments(ln.segments, ln.text),
      }));
      convertedParts.push(finalText);
      filtered.push({ ...item, text: finalText, lineBoxes });
    }
  }

  // Cross-page continuation merging
  const merged = [];
  let prevItem = null;
  for (const item of filtered) {
    const itemRect = toNormRect(item);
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
        prev.lineBoxes.push(...item.lineBoxes);
        const lastR = prev.rects[prev.rects.length - 1];
        if (lastR && lastR.page === itemRect.page) {
          const rx2 = Math.max(lastR.x + lastR.w, itemRect.x + itemRect.w);
          const ry2 = Math.max(lastR.y + lastR.h, itemRect.y + itemRect.h);
          lastR.x = Math.min(lastR.x, itemRect.x);
          lastR.y = Math.min(lastR.y, itemRect.y);
          lastR.w = Math.round((rx2 - lastR.x) * 10000) / 10000;
          lastR.h = Math.round((ry2 - lastR.y) * 10000) / 10000;
        } else {
          prev.rects.push(itemRect);
        }
        prevItem = item;
        continue;
      }
    }

    merged.push({
      index: merged.length,
      page_label: String(item.page),
      text: item.text,
      norm_key: normalizeForMatch(item.text),
      rects: [itemRect],
      lineBoxes: [...item.lineBoxes],
    });
    prevItem = item;
  }

  let fontReport = preFontReport;
  if (shouldConvertTerafont) {
    const postText = convertedParts.join("\n");
    const postGuj = (postText.match(/[\u0A80-\u0AFF]/g) || []).length;
    if (postGuj >= 20) {
      const label = terafontVariant === "varun" ? "Terafont Varun" : "Terafont Chandan";
      fontReport = {
        ...preFontReport,
        gujarati_chars: postGuj,
        status: "unicode_ok",
        message: `${label} legacy font converted to Unicode Gujarati (${postGuj.toLocaleString()} Gujarati chars across ${totalPages} pages).`,
      };
    }
  }
  return {
    blocks: merged,
    fontReport,
    pdfContext: {
      pdfDoc,
      pdfjsLib,
      shouldConvertTerafont,
      terafontFontIds,
      convertAllNonGuj,
      terafontVariant,
    },
  };
}

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractParagraphTextFromXmlFragment(
  xmlFrag,
  forceTerafont = false,
  docHasTerafont = false,
  terafontVariant = "chandan"
) {
  const pieces = [];
  const runRe = /<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g;
  let rm;
  while ((rm = runRe.exec(xmlFrag)) !== null) {
    const runXml = rm[1];
    const isVarunRun = /varun/i.test(runXml);
    const isTeraRun =
      forceTerafont ||
      /terafont|chandan|varun/i.test(runXml) ||
      (docHasTerafont && !/times|calibri|arial|shruti|nirmala/i.test(runXml) && !/<w:rFonts\b/.test(runXml));

    const withBreaks = runXml
      .replace(/<w:br\b[^>]*\/>/g, "\n")
      .replace(/<w:tab\b[^>]*\/>/g, " ");
    const tRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
    let tm;
    let runText = "";
    while ((tm = tRe.exec(withBreaks)) !== null) {
      runText += decodeXmlEntities(tm[1]);
    }
    if (runText) {
      pieces.push(
        isTeraRun
          ? convertTerafontToUnicode(runText, isVarunRun ? "varun" : terafontVariant)
          : runText
      );
    }
  }
  return normalizeText(pieces.join(""));
}

/**
 * Extract ordered paragraphs and table rows from a DOCX ArrayBuffer using JSZip,
 * preserving exact Word page numbers via rendered/explicit page breaks.
 */
export async function extractDocxBlocks(arrayBuffer, filename, JSZipLib, terafontMode = "auto") {
  const zip = await JSZipLib.loadAsync(arrayBuffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("Invalid .docx file: word/document.xml not found.");
  }
  const xmlText = await docFile.async("string");
  const stylesXml = (await zip.file("word/styles.xml")?.async("string")) || "";
  const combinedXml = xmlText + "\n" + stylesXml;
  const docHasTerafont =
    terafontMode !== "off" && /terafont|chandan|varun/i.test(combinedXml);
  const terafontVariant = /varun/i.test(combinedXml) && !/chandan/i.test(combinedXml) ? "varun" : "chandan";
  const forceTerafont = terafontMode === "force";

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
      const txt = extractParagraphTextFromXmlFragment(frag, forceTerafont, docHasTerafont, terafontVariant);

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
            const pt = extractParagraphTextFromXmlFragment(pM[0], forceTerafont, docHasTerafont, terafontVariant);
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

export async function extractDocument(
  arrayBuffer,
  filename,
  libs,
  stripHeadersFooters = true,
  terafontMode = "auto"
) {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".docx")) {
    return extractDocxBlocks(arrayBuffer, filename, libs.JSZip, terafontMode);
  }
  if (lower.endsWith(".pdf")) {
    return extractPdfBlocks(arrayBuffer, filename, libs.pdfjsLib, stripHeadersFooters, terafontMode);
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
  const changedMRanges = [];
  const changedDRanges = [];
  const editItems = [];
  const changedNumbers = [];

  for (const op of ops) {
    const mSlice = mTokens.slice(op.i1, op.i2);
    const dSlice = dTokens.slice(op.j1, op.j2);
    const mRaw = joinTokens(mSlice);
    const dRaw = joinTokens(dSlice);
    const mTxt = escapeHtml(mRaw);
    const dTxt = escapeHtml(dRaw);

    if (op.tag === "equal") {
      mParts.push(mTxt);
      dParts.push(mTxt === dTxt ? dTxt : dTxt);
    } else if (op.tag === "delete") {
      mParts.push(`<del class="diff-del">${mTxt}</del>`);
      changedM.push(...mSlice);
      if (op.i2 > op.i1) changedMRanges.push([op.i1, op.i2]);
      editItems.push({
        kind: "delete",
        mRange: [op.i1, op.i2],
        dRange: null,
        mAnchorRange: [op.i1, op.i2],
        dAnchorRange: dTokens.length ? [Math.max(0, op.j1 - 1), Math.min(dTokens.length, op.j1 + 1)] : null,
        mText: mRaw,
        dText: "",
      });
      const nums = mSlice.filter(isNumberOrCodeToken);
      if (nums.length) changedNumbers.push({ master: nums.join(" "), draft: "— (Removed)" });
    } else if (op.tag === "insert") {
      dParts.push(`<ins class="diff-ins">${dTxt}</ins>`);
      changedD.push(...dSlice);
      if (op.j2 > op.j1) changedDRanges.push([op.j1, op.j2]);
      editItems.push({
        kind: "insert",
        mRange: null,
        dRange: [op.j1, op.j2],
        mAnchorRange: mTokens.length ? [Math.max(0, op.i1 - 1), Math.min(mTokens.length, op.i1 + 1)] : null,
        dAnchorRange: [op.j1, op.j2],
        mText: "",
        dText: dRaw,
      });
      const nums = dSlice.filter(isNumberOrCodeToken);
      if (nums.length) changedNumbers.push({ master: "— (Added)", draft: nums.join(" ") });
    } else if (op.tag === "replace") {
      mParts.push(`<del class="diff-del">${mTxt}</del>`);
      dParts.push(`<ins class="diff-ins">${dTxt}</ins>`);
      changedM.push(...mSlice);
      changedD.push(...dSlice);
      if (op.i2 > op.i1) changedMRanges.push([op.i1, op.i2]);
      if (op.j2 > op.j1) changedDRanges.push([op.j1, op.j2]);
      editItems.push({
        kind: "replace",
        mRange: op.i2 > op.i1 ? [op.i1, op.i2] : null,
        dRange: op.j2 > op.j1 ? [op.j1, op.j2] : null,
        mAnchorRange: op.i2 > op.i1 ? [op.i1, op.i2] : null,
        dAnchorRange: op.j2 > op.j1 ? [op.j1, op.j2] : null,
        mText: mRaw,
        dText: dRaw,
      });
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
    changedMRanges,
    changedDRanges,
    editItems,
    changedNumbers,
  };
}

function visualCharWeight(ch) {
  const c = ch.charCodeAt(0);
  if (ch === " ") return 0.85;
  if (/[.,:/\-()]/.test(ch)) return 0.45;
  if (c === 0x0acd) return 0;
  if (
    (c >= 0x0a81 && c <= 0x0a83) ||
    c === 0x0abc ||
    (c >= 0x0ac1 && c <= 0x0ac8) ||
    c === 0x0ae2 ||
    c === 0x0ae3
  ) {
    return 0.15;
  }
  if (c === 0x0abe || c === 0x0abf || c === 0x0ac0 || c === 0x0ac9 || c === 0x0acb || c === 0x0acc) {
    return 0.55;
  }
  if (c >= 0x0ae6 && c <= 0x0aef) {
    return 1.05;
  }
  return 1.0;
}

function buildVisualCumWidths(str) {
  const cum = [0];
  for (let i = 0; i < str.length; i++) {
    cum.push(cum[i] + visualCharWeight(str[i]));
  }
  return cum;
}

function computeDiffWordRects(block, tokenRanges) {
  if (!block || !Array.isArray(block.lineBoxes) || !block.lineBoxes.length) {
    return null;
  }
  if (!Array.isArray(tokenRanges) || tokenRanges.length === 0) {
    return [];
  }

  const lineText = block.lineBoxes.map((l) => l.text).join(" ");
  const norm = normalizeText(lineText);
  const re = new RegExp(TOKEN_RE.source, "gu");
  const tokOffsets = [];
  let m;
  while ((m = re.exec(norm)) !== null) {
    tokOffsets.push({ start: m.index, end: m.index + m[0].length });
  }
  if (tokOffsets.length === 0) return block.rects || null;

  // Map each lineBox to its character span and visual-width profile inside lineText
  const lineSpans = [];
  let cursor = 0;
  for (const lb of block.lineBoxes) {
    const len = lb.text.length;
    lineSpans.push({ lb, start: cursor, end: cursor + len, cum: buildVisualCumWidths(lb.text) });
    cursor += len + 1;
  }

  const rawRects = [];
  for (const [t1, t2] of tokenRanges) {
    const sTok = tokOffsets[Math.min(t1, tokOffsets.length - 1)];
    const eTok = tokOffsets[Math.min(Math.max(t1, t2 - 1), tokOffsets.length - 1)];
    if (!sTok || !eTok) continue;
    const cStart = sTok.start;
    const cEnd = eTok.end;

    for (const ls of lineSpans) {
      const ovStart = Math.max(cStart, ls.start);
      const ovEnd = Math.min(cEnd, ls.end);
      if (ovEnd <= ovStart) continue;
      const totW = Math.max(1, ls.cum[ls.cum.length - 1]);
      const relStart = ls.cum[ovStart - ls.start] / totW;
      const relEnd = ls.cum[ovEnd - ls.start] / totW;
      const x = Math.max(0, ls.lb.x + relStart * ls.lb.w - 0.002);
      const x2 = Math.min(1, ls.lb.x + relEnd * ls.lb.w + 0.025);
      rawRects.push({
        page: ls.lb.page,
        x: Math.round(x * 10000) / 10000,
        y: ls.lb.y,
        w: Math.round(Math.max(0.014, x2 - x) * 10000) / 10000,
        h: ls.lb.h,
        _lineText: ls.lb.text,
        _subStart: ovStart - ls.start,
        _subEnd: ovEnd - ls.start,
        _lineY: ls.lb.y,
      });
    }
  }

  return rawRects.length ? rawRects : block.rects || null;
}

function mulPdfMat(A, B) {
  return [
    A[0] * B[0] + A[2] * B[1],
    A[1] * B[0] + A[3] * B[1],
    A[0] * B[2] + A[2] * B[3],
    A[1] * B[2] + A[3] * B[3],
    A[0] * B[4] + A[2] * B[5] + A[4],
    A[1] * B[4] + A[3] * B[5] + A[5],
  ];
}

function convertGlyphRunsToUnicode(glyphs, pdfCtx) {
  const runs = [];
  let i = 0;
  while (i < glyphs.length) {
    if (/^\s$/.test(glyphs[i].ch)) {
      i++;
      continue;
    }
    const gStart = i;
    let rawStr = "";
    const segs = [];
    while (i < glyphs.length && !/^\s$/.test(glyphs[i].ch)) {
      const g = glyphs[i];
      rawStr += g.ch;
      const lastSeg = segs[segs.length - 1];
      if (lastSeg && lastSeg.fontId === g.fontId) lastSeg.text += g.ch;
      else segs.push({ fontId: g.fontId, text: g.ch });
      i++;
    }
    const gEnd = i - 1;
    let conv = rawStr;
    if (pdfCtx.shouldConvertTerafont) {
      if (pdfCtx.terafontFontIds.size > 0) {
        conv = normalizeText(
          segs
            .map((s) =>
              pdfCtx.terafontFontIds.has(s.fontId)
                ? convertTerafontToUnicode(s.text, pdfCtx.terafontVariant)
                : s.text
            )
            .join("")
        );
      } else {
        conv = normalizeText(
          convertMixedLineFromTerafont(rawStr, pdfCtx.convertAllNonGuj, pdfCtx.terafontVariant)
        );
      }
    } else {
      conv = normalizeText(rawStr);
    }
    runs.push({ gStart, gEnd, rawStr, conv });
  }
  return runs;
}

async function extractPageGlyphLines(pdfCtx, pageNum) {
  const { pdfDoc, pdfjsLib } = pdfCtx;
  const OPS = pdfjsLib?.OPS;
  if (!OPS) return [];

  const page = await pdfDoc.getPage(pageNum);
  const vp = page.getViewport({ scale: 1.0 });
  const pWidth = vp.width || 595;
  const pHeight = vp.height || 842;
  const opList = await page.getOperatorList();

  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  let tm = [1, 0, 0, 1, 0, 0];
  let tlm = [1, 0, 0, 1, 0, 0];
  let fontId = "";
  let fontSize = 11;
  let charSp = 0;
  let wordSp = 0;
  let hScale = 1;
  let leading = 0;
  const glyphsOut = [];

  const emitGlyphArray = (arr) => {
    for (const g of arr || []) {
      if (typeof g === "number") {
        tm = mulPdfMat(tm, [1, 0, 0, 1, (-g / 1000) * fontSize * hScale, 0]);
      } else if (g && typeof g.unicode === "string" && g.unicode.length > 0) {
        const m0 = mulPdfMat(ctm, tm);
        const [vx0, vy] = vp.convertToViewportPoint(m0[4], m0[5]);
        const effSize = Math.hypot(m0[0], m0[1]) * fontSize || fontSize;
        const adv = ((g.width || 0) / 1000 * fontSize + charSp + (g.isSpace ? wordSp : 0)) * hScale;
        tm = mulPdfMat(tm, [1, 0, 0, 1, adv, 0]);
        const m1 = mulPdfMat(ctm, tm);
        const [vx1] = vp.convertToViewportPoint(m1[4], m1[5]);
        glyphsOut.push({
          ch: g.unicode,
          fontId,
          x0: Math.min(vx0, vx1) / pWidth,
          x1: Math.max(vx0, vx1) / pWidth,
          baselineY: vy,
          fontSize: effSize,
        });
      }
    }
  };

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const a = opList.argsArray[i];
    if (fn === OPS.save) {
      stack.push({ ctm: [...ctm], charSp, wordSp, hScale, leading, fontId, fontSize });
    } else if (fn === OPS.restore) {
      const s = stack.pop();
      if (s) ({ ctm, charSp, wordSp, hScale, leading, fontId, fontSize } = s);
    } else if (fn === OPS.transform) {
      ctm = mulPdfMat(ctm, a);
    } else if (fn === OPS.beginText) {
      tm = [1, 0, 0, 1, 0, 0];
      tlm = [1, 0, 0, 1, 0, 0];
    } else if (fn === OPS.setFont) {
      fontId = a[0] || "";
      fontSize = a[1] || 11;
    } else if (fn === OPS.setCharSpacing) {
      charSp = a[0] || 0;
    } else if (fn === OPS.setWordSpacing) {
      wordSp = a[0] || 0;
    } else if (fn === OPS.setHScale) {
      hScale = (a[0] || 100) / 100;
    } else if (fn === OPS.setLeading) {
      leading = a[0] || 0;
    } else if (fn === OPS.setTextMatrix) {
      tm = [...a[0]];
      tlm = [...a[0]];
    } else if (fn === OPS.moveText) {
      tlm = mulPdfMat(tlm, [1, 0, 0, 1, a[0], a[1]]);
      tm = [...tlm];
    } else if (fn === OPS.setLeadingMoveText) {
      leading = -a[1];
      tlm = mulPdfMat(tlm, [1, 0, 0, 1, a[0], a[1]]);
      tm = [...tlm];
    } else if (fn === OPS.nextLine) {
      tlm = mulPdfMat(tlm, [1, 0, 0, 1, 0, -leading]);
      tm = [...tlm];
    } else if (fn === OPS.showText || fn === OPS.showSpacedText) {
      emitGlyphArray(a[0]);
    } else if (fn === OPS.nextLineShowText) {
      tlm = mulPdfMat(tlm, [1, 0, 0, 1, 0, -leading]);
      tm = [...tlm];
      emitGlyphArray(a[0]);
    } else if (fn === OPS.nextLineSetSpacingShowText) {
      wordSp = a[0] || 0;
      charSp = a[1] || 0;
      tlm = mulPdfMat(tlm, [1, 0, 0, 1, 0, -leading]);
      tm = [...tlm];
      emitGlyphArray(a[2]);
    }
  }

  glyphsOut.sort((g1, g2) => {
    if (Math.abs(g1.baselineY - g2.baselineY) <= 3.5) return g1.x0 - g2.x0;
    return g1.baselineY - g2.baselineY;
  });

  const lines = [];
  for (const g of glyphsOut) {
    const cur = lines[lines.length - 1];
    if (cur && Math.abs(g.baselineY - cur.baselineY) <= Math.max(3.5, cur.fontSize * 0.4)) {
      cur.glyphs.push(g);
      cur.fontSize = Math.max(cur.fontSize, g.fontSize);
    } else {
      lines.push({ baselineY: g.baselineY, fontSize: g.fontSize, glyphs: [g] });
    }
  }

  return lines.map((ln) => {
    const runs = convertGlyphRunsToUnicode(ln.glyphs, pdfCtx);
    let cursor = 0;
    const convParts = [];
    for (const r of runs) {
      if (!r.conv) continue;
      if (convParts.length) cursor += 1;
      r.cStart = cursor;
      r.cEnd = cursor + r.conv.length;
      cursor = r.cEnd;
      convParts.push(r.conv);
    }
    return {
      topY: (ln.baselineY - ln.fontSize) / pHeight,
      glyphs: ln.glyphs,
      runs: runs.filter((r) => r.conv),
      convText: convParts.join(" "),
    };
  });
}

function refineSingleRectWithGlyphLines(rect, pageLines) {
  if (!rect || rect._subStart == null || !pageLines || !pageLines.length) return;
  const targetSub = rect._lineText.slice(rect._subStart, rect._subEnd).trim();
  if (!targetSub) return;

  // Match visual line by closest topY among lines that contain targetSub (or closest topY)
  let bestLine = null;
  let bestDist = Infinity;
  for (const gl of pageLines) {
    if (!gl.convText) continue;
    const dy = Math.abs(gl.topY - rect._lineY);
    if (dy > 0.025) continue;
    const hasSub = gl.convText.includes(targetSub);
    const score = hasSub ? dy : dy + 0.5;
    if (score < bestDist) {
      bestDist = score;
      bestLine = gl;
    }
  }
  if (!bestLine || !bestLine.runs.length) return;

  // Find occurrence of targetSub inside bestLine.convText closest to _subStart
  let mStart = -1;
  if (bestLine.convText === rect._lineText) {
    mStart = rect._subStart;
  } else {
    let from = 0;
    let bestPosDiff = Infinity;
    while (from <= bestLine.convText.length) {
      const idx = bestLine.convText.indexOf(targetSub, from);
      if (idx < 0) break;
      const diff = Math.abs(idx - rect._subStart);
      if (diff < bestPosDiff) {
        bestPosDiff = diff;
        mStart = idx;
      }
      from = idx + 1;
    }
  }
  if (mStart < 0) return;
  const mEnd = mStart + targetSub.length;

  let xMin = Infinity;
  let xMax = -Infinity;
  for (const run of bestLine.runs) {
    const ovStart = Math.max(mStart, run.cStart);
    const ovEnd = Math.min(mEnd, run.cEnd);
    if (ovEnd <= ovStart) continue;

    const g0 = bestLine.glyphs[run.gStart];
    const g1 = bestLine.glyphs[run.gEnd];
    if (!g0 || !g1) continue;

    if (ovStart === run.cStart && ovEnd === run.cEnd) {
      xMin = Math.min(xMin, g0.x0);
      xMax = Math.max(xMax, g1.x1);
    } else {
      const runLen = Math.max(1, run.cEnd - run.cStart);
      const runSpanX = Math.max(0, g1.x1 - g0.x0);
      const f0 = (ovStart - run.cStart) / runLen;
      const f1 = (ovEnd - run.cStart) / runLen;
      xMin = Math.min(xMin, g0.x0 + f0 * runSpanX);
      xMax = Math.max(xMax, g0.x0 + f1 * runSpanX);
    }
  }

  if (Number.isFinite(xMin) && Number.isFinite(xMax) && xMax > xMin) {
    const px = Math.max(0, xMin - 0.002);
    const px2 = Math.min(1, xMax + 0.002);
    rect.x = Math.round(px * 10000) / 10000;
    rect.w = Math.round(Math.max(0.01, px2 - px) * 10000) / 10000;
  }
}

function stripRectMetadata(rectList) {
  if (!Array.isArray(rectList)) return;
  for (const r of rectList) {
    delete r._lineText;
    delete r._subStart;
    delete r._subEnd;
    delete r._lineY;
  }
}

async function refineAllDiffRectsWithPdfGlyphs(rows, changeReport, mPdfCtx, dPdfCtx) {
  const collectRefs = (sideKey) => {
    const refs = [];
    for (const r of rows) {
      const list = sideKey === "orig" ? r.master_diff_rects : r.draft_diff_rects;
      if (Array.isArray(list)) refs.push(...list);
    }
    for (const c of changeReport) {
      const list1 = sideKey === "orig" ? c.master_rects : c.draft_rects;
      const list2 = sideKey === "orig" ? c.master_anchor_rects : c.draft_anchor_rects;
      if (Array.isArray(list1)) refs.push(...list1);
      if (Array.isArray(list2)) refs.push(...list2);
    }
    return refs;
  };

  for (const [sideKey, ctx] of [
    ["orig", mPdfCtx],
    ["upd", dPdfCtx],
  ]) {
    const refs = collectRefs(sideKey);
    if (ctx && ctx.pdfDoc) {
      const pageNums = [...new Set(refs.filter((r) => r._subStart != null).map((r) => r.page))];
      const cache = new Map();
      for (const pNo of pageNums) {
        try {
          cache.set(pNo, await extractPageGlyphLines(ctx, pNo));
        } catch {
          cache.set(pNo, []);
        }
      }
      for (const r of refs) {
        if (r._subStart != null) {
          refineSingleRectWithGlyphLines(r, cache.get(r.page));
        }
      }
    }
    stripRectMetadata(refs);
  }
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

function appendUnmatchedBlock(rows, watchlist, counts, block, kind, changeReport) {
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
      master_rects: block.rects || null,
      draft_rects: null,
      master_diff_rects: block.rects || null,
      draft_diff_rects: null,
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
    changeReport.push({
      change_id: changeReport.length + 1,
      row_id: rowId,
      kind: "delete",
      category: row.category,
      master_page: block.page_label,
      draft_page: null,
      old_text: block.text,
      new_text: "",
      master_rects: block.rects || null,
      draft_rects: null,
      master_anchor_rects: block.rects || null,
      draft_anchor_rects: null,
    });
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
      master_rects: null,
      draft_rects: block.rects || null,
      master_diff_rects: null,
      draft_diff_rects: block.rects || null,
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
    changeReport.push({
      change_id: changeReport.length + 1,
      row_id: rowId,
      kind: "insert",
      category: row.category,
      master_page: null,
      draft_page: block.page_label,
      old_text: "",
      new_text: block.text,
      master_rects: null,
      draft_rects: block.rects || null,
      master_anchor_rects: null,
      draft_anchor_rects: block.rects || null,
    });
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
  const terafontMode = options.terafontMode || "auto";

  const [mRes, dRes] = await Promise.all([
    extractDocument(masterBuffer, masterName, libs, stripHeaders, terafontMode),
    extractDocument(draftBuffer, draftName, libs, stripHeaders, terafontMode),
  ]);

  const mBlocks = mRes.blocks;
  const dBlocks = dRes.blocks;

  const mKeys = mBlocks.map((b) => (ignoreDigitScript ? toAsciiDigits(b.norm_key) : b.norm_key));
  const dKeys = dBlocks.map((b) => (ignoreDigitScript ? toAsciiDigits(b.norm_key) : b.norm_key));

  const ops = diffOpcodes(mKeys, dKeys);
  const rows = [];
  const watchlist = [];
  const changeReport = [];
  const counts = {
    total_clauses: 0,
    identical: 0,
    data_change: 0,
    clause_alert: 0,
    added_clause: 0,
    deleted_clause: 0,
  };

  try {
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
          master_rects: mb.rects || null,
          draft_rects: db.rects || null,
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
        appendUnmatchedBlock(rows, watchlist, counts, mBlocks[idx], "deleted", changeReport);
      }
    } else if (op.tag === "insert") {
      for (let idx = op.j1; idx < op.j2; idx++) {
        appendUnmatchedBlock(rows, watchlist, counts, dBlocks[idx], "added", changeReport);
      }
    } else if (op.tag === "replace") {
      const pairs = subalignReplaceBlocks(
        mBlocks.slice(op.i1, op.i2),
        dBlocks.slice(op.j1, op.j2)
      );
      for (const [mb, db] of pairs) {
        if (mb && !db) {
          appendUnmatchedBlock(rows, watchlist, counts, mb, "deleted", changeReport);
        } else if (!mb && db) {
          appendUnmatchedBlock(rows, watchlist, counts, db, "added", changeReport);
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
              master_rects: mb.rects || null,
              draft_rects: db.rects || null,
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
            master_rects: mb.rects || null,
            draft_rects: db.rects || null,
            master_diff_rects: computeDiffWordRects(mb, wd.changedMRanges),
            draft_diff_rects: computeDiffWordRects(db, wd.changedDRanges),
            master_text: mb.text,
            draft_text: db.text,
            master_html: wd.masterHtml,
            draft_html: wd.draftHtml,
            similarity: Math.round(sim * 1000) / 1000,
            changed_numbers: wd.changedNumbers,
            notes: cls.note,
          });
          counts[cls.category]++;
          for (const ed of wd.editItems) {
            const mR = ed.mRange ? computeDiffWordRects(mb, [ed.mRange]) : [];
            const dR = ed.dRange ? computeDiffWordRects(db, [ed.dRange]) : [];
            const mAnc = ed.mAnchorRange ? computeDiffWordRects(mb, [ed.mAnchorRange]) : mb.rects;
            const dAnc = ed.dAnchorRange ? computeDiffWordRects(db, [ed.dAnchorRange]) : db.rects;
            changeReport.push({
              change_id: changeReport.length + 1,
              row_id: rowId,
              kind: ed.kind,
              category: cls.category,
              master_page: mAnc?.[0]?.page ? String(mAnc[0].page) : mb.page_label,
              draft_page: dAnc?.[0]?.page ? String(dAnc[0].page) : db.page_label,
              old_text: ed.mText,
              new_text: ed.dText,
              master_rects: mR,
              draft_rects: dR,
              master_anchor_rects: mAnc || mb.rects || null,
              draft_anchor_rects: dAnc || db.rects || null,
            });
          }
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

  await refineAllDiffRectsWithPdfGlyphs(rows, changeReport, mRes.pdfContext, dRes.pdfContext);
  } finally {
    if (mRes.pdfContext?.pdfDoc) {
      try { await mRes.pdfContext.pdfDoc.destroy(); } catch {}
    }
    if (dRes.pdfContext?.pdfDoc) {
      try { await dRes.pdfContext.pdfDoc.destroy(); } catch {}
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
    change_report: changeReport,
    number_watchlist: watchlist,
    elapsed_ms: Math.round((performance.now() - started) * 10) / 10,
    generated_at: new Date().toLocaleString(),
  };
}
