(function () {
  "use strict";

  const form = document.getElementById("compareForm");
  const masterFileInput = document.getElementById("masterFile");
  const draftFileInput = document.getElementById("draftFile");
  const masterDropzone = document.getElementById("masterDropzone");
  const draftDropzone = document.getElementById("draftDropzone");
  const masterFileName = document.getElementById("masterFileName");
  const draftFileName = document.getElementById("draftFileName");
  const savedMasterSelect = document.getElementById("savedMasterSelect");
  const savedMasterWrap = document.getElementById("savedMasterWrap");
  const deleteMasterBtn = document.getElementById("deleteMasterBtn");
  const saveMasterChk = document.getElementById("saveMasterChk");
  const saveMasterName = document.getElementById("saveMasterName");
  const compareBtn = document.getElementById("compareBtn");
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
  const copyLanBtn = document.getElementById("copyLanBtn");
  const lanUrlText = document.getElementById("lanUrlText");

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

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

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

  copyLanBtn?.addEventListener("click", async () => {
    const text = lanUrlText.textContent.trim();
    let copied = false;

    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied) {
      const tmp = document.createElement("textarea");
      tmp.value = text;
      tmp.setAttribute("readonly", "");
      tmp.style.position = "fixed";
      tmp.style.opacity = "0";
      document.body.appendChild(tmp);
      tmp.select();
      tmp.setSelectionRange(0, text.length);
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
      tmp.remove();
    }

    if (copied) {
      copyLanBtn.textContent = "Copied";
      setTimeout(() => (copyLanBtn.textContent = "Copy"), 1500);
    } else {
      const range = document.createRange();
      range.selectNodeContents(lanUrlText);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      copyLanBtn.textContent = "Selected";
      setTimeout(() => (copyLanBtn.textContent = "Copy"), 1500);
    }
  });

  masterFileInput.addEventListener("change", () => {
    const f = masterFileInput.files[0] || null;
    droppedMasterFile = null;
    updateFileDisplay(masterFileName, f, "No file selected (or drop file here)");
    if (f) {
      errorBanner.style.display = "none";
      savedMasterSelect.value = "";
      deleteMasterBtn.style.display = "none";
    }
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
    savedMasterSelect.value = "";
    deleteMasterBtn.style.display = "none";
    updateFileDisplay(masterFileName, file, "No file selected (or drop file here)");
  });

  wireDropzone(draftDropzone, (file) => {
    droppedDraftFile = file;
    draftFileInput.value = "";
    updateFileDisplay(draftFileName, file, "No file selected (or drop file here)");
  });

  savedMasterSelect.addEventListener("change", () => {
    const val = savedMasterSelect.value;
    deleteMasterBtn.style.display = val ? "inline-flex" : "none";
    if (val) {
      masterFileInput.value = "";
      droppedMasterFile = null;
      masterFileName.textContent = `Using saved template: ${val}`;
      masterFileName.classList.add("has-file");
      errorBanner.style.display = "none";
    } else if (!masterFileInput.files[0] && !droppedMasterFile) {
      updateFileDisplay(masterFileName, null, "No file selected (or drop file here)");
    }
  });

  saveMasterChk.addEventListener("change", () => {
    saveMasterName.style.display = saveMasterChk.checked ? "block" : "none";
  });

  deleteMasterBtn.addEventListener("click", async () => {
    const target = savedMasterSelect.value;
    if (!target) return;
    const res = await fetch(`/api/masters/${encodeURIComponent(target)}`, { method: "DELETE" });
    const data = await res.json();
    if (res.ok) {
      refreshMasterDropdown(data.masters || []);
      updateFileDisplay(masterFileName, null, "No file selected (or drop file here)");
    }
  });

  function refreshMasterDropdown(masters) {
    const current = savedMasterSelect.value;
    savedMasterSelect.innerHTML = '<option value="">Select saved template or upload file below</option>';
    masters.forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m.filename;
      opt.textContent = `${m.filename} (${m.size_kb} KB)`;
      savedMasterSelect.appendChild(opt);
    });
    if (masters.some((m) => m.filename === current)) {
      savedMasterSelect.value = current;
      deleteMasterBtn.style.display = "inline-flex";
    } else {
      deleteMasterBtn.style.display = "none";
    }
    savedMasterWrap.style.display = masters.length ? "block" : "none";
  }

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

  exportHtmlBtn.addEventListener("click", async () => {
    if (!lastReport) return;
    const res = await fetch("/api/export-html", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...lastReport,
        only_changes: currentFilter !== "all",
      }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Recheck_Report_${(lastReport.draft_info?.filename || "deed").replace(/\.[^.]+$/, "")}.html`;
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

    if (!selectedMaster && !savedMasterSelect.value) {
      showError("Please select a Master Sale Deed file or choose a saved Master.");
      return;
    }
    if (!selectedDraft) {
      showError("Please select the Advocate Draft (.pdf or .docx) file.");
      return;
    }

    const fd = new FormData();
    if (selectedMaster) {
      fd.append("master_file", selectedMaster, selectedMaster.name);
    }
    if (savedMasterSelect.value) {
      fd.append("saved_master", savedMasterSelect.value);
    }
    fd.append("draft_file", selectedDraft, selectedDraft.name);
    fd.append("strip_headers", document.getElementById("stripHeadersChk").checked ? "true" : "false");
    fd.append("ignore_digit_script", document.getElementById("ignoreDigitScriptChk").checked ? "true" : "false");
    fd.append("save_master", saveMasterChk.checked ? "true" : "false");
    if (saveMasterName.value.trim()) {
      fd.append("save_master_name", saveMasterName.value.trim());
    }

    compareBtn.disabled = true;
    statusText.textContent = "Comparing all pages…";

    try {
      const res = await fetch("/api/compare", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        showError(data.error || "Comparison failed.");
        return;
      }

      lastReport = data;
      refreshMasterDropdown(data.saved_masters || []);
      renderReport(data);
      statusText.textContent = `Done in ${data.elapsed_ms} ms`;
    } catch (err) {
      showError(`Server error: ${err.message}`);
      statusText.textContent = "Offline local check — files stay on this computer.";
    } finally {
      compareBtn.disabled = false;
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
      { label: "Master", info: mInfo },
      { label: "Advocate Draft", info: dInfo },
    ]
      .map(
        ({ label, info }) => `
        <div class="diag-item ${diagClass(info.status)}">
          <strong>${escapeHtml(label)}:</strong> ${escapeHtml(info.filename)} &mdash; ${escapeHtml(info.message)}
        </div>`
      )
      .join("");

    const s = data.summary;
    scorecardGrid.innerHTML = `
      <span class="summary-item ${s.high_risk_count > 0 ? "summary-alert" : "summary-ok"}">
        <strong>High-Risk Alerts:</strong> ${s.high_risk_count}
      </span>
      <span class="summary-item"><strong>Data / Numbers:</strong> ${s.data_change}</span>
      <span class="summary-item summary-ok"><strong>Identical:</strong> ${s.identical}</span>
      <span class="summary-item"><strong>Total Clauses:</strong> ${s.total_clauses}</span>
      <span class="summary-item"><strong>Pages (Master / Draft):</strong> ${mInfo.total_pages} / ${dInfo.total_pages}</span>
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
            <td>p.${escapeHtml(w.master_page)} &rarr; p.${escapeHtml(w.draft_page)}</td>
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
          ? '<div class="empty-state">No differences found. Advocate Draft matches the Master Sale Deed 100%.</div>'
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
            <div class="meta-pages">#${r.row_id} &middot; p.${escapeHtml(r.master_page)} &rarr; p.${escapeHtml(r.draft_page)}</div>
            <div class="meta-note">${escapeHtml(r.notes)}</div>
          </td>
          <td class="diff-text-cell" lang="gu" data-label="Master Sale Deed (p.${escapeHtml(r.master_page)})">${r.master_html}</td>
          <td class="diff-text-cell" lang="gu" data-label="Advocate Draft (p.${escapeHtml(r.draft_page)})">${r.draft_html}</td>
        </tr>`;
      })
      .join("");

    diffList.innerHTML = `
      <table class="diff-table">
        <thead>
          <tr>
            <th style="width:170px;">Status &amp; Page</th>
            <th>Master Sale Deed</th>
            <th>Advocate Draft</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>`;
  }
})();
