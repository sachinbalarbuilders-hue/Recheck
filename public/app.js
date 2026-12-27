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
const reopenPdfBtn = document.getElementById("reopenPdfBtn");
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
const pdfPrevChangeBtn = document.getElementById("pdfPrevChangeBtn");
const pdfNextChangeBtn = document.getElementById("pdfNextChangeBtn");
const pdfToggleSidebarBtn = document.getElementById("pdfToggleSidebarBtn");
const pdfHideSidebarBtn = document.getElementById("pdfHideSidebarBtn");
const pdfSidebarToggleCount = document.getElementById("pdfSidebarToggleCount");
const pdfSideBySide = document.getElementById("pdfSideBySide");
const pdfChangeCount = document.getElementById("pdfChangeCount");
const pdfChangeSearch = document.getElementById("pdfChangeSearch");
const pdfChangeList = document.getElementById("pdfChangeList");
const pdfSyncPagesChk = document.getElementById("pdfSyncPagesChk");
const pdfCloseBtn = document.getElementById("pdfCloseBtn");
const pdfModalStatus = document.getElementById("pdfModalStatus");

const pdfOrigPageInput = document.getElementById("pdfOrigPageInput");
const pdfOrigTotal = document.getElementById("pdfOrigTotal");
const pdfOrigScroll = document.getElementById("pdfOrigScroll");
const pdfOrigPages = document.getElementById("pdfOrigPages");
const pdfOrigMsg = document.getElementById("pdfOrigMsg");
const pdfOrigZoomBar = document.getElementById("pdfOrigZoomBar");
const pdfOrigZoomSelect = document.getElementById("pdfOrigZoomSelect");
const pdfOrigZoomOut = document.getElementById("pdfOrigZoomOut");
const pdfOrigZoomIn = document.getElementById("pdfOrigZoomIn");
const pdfOrigFileLabel = document.getElementById("pdfOrigFileLabel");

const pdfUpdPageInput = document.getElementById("pdfUpdPageInput");
const pdfUpdTotal = document.getElementById("pdfUpdTotal");
const pdfUpdScroll = document.getElementById("pdfUpdScroll");
const pdfUpdPages = document.getElementById("pdfUpdPages");
const pdfUpdMsg = document.getElementById("pdfUpdMsg");
const pdfUpdZoomBar = document.getElementById("pdfUpdZoomBar");
const pdfUpdZoomSelect = document.getElementById("pdfUpdZoomSelect");
const pdfUpdZoomOut = document.getElementById("pdfUpdZoomOut");
const pdfUpdZoomIn = document.getElementById("pdfUpdZoomIn");
const pdfUpdFileLabel = document.getElementById("pdfUpdFileLabel");

let lastReport = null;
let currentFilter = "changes";
let droppedMasterFile = null;
let droppedDraftFile = null;

function createSideState() {
  return {
    buf: null,
    isPdf: false,
    doc: null,
    builtDoc: null,
    slots: [],
    observer: null,
    currentPage: 1,
    expectedScrollTop: null,
    ignoreSyncUntil: 0,
    zoom: 1.0,
  };
}

const pdfViewState = {
  orig: createSideState(),
  upd: createSideState(),
  activeChange: null,
  sessionToken: 0,
  syncOrigTop: 0,
  syncUpdTop: 0,
  syncOrigLeft: 0,
  syncUpdLeft: 0,
};

function captureSyncAnchor() {
  pdfViewState.syncOrigTop = pdfOrigScroll.scrollTop;
  pdfViewState.syncUpdTop = pdfUpdScroll.scrollTop;
  pdfViewState.syncOrigLeft = pdfOrigScroll.scrollLeft;
  pdfViewState.syncUpdLeft = pdfUpdScroll.scrollLeft;
}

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
    const hasPdf = pdfViewState.orig.isPdf || pdfViewState.upd.isPdf;
    if (hasPdf) {
      resultsSection.style.display = "none";
      reopenPdfBtn.style.display = "inline-flex";
      const cnt = (data.change_report || []).length;
      statusText.textContent = `Done in ${data.elapsed_ms} ms (${cnt} change${cnt === 1 ? "" : "s"} found)`;
      const firstChange = (data.change_report || [])[0] || null;
      await openPdfModal(firstChange);
    } else {
      reopenPdfBtn.style.display = "none";
      renderReport(data);
      statusText.textContent = `Done in ${data.elapsed_ms} ms (processed locally in browser)`;
    }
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

  const anyPdf = pdfViewState.orig.isPdf || pdfViewState.upd.isPdf;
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

  const anyPdf = pdfViewState.orig.isPdf || pdfViewState.upd.isPdf;
  const rowsHtml = filtered
    .map((r) => {
      const meta = CATEGORY_META[r.category] || { label: r.category, tagClass: "", rowClass: "" };
      const canViewPdf =
        anyPdf &&
        ((pdfViewState.orig.isPdf && parseFirstPage(r.master_page)) ||
          (pdfViewState.upd.isPdf && parseFirstPage(r.draft_page)));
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

function getSideDom(sideKey) {
  if (sideKey === "orig") {
    return {
      scrollEl: pdfOrigScroll,
      pagesEl: pdfOrigPages,
      msgEl: pdfOrigMsg,
      inputEl: pdfOrigPageInput,
      totalEl: pdfOrigTotal,
    };
  }
  return {
    scrollEl: pdfUpdScroll,
    pagesEl: pdfUpdPages,
    msgEl: pdfUpdMsg,
    inputEl: pdfUpdPageInput,
    totalEl: pdfUpdTotal,
  };
}

function cleanupSideObserver(sideKey) {
  const st = pdfViewState[sideKey];
  if (st.observer) {
    st.observer.disconnect();
    st.observer = null;
  }
  for (const slot of st.slots) {
    if (slot.renderTask) {
      try { slot.renderTask.cancel(); } catch {}
      slot.renderTask = null;
    }
  }
  st.slots = [];
  st.builtDoc = null;
  getSideDom(sideKey).pagesEl.innerHTML = "";
}

async function resetPdfViewerState(masterBuf, masterIsPdf, draftBuf, draftIsPdf) {
  pdfViewState.sessionToken++;
  cleanupSideObserver("orig");
  cleanupSideObserver("upd");

  for (const key of ["orig", "upd"]) {
    if (pdfViewState[key].doc) {
      try { await pdfViewState[key].doc.destroy(); } catch {}
    }
    pdfViewState[key].buf = null;
    pdfViewState[key].isPdf = false;
    pdfViewState[key].doc = null;
    pdfViewState[key].currentPage = 1;
    pdfViewState[key].expectedScrollTop = null;
    pdfViewState[key].ignoreSyncUntil = 0;
    pdfViewState[key].zoom = 1.0;
  }
  pdfViewState.syncOrigTop = 0;
  pdfViewState.syncUpdTop = 0;
  pdfViewState.syncOrigLeft = 0;
  pdfViewState.syncUpdLeft = 0;

  pdfViewState.orig.buf = masterIsPdf ? masterBuf : null;
  pdfViewState.orig.isPdf = masterIsPdf;
  pdfViewState.upd.buf = draftIsPdf ? draftBuf : null;
  pdfViewState.upd.isPdf = draftIsPdf;
  pdfViewState.activeChange = null;
}

async function ensurePdfDoc(sideKey) {
  const st = pdfViewState[sideKey];
  if (st.doc) return st.doc;
  if (!st.buf) return null;
  const task = pdfjsLib.getDocument({
    data: new Uint8Array(st.buf.slice(0)),
    useSystemFonts: true,
    disableFontFace: false,
  });
  st.doc = await task.promise;
  return st.doc;
}

async function renderSlotPage(sideKey, pageNum, token) {
  const st = pdfViewState[sideKey];
  const slot = st.slots[pageNum - 1];
  const desiredScale = Math.min(2.6, Math.max(1.35, (window.devicePixelRatio || 1.4) * st.zoom));
  if (
    !slot ||
    slot.rendering ||
    (slot.rendered && slot.renderedScale >= desiredScale - 0.15) ||
    !st.doc ||
    token !== pdfViewState.sessionToken
  ) {
    return;
  }
  slot.rendering = true;

  try {
    const page = await st.doc.getPage(pageNum);
    if (token !== pdfViewState.sessionToken || pdfModal.style.display === "none") return;

    const viewport = page.getViewport({ scale: desiredScale });
    const canvas = slot.canvas;
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const task = page.render({ canvasContext: ctx, viewport });
    slot.renderTask = task;
    await task.promise;
    if (token === pdfViewState.sessionToken) {
      slot.rendered = true;
      slot.renderedScale = desiredScale;
    }
  } catch (err) {
    if (err?.name !== "RenderingCancelledException") {
      pdfModalStatus.textContent = `Could not render page ${pageNum}: ${err.message}`;
      pdfModalStatus.style.display = "block";
    }
  } finally {
    slot.rendering = false;
    slot.renderTask = null;
  }
}

function trimFarCanvases(sideKey, centerPage) {
  const st = pdfViewState[sideKey];
  if (st.slots.length <= 24) return;
  for (const slot of st.slots) {
    if (slot.rendered && Math.abs(slot.pageNum - centerPage) > 12) {
      if (slot.renderTask) {
        try { slot.renderTask.cancel(); } catch {}
        slot.renderTask = null;
      }
      slot.canvas.width = 0;
      slot.canvas.height = 0;
      slot.rendered = false;
    }
  }
}

async function ensureSideBuilt(sideKey, token) {
  const st = pdfViewState[sideKey];
  const { scrollEl, pagesEl, msgEl, inputEl, totalEl } = getSideDom(sideKey);

  if (!st.isPdf) {
    cleanupSideObserver(sideKey);
    pagesEl.style.display = "none";
    msgEl.style.display = "block";
    msgEl.textContent =
      "This document is a Word (.docx) file. Inspect its text diff above, or scroll the PDF on the other pane.";
    totalEl.textContent = "—";
    inputEl.value = 1;
    inputEl.disabled = true;
    return false;
  }

  pagesEl.style.display = "flex";
  msgEl.style.display = "none";
  inputEl.disabled = false;

  const doc = await ensurePdfDoc(sideKey);
  if (!doc || token !== pdfViewState.sessionToken) return false;

  if (st.builtDoc === doc && st.slots.length === doc.numPages) {
    return true;
  }

  cleanupSideObserver(sideKey);
  st.builtDoc = doc;
  totalEl.textContent = String(doc.numPages);
  inputEl.max = String(doc.numPages);

  // Measure page aspect ratios in parallel so every page slot keeps exact height before rendering
  const pageNums = Array.from({ length: doc.numPages }, (_, i) => i + 1);
  const aspects = await Promise.all(
    pageNums.map(async (pNo) => {
      const p = await doc.getPage(pNo);
      const vp = p.getViewport({ scale: 1 });
      return `${vp.width || 595} / ${vp.height || 842}`;
    })
  );
  if (token !== pdfViewState.sessionToken) return false;

  const frag = document.createDocumentFragment();
  for (let i = 0; i < doc.numPages; i++) {
    const pNo = i + 1;
    const slotEl = document.createElement("div");
    slotEl.className = "pdf-page-slot";
    slotEl.dataset.page = String(pNo);

    const cap = document.createElement("div");
    cap.className = "pdf-page-cap";
    cap.textContent = `Page ${pNo} of ${doc.numPages}`;

    const stage = document.createElement("div");
    stage.className = "pdf-page-stage";
    stage.style.aspectRatio = aspects[i];

    const canvas = document.createElement("canvas");
    const hl = document.createElement("div");
    hl.className = "pdf-hl-layer";

    stage.appendChild(canvas);
    stage.appendChild(hl);
    slotEl.appendChild(cap);
    slotEl.appendChild(stage);
    frag.appendChild(slotEl);

    st.slots.push({
      pageNum: pNo,
      slotEl,
      stage,
      canvas,
      hl,
      rendered: false,
      renderedScale: 0,
      rendering: false,
      renderTask: null,
    });
  }
  pagesEl.appendChild(frag);

  st.observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const pNo = parseInt(entry.target.dataset.page, 10);
        if (pNo) renderSlotPage(sideKey, pNo, pdfViewState.sessionToken);
      }
    },
    { root: scrollEl, rootMargin: "700px 0px" }
  );
  for (const slot of st.slots) {
    st.observer.observe(slot.slotEl);
  }
  return true;
}

function applyAllPdfChangeMarkers(sideKey, activeChangeId) {
  const st = pdfViewState[sideKey];
  for (const slot of st.slots) {
    slot.hl.innerHTML = "";
  }
  const items = lastReport?.change_report || [];
  const isOrig = sideKey === "orig";
  let activeWordTarget = null;
  let activeAnchorTarget = null;

  for (const item of items) {
    const isActive = activeChangeId === item.change_id;
    const wordRects = isOrig ? item.master_rects : item.draft_rects;
    const anchorRects = isOrig ? item.master_anchor_rects : item.draft_anchor_rects;

    if (isActive && !activeAnchorTarget && Array.isArray(anchorRects) && anchorRects.length) {
      const r0 = anchorRects[0];
      const slot = st.slots[r0.page - 1];
      if (slot) activeAnchorTarget = { slot, yPct: r0.y };
    }

    if (Array.isArray(wordRects)) {
      for (const r of wordRects) {
        const slot = st.slots[r.page - 1];
        if (!slot) continue;
        const box = document.createElement("div");
        box.className = `pdf-hl-word ${isOrig ? "is-orig" : "is-upd"}${isActive ? " is-active" : ""}`;
        box.dataset.change = String(item.change_id);
        box.title = `Change #${item.change_id}`;
        box.style.left = `${(r.x * 100).toFixed(3)}%`;
        box.style.top = `${(r.y * 100).toFixed(3)}%`;
        box.style.width = `${(r.w * 100).toFixed(3)}%`;
        box.style.height = `${(r.h * 100).toFixed(3)}%`;
        slot.hl.appendChild(box);
        if (isActive && !activeWordTarget) activeWordTarget = { slot, box };
      }
    }
  }
  return activeWordTarget || activeAnchorTarget;
}

function renderChangeReportSidebar(activeChange) {
  const allItems = lastReport?.change_report || [];
  const query = pdfChangeSearch.value.trim().toLowerCase();
  const filtered = query
    ? allItems.filter(
        (c) =>
          (c.old_text || "").toLowerCase().includes(query) ||
          (c.new_text || "").toLowerCase().includes(query)
      )
    : allItems;

  pdfChangeCount.textContent = String(allItems.length);
  pdfSidebarToggleCount.textContent = String(allItems.length);
  pdfPrevChangeBtn.disabled = allItems.length <= 1;
  pdfNextChangeBtn.disabled = allItems.length <= 1;

  if (!filtered.length) {
    pdfChangeList.innerHTML =
      allItems.length === 0
        ? '<div class="cr-empty">No differences found. Both documents match 100%.</div>'
        : '<div class="cr-empty">No changes match your search.</div>';
    return;
  }

  const kindLabel = {
    insert: { text: "Addition", cls: "cr-kind-insert" },
    delete: { text: "Deletion", cls: "cr-kind-delete" },
    replace: { text: "Modified", cls: "cr-kind-replace" },
  };

  let lastGroupPage = "";
  const chunks = [];
  for (const c of filtered) {
    const pageDisplay = c.draft_page || c.master_page || "—";
    if (pageDisplay !== lastGroupPage) {
      lastGroupPage = pageDisplay;
      chunks.push(`<div class="cr-page-hdr">Page ${escapeHtml(pageDisplay)}</div>`);
    }
    const km = kindLabel[c.kind] || { text: "Change", cls: "cr-kind-replace" };
    const isActive = activeChange && activeChange.change_id === c.change_id;
    const pPair =
      c.master_page && c.draft_page && c.master_page !== c.draft_page
        ? `Orig p.${c.master_page} → Upd p.${c.draft_page}`
        : "";
    const oldHtml = c.old_text
      ? `<div class="cr-box cr-box-old" lang="gu">${escapeHtml(c.old_text)}</div>`
      : "";
    const newHtml = c.new_text
      ? `<div class="cr-box cr-box-new" lang="gu">${escapeHtml(c.new_text)}</div>`
      : "";

    chunks.push(`
      <button type="button" class="cr-card${isActive ? " is-active" : ""}" data-change="${c.change_id}">
        <div class="cr-card-top">
          <span class="${km.cls}">${km.text}</span>
          ${pPair ? `<span class="cr-card-pages">${escapeHtml(pPair)}</span>` : ""}
        </div>
        ${oldHtml}
        ${newHtml}
      </button>`);
  }

  pdfChangeList.innerHTML = chunks.join("");
  if (activeChange) {
    const activeCard = pdfChangeList.querySelector(`.cr-card[data-change="${activeChange.change_id}"]`);
    if (activeCard) activeCard.scrollIntoView({ block: "nearest" });
  }
}

function selectActiveChangeInModal(changeItem, token = pdfViewState.sessionToken, shouldScroll = true) {
  pdfViewState.activeChange = changeItem;
  renderChangeReportSidebar(changeItem);

  const total = (lastReport?.change_report || []).length;
  if (changeItem) {
    const pDisp = changeItem.draft_page || changeItem.master_page || "1";
    pdfModalTitle.textContent = "Visual PDF Comparison";
    pdfModalSub.textContent = `Showing Change #${changeItem.change_id} of ${total} (Page ${pDisp})`;
  } else {
    pdfModalTitle.textContent = "Visual PDF Comparison";
    pdfModalSub.textContent =
      total === 0
        ? "No differences found — both documents match 100%"
        : `${total} changes highlighted on pages`;
  }

  const activeId = changeItem ? changeItem.change_id : null;
  const hl1 = pdfViewState.orig.isPdf ? applyAllPdfChangeMarkers("orig", activeId) : null;
  const hl2 = pdfViewState.upd.isPdf ? applyAllPdfChangeMarkers("upd", activeId) : null;

  if (!shouldScroll) return;
  const p1 = changeItem
    ? parseFirstPage(changeItem.master_page) || parseFirstPage(changeItem.draft_page) || 1
    : 1;
  const p2 = changeItem
    ? parseFirstPage(changeItem.draft_page) || parseFirstPage(changeItem.master_page) || 1
    : 1;
  if (pdfViewState.orig.isPdf) scrollSideToPage("orig", p1, hl1, token);
  if (pdfViewState.upd.isPdf) scrollSideToPage("upd", p2, hl2, token);
  captureSyncAnchor();
}

function scrollSideToPage(sideKey, pageNum, firstHighlight, token) {
  const st = pdfViewState[sideKey];
  const { scrollEl, inputEl } = getSideDom(sideKey);
  if (!st.slots.length) return;

  const clamped = Math.max(1, Math.min(st.slots.length, pageNum || 1));
  const slot = st.slots[clamped - 1];
  st.currentPage = clamped;
  inputEl.value = String(clamped);

  let targetTop = slot.slotEl.offsetTop - 8;
  if (firstHighlight && firstHighlight.slot.pageNum === clamped) {
    const boxTopInStage = firstHighlight.box
      ? firstHighlight.box.offsetTop
      : (firstHighlight.yPct || 0) * slot.stage.clientHeight;
    targetTop = slot.stage.offsetTop + boxTopInStage - 60;
  }

  st.ignoreSyncUntil = performance.now() + 80;
  st.expectedScrollTop = Math.max(0, targetTop);
  scrollEl.scrollTop = st.expectedScrollTop;

  // Render target page and immediate neighbors without waiting for IntersectionObserver tick
  for (const p of [clamped, clamped - 1, clamped + 1]) {
    if (p >= 1 && p <= st.slots.length) {
      renderSlotPage(sideKey, p, token);
    }
  }
  trimFarCanvases(sideKey, clamped);
}

function updateCurrentPageBadge(sideKey) {
  const st = pdfViewState[sideKey];
  const { scrollEl, inputEl } = getSideDom(sideKey);
  if (!st.slots.length || document.activeElement === inputEl) return;

  const midY = scrollEl.scrollTop + scrollEl.clientHeight * 0.35;
  let current = 1;
  for (const slot of st.slots) {
    if (slot.slotEl.offsetTop <= midY) {
      current = slot.pageNum;
    } else {
      break;
    }
  }
  st.currentPage = current;
  inputEl.value = String(current);
  trimFarCanvases(sideKey, current);
}

function wireSideScrollSync(sideKey) {
  const otherKey = sideKey === "orig" ? "upd" : "orig";
  const { scrollEl } = getSideDom(sideKey);
  const { scrollEl: otherScroll } = getSideDom(otherKey);
  const st = pdfViewState[sideKey];
  const otherSt = pdfViewState[otherKey];

  scrollEl.addEventListener("scroll", () => {
    const cur = scrollEl.scrollTop;
    updateCurrentPageBadge(sideKey);

    if (
      st.ignoreSyncUntil > performance.now() ||
      (st.expectedScrollTop !== null && Math.abs(cur - st.expectedScrollTop) <= 2)
    ) {
      st.expectedScrollTop = null;
      return;
    }
    st.expectedScrollTop = null;

    if (!pdfSyncPagesChk.checked || !otherSt.isPdf) return;
    const maxOther = Math.max(0, otherScroll.scrollHeight - otherScroll.clientHeight);
    const scaleRatio = otherSt.zoom / Math.max(0.25, st.zoom);
    const desired =
      sideKey === "orig"
        ? pdfViewState.syncUpdTop + (cur - pdfViewState.syncOrigTop) * scaleRatio
        : pdfViewState.syncOrigTop + (cur - pdfViewState.syncUpdTop) * scaleRatio;
    const nextTop = Math.max(0, Math.min(maxOther, desired));
    const maxOtherX = Math.max(0, otherScroll.scrollWidth - otherScroll.clientWidth);
    const desiredLeft =
      sideKey === "orig"
        ? pdfViewState.syncUpdLeft + (scrollEl.scrollLeft - pdfViewState.syncOrigLeft) * scaleRatio
        : pdfViewState.syncOrigLeft + (scrollEl.scrollLeft - pdfViewState.syncUpdLeft) * scaleRatio;
    const nextLeft = Math.max(0, Math.min(maxOtherX, desiredLeft));
    if (Math.abs(otherScroll.scrollTop - nextTop) > 1 || Math.abs(otherScroll.scrollLeft - nextLeft) > 1) {
      otherSt.ignoreSyncUntil = performance.now() + 60;
      otherSt.expectedScrollTop = nextTop;
      otherScroll.scrollTop = nextTop;
      otherScroll.scrollLeft = nextLeft;
      updateCurrentPageBadge(otherKey);
    }
  });
}

wireSideScrollSync("orig");
wireSideScrollSync("upd");

function getSideZoomDom(sideKey) {
  if (sideKey === "orig") {
    return {
      barEl: pdfOrigZoomBar,
      selectEl: pdfOrigZoomSelect,
      outBtn: pdfOrigZoomOut,
      inBtn: pdfOrigZoomIn,
      fileEl: pdfOrigFileLabel,
    };
  }
  return {
    barEl: pdfUpdZoomBar,
    selectEl: pdfUpdZoomSelect,
    outBtn: pdfUpdZoomOut,
    inBtn: pdfUpdZoomIn,
    fileEl: pdfUpdFileLabel,
  };
}

function applySideZoom(sideKey, nextZoom) {
  const st = pdfViewState[sideKey];
  const { scrollEl } = getSideDom(sideKey);
  const { barEl, selectEl, outBtn, inBtn } = getSideZoomDom(sideKey);

  barEl.style.display = st.isPdf ? "inline-flex" : "none";
  if (!st.isPdf) return;

  const z = Math.max(0.75, Math.min(2.5, Math.round(nextZoom * 100) / 100));
  const prevZoom = st.zoom;
  st.zoom = z;

  const valStr = String(z);
  if (Array.from(selectEl.options).some((o) => o.value === valStr)) {
    selectEl.value = valStr;
  } else {
    selectEl.value = "1";
  }
  outBtn.disabled = z <= 0.75;
  inBtn.disabled = z >= 2.5;

  if (!st.slots.length) return;
  const h = Math.max(1, scrollEl.scrollHeight);
  const centerRatio = (scrollEl.scrollTop + scrollEl.clientHeight * 0.35) / h;

  const baseW = Math.min(720, Math.max(260, scrollEl.clientWidth - 36));
  for (const slot of st.slots) {
    if (z === 1.0) {
      slot.stage.style.width = "100%";
      slot.stage.style.maxWidth = "720px";
    } else {
      slot.stage.style.maxWidth = "none";
      slot.stage.style.width = `${Math.round(baseW * z)}px`;
    }
  }

  if (prevZoom !== z) {
    st.ignoreSyncUntil = performance.now() + 80;
    const targetTop = Math.max(0, centerRatio * scrollEl.scrollHeight - scrollEl.clientHeight * 0.35);
    st.expectedScrollTop = targetTop;
    scrollEl.scrollTop = targetTop;
    const curP = st.currentPage || 1;
    for (const p of [curP, curP - 1, curP + 1]) {
      if (p >= 1 && p <= st.slots.length) {
        renderSlotPage(sideKey, p, pdfViewState.sessionToken);
      }
    }
    captureSyncAnchor();
  }
}

function handleZoomChange(sideKey, nextZoom) {
  applySideZoom(sideKey, nextZoom);
  if (pdfSyncPagesChk.checked) {
    const otherKey = sideKey === "orig" ? "upd" : "orig";
    if (pdfViewState[otherKey].isPdf) {
      applySideZoom(otherKey, nextZoom);
    }
  }
}

["orig", "upd"].forEach((sideKey) => {
  const { selectEl, outBtn, inBtn } = getSideZoomDom(sideKey);
  selectEl.addEventListener("change", () => handleZoomChange(sideKey, parseFloat(selectEl.value)));
  outBtn.addEventListener("click", () => handleZoomChange(sideKey, pdfViewState[sideKey].zoom - 0.25));
  inBtn.addEventListener("click", () => handleZoomChange(sideKey, pdfViewState[sideKey].zoom + 0.25));
});

pdfSyncPagesChk.addEventListener("change", () => {
  if (!pdfSyncPagesChk.checked) return;
  if (pdfViewState.upd.isPdf && pdfViewState.orig.isPdf && pdfViewState.upd.zoom !== pdfViewState.orig.zoom) {
    applySideZoom("upd", pdfViewState.orig.zoom);
  }
  for (const key of ["orig", "upd"]) {
    const st = pdfViewState[key];
    if (!st.isPdf) continue;
    const { scrollEl } = getSideDom(key);
    scrollEl.scrollLeft = 0;
    scrollSideToPage(key, 1, null, pdfViewState.sessionToken);
  }
  captureSyncAnchor();
});

async function openPdfModal(changeItem = null) {
  const token = ++pdfViewState.sessionToken;
  pdfViewState.activeChange = changeItem;
  pdfViewState.orig.zoom = 1.0;
  pdfViewState.upd.zoom = 1.0;
  pdfOrigFileLabel.textContent = lastReport?.master_info?.filename || "";
  pdfUpdFileLabel.textContent = lastReport?.draft_info?.filename || "";
  applySideZoom("orig", 1.0);
  applySideZoom("upd", 1.0);
  pdfSideBySide.classList.remove("is-sidebar-hidden");
  pdfToggleSidebarBtn.style.display = "none";
  pdfModalStatus.style.display = "none";
  pdfChangeSearch.value = "";
  renderChangeReportSidebar(changeItem);

  pdfModal.style.display = "flex";
  document.body.style.overflow = "hidden";

  try {
    const [origOk, updOk] = await Promise.all([
      ensureSideBuilt("orig", token),
      ensureSideBuilt("upd", token),
    ]);
    if (token !== pdfViewState.sessionToken) return;

    requestAnimationFrame(() => {
      if (token !== pdfViewState.sessionToken) return;
      applySideZoom("orig", pdfViewState.orig.zoom);
      applySideZoom("upd", pdfViewState.upd.zoom);
      if (origOk || updOk) {
        selectActiveChangeInModal(changeItem, token, true);
      }
    });
  } catch (err) {
    if (token === pdfViewState.sessionToken) {
      pdfModalStatus.textContent = `Could not load PDF viewer: ${err.message}`;
      pdfModalStatus.style.display = "block";
    }
  }
}

function stepChangeItem(delta) {
  const items = lastReport?.change_report || [];
  if (!items.length) return;
  const curIdx = pdfViewState.activeChange
    ? items.findIndex((c) => c.change_id === pdfViewState.activeChange.change_id)
    : -1;
  const nextIdx =
    curIdx < 0
      ? delta > 0
        ? 0
        : items.length - 1
      : (curIdx + delta + items.length) % items.length;
  selectActiveChangeInModal(items[nextIdx], pdfViewState.sessionToken, true);
}

pdfPrevChangeBtn.addEventListener("click", () => stepChangeItem(-1));
pdfNextChangeBtn.addEventListener("click", () => stepChangeItem(1));
pdfChangeSearch.addEventListener("input", () => renderChangeReportSidebar(pdfViewState.activeChange));
function setPdfSidebarVisible(visible) {
  pdfSideBySide.classList.toggle("is-sidebar-hidden", !visible);
  pdfToggleSidebarBtn.style.display = visible ? "none" : "inline-flex";
  requestAnimationFrame(() => {
    applySideZoom("orig", pdfViewState.orig.zoom);
    applySideZoom("upd", pdfViewState.upd.zoom);
  });
}

pdfToggleSidebarBtn.addEventListener("click", () => setPdfSidebarVisible(true));
pdfHideSidebarBtn.addEventListener("click", () => setPdfSidebarVisible(false));

pdfChangeList.addEventListener("click", (e) => {
  const card = e.target.closest(".cr-card[data-change]");
  if (!card || !lastReport) return;
  const changeId = parseInt(card.dataset.change, 10);
  const item = (lastReport.change_report || []).find((c) => c.change_id === changeId);
  if (item) selectActiveChangeInModal(item, pdfViewState.sessionToken, true);
});

[pdfOrigPages, pdfUpdPages].forEach((container) => {
  container.addEventListener("click", (e) => {
    const box = e.target.closest("[data-change]");
    if (!box || !lastReport) return;
    const changeId = parseInt(box.dataset.change, 10);
    const item = (lastReport.change_report || []).find((c) => c.change_id === changeId);
    if (item) selectActiveChangeInModal(item, pdfViewState.sessionToken, false);
  });
});

function closePdfModal() {
  pdfViewState.sessionToken++;
  for (const key of ["orig", "upd"]) {
    for (const slot of pdfViewState[key].slots) {
      if (slot.renderTask) {
        try { slot.renderTask.cancel(); } catch {}
        slot.renderTask = null;
      }
    }
  }
  pdfModal.style.display = "none";
  document.body.style.overflow = "";
}

visualCompareBtn.addEventListener("click", () => {
  const firstChange = (lastReport?.change_report || [])[0] || null;
  openPdfModal(firstChange);
});
reopenPdfBtn.addEventListener("click", () => {
  const firstChange = (lastReport?.change_report || [])[0] || null;
  openPdfModal(firstChange);
});
pdfCloseBtn.addEventListener("click", closePdfModal);
pdfModal.addEventListener("click", (e) => {
  if (e.target === pdfModal) closePdfModal();
});

diffList.addEventListener("click", (e) => {
  const btn = e.target.closest(".view-pdf-btn");
  if (!btn || !lastReport) return;
  const rowId = parseInt(btn.dataset.row, 10);
  const item = (lastReport.change_report || []).find((c) => c.row_id === rowId) || null;
  openPdfModal(item);
});

pdfOrigPageInput.addEventListener("change", () => {
  const val = parseInt(pdfOrigPageInput.value, 10);
  if (!Number.isFinite(val)) return;
  const delta = val - pdfViewState.orig.currentPage;
  scrollSideToPage("orig", val, null, pdfViewState.sessionToken);
  if (pdfSyncPagesChk.checked && pdfViewState.upd.isPdf) {
    scrollSideToPage("upd", pdfViewState.upd.currentPage + delta, null, pdfViewState.sessionToken);
  }
  captureSyncAnchor();
});

pdfUpdPageInput.addEventListener("change", () => {
  const val = parseInt(pdfUpdPageInput.value, 10);
  if (!Number.isFinite(val)) return;
  const delta = val - pdfViewState.upd.currentPage;
  scrollSideToPage("upd", val, null, pdfViewState.sessionToken);
  if (pdfSyncPagesChk.checked && pdfViewState.orig.isPdf) {
    scrollSideToPage("orig", pdfViewState.orig.currentPage + delta, null, pdfViewState.sessionToken);
  }
  captureSyncAnchor();
});
