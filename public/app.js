import * as pdfjsLib from "./vendor/pdf.min.mjs";
import { compareDocuments, escapeHtml } from "./engine.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;

const form = document.getElementById("compareForm");
const masterFileInput = document.getElementById("masterFile");
const draftFileInput = document.getElementById("draftFile");
const masterDropzone = document.getElementById("masterDropzone");
const draftDropzone = document.getElementById("draftDropzone");
const masterFileName = document.getElementById("masterFileName");
const draftFileName = document.getElementById("draftFileName");
const compareBtn = document.getElementById("compareBtn");
const compareBtnLabel = compareBtn.querySelector(".btn-label");
const processingBar = document.getElementById("processingBar");
const processingStepText = document.getElementById("processingStepText");
const statusText = document.getElementById("statusText");
const errorBanner = document.getElementById("errorBanner");
const resultsSection = document.getElementById("resultsSection");
const fontDiagnostics = document.getElementById("fontDiagnostics");
const scorecardGrid = document.getElementById("scorecardGrid");
const watchlistCard = document.getElementById("watchlistCard");
const watchlistCount = document.getElementById("watchlistCount");
const watchlistBody = document.getElementById("watchlistBody");
const watchlistTbody = document.getElementById("watchlistTbody");
const toggleWatchlistBtn = document.getElementById("toggleWatchlistBtn");
const diffList = document.getElementById("diffList");
const searchInput = document.getElementById("searchInput");
const visualCompareBtn = document.getElementById("visualCompareBtn");
const printBtn = document.getElementById("printBtn");

const pdfModal = document.getElementById("pdfModal");
const pdfModalTitle = document.getElementById("pdfModalTitle");
const pdfModalSub = document.getElementById("pdfModalSub");
const pdfModeTabs = document.getElementById("pdfModeTabs");
const pdfOverlayModeBtn = document.getElementById("pdfOverlayModeBtn");
const pdfSyncPagesChk = document.getElementById("pdfSyncPagesChk");
const pdfCloseBtn = document.getElementById("pdfCloseBtn");
const pdfClauseStrip = document.getElementById("pdfClauseStrip");
const pdfClauseOrigHtml = document.getElementById("pdfClauseOrigHtml");
const pdfClauseUpdHtml = document.getElementById("pdfClauseUpdHtml");
const pdfModalStatus = document.getElementById("pdfModalStatus");
const pdfSideBySide = document.getElementById("pdfSideBySide");
const pdfOverlayWrap = document.getElementById("pdfOverlayWrap");

const pdfOrigPrevBtn = document.getElementById("pdfOrigPrevBtn");
const pdfOrigNextBtn = document.getElementById("pdfOrigNextBtn");
const pdfOrigPageInput = document.getElementById("pdfOrigPageInput");
const pdfOrigTotal = document.getElementById("pdfOrigTotal");
const pdfOrigScroll = document.getElementById("pdfOrigScroll");
const pdfOrigStage = document.getElementById("pdfOrigStage");
const pdfOrigCanvas = document.getElementById("pdfOrigCanvas");
const pdfOrigHl = document.getElementById("pdfOrigHl");
const pdfOrigMsg = document.getElementById("pdfOrigMsg");

const pdfUpdPrevBtn = document.getElementById("pdfUpdPrevBtn");
const pdfUpdNextBtn = document.getElementById("pdfUpdNextBtn");
const pdfUpdPageInput = document.getElementById("pdfUpdPageInput");
const pdfUpdTotal = document.getElementById("pdfUpdTotal");
const pdfUpdScroll = document.getElementById("pdfUpdScroll");
const pdfUpdStage = document.getElementById("pdfUpdStage");
const pdfUpdCanvas = document.getElementById("pdfUpdCanvas");
const pdfUpdHl = document.getElementById("pdfUpdHl");
const pdfUpdMsg = document.getElementById("pdfUpdMsg");

const pdfOverlayPagesLabel = document.getElementById("pdfOverlayPagesLabel");
const pdfOverlayCanvas = document.getElementById("pdfOverlayCanvas");
const pdfOvPrevBtn = document.getElementById("pdfOvPrevBtn");
const pdfOvNextBtn = document.getElementById("pdfOvNextBtn");

let lastReport = null;
let currentFilter = "changes";
let droppedMasterFile = null;
let droppedDraftFile = null;

const pdfViewState = {
  masterBuf: null,
  draftBuf: null,
  masterIsPdf: false,
  draftIsPdf: false,
  masterDoc: null,
  draftDoc: null,
  origPage: 1,
  updPage: 1,
  mode: "side",
  activeRow: null,
  origRenderTask: null,
  updRenderTask: null,
  renderToken: 0,
};

const CATEGORY_META = {
  clause_alert: { label: "CLAUSE ALERT", tagClass: "tag-alert", rowClass: "diff-row-alert" },
  deleted_clause: { label: "DELETED", tagClass: "tag-alert", rowClass: "diff-row-alert" },
  added_clause: { label: "ADDED", tagClass: "tag-added", rowClass: "diff-row-added" },
  data_change: { label: "DATA UPDATE", tagClass: "tag-data", rowClass: "diff-row-data" },
  identical: { label: "IDENTICAL", tagClass: "tag-equal", rowClass: "diff-row-equal" },
};

function isAllowedFile(file) {
  return Boolean(file && file.name && /\.(pdf|docx)$/i.test(file.name));
}

function updateFileDisplay(labelEl, file, fallbackText) {
  if (file) {
    labelEl.textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
    labelEl.classList.add("has-file");
  } else {
    labelEl.textContent = fallbackText;
    labelEl.classList.remove("has-file");
  }
}

function wireDropzone(dropzoneEl, onFileSelected) {
  ["dragenter", "dragover"].forEach((evt) => {
    dropzoneEl.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzoneEl.classList.add("drag-over");
    });
  });

  ["dragleave", "drop"].forEach((evt) => {
    dropzoneEl.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzoneEl.classList.remove("drag-over");
    });
  });

  dropzoneEl.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (!isAllowedFile(file)) {
      showError("Only .pdf and .docx files are supported.");
      return;
    }
    errorBanner.style.display = "none";
    onFileSelected(file);
  });
}

window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

function clampTooltipPopup(tipEl) {
  const popup = tipEl.querySelector(".tip-popup");
  if (!popup) return;
  popup.style.left = "0px";
  popup.style.right = "auto";
  const rect = popup.getBoundingClientRect();
  if (rect.right > window.innerWidth - 12) {
    popup.style.left = "auto";
    popup.style.right = "0px";
  }
}

document.querySelectorAll(".opt-tip").forEach((tipEl) => {
  const btn = tipEl.querySelector(".tip-btn");
  if (!btn) return;
  const syncExpanded = (open) => {
    tipEl.classList.toggle("is-open", open);
    btn.setAttribute("aria-expanded", String(open));
    if (open) clampTooltipPopup(tipEl);
  };
  tipEl.addEventListener("mouseenter", () => clampTooltipPopup(tipEl));
  btn.addEventListener("focus", () => clampTooltipPopup(tipEl));
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const next = !tipEl.classList.contains("is-open");
    document.querySelectorAll(".opt-tip.is-open").forEach((other) => {
      other.classList.remove("is-open");
      other.querySelector(".tip-btn")?.setAttribute("aria-expanded", "false");
    });
    syncExpanded(next);
  });
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".opt-tip")) {
    document.querySelectorAll(".opt-tip.is-open").forEach((tip) => {
      tip.classList.remove("is-open");
      tip.querySelector(".tip-btn")?.setAttribute("aria-expanded", "false");
    });
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    document.querySelectorAll(".opt-tip.is-open").forEach((tip) => {
      tip.classList.remove("is-open");
      tip.querySelector(".tip-btn")?.setAttribute("aria-expanded", "false");
    });
    if (pdfModal.style.display !== "none") {
      closePdfModal();
    }
  }
});

masterFileInput.addEventListener("change", () => {
  const f = masterFileInput.files[0] || null;
  droppedMasterFile = null;
  updateFileDisplay(masterFileName, f, "No file selected (or drop file here)");
  if (f) errorBanner.style.display = "none";
});

draftFileInput.addEventListener("change", () => {
  const f = draftFileInput.files[0] || null;
  droppedDraftFile = null;
  updateFileDisplay(draftFileName, f, "No file selected (or drop file here)");
  if (f) errorBanner.style.display = "none";
});

wireDropzone(masterDropzone, (file) => {
  droppedMasterFile = file;
  masterFileInput.value = "";
  updateFileDisplay(masterFileName, file, "No file selected (or drop file here)");
});

wireDropzone(draftDropzone, (file) => {
  droppedDraftFile = file;
  draftFileInput.value = "";
  updateFileDisplay(draftFileName, file, "No file selected (or drop file here)");
});

toggleWatchlistBtn.addEventListener("click", () => {
  const hidden = watchlistBody.style.display === "none";
  watchlistBody.style.display = hidden ? "block" : "none";
  toggleWatchlistBtn.textContent = hidden ? "Hide" : "Show";
});

document.getElementById("filterPills").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-filter]");
  if (!btn) return;
  currentFilter = btn.dataset.filter;
  document.querySelectorAll("#filterPills .tab").forEach((p) => p.classList.remove("active"));
  btn.classList.add("active");
  renderRows();
});

searchInput.addEventListener("input", () => renderRows());

printBtn.addEventListener("click", () => window.print());

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorBanner.style.display = "none";

  const selectedMaster = droppedMasterFile || masterFileInput.files[0] || null;
  const selectedDraft = droppedDraftFile || draftFileInput.files[0] || null;

  if (!selectedMaster) {
    showError("Please select the Original Document (.pdf or .docx) file.");
    return;
  }
  if (!selectedDraft) {
    showError("Please select the Updated Document (.pdf or .docx) file.");
    return;
  }

  compareBtn.disabled = true;
  compareBtn.classList.add("is-loading");
  if (compareBtnLabel) compareBtnLabel.textContent = "Comparing…";
  processingStepText.textContent = "Reading pages & aligning clauses in browser…";
  processingBar.style.display = "block";
  statusText.textContent = "Processing documents locally…";

  // Yield a frame so the browser paints the spinner and progress bar before heavy parsing starts
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

  try {
    const [masterBuf, draftBuf] = await Promise.all([
      selectedMaster.arrayBuffer(),
      selectedDraft.arrayBuffer(),
    ]);

    processingStepText.textContent = "Extracting text & comparing clauses…";

    await resetPdfViewerState(
      masterBuf,
      /\.pdf$/i.test(selectedMaster.name),
      draftBuf,
      /\.pdf$/i.test(selectedDraft.name)
    );

    const data = await compareDocuments(
      masterBuf.slice(0),
      selectedMaster.name,
      draftBuf.slice(0),
      selectedDraft.name,
      { pdfjsLib, JSZip: window.JSZip },
      {
        stripHeaders: document.getElementById("stripHeadersChk").checked,
        ignoreDigitScript: document.getElementById("ignoreDigitScriptChk").checked,
        terafontMode: document.getElementById("terafontAutoChk").checked ? "auto" : "off",
      }
    );

    lastReport = data;
    renderReport(data);
    statusText.textContent = `Done in ${data.elapsed_ms} ms (processed locally in browser)`;
  } catch (err) {
    showError(`Could not process document: ${err.message}`);
    statusText.textContent = "Processed in your browser — files never leave your device and are never stored.";
  } finally {
    compareBtn.disabled = false;
    compareBtn.classList.remove("is-loading");
    if (compareBtnLabel) compareBtnLabel.textContent = "Compare Documents";
    processingBar.style.display = "none";
  }
});

function showError(msg) {
  errorBanner.textContent = msg;
  errorBanner.style.display = "block";
  errorBanner.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function diagClass(status) {
  if (status === "unicode_ok") return "diag-ok";
  if (status === "legacy_font_suspected") return "diag-warn";
  return "diag-bad";
}

function renderReport(data) {
  resultsSection.style.display = "block";

  const mInfo = data.master_info;
  const dInfo = data.draft_info;
  fontDiagnostics.innerHTML = [
    { label: "Original", info: mInfo },
    { label: "Updated", info: dInfo },
  ]
    .map(
      ({ label, info }) => `
      <div class="diag-item ${diagClass(info.status)}">
        <strong>${escapeHtml(label)}:</strong> ${escapeHtml(info.filename)} &mdash; ${escapeHtml(info.message)}
      </div>`
    )
    .join("");

  if (mInfo.status !== "unicode_ok" || dInfo.status !== "unicode_ok") {
    showError(
      "Warning: One or both PDFs do not contain clean Unicode text (legacy Gujarati font, scanned image, or Print-to-PDF encoding). Comparison output below may show garbled characters."
    );
  }

  const s = data.summary;
  scorecardGrid.innerHTML = `
    <span class="summary-item ${s.high_risk_count > 0 ? "summary-alert" : "summary-ok"}">
      <strong>High-Risk Alerts:</strong> ${s.high_risk_count}
    </span>
    <span class="summary-item"><strong>Data / Numbers:</strong> ${s.data_change}</span>
    <span class="summary-item summary-ok"><strong>Identical:</strong> ${s.identical}</span>
    <span class="summary-item"><strong>Total Clauses:</strong> ${s.total_clauses}</span>
    <span class="summary-item"><strong>Pages (Original / Updated):</strong> ${mInfo.total_pages} / ${dInfo.total_pages}</span>
  `;

  document.getElementById("cntChanges").textContent = s.total_changes;
  document.getElementById("cntAlerts").textContent = s.high_risk_count;
  document.getElementById("cntData").textContent = s.data_change;
  document.getElementById("cntAll").textContent = s.total_clauses;

  currentFilter = "changes";
  document.querySelectorAll("#filterPills .tab").forEach((p) => {
    p.classList.toggle("active", p.dataset.filter === currentFilter);
  });

  const wl = data.number_watchlist || [];
  watchlistCount.textContent = wl.length;
  if (wl.length > 0) {
    watchlistCard.style.display = "block";
    watchlistTbody.innerHTML = wl
      .map(
        (w) => `
        <tr>
          <td><strong>Page ${escapeHtml(w.master_page)}</strong> &rarr; <strong>Page ${escapeHtml(w.draft_page)}</strong></td>
          <td><del class="diff-del">${escapeHtml(w.master)}</del></td>
          <td><ins class="diff-ins">${escapeHtml(w.draft)}</ins></td>
          <td>${escapeHtml(w.snippet)}</td>
          <td><button type="button" class="btn btn-sm jump-btn" data-row="${w.row_id}">Go</button></td>
        </tr>`
      )
      .join("");
  } else {
    watchlistCard.style.display = "none";
    watchlistTbody.innerHTML = "";
  }

  const anyPdf = pdfViewState.masterIsPdf || pdfViewState.draftIsPdf;
  visualCompareBtn.style.display = anyPdf ? "inline-flex" : "none";

  renderRows();
}

watchlistTbody.addEventListener("click", (e) => {
  const btn = e.target.closest(".jump-btn");
  if (!btn) return;
  const rowId = btn.dataset.row;
  const el = document.getElementById(`diff-row-${rowId}`);
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.style.outline = "2px solid #1b365d";
    setTimeout(() => (el.style.outline = ""), 1800);
  }
});

function renderRows() {
  if (!lastReport) return;
  const query = searchInput.value.trim().toLowerCase();

  const filtered = (lastReport.rows || []).filter((r) => {
    if (currentFilter === "changes" && r.category === "identical") return false;
    if (
      currentFilter === "alerts" &&
      !["clause_alert", "added_clause", "deleted_clause"].includes(r.category)
    ) {
      return false;
    }
    if (currentFilter === "data" && r.category !== "data_change") return false;
    if (query) {
      const hay = `${r.master_text} ${r.draft_text} ${r.notes}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    diffList.innerHTML =
      currentFilter === "changes" && !query
        ? '<div class="empty-state">No differences found. Both documents match 100%.</div>'
        : '<div class="empty-state">No clauses match the current filter.</div>';
    return;
  }

  const anyPdf = pdfViewState.masterIsPdf || pdfViewState.draftIsPdf;
  const rowsHtml = filtered
    .map((r) => {
      const meta = CATEGORY_META[r.category] || { label: r.category, tagClass: "", rowClass: "" };
      const canViewPdf =
        anyPdf &&
        ((pdfViewState.masterIsPdf && parseFirstPage(r.master_page)) ||
          (pdfViewState.draftIsPdf && parseFirstPage(r.draft_page)));
      const pdfBtnHtml = canViewPdf
        ? `<button type="button" class="btn btn-sm view-pdf-btn" data-row="${r.row_id}">View PDF</button>`
        : "";
      return `
      <tr class="${meta.rowClass}" id="diff-row-${r.row_id}">
        <td class="diff-meta-cell">
          <div class="tag ${meta.tagClass}">${escapeHtml(meta.label)}</div>
          <div class="meta-pages">
            <span class="page-pill">Orig Page ${escapeHtml(r.master_page)}</span>
            <span class="page-arrow">&rarr;</span>
            <span class="page-pill">Upd Page ${escapeHtml(r.draft_page)}</span>
          </div>
          <div class="meta-clause">Clause #${r.row_id}</div>
          <div class="meta-note">${escapeHtml(r.notes)}</div>
          ${pdfBtnHtml}
        </td>
        <td class="diff-text-cell" lang="gu" data-label="Original Document (Page ${escapeHtml(r.master_page)})">${r.master_html}</td>
        <td class="diff-text-cell" lang="gu" data-label="Updated Document (Page ${escapeHtml(r.draft_page)})">${r.draft_html}</td>
      </tr>`;
    })
    .join("");

  diffList.innerHTML = `
    <table class="diff-table">
      <thead>
        <tr>
          <th style="width:170px;">Status &amp; Page</th>
          <th>Original Document</th>
          <th>Updated Document</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>`;
}

function parseFirstPage(pageLabel) {
  const m = String(pageLabel || "").match(/\d+/);
  return m ? parseInt(m[0], 10) : null;
}

async function resetPdfViewerState(masterBuf, masterIsPdf, draftBuf, draftIsPdf) {
  if (pdfViewState.masterDoc) {
    try {
      await pdfViewState.masterDoc.destroy();
    } catch {}
  }
  if (pdfViewState.draftDoc) {
    try {
      await pdfViewState.draftDoc.destroy();
    } catch {}
  }
  pdfViewState.masterBuf = masterIsPdf ? masterBuf : null;
  pdfViewState.draftBuf = draftIsPdf ? draftBuf : null;
  pdfViewState.masterIsPdf = masterIsPdf;
  pdfViewState.draftIsPdf = draftIsPdf;
  pdfViewState.masterDoc = null;
  pdfViewState.draftDoc = null;
  pdfViewState.origPage = 1;
  pdfViewState.updPage = 1;
  pdfViewState.mode = "side";
  pdfViewState.activeRow = null;
}

async function ensurePdfDoc(side) {
  const isOrig = side === "orig";
  const docKey = isOrig ? "masterDoc" : "draftDoc";
  const bufKey = isOrig ? "masterBuf" : "draftBuf";
  if (pdfViewState[docKey]) return pdfViewState[docKey];
  const buf = pdfViewState[bufKey];
  if (!buf) return null;
  const task = pdfjsLib.getDocument({
    data: new Uint8Array(buf.slice(0)),
    useSystemFonts: true,
    disableFontFace: false,
  });
  pdfViewState[docKey] = await task.promise;
  return pdfViewState[docKey];
}

function setModalMode(mode) {
  const canOverlay = pdfViewState.masterIsPdf && pdfViewState.draftIsPdf;
  pdfViewState.mode = mode === "overlay" && canOverlay ? "overlay" : "side";
  pdfModeTabs.querySelectorAll(".tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.mode === pdfViewState.mode);
  });
  pdfSideBySide.style.display = pdfViewState.mode === "side" ? "grid" : "none";
  pdfOverlayWrap.style.display = pdfViewState.mode === "overlay" ? "flex" : "none";
}

function renderHighlightBoxes(hlEl, scrollEl, rects, pageNum, category) {
  hlEl.innerHTML = "";
  if (!Array.isArray(rects) || rects.length === 0) return;
  const pageRects = rects.filter((r) => r.page === pageNum);
  if (pageRects.length === 0) return;

  const extraClass =
    category === "deleted_clause" || category === "clause_alert"
      ? "is-del"
      : category === "added_clause"
        ? "is-ins"
        : "";

  for (const r of pageRects) {
    const box = document.createElement("div");
    box.className = `pdf-hl-box ${extraClass}`.trim();
    box.style.left = `${(r.x * 100).toFixed(3)}%`;
    box.style.top = `${(r.y * 100).toFixed(3)}%`;
    box.style.width = `${(r.w * 100).toFixed(3)}%`;
    box.style.height = `${(r.h * 100).toFixed(3)}%`;
    hlEl.appendChild(box);
  }

  requestAnimationFrame(() => {
    const first = hlEl.firstElementChild;
    if (first && scrollEl) {
      const top = first.offsetTop;
      scrollEl.scrollTo({ top: Math.max(0, top - 60), behavior: "smooth" });
    }
  });
}

async function renderSinglePdfPane(side, pageNum, token) {
  const isOrig = side === "orig";
  const stageEl = isOrig ? pdfOrigStage : pdfUpdStage;
  const canvasEl = isOrig ? pdfOrigCanvas : pdfUpdCanvas;
  const hlEl = isOrig ? pdfOrigHl : pdfUpdHl;
  const msgEl = isOrig ? pdfOrigMsg : pdfUpdMsg;
  const scrollEl = isOrig ? pdfOrigScroll : pdfUpdScroll;
  const inputEl = isOrig ? pdfOrigPageInput : pdfUpdPageInput;
  const totalEl = isOrig ? pdfOrigTotal : pdfUpdTotal;
  const prevBtn = isOrig ? pdfOrigPrevBtn : pdfUpdPrevBtn;
  const nextBtn = isOrig ? pdfOrigNextBtn : pdfUpdNextBtn;
  const hasPdf = isOrig ? pdfViewState.masterIsPdf : pdfViewState.draftIsPdf;

  hlEl.innerHTML = "";
  if (!hasPdf) {
    stageEl.style.display = "none";
    msgEl.style.display = "block";
    msgEl.textContent = "This document is a Word (.docx) file. Inspect its text diff above, or compare against the PDF on the other pane.";
    totalEl.textContent = "—";
    inputEl.value = 1;
    inputEl.disabled = true;
    prevBtn.disabled = true;
    nextBtn.disabled = true;
    return;
  }

  stageEl.style.display = "inline-block";
  msgEl.style.display = "none";
  inputEl.disabled = false;

  const doc = await ensurePdfDoc(side);
  if (!doc || token !== pdfViewState.renderToken) return;

  const clamped = Math.max(1, Math.min(doc.numPages, pageNum));
  if (isOrig) pdfViewState.origPage = clamped;
  else pdfViewState.updPage = clamped;

  totalEl.textContent = String(doc.numPages);
  inputEl.max = String(doc.numPages);
  inputEl.value = String(clamped);
  prevBtn.disabled = clamped <= 1;
  nextBtn.disabled = clamped >= doc.numPages;

  const taskKey = isOrig ? "origRenderTask" : "updRenderTask";
  if (pdfViewState[taskKey]) {
    try {
      pdfViewState[taskKey].cancel();
    } catch {}
    pdfViewState[taskKey] = null;
  }

  const page = await doc.getPage(clamped);
  if (token !== pdfViewState.renderToken) return;

  const scale = Math.min(2.0, Math.max(1.4, window.devicePixelRatio || 1.5));
  const viewport = page.getViewport({ scale });
  canvasEl.width = Math.floor(viewport.width);
  canvasEl.height = Math.floor(viewport.height);
  const ctx = canvasEl.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvasEl.width, canvasEl.height);

  const renderTask = page.render({ canvasContext: ctx, viewport });
  pdfViewState[taskKey] = renderTask;
  try {
    await renderTask.promise;
  } catch (err) {
    if (err?.name === "RenderingCancelledException") return;
    throw err;
  } finally {
    if (pdfViewState[taskKey] === renderTask) pdfViewState[taskKey] = null;
  }
  if (token !== pdfViewState.renderToken) return;

  const row = pdfViewState.activeRow;
  if (row) {
    const rects = isOrig ? row.master_rects : row.draft_rects;
    renderHighlightBoxes(hlEl, scrollEl, rects, clamped, row.category);
  }
}

async function renderOverlayView(token) {
  if (!pdfViewState.masterIsPdf || !pdfViewState.draftIsPdf) return;
  const [mDoc, dDoc] = await Promise.all([ensurePdfDoc("orig"), ensurePdfDoc("upd")]);
  if (!mDoc || !dDoc || token !== pdfViewState.renderToken) return;

  const p1Num = Math.max(1, Math.min(mDoc.numPages, pdfViewState.origPage));
  const p2Num = Math.max(1, Math.min(dDoc.numPages, pdfViewState.updPage));
  pdfViewState.origPage = p1Num;
  pdfViewState.updPage = p2Num;
  pdfOverlayPagesLabel.textContent = `Original p.${p1Num} / ${mDoc.numPages} vs Updated p.${p2Num} / ${dDoc.numPages}`;
  pdfOvPrevBtn.disabled = p1Num <= 1 && p2Num <= 1;
  pdfOvNextBtn.disabled = p1Num >= mDoc.numPages && p2Num >= dDoc.numPages;

  const [p1, p2] = await Promise.all([mDoc.getPage(p1Num), dDoc.getPage(p2Num)]);
  if (token !== pdfViewState.renderToken) return;

  const scale = 1.5;
  const vp1 = p1.getViewport({ scale });
  const vp2 = p2.getViewport({ scale });
  const w = Math.max(Math.floor(vp1.width), Math.floor(vp2.width));
  const h = Math.max(Math.floor(vp1.height), Math.floor(vp2.height));

  const c1 = document.createElement("canvas");
  const c2 = document.createElement("canvas");
  c1.width = w;
  c1.height = h;
  c2.width = w;
  c2.height = h;

  const ctx1 = c1.getContext("2d", { willReadFrequently: true });
  const ctx2 = c2.getContext("2d", { willReadFrequently: true });
  ctx1.fillStyle = "#ffffff";
  ctx1.fillRect(0, 0, w, h);
  ctx2.fillStyle = "#ffffff";
  ctx2.fillRect(0, 0, w, h);

  await Promise.all([
    p1.render({ canvasContext: ctx1, viewport: vp1 }).promise,
    p2.render({ canvasContext: ctx2, viewport: vp2 }).promise,
  ]);
  if (token !== pdfViewState.renderToken) return;

  const d1 = ctx1.getImageData(0, 0, w, h).data;
  const d2 = ctx2.getImageData(0, 0, w, h).data;

  pdfOverlayCanvas.width = w;
  pdfOverlayCanvas.height = h;
  const outCtx = pdfOverlayCanvas.getContext("2d");
  const outImg = outCtx.createImageData(w, h);
  const out = outImg.data;

  for (let i = 0; i < d1.length; i += 4) {
    const ink1 = 255 - (d1[i] * 0.299 + d1[i + 1] * 0.587 + d1[i + 2] * 0.114);
    const ink2 = 255 - (d2[i] * 0.299 + d2[i + 1] * 0.587 + d2[i + 2] * 0.114);
    const diff = ink1 - ink2;

    if (ink1 < 20 && ink2 < 20) {
      out[i] = 255;
      out[i + 1] = 255;
      out[i + 2] = 255;
      out[i + 3] = 255;
    } else if (Math.abs(diff) <= 28) {
      const gray = Math.round(255 - ((ink1 + ink2) * 0.5) * 0.28);
      out[i] = gray;
      out[i + 1] = gray;
      out[i + 2] = gray;
      out[i + 3] = 255;
    } else if (diff > 28) {
      const t = Math.min(1, diff / 180);
      out[i] = Math.round(255 - t * 55);
      out[i + 1] = Math.round(255 - t * 220);
      out[i + 2] = Math.round(255 - t * 220);
      out[i + 3] = 255;
    } else {
      const t = Math.min(1, -diff / 180);
      out[i] = Math.round(255 - t * 235);
      out[i + 1] = Math.round(255 - t * 160);
      out[i + 2] = Math.round(255 - t * 40);
      out[i + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
}

async function refreshPdfModal() {
  const token = ++pdfViewState.renderToken;
  pdfModalStatus.style.display = "none";
  try {
    if (pdfViewState.mode === "overlay") {
      await renderOverlayView(token);
    } else {
      await Promise.all([
        renderSinglePdfPane("orig", pdfViewState.origPage, token),
        renderSinglePdfPane("upd", pdfViewState.updPage, token),
      ]);
    }
  } catch (err) {
    if (token === pdfViewState.renderToken) {
      pdfModalStatus.textContent = `Could not render PDF page: ${err.message}`;
      pdfModalStatus.style.display = "block";
    }
  }
}

async function openPdfModal(row = null) {
  pdfViewState.activeRow = row;
  if (row) {
    const p1 = parseFirstPage(row.master_page) || parseFirstPage(row.draft_page) || 1;
    const p2 = parseFirstPage(row.draft_page) || parseFirstPage(row.master_page) || 1;
    pdfViewState.origPage = p1;
    pdfViewState.updPage = p2;
    pdfModalTitle.textContent = `Visual PDF Comparison — Clause #${row.row_id}`;
    pdfModalSub.textContent = `Orig p.${row.master_page} → Upd p.${row.draft_page} (rendered from embedded fonts)`;
    pdfClauseOrigHtml.innerHTML = row.master_html;
    pdfClauseUpdHtml.innerHTML = row.draft_html;
    pdfClauseStrip.style.display = "grid";
  } else {
    pdfModalTitle.textContent = "Visual PDF Comparison";
    pdfModalSub.textContent = "Rendered directly from embedded PDF fonts";
    pdfClauseStrip.style.display = "none";
  }

  const canOverlay = pdfViewState.masterIsPdf && pdfViewState.draftIsPdf;
  pdfOverlayModeBtn.disabled = !canOverlay;
  pdfOverlayModeBtn.title = canOverlay ? "" : "Overlay Diff requires both documents to be PDFs";
  setModalMode(pdfViewState.mode);

  pdfModal.style.display = "flex";
  document.body.style.overflow = "hidden";
  await refreshPdfModal();
}

function closePdfModal() {
  pdfViewState.renderToken++;
  if (pdfViewState.origRenderTask) {
    try { pdfViewState.origRenderTask.cancel(); } catch {}
    pdfViewState.origRenderTask = null;
  }
  if (pdfViewState.updRenderTask) {
    try { pdfViewState.updRenderTask.cancel(); } catch {}
    pdfViewState.updRenderTask = null;
  }
  pdfModal.style.display = "none";
  document.body.style.overflow = "";
}

visualCompareBtn.addEventListener("click", () => openPdfModal(null));
pdfCloseBtn.addEventListener("click", closePdfModal);
pdfModal.addEventListener("click", (e) => {
  if (e.target === pdfModal) closePdfModal();
});

diffList.addEventListener("click", (e) => {
  const btn = e.target.closest(".view-pdf-btn");
  if (!btn || !lastReport) return;
  const rowId = parseInt(btn.dataset.row, 10);
  const row = (lastReport.rows || []).find((r) => r.row_id === rowId);
  if (row) openPdfModal(row);
});

pdfModeTabs.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-mode]");
  if (!btn || btn.disabled) return;
  setModalMode(btn.dataset.mode);
  refreshPdfModal();
});

function stepModalPage(side, delta) {
  const sync = pdfSyncPagesChk.checked;
  if (side === "orig" || sync) pdfViewState.origPage = Math.max(1, pdfViewState.origPage + delta);
  if (side === "upd" || sync) pdfViewState.updPage = Math.max(1, pdfViewState.updPage + delta);
  refreshPdfModal();
}

pdfOrigPrevBtn.addEventListener("click", () => stepModalPage("orig", -1));
pdfOrigNextBtn.addEventListener("click", () => stepModalPage("orig", 1));
pdfUpdPrevBtn.addEventListener("click", () => stepModalPage("upd", -1));
pdfUpdNextBtn.addEventListener("click", () => stepModalPage("upd", 1));
pdfOvPrevBtn.addEventListener("click", () => {
  pdfViewState.origPage = Math.max(1, pdfViewState.origPage - 1);
  pdfViewState.updPage = Math.max(1, pdfViewState.updPage - 1);
  refreshPdfModal();
});
pdfOvNextBtn.addEventListener("click", () => {
  pdfViewState.origPage += 1;
  pdfViewState.updPage += 1;
  refreshPdfModal();
});

pdfOrigPageInput.addEventListener("change", () => {
  const val = parseInt(pdfOrigPageInput.value, 10);
  if (!Number.isFinite(val)) return;
  const delta = val - pdfViewState.origPage;
  pdfViewState.origPage = Math.max(1, val);
  if (pdfSyncPagesChk.checked) pdfViewState.updPage = Math.max(1, pdfViewState.updPage + delta);
  refreshPdfModal();
});

pdfUpdPageInput.addEventListener("change", () => {
  const val = parseInt(pdfUpdPageInput.value, 10);
  if (!Number.isFinite(val)) return;
  const delta = val - pdfViewState.updPage;
  pdfViewState.updPage = Math.max(1, val);
  if (pdfSyncPagesChk.checked) pdfViewState.origPage = Math.max(1, pdfViewState.origPage + delta);
  refreshPdfModal();
});
