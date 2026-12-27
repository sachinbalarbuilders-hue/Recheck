import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const scratchVendor =
  "C:/Users/Admin/.gemini/antigravity/brain/c6478f0f-9b9c-42b3-97b2-6c2504db8481/scratch/vendor_build/node_modules";
const pdfjsLib = await import(
  pathToFileURL(path.join(scratchVendor, "pdfjs-dist/legacy/build/pdf.mjs")).href
);
const JSZipModule = await import(
  pathToFileURL(path.join(scratchVendor, "jszip/dist/jszip.min.js")).href
);
const JSZip = JSZipModule.default || globalThis.JSZip;

const {
  compareDocuments,
  extractDocxBlocks,
  analyzeFontHealth,
  convertTerafontChandanToUnicode,
  convertTerafontToUnicode,
  convertLegacyGujaratiToUnicode,
  detectLegacyFontProfile,
} = await import("./public/engine.js");
const libs = { pdfjsLib, JSZip };

async function makeDocxBuffer(pagesParas, includeRenderedBreaks = false) {
  const zip = new JSZip();
  const bodyChunks = [];
  pagesParas.forEach((paras, pIdx) => {
    if (pIdx > 0) {
      bodyChunks.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    }
    paras.forEach((text, i) => {
      const rendered = pIdx > 0 && i === 0 && includeRenderedBreaks ? "<w:lastRenderedPageBreak/>" : "";
      bodyChunks.push(`<w:p><w:r>${rendered}<w:t>${text}</w:t></w:r></w:p>`);
    });
  });
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
  <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:body>${bodyChunks.join("")}</w:body>
  </w:document>`;
  zip.file("word/document.xml", xml);
  const u8 = await zip.generateAsync({ type: "uint8array" });
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
}

// 1. Test DOCX page tracking (explicit + Word lastRenderedPageBreak) & diffing
const mDocx = await makeDocxBuffer(
  [
    ["૧. વેચનાર: રમેશભાઈ પટેલ.", "૨. ખરીદનાર: મહેશભાઈ શાહ."],
    ["૩. જમીન ક્ષેત્રફળ ૨૫૦.૦૦ ચો.મી."],
    ["૪. અવેજ રૂ. ૫૦,૦૦,૦૦૦/- નક્કી કરેલ છે.", "૫. જવાબદારી વેચનારની રહેશે."],
  ],
  true
);
const dDocx = await makeDocxBuffer(
  [
    ["૧. વેચનાર: રમેશભાઈ પટેલ.", "૨. ખરીદનાર: મહેશભાઈ શાહ."],
    ["૩. જમીન ક્ષેત્રફળ ૨૫૦.૦૦ ચો.ફુટ."],
    ["૪. અવેજ રૂ. ૫૦,૦૦,૦૦/- નક્કી કરેલ છે.", "૫. જવાબદારી વેચનારની રહેશે નહીં."],
  ],
  false
);

const report = await compareDocuments(mDocx, "orig.docx", dDocx, "upd.docx", libs);
console.log("Self-contained DOCX diff:", report.summary, "Elapsed ms:", report.elapsed_ms);
assert.equal(report.master_info.total_pages, 3);
assert.equal(report.draft_info.total_pages, 3);
assert.equal(report.summary.identical, 2);
assert.equal(report.summary.total_changes, 3);
assert.equal(report.summary.high_risk_count, 2);
assert.equal(report.rows[2].master_page, "2");
assert.equal(report.rows[2].draft_page, "2");
assert.equal(report.rows[3].master_page, "3");
assert.equal(report.rows[4].draft_page, "3");

// 2. Test 10-page sample DOCX if present in workspace
if (fs.existsSync("Sample_Gujarati_Sale_Deed_10Pages.docx")) {
  const buf = fs.readFileSync("Sample_Gujarati_Sale_Deed_10Pages.docx");
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const res = await extractDocxBlocks(ab, "Sample_Gujarati_Sale_Deed_10Pages.docx", JSZip);
  console.log("10-Page DOCX pages:", res.fontReport.total_pages, "blocks:", res.blocks.length);
  assert.equal(res.fontReport.total_pages, 10);
  assert.equal(res.blocks[0].page_label, "1");
  assert.equal(res.blocks[res.blocks.length - 1].page_label, "10");
}

// 3. Test legacy font & garbled Gujarati PDF detection (e.g. LMG-Arun / Terafont / Print-to-PDF)
const lmgText = "v[S[Z k[Z 5F8F J0F 5lZ0FF lDS 3Z6Z GF8 A[RF SZO GFD v[S[Z k[Z 5F8F";
const lmgReport = analyzeFontHealth("advocate.pdf", "pdf", 5, lmgText, new Set(["LMG-Arun"]));
assert.equal(lmgReport.status, "legacy_font_suspected");

const obfuscatedFontReport = analyzeFontHealth("print_to_pdf.pdf", "pdf", 5, lmgText, new Set(["TT0"]));
assert.equal(obfuscatedFontReport.status, "legacy_font_suspected");

const puaReport = analyzeFontHealth("broken_cmap.pdf", "pdf", 3, "\uE001\uE002\uE003\uE004\uE005\uE006 test", new Set(["F1"]));
assert.equal(puaReport.status, "legacy_font_suspected");

const normalEngReport = analyzeFontHealth(
  "english_deed.pdf",
  "pdf",
  3,
  "This Sale Deed is executed on this twenty sixth day of December between the Vendor and the Purchaser for the residential property.",
  new Set(["Calibri"])
);
assert.equal(normalEngReport.status, "unicode_ok");

// 4. Test verified Terafont-Chandan -> Unicode Gujarati conversion
assert.equal(convertTerafontChandanToUnicode("J[RF^"), "વેચાણ");
assert.equal(convertTerafontChandanToUnicode("N:TFJ[H"), "દસ્તાવેજ");
assert.equal(convertTerafontChandanToUnicode("VDNFJFN"), "અમદાવાદ");
assert.equal(convertTerafontChandanToUnicode("AM5,"), "બોપલ");
assert.equal(convertTerafontChandanToUnicode("1F[+O/"), "ક્ષેત્રફળ");
assert.equal(convertTerafontChandanToUnicode("eF dF bF QF"), "ભ મ ખ ષ");
assert.equal(convertTerafontChandanToUnicode("!_#$&*()"), "૧૦૩૪૬૭૮૯");
assert.equal(convertTerafontChandanToUnicode("5_4$($  %,M8  WZFJTL  VÁnMlUS"), "૫૦,૪૮૪  પ્લોટ  ધરાવતી  ઔદ્યોગિક");
assert.equal(convertTerafontChandanToUnicode("tIFZ[  JrR[  HuIFDF\\  8=:84"), "ત્યારે  વચ્ચે  જગ્યામાં  ટ્રસ્ટ,");
assert.equal(convertTerafontChandanToUnicode("jIFH  wIFG[  5l`RD[  5'yYS  £FZF  Z545_4___qv"), "વ્યાજ  ધ્યાને  પશ્ચિમે  પૃથ્થક  દ્વારા  ૨૫,૫૦,૦૦૦/-");
assert.equal(convertTerafontChandanToUnicode("Z@  Zq#  £FZ"), "૨%  ૨/૩  દ્વાર");
assert.equal(convertTerafontChandanToUnicode('lS SM S[ S{ S] S} S\' S" S='), "કિ કો કે કૈ કુ કૂ કૃ ર્ક ક્ર");
assert.equal(convertTerafontToUnicode("\u00C0 \u00C9", "varun"), "ત્ય ક્ત");

// 5. Test legacy font profile detection & SHREE_GUJ_OTF Unicode exception
assert.equal(detectLegacyFontProfile("BAAAAA+KAP042"), "kap");
assert.equal(detectLegacyFontProfile("GujratiLys-030"), "gujratilys");
assert.equal(detectLegacyFontProfile("Guj__CC_Normal_SULEKH"), "sulekh_cc");
assert.equal(detectLegacyFontProfile("GKK-NORM"), "sulekh_kk");
assert.equal(detectLegacyFontProfile("AkrutiGujShyamaNormal"), "akruti");
assert.equal(detectLegacyFontProfile("TERAFONT-VARUN"), "terafont_varun");
assert.equal(detectLegacyFontProfile("SHREE_GUJ_OTF_0768"), null);

const shreeOtfReport = analyzeFontHealth(
  "shree_otf_deed.pdf",
  "pdf",
  4,
  "વેચાણ દસ્તાવેજ મોજે ગામ વટાર તાલુકા વાપી જિલ્લો વલસાડ ક્ષેત્રફળ ૧૬૭.૩૨ ચો.મી. કુલ અવેજ રૂ. ૫૦,૦૦,૦૦૦/-",
  new Set(["SHREE_GUJ_OTF_0768"])
);
assert.equal(shreeOtfReport.status, "unicode_ok");

// 6. Test verified conversions across KAP, GujratiLys 030, Sulekh GCC/GKK, and AkrutiGujShyama
assert.equal(
  convertLegacyGujaratiToUnicode("J[RF6 N:TFJ[H DMH[ UFD J8FZ 1F[+O/ RMPDLP VJ[H", "kap"),
  "વેચાણ દસ્તાવેજ મોજે ગામ વટાર ક્ષેત્રફળ ચો.મી. અવેજ"
);
assert.equal(convertLegacyGujaratiToUnicode("!#$&*() 5)4))4)))\u00ED\u00E7", "kap"), "૧૩૪૭૮૯૦ ૫૦,૦૦,૦૦૦/-");

assert.equal(
  convertLegacyGujaratiToUnicode("J[RF^ N:TFJ[H DMH[ UFD J8FZ 1F[+O/ !&*P#Z RMPDLP", "gujratilys"),
  "વેચાણ દસ્તાવેજ મોજે ગામ વટાર ક્ષેત્રફળ ૧૬૭.૩૨ ચો.મી."
);
assert.equal(convertLegacyGujaratiToUnicode("!#*(&<_", "gujratilys"), "૧૩૭૮૬૯૦");

assert.equal(
  convertLegacyGujaratiToUnicode(
    "\u00d5\u00eb\u00bf\u00e2\u00c7 \u00cas\u00c8\u00e2\u00d5\u00eb\u00c1 \u00d1\u00ed\u00c1\u00eb \u00bd\u00e2\u00d1 \u00d5\u00c3\u00e2\u00d3 \u00dc\u00eb\u00dd\u00ce\u00db 167.32 \u00bf\u00ed.\u00d1\u00e4. \u00e1\u00d5\u00eb\u00c1 #. 50,00,000/-",
    "sulekh_cc"
  ),
  "વેચાણ દસ્તાવેજ મોજે ગામ વટાર ક્ષેત્રફળ ૧૬૭.૩૨ ચો.મી. અવેજ રૂ. ૫૦,૦૦,૦૦૦/-"
);
assert.equal(
  convertLegacyGujaratiToUnicode("F \u00fc\u00bb 1234567890", "sulekh_cc"),
  "ડ્ઢ ર્કિ ૧૨૩૪૫૬૭૮૯૦"
);
assert.equal(
  convertLegacyGujaratiToUnicode("F \u00fc\u00bb $\u00bb", "sulekh_kk"),
  "ઢ્ઢ ર્કિ ંક"
);

assert.equal(
  convertLegacyGujaratiToUnicode(
    "\xb2\xc9\xe0S\xc9\xc9i\xc9 q\xbb\x6c\xc9\xc9\xb2\xc9\xe0V \xa9\xc9\xc9\xe0V\xe0 N\xc9\xc9\xa9\xc9 \xb2\xc9\xf7\xc9\xad K\xe0p\xa3\xb3 167.32 S\xc9\xc9\xe0.\xa9\xc9\xd2. +\xb2\xc9\xe0V \xaf. 50,00,000/-",
    "akruti"
  ),
  "વેચાણ દસ્તાવેજ મોજે ગામ વટાર ક્ષેત્રફળ ૧૬૭.૩૨ ચો.મી. અવેજ રૂ. ૫૦,૦૦,૦૦૦/-"
);
assert.equal(convertLegacyGujaratiToUnicode("\xccG \xcdG G\xd4 G\xd5 1234567890", "akruti"), "ર્કિ ર્કિં ર્કી ર્કીં ૧૨૩૪૫૬૭૮૯૦");

// 7. Test DOCX extraction with legacy font runs (KAP025 & GCC-NORM)
async function makeLegacyDocxBuffer(fontName, text) {
  const zip = new JSZip();
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
  <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:body><w:p><w:r><w:rPr><w:rFonts w:ascii="${fontName}" w:hAnsi="${fontName}"/></w:rPr><w:t>${text}</w:t></w:r></w:p></w:body>
  </w:document>`;
  zip.file("word/document.xml", xml);
  const u8 = await zip.generateAsync({ type: "uint8array" });
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
}
const kapDocx = await makeLegacyDocxBuffer("KAP025", "J[RF6 N:TFJ[H");
const kapDocRes = await extractDocxBlocks(kapDocx, "kap_test.docx", JSZip, "auto");
assert.equal(kapDocRes.blocks[0].text, "વેચાણ દસ્તાવેજ");

// 8. End-to-end synthetic PDF test with legacy KAP001 /BaseFont (exercises extractPdfBlocks + refineAllDiffRectsWithPdfGlyphs)
function makeSinglePagePdf(baseFont, pdfTextStr) {
  const esc = (s) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const streamBody = `BT /F1 12 Tf 72 720 Td (${esc(pdfTextStr)}) Tj ET\n`;
  const objs = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n",
    `4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /${baseFont} >> endobj\n`,
    `5 0 obj << /Length ${Buffer.byteLength(streamBody, "latin1")} >> stream\n${streamBody}endstream endobj\n`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const o of objs) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += o;
  }
  const xrefOff = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOff}\n%%EOF\n`;
  const u8 = new Uint8Array(Buffer.from(pdf, "latin1"));
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
}

const pdfOrig = makeSinglePagePdf("BAAAAA+KAP001", "J[RF6 N:TFJ[H DMH[ UFD J8FZ 1F[+O/ !#$&*() 5)4))4)))");
const pdfUpd = makeSinglePagePdf("BAAAAA+KAP001", "J[RF6 N:TFJ[H DMH[ UFD J8FZ 1F[+O/ !#$&*() 5$4))4)))");
const pdfReport = await compareDocuments(pdfOrig, "kap_orig.pdf", pdfUpd, "kap_upd.pdf", libs);
assert.equal(pdfReport.master_info.status, "unicode_ok");
assert.match(pdfReport.master_info.message, /KAP Gujarati/);
assert.equal(pdfReport.rows[0].master_text, "વેચાણ દસ્તાવેજ મોજે ગામ વટાર ક્ષેત્રફળ ૧૩૪૭૮૯૦ ૫૦,૦૦,૦૦૦");
assert.equal(pdfReport.rows[0].draft_text, "વેચાણ દસ્તાવેજ મોજે ગામ વટાર ક્ષેત્રફળ ૧૩૪૭૮૯૦ ૫૪,૦૦,૦૦૦");
assert.equal(pdfReport.summary.total_changes, 1);

// 9. Test Multi-Column & Table Cell Grouping (#3)
function makePlacedPdf(drawOps) {
  const esc = (s) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const lines = drawOps.map(
    (op) => `BT /F1 ${op.fs || 12} Tf 1 0 0 1 ${op.x} ${op.y} Tm (${esc(op.text)}) Tj ET`
  );
  const streamBody = lines.join("\n") + "\n";
  const objs = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    `5 0 obj << /Length ${Buffer.byteLength(streamBody, "latin1")} >> stream\n${streamBody}endstream endobj\n`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const o of objs) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += o;
  }
  const xrefOff = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOff}\n%%EOF\n`;
  const u8 = new Uint8Array(Buffer.from(pdf, "latin1"));
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
}

// 9a. 3-column table with header split, wrapped row 3 cell 3, and cell-tight diff rect
const tblOrig = makePlacedPdf([
  { x: 72, y: 740, text: "Payment schedule details are below" },
  { x: 72, y: 710, text: "No." }, { x: 140, y: 710, text: "Percent" }, { x: 240, y: 710, text: "Stage Description" },
  { x: 72, y: 690, text: "1." }, { x: 165, y: 690, text: "30%" }, { x: 240, y: 690, text: "On execution of sale agreement" },
  { x: 72, y: 670, text: "2." }, { x: 165, y: 670, text: "100%" }, { x: 240, y: 670, text: "Balance amount before final deed" },
  { x: 240, y: 654, text: "registration and possession handover." },
  { x: 72, y: 625, text: "4. Final clause after payment schedule." },
]);
const tblUpd = makePlacedPdf([
  { x: 72, y: 740, text: "Payment schedule details are below" },
  { x: 72, y: 710, text: "No." }, { x: 140, y: 710, text: "Percent" }, { x: 240, y: 710, text: "Stage Description" },
  { x: 72, y: 690, text: "1." }, { x: 165, y: 690, text: "35%" }, { x: 240, y: 690, text: "On execution of sale agreement" },
  { x: 72, y: 670, text: "2." }, { x: 165, y: 670, text: "100%" }, { x: 240, y: 670, text: "Balance amount before final deed" },
  { x: 240, y: 654, text: "registration and possession handover." },
  { x: 72, y: 625, text: "4. Final clause after payment schedule." },
]);
const tblReport = await compareDocuments(tblOrig, "t1.pdf", tblUpd, "t2.pdf", libs);
assert.equal(tblReport.rows[1].master_text, "No. | Percent | Stage Description");
assert.equal(tblReport.rows[2].master_text, "1. | 30% | On execution of sale agreement");
assert.equal(tblReport.rows[2].draft_text, "1. | 35% | On execution of sale agreement");
assert.equal(tblReport.rows[3].master_text, "2. | 100% | Balance amount before final deed registration and possession handover.");
assert.equal(tblReport.rows[4].master_text, "4. Final clause after payment schedule.");
assert.equal(tblReport.summary.total_changes, 1);
assert.ok(tblReport.rows[2].draft_diff_rects[0].x >= 0.24 && tblReport.rows[2].draft_diff_rects[0].w < 0.12);

// 9b. 2-column staggered-baseline prose columns (6pt staggered baselines) stay un-interleaved + North/South schedule rows stay separate
const stgPdf = makePlacedPdf([
  { x: 60, y: 740, text: "First party executes this sale deed in favor" },
  { x: 330, y: 734, text: "Second party agrees to purchase the plot and" },
  { x: 60, y: 722, text: "of the purchaser with full title guarantee." },
  { x: 330, y: 716, text: "pay all stamp duty charges on registration." },
  { x: 60, y: 680, text: "North" }, { x: 140, y: 680, text: ": Survey No. 2411." },
  { x: 60, y: 662, text: "South" }, { x: 140, y: 662, text: ": Village boundary road." },
]);
const { extractPdfBlocks } = await import("./public/engine.js");
const stgRes = await extractPdfBlocks(stgPdf, "staggered.pdf", pdfjsLib, true, "auto");
assert.equal(stgRes.blocks.length, 4);
assert.equal(stgRes.blocks[0].text, "First party executes this sale deed in favor of the purchaser with full title guarantee.");
assert.equal(stgRes.blocks[1].text, "Second party agrees to purchase the plot and pay all stamp duty charges on registration.");
assert.equal(stgRes.blocks[2].text, "North : Survey No. 2411.");
assert.equal(stgRes.blocks[3].text, "South : Village boundary road.");

// 9c. Gujarati abbreviation mid-sentence line wrap stays merged
const abbrPdf = makeSinglePagePdf(
  "BAAAAA+KAP001",
  "DMH[ UFD J8FZ4 TFP JF5L4 ÒP"
);
const abbrWrapPdf = makePlacedPdf([
  { x: 72, y: 700, text: "Property at Village Vatar, Tal. Vapi, Dist." },
  { x: 72, y: 684, text: "Valsad bearing survey no. 648 admeasuring" },
  { x: 72, y: 668, text: "167.32 sq.mt. total area and SBI M.C.L.R." },
  { x: 72, y: 652, text: "+ 2% annual interest rate." },
]);
const abbrRes = await extractPdfBlocks(abbrWrapPdf, "abbr.pdf", pdfjsLib, true, "auto");
assert.equal(abbrRes.blocks.length, 1);
assert.match(abbrRes.blocks[0].text, /Dist\. Valsad .* admeasuring 167\.32 sq\.mt\. .* M\.C\.L\.R\. \+ 2%/);

// 9d. Isolated blank-gap date fill-in line stays prose (not split with |) & pure insert backfills opposite anchor
const blankDateOrig = makePlacedPdf([
  { x: 72, y: 740, text: "DEED OF RECTIFICATION" },
  { x: 72, y: 700, text: "Samvat 2083" }, { x: 200, y: 700, text: "weekday" }, { x: 320, y: 700, text: "date   /12/2026" },
  { x: 72, y: 682, text: "English calendar day." },
  { x: 72, y: 645, text: "Executed between Setu Developers and purchaser." },
]);
const blankDateUpd = makePlacedPdf([
  { x: 72, y: 740, text: "DEED OF RECTIFICATION" },
  { x: 72, y: 700, text: "Samvat 2083 Magsar Sud 9 Friday date 18/12/2026" },
  { x: 72, y: 682, text: "English calendar day." },
  { x: 72, y: 645, text: "Added extra recital paragraph before execution." },
  { x: 72, y: 615, text: "Executed between Setu Developers and purchaser." },
]);
const blankRep = await compareDocuments(blankDateOrig, "bd1.pdf", blankDateUpd, "bd2.pdf", libs);
assert.equal(blankRep.rows[1].status, "modified");
assert.ok(!blankRep.rows[1].master_text.includes("|"));
const insItem = blankRep.change_report.find((c) => c.kind === "insert" && c.new_text.includes("Added extra"));
assert.ok(insItem && Array.isArray(insItem.master_anchor_rects) && insItem.master_anchor_rects.length > 0);

console.log("ALL PURE-BROWSER ENGINE TESTS PASSED!");
