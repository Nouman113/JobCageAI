const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const config = require('./config');
// Use pdfjs-dist to inspect text items and estimate heading bounds without AI
let pdfjsLib;
try {
  // Legacy build is friendlier for Node usage without bundlers
  pdfjsLib = require('pdfjs-dist/legacy/build/pdf.js');
  // Worker is optional in Node, but set a local worker src to avoid warnings
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = require('pdfjs-dist/legacy/build/pdf.worker.js');
  } catch (_) { /* no-op */ }
} catch (_) {
  pdfjsLib = null; // graceful fallback if not installed
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

/**
 * Attempt to detect the main heading text box on the first page.
 * Heuristic: pick the largest font-size text item within the top 30% of the page.
 * Returns a bounding box { x, y, width, height } in PDF coordinates (bottom-left origin).
 */
async function detectHeadingBounds(pdfBuffer) {
  if (!pdfjsLib) return null;
  try {
    const loadingTask = pdfjsLib.getDocument({ data: pdfBuffer });
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1.0 });
    const pageHeight = viewport.height;
    const topZoneY = pageHeight * 0.7; // items with y >= topZoneY are near the top
    const textContent = await page.getTextContent();
    let best = null;
    for (const item of (textContent.items || [])) {
      const t = item.transform || [1, 0, 0, 1, 0, 0];
      const x = Number(t[4]) || 0;
      const y = Number(t[5]) || 0; // pdf.js uses bottom-left origin
      const fontSize = Math.abs(Number(t[3]) || Number(item.height) || 0);
      const width = Number(item.width) || Math.max(12, (fontSize || 12) * Math.max(1, (item.str || '').length) * 0.5);
      const height = fontSize || 14;
      const nearTop = y >= topZoneY;
      if (!nearTop) continue;
      if (!best || fontSize > best.fontSize) {
        best = { x, y, width, height, fontSize, str: String(item.str || '') };
      }
    }
    try { await pdf.cleanup(); } catch (_) { /* ignore */ }
    if (!best) return null;
    // Expand box slightly to ensure full wipe across line
    const padX = Math.min(24, viewport.width * 0.05);
    const padY = Math.min(16, pageHeight * 0.02);
    return {
      x: Math.max(0, best.x - padX),
      y: Math.max(0, best.y - padY),
      width: Math.min(viewport.width, best.width + padX * 2),
      height: best.height + padY * 2,
    };
  } catch (_) {
    return null;
  }
}

/**
 * Detect a conservative top wipe band.
 * Chooses the largest-font baseline in the upper ~45% of the page
 * and returns a bottom Y for a full-width wipe band.
 */
async function detectTopWipeBand(pdfBuffer) {
  if (!pdfjsLib) return null;
  try {
    const loadingTask = pdfjsLib.getDocument({ data: pdfBuffer });
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent();
    const minY = viewport.height * 0.55; // upper 45%
    let anchor = null; // { y, fontSize }
    for (const item of (textContent.items || [])) {
      const t = item.transform || [1, 0, 0, 1, 0, 0];
      const y = Number(t[5]) || 0;
      const sx = Math.hypot(Number(t[0]) || 0, Number(t[1]) || 0);
      const sy = Math.hypot(Number(t[2]) || 0, Number(t[3]) || 0);
      const fontSize = Math.max(sx, sy) || Math.abs(Number(t[3]) || 0);
      if (y >= minY) {
        if (!anchor || fontSize > anchor.fontSize || (fontSize === anchor.fontSize && y > anchor.y)) {
          anchor = { y, fontSize };
        }
      }
    }
    try { await pdf.cleanup(); } catch (_) { /* ignore */ }
    if (!anchor) return null;
    const padding = Math.max(10, anchor.fontSize * 0.6);
    const bandBottom = Math.max(minY - 10, anchor.y - padding);
    return { bandBottom, pageHeight: viewport.height, pageWidth: viewport.width };
  } catch (_) {
    return null;
  }
}

/**
 * Overlay a new heading on the first page of an uploaded PDF.
 * - Optionally wipes the top area to remove the old heading.
 * - Draws heading and optional subheading centered at the top.
 * @param {Buffer} pdfBuffer
 * @param {Object} opts
 * @param {string} opts.heading - Main heading text (required)
 * @param {string} [opts.subheading] - Secondary line under heading
 * @param {number} [opts.wipeTopHeight=0] - If 0 or not provided, auto-detect and wipe heading box
 * @param {number} [opts.marginTop=40] - Top margin for text placement
 * @param {number} [opts.fontSize=24] - Heading font size
 * @param {number} [opts.subFontSize=14] - Subheading font size
 * @returns {Promise<{ filename: string, path: string }>} Saved file info
 */
async function overlayHeadingOnPdf(pdfBuffer, opts = {}) {
  const heading = String(opts.heading || '').trim();
  const subheading = String(opts.subheading || '').trim();
  const wipeTopHeight = Number.isFinite(Number(opts.wipeTopHeight)) ? Number(opts.wipeTopHeight) : 0;
  const marginTop = Number.isFinite(opts.marginTop) ? Number(opts.marginTop) : 40;
  const fontSize = Number.isFinite(opts.fontSize) ? Number(opts.fontSize) : 24;
  const subFontSize = Number.isFinite(opts.subFontSize) ? Number(opts.subFontSize) : 14;

  if (!heading) throw new Error('heading_required');

  const pdfDoc = await PDFDocument.load(pdfBuffer);
  const pages = pdfDoc.getPages();
  if (!pages.length) throw new Error('empty_pdf');
  const page = pages[0];
  const { width, height: pageHeight } = page.getSize();

  // Smart wipe: if wipeTopHeight <= 0, detect a full-width top band; else wipe fixed top band
  let headingBox = null;
  if (!wipeTopHeight || wipeTopHeight <= 0) {
    const topBand = await detectTopWipeBand(pdfBuffer);
    if (topBand && Number.isFinite(topBand.bandBottom)) {
      const bandBottom = Math.max(0, Math.min(pageHeight - 5, topBand.bandBottom));
      const bandHeight = Math.max(20, pageHeight - bandBottom);
      page.drawRectangle({ x: 0, y: bandBottom, width, height: bandHeight, color: rgb(1, 1, 1) });
    } else {
      // Fallback: try a tight heading box wipe
      headingBox = await detectHeadingBounds(pdfBuffer);
      if (headingBox) {
        page.drawRectangle({
          x: headingBox.x,
          y: headingBox.y - headingBox.height,
          width: headingBox.width,
          height: headingBox.height,
          color: rgb(1, 1, 1),
        });
      }
    }
  } else {
    page.drawRectangle({
      x: 0,
      y: pageHeight - wipeTopHeight,
      width,
      height: wipeTopHeight,
      color: rgb(1, 1, 1),
    });
  }

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const headingWidth = font.widthOfTextAtSize(heading, fontSize);
  let headingX = (width - headingWidth) / 2;
  let headingY = pageHeight - marginTop - fontSize; // from top down
  if (headingBox) {
    headingX = headingBox.x + Math.max(0, (headingBox.width - headingWidth) / 2);
    // Place heading roughly centered vertically within wiped box
    headingY = headingBox.y - Math.max(fontSize, headingBox.height * 0.6);
  }

  page.drawText(heading, {
    x: headingX,
    y: headingY,
    size: fontSize,
    font,
    color: rgb(0, 0, 0),
  });

  if (subheading) {
    const subWidth = font.widthOfTextAtSize(subheading, subFontSize);
    let subX = (width - subWidth) / 2;
    let subY = headingY - subFontSize - 6;
    if (headingBox) {
      subX = headingBox.x + Math.max(0, (headingBox.width - subWidth) / 2);
      subY = headingY - subFontSize - 6;
    }
    page.drawText(subheading, {
      x: subX,
      y: subY,
      size: subFontSize,
      font,
      color: rgb(0.2, 0.2, 0.2),
    });
  }

  const bytes = await pdfDoc.save();
  const resumesDir = path.join(config.dataDir, 'resumes');
  ensureDir(resumesDir);
  const filename = `overlay-${Date.now()}.pdf`;
  const outPath = path.join(resumesDir, filename);
  fs.writeFileSync(outPath, bytes);
  return { filename, path: outPath };
}

module.exports = { overlayHeadingOnPdf };