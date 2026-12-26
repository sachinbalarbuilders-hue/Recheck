"""Local Web App for comparing Master Sale Deeds against Advocate PDF drafts."""

from __future__ import annotations

from datetime import datetime
import html
import os
from pathlib import Path
import re
import socket
import time

from flask import Flask, Response, jsonify, render_template, request

from deed_engine import compare_documents


BASE_DIR = Path(__file__).resolve().parent
MASTERS_DIR = BASE_DIR / "masters"
MASTERS_DIR.mkdir(exist_ok=True)

ALLOWED_EXTENSIONS = {".pdf", ".docx"}

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024 * 1024  # 64 MB max upload


def _is_allowed(filename: str) -> bool:
    return Path(filename).suffix.lower() in ALLOWED_EXTENSIONS


def _get_lan_ip() -> str:
    """Best-effort detection of the office Wi-Fi/LAN IPv4 address for iOS/mobile access."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
    except OSError:
        pass
    try:
        hostname_ips = socket.gethostbyname_ex(socket.gethostname())[2]
        for ip in hostname_ips:
            if not ip.startswith("127."):
                return ip
    except OSError:
        pass
    return "127.0.0.1"


def _list_saved_masters() -> list[dict]:
    items: list[dict] = []
    for entry in sorted(MASTERS_DIR.iterdir(), key=lambda p: p.name.lower()):
        if entry.is_file() and _is_allowed(entry.name):
            stat = entry.stat()
            items.append(
                {
                    "filename": entry.name,
                    "size_kb": round(stat.st_size / 1024, 1),
                    "updated": datetime.fromtimestamp(stat.st_mtime).strftime("%Y-%m-%d %H:%M"),
                }
            )
    return items


def _safe_filename(filename: str) -> str:
    """Sanitize filename while preserving Unicode Gujarati letters and underscores."""
    base = Path(filename.strip()).name
    base = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", base).strip(" .")
    return base


def _resolve_master_path(filename: str) -> Path:
    safe_name = _safe_filename(filename)
    if not safe_name or safe_name != filename:
        raise ValueError("Invalid master filename.")
    candidate = (MASTERS_DIR / safe_name).resolve()
    if candidate.parent != MASTERS_DIR.resolve() or not candidate.is_file():
        raise FileNotFoundError(f"Saved master '{filename}' not found.")
    return candidate


@app.route("/")
def index():
    port = int(os.environ.get("RECHECK_PORT", "5050"))
    lan_ip = _get_lan_ip()
    return render_template(
        "index.html",
        local_url=f"http://127.0.0.1:{port}",
        lan_url=f"http://{lan_ip}:{port}",
        saved_masters=_list_saved_masters(),
    )


@app.route("/favicon.ico")
def favicon():
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
        '<rect width="64" height="64" rx="14" fill="#1d4ed8"/>'
        '<path d="M20 33l8 8 16-18" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
        '</svg>'
    )
    return Response(svg, mimetype="image/svg+xml")


@app.route("/api/health")
def health():
    return jsonify({"ok": True, "service": "sale-deed-recheck"})


@app.route("/api/masters", methods=["GET"])
def api_list_masters():
    return jsonify({"masters": _list_saved_masters()})


@app.route("/api/masters/<path:filename>", methods=["DELETE"])
def api_delete_master(filename: str):
    try:
        target = _resolve_master_path(filename)
        target.unlink()
        return jsonify({"ok": True, "masters": _list_saved_masters()})
    except (ValueError, FileNotFoundError) as exc:
        return jsonify({"error": str(exc)}), 404


@app.route("/api/compare", methods=["POST"])
def api_compare():
    started = time.perf_counter()

    draft_file = request.files.get("draft_file")
    if not draft_file or not draft_file.filename:
        return jsonify({"error": "Please select the Advocate Draft PDF file."}), 400
    if not _is_allowed(draft_file.filename):
        return jsonify({"error": "Advocate Draft must be a .pdf or .docx file."}), 400

    saved_master_name = (request.form.get("saved_master") or "").strip()
    master_file = request.files.get("master_file")

    if master_file and master_file.filename:
        if not _is_allowed(master_file.filename):
            return jsonify({"error": "Master Sale Deed must be a .pdf or .docx file."}), 400
        master_name = master_file.filename
        master_bytes = master_file.read()

        if request.form.get("save_master") == "true":
            custom_label = (request.form.get("save_master_name") or "").strip()
            ext = Path(master_name).suffix.lower()
            base_label = _safe_filename(custom_label) if custom_label else _safe_filename(master_name)
            if not base_label:
                base_label = f"master_{int(time.time())}"
            if not base_label.lower().endswith(ext):
                base_label += ext
            (MASTERS_DIR / base_label).write_bytes(master_bytes)
    elif saved_master_name:
        try:
            master_path = _resolve_master_path(saved_master_name)
            master_name = master_path.name
            master_bytes = master_path.read_bytes()
        except (ValueError, FileNotFoundError) as exc:
            return jsonify({"error": str(exc)}), 404
    else:
        return jsonify({"error": "Please upload a Master Sale Deed or choose a saved Master."}), 400

    draft_bytes = draft_file.read()
    strip_headers = request.form.get("strip_headers", "true").lower() == "true"
    ignore_digit_script = request.form.get("ignore_digit_script", "false").lower() == "true"

    try:
        report = compare_documents(
            master_bytes=master_bytes,
            master_name=master_name,
            draft_bytes=draft_bytes,
            draft_name=draft_file.filename,
            strip_headers_footers=strip_headers,
            ignore_digit_script=ignore_digit_script,
        )
    except Exception as exc:
        return jsonify({"error": f"Could not process document: {exc}"}), 400

    report["elapsed_ms"] = round((time.perf_counter() - started) * 1000, 1)
    report["generated_at"] = datetime.now().strftime("%d-%m-%Y %I:%M %p")
    report["saved_masters"] = _list_saved_masters()
    return jsonify(report)


@app.route("/api/export-html", methods=["POST"])
def api_export_html():
    """Generate a self-contained printable HTML report to share on WhatsApp/Email/iOS."""
    data = request.get_json(silent=True) or {}
    rows = data.get("rows") or []
    summary = data.get("summary") or {}
    master_info = data.get("master_info") or {}
    draft_info = data.get("draft_info") or {}
    watchlist = data.get("number_watchlist") or []
    only_changes = bool(data.get("only_changes", True))

    filtered_rows = [r for r in rows if (r.get("category") != "identical" if only_changes else True)]
    cat_labels = {
        "clause_alert": "HIGH-RISK CLAUSE ALERT",
        "added_clause": "ADDED PARAGRAPH",
        "deleted_clause": "DELETED PARAGRAPH",
        "data_change": "DATA / NUMBER UPDATE",
        "identical": "IDENTICAL",
    }

    watchlist_html = ""
    if watchlist:
        wl_rows = "".join(
            f"<tr>"
            f"<td>p.{html.escape(str(w.get('master_page', '—')))} → p.{html.escape(str(w.get('draft_page', '—')))}</td>"
            f"<td><del style='background:#fee2e2;color:#991b1b;padding:1px 4px;'>{html.escape(str(w.get('master', '')))}</del></td>"
            f"<td><ins style='background:#dcfce7;color:#166534;padding:1px 4px;text-decoration:none;'>{html.escape(str(w.get('draft', '')))}</ins></td>"
            f"<td>{html.escape(str(w.get('snippet', '')))}</td>"
            f"</tr>"
            for w in watchlist
        )
        watchlist_html = f"""
        <h2>Changed Numbers, Amounts &amp; Codes ({len(watchlist)})</h2>
        <table>
          <thead><tr><th>Page</th><th>Master</th><th>Advocate Draft</th><th>Context</th></tr></thead>
          <tbody>{wl_rows}</tbody>
        </table>
        """

    diff_rows_html = "".join(
        f"<tr class='cat-{html.escape(str(r.get('category', '')))}'>"
        f"<td class='meta'>"
        f"<span class='badge badge-{html.escape(str(r.get('category', '')))}'>{html.escape(cat_labels.get(r.get('category', ''), ''))}</span>"
        f"<div class='pages'>Master: p.{html.escape(str(r.get('master_page', '—')))}<br>Draft: p.{html.escape(str(r.get('draft_page', '—')))}</div>"
        f"<div class='note'>{html.escape(str(r.get('notes', '')))}</div>"
        f"</td>"
        f"<td>{r.get('master_html', '')}</td>"
        f"<td>{r.get('draft_html', '')}</td>"
        f"</tr>"
        for r in filtered_rows
    )

    doc_html = f"""<!DOCTYPE html>
<html lang="gu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Document Recheck Report</title>
<style>
  body {{ font-family: 'Shruti', 'Nirmala UI', 'Kohinoor Gujarati', system-ui, sans-serif; margin: 20px; color: #1a1a1a; line-height: 1.5; }}
  h1 {{ margin: 0 0 6px; font-size: 19px; }}
  h2 {{ margin: 20px 0 8px; font-size: 15px; }}
  .meta-bar {{ background: #f5f5f5; border: 1px solid #cccccc; padding: 10px 12px; border-radius: 3px; margin-bottom: 12px; font-size: 13px; }}
  .stats {{ display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }}
  .stat {{ border: 1px solid #cccccc; border-radius: 3px; padding: 7px 11px; font-size: 13px; background: #fff; }}
  table {{ width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 13.5px; }}
  th, td {{ border: 1px solid #cccccc; padding: 7px 9px; vertical-align: top; text-align: left; }}
  th {{ background: #f5f5f5; }}
  .meta {{ width: 175px; font-size: 12px; background: #f9f9f9; }}
  .badge {{ display: inline-block; font-weight: 700; font-size: 11px; margin-bottom: 4px; }}
  .badge-clause_alert, .badge-deleted_clause {{ color: #a4000f; }}
  .badge-added_clause {{ color: #8a4b00; }}
  .badge-data_change {{ color: #1b365d; }}
  .badge-identical {{ color: #0e6027; }}
  del.diff-del {{ background: #fbeaea; color: #a4000f; padding: 1px 3px; text-decoration: line-through; }}
  ins.diff-ins {{ background: #eaf6ec; color: #0e6027; padding: 1px 3px; text-decoration: none; font-weight: 600; }}
  .empty-marker {{ color: #555555; font-style: italic; }}
  .pages {{ margin-top: 4px; color: #333333; }}
  .note {{ margin-top: 4px; color: #555555; }}
</style>
</head>
<body>
  <h1>Document Verification Report</h1>
  <div class="meta-bar">
    <strong>Master:</strong> {html.escape(str(master_info.get('filename', '')))} ({html.escape(str(master_info.get('total_pages', '')))} pages) &nbsp;|&nbsp;
    <strong>Advocate Draft:</strong> {html.escape(str(draft_info.get('filename', '')))} ({html.escape(str(draft_info.get('total_pages', '')))} pages) &nbsp;|&nbsp;
    <strong>Generated:</strong> {html.escape(str(data.get('generated_at', datetime.now().strftime('%d-%m-%Y %I:%M %p'))))}
  </div>
  <div class="stats">
    <div class="stat"><strong>Total Clauses:</strong> {summary.get('total_clauses', 0)}</div>
    <div class="stat"><strong>Identical:</strong> {summary.get('identical', 0)}</div>
    <div class="stat"><strong>High-Risk Alerts:</strong> {summary.get('high_risk_count', 0)}</div>
    <div class="stat"><strong>Data/Number Updates:</strong> {summary.get('data_change', 0)}</div>
  </div>
  {watchlist_html}
  <h2>Clause-by-Clause Comparison ({len(filtered_rows)} shown)</h2>
  <table>
    <thead><tr><th>Status &amp; Pages</th><th>Master Sale Deed</th><th>Advocate Draft</th></tr></thead>
    <tbody>{diff_rows_html or "<tr><td colspan='3'>No differences found. Document matches Master 100%.</td></tr>"}</tbody>
  </table>
</body>
</html>"""

    safe_draft = _safe_filename(Path(str(draft_info.get("filename", "draft"))).stem) or "deed"
    return Response(
        doc_html,
        mimetype="text/html; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="Recheck_Report_{safe_draft}.html"'},
    )


if __name__ == "__main__":
    port = int(os.environ.get("RECHECK_PORT", "5050"))
    print(f"\nDocument Recheck is running:")
    print(f"  Windows (this PC): http://127.0.0.1:{port}")
    print(f"  iPhone / iPad / Office Wi-Fi: http://{_get_lan_ip()}:{port}\n")
    app.run(host="0.0.0.0", port=port, debug=False)
