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

const { compareDocuments, extractDocxBlocks, analyzeFontHealth, convertTerafontChandanToUnicode, convertTerafontToUnicode } = await import("./public/engine.js");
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

console.log("ALL PURE-BROWSER ENGINE TESTS PASSED!");
