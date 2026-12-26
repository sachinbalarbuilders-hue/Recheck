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

const { compareDocuments, extractDocxBlocks } = await import("./public/engine.js");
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

console.log("ALL PURE-BROWSER ENGINE TESTS PASSED!");
