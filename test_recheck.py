"""Automated tests for Sale Deed Recheck engine and Flask web app."""

from __future__ import annotations

import io
import os
import unittest

import docx
import pymupdf as fitz

from app import MASTERS_DIR, app
from deed_engine import compare_documents


SHRUTI_PATH = r"C:\Windows\Fonts\shruti.ttf"


def _build_gujarati_pdf(pages_lines: list[list[str]], footer_prefix: str = "Sale Deed Draft") -> bytes:
    """Build a multi-page digital Unicode Gujarati + English PDF using Shruti font."""
    doc = fitz.open()
    has_shruti = os.path.exists(SHRUTI_PATH)
    font = fitz.Font(fontfile=SHRUTI_PATH) if has_shruti else fitz.Font("helv")

    for p_idx, lines in enumerate(pages_lines, start=1):
        page = doc.new_page(width=595, height=842)
        tw = fitz.TextWriter(page.rect)
        # Top repeating header (only when multi-page or prefix provided)
        if footer_prefix:
            tw.append((50, 38), f"{footer_prefix} | Confidential", font=font, fontsize=9)
        y = 85
        for block_text in lines:
            # Wrap long lines manually across ~75 chars
            words = block_text.split(" ")
            line_buf = ""
            for w in words:
                candidate = f"{line_buf} {w}".strip()
                if len(candidate) > 68:
                    tw.append((50, y), candidate, font=font, fontsize=11)
                    y += 18
                    line_buf = ""
                else:
                    line_buf = candidate
            if line_buf:
                tw.append((50, y), line_buf, font=font, fontsize=11)
                y += 18
            y += 14
        # Bottom repeating page number footer
        tw.append((250, 815), f"Page {p_idx} of {len(pages_lines)}", font=font, fontsize=9)
        tw.write_text(page)

    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


class TestSaleDeedRecheck(unittest.TestCase):
    def test_22_page_gujarati_pdf_with_shift_and_hidden_edits(self):
        # Build 22 pages of Master Sale Deed
        master_pages: list[list[str]] = []
        for p in range(1, 23):
            if p == 1:
                master_pages.append([
                    "વેચાણ દસ્તાવેજ - અસલ માસ્ટર મુસદ્દો (Sale Deed Master Draft)",
                    "૧. વેચનારનું નામ: રમેશભાઈ પટેલ, રહેવાસી અમદાવાદ, ઉંમર ૫૫ વર્ષ.",
                    "૨. લેનારનું નામ: ખરીદનારનું નામ અહીં લખવું, મો. 9876543210.",
                ])
            elif p == 2:
                master_pages.append([
                    "૩. મિલકતની વિગત: મોજે બોપલ, તાલુકો ઘાટલોડિયા, સર્વે નં. ૧૪૨/અ, ક્ષેત્રફળ 250 ચો.મી.",
                    "૪. અવેજની રકમ રૂ. 50,00,000/- (અંકે રૂપિયા પચાસ લાખ પૂરા) નક્કી કરવામાં આવેલ છે.",
                ])
            elif p == 16:
                master_pages.append([
                    "૧૬. સદરહુ મિલકત સંપૂર્ણપણે બોજા રહિત છે અને વેચનારની સંપૂર્ણ જવાબદારી રહેશે.",
                    "૧૭. મિલકતનો કુલ પ્લોટ વિસ્તાર 250 ચો.મી. મુજબ કબજો સોંપવામાં આવશે.",
                ])
            elif p == 19:
                master_pages.append([
                    "૧૯. ભવિષ્યમાં કોઈપણ સરકારી કે સ્થાનિક વેરા બાકી નીકળે તો તે વેચનારે ભરવાના રહેશે.",
                    "૨૦. સાક્ષીઓની સહી અને તારીખ નીચે મુજબ રહેશે.",
                ])
            else:
                master_pages.append([
                    f"કલમ નં. {p}.૧ સદરહુ દસ્તાવેજની શરતો બંને પક્ષકારોને તથા તેમના વારસદારોને બંધનકર્તા રહેશે.",
                    f"કલમ નં. {p}.૨ આ દસ્તાવેજ રજીસ્ટ્રેશન એક્ટ હેઠળ માન્ય ગણાશે.",
                ])

        # Build Advocate 22+ page draft:
        # - Page 2: customer data fill + extra inserted customer condition (causes shift!)
        # - Page 16: subtle unit change ચો.મી. -> ચો.ફુટ and negation added (high risk!)
        # - Page 19: deleted clause 19!
        draft_pages = [list(pg) for pg in master_pages]
        draft_pages[0][1] = "૧. વેચનારનું નામ: રમેશભાઈ પટેલ, રહેવાસી અમદાવાદ, ઉંમર ૫૫ વર્ષ."
        draft_pages[0][2] = "૨. લેનારનું નામ: મહેશભાઈ શાહ, રહેવાસી ગાંધીનગર, મો. 9876543210."
        draft_pages[1] = [
            "૩. મિલકતની વિગત: મોજે બોપલ, તાલુકો ઘાટલોડિયા, સર્વે નં. ૧૪૨/બ, ક્ષેત્રફળ 250 ચો.મી.",
            "૪. અવેજની રકમ રૂ. 65,00,000/- (અંકે રૂપિયા પાંસઠ લાખ પૂરા) નક્કી કરવામાં આવેલ છે.",
            "૪-અ. ગ્રાહકની વિનંતી મુજબ બેંક લોનની રકમ સીધી ખાતામાં જમા કરવામાં આવશે.",
        ]
        draft_pages[15] = [
            "૧૬. સદરહુ મિલકત સંપૂર્ણપણે બોજા રહિત છે અને વેચનારની કોઈ જવાબદારી નહીં રહેશે.",
            "૧૭. મિલકતનો કુલ પ્લોટ વિસ્તાર 250 ચો.ફુટ મુજબ કબજો સોંપવામાં આવશે.",
        ]
        draft_pages[18] = [
            "૨૦. સાક્ષીઓની સહી અને તારીખ નીચે મુજબ રહેશે.",
        ]

        m_bytes = _build_gujarati_pdf(master_pages)
        d_bytes = _build_gujarati_pdf(draft_pages)

        report = compare_documents(m_bytes, "master_22p.pdf", d_bytes, "advocate_22p.pdf")

        self.assertEqual(report["master_info"]["status"], "unicode_ok")
        self.assertEqual(report["draft_info"]["status"], "unicode_ok")
        self.assertEqual(report["master_info"]["total_pages"], 22)
        self.assertEqual(report["draft_info"]["total_pages"], 22)

        summary = report["summary"]
        # Pages 3-15, 17-18, 20-22 should remain identical (no ripple false positives!)
        self.assertGreaterEqual(summary["identical"], 34)
        self.assertGreaterEqual(summary["clause_alert"], 2)  # Page 16 unit + negation edits
        self.assertEqual(summary["added_clause"], 1)        # Page 2 customer condition
        self.assertEqual(summary["deleted_clause"], 1)      # Page 19 removed tax clause
        self.assertGreaterEqual(len(report["number_watchlist"]), 2)

    def test_docx_master_against_pdf_draft(self):
        doc = docx.Document()
        doc.add_paragraph("વેચાણ દસ્તાવેજ - માસ્ટર")
        doc.add_paragraph("કુલ અવેજ રૂ. 40,00,000/- નક્કી કરેલ છે.")
        doc.add_paragraph("વેચનારની સંપૂર્ણ જવાબદારી રહેશે.")
        buf = io.BytesIO()
        doc.save(buf)
        docx_bytes = buf.getvalue()

        pdf_bytes = _build_gujarati_pdf([[
            "વેચાણ દસ્તાવેજ - માસ્ટર",
            "કુલ અવેજ રૂ. 45,00,000/- નક્કી કરેલ છે.",
            "વેચનારની કોઈ જવાબદારી રહેશે નહીં.",
        ]])

        report = compare_documents(docx_bytes, "master.docx", pdf_bytes, "advocate.pdf")
        self.assertEqual(report["master_info"]["file_type"], "docx")
        self.assertEqual(report["summary"]["identical"], 1)
        self.assertGreaterEqual(report["summary"]["total_changes"], 2)

    def test_scanned_pdf_detection(self):
        doc = fitz.open()
        doc.new_page()
        empty_pdf = doc.tobytes()
        doc.close()

        normal_pdf = _build_gujarati_pdf([["ટેસ્ટ દસ્તાવેજ ફકરો ૧."]])
        report = compare_documents(normal_pdf, "m.pdf", empty_pdf, "scanned.pdf")
        self.assertEqual(report["draft_info"]["status"], "scanned_empty")

    def test_flask_endpoints_and_export(self):
        client = app.test_client()

        res = client.get("/")
        self.assertEqual(res.status_code, 200)
        self.assertIn(b"Document Recheck", res.data)

        health = client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertTrue(health.get_json()["ok"])

        m_bytes = _build_gujarati_pdf([["૧. શરત એક.", "૨. રકમ 10,00,000/-"]], footer_prefix="")
        d_bytes = _build_gujarati_pdf([["૧. શરત એક.", "૨. રકમ 12,00,000/-"]], footer_prefix="")

        test_master_name = "_pytest_temp_master.pdf"
        try:
            cmp_res = client.post(
                "/api/compare",
                data={
                    "master_file": (io.BytesIO(m_bytes), "master.pdf"),
                    "draft_file": (io.BytesIO(d_bytes), "advocate.pdf"),
                    "save_master": "true",
                    "save_master_name": test_master_name,
                },
                content_type="multipart/form-data",
            )
            self.assertEqual(cmp_res.status_code, 200)
            payload = cmp_res.get_json()
            self.assertEqual(payload["summary"]["identical"], 1)
            self.assertEqual(payload["summary"]["total_changes"], 1)

            # Reuse saved master
            reuse_res = client.post(
                "/api/compare",
                data={
                    "saved_master": test_master_name,
                    "draft_file": (io.BytesIO(d_bytes), "advocate.pdf"),
                },
                content_type="multipart/form-data",
            )
            self.assertEqual(reuse_res.status_code, 200)

            # Export HTML report
            exp_res = client.post("/api/export-html", json=payload)
            self.assertEqual(exp_res.status_code, 200)
            self.assertIn(b"12,00,000/-", exp_res.data)

            # Delete saved master
            del_res = client.delete(f"/api/masters/{test_master_name}")
            self.assertEqual(del_res.status_code, 200)
        finally:
            leftover = MASTERS_DIR / test_master_name
            if leftover.exists():
                leftover.unlink()


if __name__ == "__main__":
    unittest.main(verbosity=2)
