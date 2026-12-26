import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const scratchVendor = "C:/Users/Admin/.gemini/antigravity/brain/c6478f0f-9b9c-42b3-97b2-6c2504db8481/scratch/vendor_build/node_modules";
const pdfjsLib = await import(pathToFileURL(path.join(scratchVendor, "pdfjs-dist/legacy/build/pdf.mjs")).href);
const JSZipModule = await import(pathToFileURL(path.join(scratchVendor, "jszip/dist/jszip.min.js")).href);
const JSZip = JSZipModule.default || globalThis.JSZip;

const { compareDocuments } = await import("./public/engine.js");
const libs = { pdfjsLib, JSZip };

// 1. Test 40-page Gujarati + English PDFs
const mPdf = fs.readFileSync("Master_Sale_Deed_40Pages.pdf");
const dPdf = fs.readFileSync("Advocate_Draft_40Pages_With_Mistakes.pdf");
const pdfReport = await compareDocuments(
  mPdf.buffer.slice(mPdf.byteOffset, mPdf.byteOffset + mPdf.byteLength),
  "Master_Sale_Deed_40Pages.pdf",
  dPdf.buffer.slice(dPdf.byteOffset, dPdf.byteOffset + dPdf.byteLength),
  "Advocate_Draft_40Pages_With_Mistakes.pdf",
  libs
);

console.log("40-Page PDF Result:", pdfReport.summary, "Elapsed ms:", pdfReport.elapsed_ms);
assert.equal(pdfReport.master_info.status, "unicode_ok");
assert.equal(pdfReport.draft_info.status, "unicode_ok");
assert.equal(pdfReport.master_info.total_pages, 40);
assert.equal(pdfReport.draft_info.total_pages, 40);
assert.ok(pdfReport.summary.identical >= 55, "Expected >= 55 identical clauses across 40 pages");
assert.ok(pdfReport.summary.high_risk_count >= 10, "Expected >= 10 high-risk alerts");
assert.ok(pdfReport.number_watchlist.length >= 15, "Expected >= 15 watchlist items");

// 2. Test 5-page Gujarati DOCX files
const mDocx = fs.readFileSync("Sample_Gujarati_Sale_Deed_5Pages.docx");
const dDocx = fs.readFileSync("Sample_Gujarati_Sale_Deed_5Pages_Edited_Draft.docx");
const docxReport = await compareDocuments(
  mDocx.buffer.slice(mDocx.byteOffset, mDocx.byteOffset + mDocx.byteLength),
  "Sample_Gujarati_Sale_Deed_5Pages.docx",
  dDocx.buffer.slice(dDocx.byteOffset, dDocx.byteOffset + dDocx.byteLength),
  "Sample_Gujarati_Sale_Deed_5Pages_Edited_Draft.docx",
  libs
);

console.log("5-Page DOCX Result:", docxReport.summary, "Elapsed ms:", docxReport.elapsed_ms);
assert.equal(docxReport.master_info.status, "unicode_ok");
assert.equal(docxReport.draft_info.status, "unicode_ok");
assert.equal(docxReport.summary.total_clauses, 43);
assert.equal(docxReport.summary.identical, 34);
assert.equal(docxReport.summary.total_changes, 9);
assert.equal(docxReport.summary.high_risk_count, 4);
assert.ok(docxReport.number_watchlist.length >= 5, "Expected >= 5 watchlist items");

console.log("ALL PURE-BROWSER ENGINE TESTS PASSED!");
