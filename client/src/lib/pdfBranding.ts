/**
 * Shared look for every PDF the app makes: logo + clinic name at the top of the first page,
 * and the clinic's contact details + page numbers at the bottom of every page.
 */
import type { jsPDF } from 'jspdf';
import { CLINIC, CLINIC_CONTACT_LINKS } from './clinic';

export const PDF_MARGIN = 14;
const LOGO_GREEN: [number, number, number] = [84, 108, 4];
const LINK_COLOR: [number, number, number] = [15, 107, 76];
const SEPARATOR = '  |  ';

/**
 * Writes the clinic's WhatsApp, email and Facebook as clickable links (underlined) starting
 * at x, separated by "|". Uses the current font size. Returns the x where the text ends.
 */
function drawContactLinks(doc: jsPDF, x: number, y: number): number {
  let cx = x;
  CLINIC_CONTACT_LINKS.forEach((link, i) => {
    if (i > 0) {
      doc.setTextColor(150);
      doc.text(SEPARATOR, cx, y);
      cx += doc.getTextWidth(SEPARATOR);
    }
    doc.setTextColor(...LINK_COLOR);
    doc.textWithLink(link.label, cx, y, { url: link.url });
    const w = doc.getTextWidth(link.label);
    doc.setDrawColor(...LINK_COLOR).setLineWidth(0.1);
    doc.line(cx, y + 0.6, cx + w, y + 0.6);
    cx += w;
  });
  return cx;
}

type Logo = { data: string; w: number; h: number };
let logoPromise: Promise<Logo | null> | null = null;

/** The logo as a PNG data URL (loaded once, then reused). Null if it can't be loaded. */
function loadLogo(): Promise<Logo | null> {
  logoPromise ??= (async () => {
    try {
      const res = await fetch(CLINIC.logo, { credentials: 'same-origin' });
      if (!res.ok) return null;
      const bitmap = await createImageBitmap(await res.blob());
      // Re-encode as a small JPEG on white: jsPDF stores PNGs nearly uncompressed (~0.5 MB),
      // a JPEG keeps every PDF light enough to share on WhatsApp.
      const w = Math.min(bitmap.width, 360);
      const h = Math.round((bitmap.height * w) / bitmap.width);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();
      return { data: canvas.toDataURL('image/jpeg', 0.9), w, h };
    } catch {
      return null;
    }
  })();
  return logoPromise;
}

/**
 * Draws the clinic header at the top of the current page and returns the y (mm) where
 * the document's own content should start.
 */
export async function drawPdfHeader(
  doc: jsPDF,
  { title, subtitle }: { title: string; subtitle?: string }
): Promise<number> {
  const top = 10;
  const logo = await loadLogo();
  const logoH = 22;
  let textX = PDF_MARGIN;
  if (logo) {
    const logoW = (logo.w / logo.h) * logoH;
    doc.addImage(logo.data, 'JPEG', PDF_MARGIN, top, logoW, logoH);
    textX = PDF_MARGIN + logoW + 6;
  }
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold').setFontSize(15).setTextColor(28, 42, 34);
  doc.text(title, textX, top + 8);
  if (subtitle) {
    doc.setFont('helvetica', 'normal').setFontSize(9.5).setTextColor(90, 107, 96);
    doc.text(subtitle, textX, top + 14, { maxWidth: pageW - textX - PDF_MARGIN });
  }
  // Contact details (clickable) under the title, then a thin logo-green rule.
  doc.setFont('helvetica', 'normal').setFontSize(8);
  drawContactLinks(doc, textX, top + 20);
  const ruleY = top + logoH + 3;
  doc.setDrawColor(...LOGO_GREEN).setLineWidth(0.4);
  doc.line(PDF_MARGIN, ruleY, pageW - PDF_MARGIN, ruleY);
  doc.setTextColor(0).setDrawColor(0).setLineWidth(0.2);
  return ruleY + 6;
}

/**
 * Adds the footer to every page: clinic name + contacts on the left, page numbers on the
 * right, and an optional extra label (e.g. the patient) above them. Call after all content.
 */
export function drawPdfFooters(doc: jsPDF, label?: string): void {
  const total = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setDrawColor(220).setLineWidth(0.2);
    doc.line(PDF_MARGIN, pageH - 14, pageW - PDF_MARGIN, pageH - 14);
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(120);
    // Row 1: document label (left) and page number (right).
    if (label) doc.text(label, PDF_MARGIN, pageH - 10, { maxWidth: pageW - PDF_MARGIN * 2 - 30 });
    doc.text(`Page ${i} of ${total}`, pageW - PDF_MARGIN, pageH - 10, { align: 'right' });
    // Row 2: clinic name + clickable contacts.
    doc.setTextColor(120);
    const nameText = `${CLINIC.name}${SEPARATOR}`;
    doc.text(nameText, PDF_MARGIN, pageH - 6);
    drawContactLinks(doc, PDF_MARGIN + doc.getTextWidth(nameText), pageH - 6);
  }
  doc.setTextColor(0).setDrawColor(0);
}
