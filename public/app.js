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
const exportHtmlBtn = document.getElementById("exportHtmlBtn");
const printBtn = document.getElementById("printBtn");

let lastReport = null;
let currentFilter = "changes";
let droppedMasterFile = null;
let droppedDraftFile = null;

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

exportHtmlBtn.addEventListener("click", () => {
  if (!lastReport) return;
  const onlyChanges = currentFilter !== "all";
  const rows = (lastReport.rows || []).filter((r) => (onlyChanges ? r.category !== "identical" : true));
  const s = lastReport.summary || {};
  const wl = lastReport.number_watchlist || [];
  const catLabels = {
    clause_alert: "CLAUSE ALERT",
    deleted_clause: "DELETED",
    added_clause: "ADDED",
    data_change: "DATA UPDATE",
    identical: "IDENTICAL",
  };

  const wlHtml = wl.length
    ? `<h2>Changed Numbers, Amounts &amp; Codes (${wl.length})</h2>
       <table><thead><tr><th>Page</th><th>Original</th><th>Updated</th><th>Context</th></tr></thead><tbody>
       ${wl
         .map(
           (w) =>
             `<tr><td>p.${escapeHtml(w.master_page)} &rarr; p.${escapeHtml(w.draft_page)}</td>
              <td><del class="diff-del">${escapeHtml(w.master)}</del></td>
              <td><ins class="diff-ins">${escapeHtml(w.draft)}</ins></td>
              <td>${escapeHtml(w.snippet)}</td></tr>`
         )
         .join("")}
       </tbody></table>`
    : "";

  const diffRowsHtml = rows
    .map(
      (r) => `<tr>
        <td class="meta">
          <div class="badge badge-${escapeHtml(r.category)}">${escapeHtml(catLabels[r.category] || r.category)}</div>
          <div class="pages">Original: p.${escapeHtml(r.master_page)}<br>Updated: p.${escapeHtml(r.draft_page)}</div>
          <div class="note">${escapeHtml(r.notes)}</div>
        </td>
        <td>${r.master_html}</td>
        <td>${r.draft_html}</td>
      </tr>`
    )
    .join("");

  const htmlDoc = `<!DOCTYPE html>
<html lang="gu"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Document Recheck Report</title>
<style>
  body { font-family: 'Shruti', 'Nirmala UI', 'Kohinoor Gujarati', system-ui, sans-serif; margin: 20px; color: #1a1a1a; line-height: 1.5; }
  h1 { margin: 0 0 6px; font-size: 19px; } h2 { margin: 20px 0 8px; font-size: 15px; }
  .meta-bar { background: #f5f5f5; border: 1px solid #ccc; padding: 10px 12px; margin-bottom: 12px; font-size: 13px; }
  .stats { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
  .stat { border: 1px solid #ccc; padding: 7px 11px; font-size: 13px; background: #fff; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 13.5px; }
  th, td { border: 1px solid #ccc; padding: 7px 9px; vertical-align: top; text-align: left; }
  th { background: #f5f5f5; } .meta { width: 175px; font-size: 12px; background: #f9f9f9; }
  .badge { font-weight: 700; font-size: 11px; margin-bottom: 4px; }
  .badge-clause_alert, .badge-deleted_clause { color: #a4000f; } .badge-added_clause { color: #8a4b00; }
  .badge-data_change { color: #1b365d; } .badge-identical { color: #0e6027; }
  del.diff-del { background: #fbeaea; color: #a4000f; padding: 1px 3px; text-decoration: line-through; }
  ins.diff-ins { background: #eaf6ec; color: #0e6027; padding: 1px 3px; text-decoration: none; font-weight: 600; }
  .empty-marker { color: #555; font-style: italic; } .pages { margin-top: 4px; } .note { margin-top: 4px; color: #555; }
</style></head><body>
  <h1>Document Verification Report</h1>
  <div class="meta-bar">
    <strong>Original:</strong> ${escapeHtml(lastReport.master_info.filename)} (${lastReport.master_info.total_pages} pages) &nbsp;|&nbsp;
    <strong>Updated:</strong> ${escapeHtml(lastReport.draft_info.filename)} (${lastReport.draft_info.total_pages} pages) &nbsp;|&nbsp;
    <strong>Generated:</strong> ${escapeHtml(lastReport.generated_at)}
  </div>
  <div class="stats">
    <div class="stat"><strong>Total Clauses:</strong> ${s.total_clauses || 0}</div>
    <div class="stat"><strong>Identical:</strong> ${s.identical || 0}</div>
    <div class="stat"><strong>High-Risk Alerts:</strong> ${s.high_risk_count || 0}</div>
    <div class="stat"><strong>Data/Numbers:</strong> ${s.data_change || 0}</div>
  </div>
  ${wlHtml}
  <h2>Clause-by-Clause Comparison (${rows.length} shown)</h2>
  <table><thead><tr><th>Status &amp; Pages</th><th>Original Document</th><th>Updated Document</th></tr></thead>
  <tbody>${diffRowsHtml || "<tr><td colspan='3'>No differences found. Both documents match 100%.</td></tr>"}</tbody></table>
</body></html>`;

  const blob = new Blob([htmlDoc], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Recheck_Report_${(lastReport.draft_info?.filename || "document").replace(/\.[^.]+$/, "")}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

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

    const data = await compareDocuments(
      masterBuf,
      selectedMaster.name,
      draftBuf,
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

  const rowsHtml = filtered
    .map((r) => {
      const meta = CATEGORY_META[r.category] || { label: r.category, tagClass: "", rowClass: "" };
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
