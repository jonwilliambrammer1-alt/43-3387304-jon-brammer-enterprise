import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';
import type { FullUncompressedBlueprint } from './blueprintBuilder';
import { formatBytes } from './zipBuilder';

// US Letter in points (8.5 x 11 in)
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN_X = 44;
const MARGIN_TOP = 54;
const MARGIN_BOTTOM = 48;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

// DocuLedger institutional palette
const COLORS = {
  slate950: rgb(0.039, 0.059, 0.114),
  slate900: rgb(0.059, 0.09, 0.165),
  slate800: rgb(0.118, 0.161, 0.231),
  slate700: rgb(0.2, 0.255, 0.333),
  slate600: rgb(0.278, 0.333, 0.412),
  slate500: rgb(0.392, 0.455, 0.545),
  slate400: rgb(0.58, 0.639, 0.722),
  slate200: rgb(0.886, 0.91, 0.941),
  slate100: rgb(0.945, 0.961, 0.976),
  slate50: rgb(0.973, 0.98, 0.988),
  white: rgb(1, 1, 1),
  blue700: rgb(0.114, 0.306, 0.847),
  blue800: rgb(0.118, 0.251, 0.686),
  blue100: rgb(0.859, 0.918, 0.996),
  blue50: rgb(0.937, 0.965, 1),
  emerald800: rgb(0.024, 0.373, 0.275),
  emerald200: rgb(0.655, 0.953, 0.816),
  emerald50: rgb(0.925, 0.992, 0.961),
  amber800: rgb(0.573, 0.251, 0.055),
  amber200: rgb(0.992, 0.902, 0.541),
  amber50: rgb(1, 0.984, 0.922),
  red800: rgb(0.6, 0.106, 0.106),
  red200: rgb(0.996, 0.792, 0.792),
  red50: rgb(0.996, 0.949, 0.949),
};

export interface BlueprintPdfReportResult {
  pdfBytes: Uint8Array;
  fileName: string;
  pageCount: number;
  byteLength: number;
  blueprintId: string;
  generatedAtIso: string;
}

const CHAR_REPLACEMENTS: Record<string, string> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201A': "'",
  '\u201B': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u201E': '"',
  '\u2013': '-',
  '\u2014': '--',
  '\u2015': '--',
  '\u2022': '*',
  '\u2026': '...',
  '\u00B7': '|',
  '\u00A0': ' ',
  '\u200B': '',
  '\u200C': '',
  '\u200D': '',
  '\uFEFF': '',
  '\u2192': '->',
  '\u2190': '<-',
  '\u2194': '<->',
  '\u2265': '>=',
  '\u2264': '<=',
  '\u2260': '!=',
  '\u00D7': 'x',
  '\u2713': '[x]',
  '\u2714': '[x]',
  '\u2715': '[ ]',
  '\u2717': '[ ]',
  '\u2610': '[ ]',
  '\u2611': '[x]',
  '\u2612': '[x]',
  '\u00B6': 'P',
  '\u00A7': 'Sec.',
  '\u2122': '(TM)',
  '\u00AE': '(R)',
  '\u00A9': '(c)',
  '\u2020': '+',
  '\u2021': '++',
  '\u00AB': '"',
  '\u00BB': '"',
  '\u2039': "'",
  '\u203A': "'",
  '\u2500': '-',
  '\u2501': '-',
  '\u2502': '|',
  '\u25AA': '*',
  '\u25CF': '*',
  '\u25CB': 'o',
  '\u25B8': '>',
  '\u25BE': 'v',
};

/**
 * Normalizes Unicode strings to WinAnsi-safe ASCII/Latin-1 text so pdf-lib
 * StandardFonts (Helvetica, Courier) never throw on unsupported glyphs.
 */
export function sanitizePdfText(input: unknown): string {
  const raw = String(input ?? '');
  if (!raw) return '';

  let out = '';
  for (const ch of raw) {
    if (ch === '\r') continue;
    if (ch === '\t') {
      out += '  ';
      continue;
    }
    if (ch === '\n') {
      out += '\n';
      continue;
    }
    const mapped = CHAR_REPLACEMENTS[ch];
    if (mapped !== undefined) {
      out += mapped;
      continue;
    }
    const code = ch.codePointAt(0) ?? 0;
    // Standard printable ASCII or safe Latin-1 subset supported by WinAnsi
    if (
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa1 && code <= 0xff)
    ) {
      out += ch;
    } else if (code >= 0x80) {
      out += '?';
    }
  }
  return out;
}

/**
 * Wraps text into lines that fit within maxWidth using the given PDF font and size.
 * Preserves explicit newlines and hard-splits unbroken tokens (URLs, hashes, IDs).
 */
export function wrapTextLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const safe = sanitizePdfText(text);
  if (!safe) return [''];
  const effectiveMax = Math.max(24, maxWidth);
  const paragraphs = safe.split('\n');
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trimEnd();
    if (!trimmed) {
      lines.push('');
      continue;
    }

    const words = trimmed.split(/\s+/);
    let current = '';

    for (const word of words) {
      if (!word) continue;
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= effectiveMax) {
        current = candidate;
        continue;
      }

      if (current) {
        lines.push(current);
        current = '';
      }

      // If single word fits on its own line, keep it intact
      if (font.widthOfTextAtSize(word, fontSize) <= effectiveMax) {
        current = word;
      } else {
        // Hard-break long unbroken token (e.g., SHA-512 hash or long filename)
        let chunk = '';
        for (const ch of word) {
          const next = chunk + ch;
          if (chunk && font.widthOfTextAtSize(next, fontSize) > effectiveMax) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk = next;
          }
        }
        current = chunk;
      }
    }

    if (current) {
      lines.push(current);
    }
  }

  return lines.length > 0 ? lines : [''];
}

function getToneColors(tone: 'critical' | 'high' | 'ok' | 'info' | 'neutral') {
  switch (tone) {
    case 'critical':
      return { bg: COLORS.red50, border: COLORS.red200, text: COLORS.red800 };
    case 'high':
      return { bg: COLORS.amber50, border: COLORS.amber200, text: COLORS.amber800 };
    case 'ok':
      return { bg: COLORS.emerald50, border: COLORS.emerald200, text: COLORS.emerald800 };
    case 'info':
      return { bg: COLORS.blue50, border: COLORS.blue100, text: COLORS.blue800 };
    default:
      return { bg: COLORS.slate100, border: COLORS.slate200, text: COLORS.slate700 };
  }
}

function stripMarkdownNoise(md: string): string {
  return sanitizePdfText(md)
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
}

interface PdfCursorContext {
  pdfDoc: PDFDocument;
  page: PDFPage;
  y: number;
  pageIndex: number;
  fontRegular: PDFFont;
  fontBold: PDFFont;
  fontMono: PDFFont;
  blueprint: FullUncompressedBlueprint;
}

function addFormattedPage(ctx: PdfCursorContext): PDFPage {
  const page = ctx.pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  ctx.page = page;
  ctx.pageIndex += 1;

  if (ctx.pageIndex > 1) {
    // Running header for continuation pages
    page.drawRectangle({
      x: 0,
      y: PAGE_HEIGHT - 34,
      width: PAGE_WIDTH,
      height: 34,
      color: COLORS.slate900,
    });
    page.drawRectangle({
      x: 0,
      y: PAGE_HEIGHT - 36,
      width: PAGE_WIDTH,
      height: 2,
      color: COLORS.blue700,
    });

    const headerTitle = sanitizePdfText(ctx.blueprint.label).slice(0, 62);
    page.drawText(headerTitle, {
      x: MARGIN_X,
      y: PAGE_HEIGHT - 22,
      size: 8.5,
      font: ctx.fontBold,
      color: COLORS.white,
    });

    const rightTag = sanitizePdfText(`${ctx.blueprint.blueprintId}  |  COMPLIANCE BLUEPRINT REPORT`);
    const rightWidth = ctx.fontMono.widthOfTextAtSize(rightTag, 7);
    page.drawText(rightTag, {
      x: PAGE_WIDTH - MARGIN_X - rightWidth,
      y: PAGE_HEIGHT - 21,
      size: 7,
      font: ctx.fontMono,
      color: COLORS.slate400,
    });

    ctx.y = PAGE_HEIGHT - MARGIN_TOP;
  } else {
    ctx.y = PAGE_HEIGHT;
  }

  return page;
}

function ensureSpace(ctx: PdfCursorContext, neededHeight: number): void {
  const minY = MARGIN_BOTTOM;
  if (ctx.y - neededHeight < minY) {
    addFormattedPage(ctx);
  }
}

function drawBadge(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  font: PDFFont,
  tone: 'critical' | 'high' | 'ok' | 'info' | 'neutral',
  fontSize = 6.5
): number {
  const label = sanitizePdfText(text).toUpperCase();
  const textWidth = font.widthOfTextAtSize(label, fontSize);
  const padX = 5;
  const height = fontSize + 5;
  const width = textWidth + padX * 2;
  const colors = getToneColors(tone);

  page.drawRectangle({
    x,
    y: y - 2,
    width,
    height,
    color: colors.bg,
    borderColor: colors.border,
    borderWidth: 0.6,
  });

  page.drawText(label, {
    x: x + padX,
    y: y + 1,
    size: fontSize,
    font,
    color: colors.text,
  });

  return width;
}

function drawSectionHeading(
  ctx: PdfCursorContext,
  numberLabel: string,
  title: string,
  subtitle?: string,
  minFollowingHeight = 68
): void {
  const headingHeight = subtitle ? 44 : 30;
  ensureSpace(ctx, headingHeight + minFollowingHeight);
  ctx.y -= 8;

  // Accent bar + heading
  ctx.page.drawRectangle({
    x: MARGIN_X,
    y: ctx.y - 13,
    width: 3,
    height: 14,
    color: COLORS.blue700,
  });

  const fullTitle = sanitizePdfText(`${numberLabel}  ${title}`);
  ctx.page.drawText(fullTitle, {
    x: MARGIN_X + 9,
    y: ctx.y - 11,
    size: 11.5,
    font: ctx.fontBold,
    color: COLORS.slate900,
  });

  ctx.y -= 18;
  ctx.page.drawLine({
    start: { x: MARGIN_X, y: ctx.y },
    end: { x: PAGE_WIDTH - MARGIN_X, y: ctx.y },
    thickness: 0.8,
    color: COLORS.slate200,
  });
  ctx.y -= 8;

  if (subtitle) {
    const subLines = wrapTextLines(subtitle, ctx.fontRegular, 8, CONTENT_WIDTH);
    for (const line of subLines) {
      ensureSpace(ctx, 11);
      ctx.page.drawText(line, {
        x: MARGIN_X,
        y: ctx.y - 7,
        size: 8,
        font: ctx.fontRegular,
        color: COLORS.slate500,
      });
      ctx.y -= 10.5;
    }
    ctx.y -= 3;
  }
}

function drawWrappedBlock(
  ctx: PdfCursorContext,
  text: string,
  options: {
    font?: PDFFont;
    size?: number;
    color?: ReturnType<typeof rgb>;
    x?: number;
    maxWidth?: number;
    lineHeight?: number;
    spaceAfter?: number;
  } = {}
): void {
  const font = options.font ?? ctx.fontRegular;
  const size = options.size ?? 8.5;
  const color = options.color ?? COLORS.slate700;
  const x = options.x ?? MARGIN_X;
  const maxWidth = options.maxWidth ?? CONTENT_WIDTH - (x - MARGIN_X);
  const lineHeight = options.lineHeight ?? size * 1.38;
  const lines = wrapTextLines(text, font, size, maxWidth);

  for (const line of lines) {
    ensureSpace(ctx, lineHeight + 2);
    if (line) {
      ctx.page.drawText(line, {
        x,
        y: ctx.y - size,
        size,
        font,
        color,
      });
    }
    ctx.y -= lineHeight;
  }

  if (options.spaceAfter) {
    ctx.y -= options.spaceAfter;
  }
}

function drawKeyValueRow(
  ctx: PdfCursorContext,
  label: string,
  value: string,
  x: number,
  width: number,
  isMono = false
): number {
  const labelText = sanitizePdfText(label);
  const font = isMono ? ctx.fontMono : ctx.fontRegular;
  const valSize = isMono ? 7.5 : 8;
  const lines = wrapTextLines(value || '-', font, valSize, width);

  ctx.page.drawText(labelText.toUpperCase(), {
    x,
    y: ctx.y - 6.5,
    size: 6.2,
    font: ctx.fontBold,
    color: COLORS.slate500,
  });

  let localY = ctx.y - 16;
  for (const line of lines.slice(0, 3)) {
    ctx.page.drawText(line, {
      x,
      y: localY,
      size: valSize,
      font,
      color: COLORS.slate900,
    });
    localY -= 10;
  }
  return 16 + Math.min(lines.length, 3) * 10;
}

function drawBorderedCard(
  ctx: PdfCursorContext,
  height: number,
  fillColor: ReturnType<typeof rgb>,
  borderColor: ReturnType<typeof rgb>,
  accentColor?: ReturnType<typeof rgb>
): { topY: number; x: number; width: number } {
  ensureSpace(ctx, height + 6);
  const topY = ctx.y;
  ctx.page.drawRectangle({
    x: MARGIN_X,
    y: topY - height,
    width: CONTENT_WIDTH,
    height,
    color: fillColor,
    borderColor,
    borderWidth: 0.7,
  });
  if (accentColor) {
    ctx.page.drawRectangle({
      x: MARGIN_X,
      y: topY - height,
      width: 3,
      height,
      color: accentColor,
    });
  }
  ctx.y -= height + 6;
  return { topY, x: MARGIN_X, width: CONTENT_WIDTH };
}

function addFootersToAllPages(
  pdfDoc: PDFDocument,
  blueprint: FullUncompressedBlueprint,
  fontRegular: PDFFont,
  fontMono: PDFFont
): void {
  const pages = pdfDoc.getPages();
  const total = pages.length;
  const datePart = sanitizePdfText(blueprint.generatedAtIso.slice(0, 19).replace('T', ' ') + 'Z');
  const digestPart = sanitizePdfText(blueprint.integrityDigest);

  for (let i = 0; i < total; i++) {
    const page = pages[i];
    page.drawLine({
      start: { x: MARGIN_X, y: 34 },
      end: { x: PAGE_WIDTH - MARGIN_X, y: 34 },
      thickness: 0.6,
      color: COLORS.slate200,
    });

    const leftText = sanitizePdfText(
      `DocuLedger  |  EIN ${blueprint.entity.ein}  |  Digest: ${digestPart}`
    );
    page.drawText(leftText, {
      x: MARGIN_X,
      y: 22,
      size: 6.5,
      font: fontMono,
      color: COLORS.slate500,
    });

    const rightText = sanitizePdfText(`Generated ${datePart}  |  Page ${i + 1} of ${total}`);
    const rightWidth = fontRegular.widthOfTextAtSize(rightText, 6.8);
    page.drawText(rightText, {
      x: PAGE_WIDTH - MARGIN_X - rightWidth,
      y: 22,
      size: 6.8,
      font: fontRegular,
      color: COLORS.slate500,
    });
  }
}

/**
 * Generates a formatted multi-page PDF compliance report from a FullUncompressedBlueprint.
 */
export async function generateBlueprintPdfReport(
  blueprint: FullUncompressedBlueprint
): Promise<BlueprintPdfReportResult> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(sanitizePdfText(`${blueprint.label} - Compliance Blueprint Report`));
  pdfDoc.setSubject(
    sanitizePdfText(
      `DocuLedger compliance blueprint package ${blueprint.blueprintId} for ${blueprint.entity.name} (EIN ${blueprint.entity.ein})`
    )
  );
  pdfDoc.setAuthor(sanitizePdfText(blueprint.entity.name || 'DocuLedger'));
  pdfDoc.setCreator('DocuLedger Blueprint Packager');
  pdfDoc.setProducer('pdf-lib');
  pdfDoc.setCreationDate(new Date(blueprint.generatedAtIso));
  pdfDoc.setModificationDate(new Date(blueprint.generatedAtIso));

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  const ctx: PdfCursorContext = {
    pdfDoc,
    page: undefined as unknown as PDFPage,
    y: PAGE_HEIGHT,
    pageIndex: 0,
    fontRegular,
    fontBold,
    fontMono,
    blueprint,
  };

  addFormattedPage(ctx);

  // ==================== COVER / PAGE 1 ====================
  // Hero Header Band
  const bannerHeight = 128;
  ctx.page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - bannerHeight,
    width: PAGE_WIDTH,
    height: bannerHeight,
    color: COLORS.slate900,
  });
  ctx.page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - bannerHeight - 4,
    width: PAGE_WIDTH,
    height: 4,
    color: COLORS.blue700,
  });

  ctx.page.drawText('DOCULEDGER  |  COMPLIANCE BLUEPRINT REPORT', {
    x: MARGIN_X,
    y: PAGE_HEIGHT - 34,
    size: 8.5,
    font: fontMono,
    color: COLORS.blue100,
  });

  const titleLines = wrapTextLines(blueprint.label, fontBold, 19, CONTENT_WIDTH - 20);
  let titleY = PAGE_HEIGHT - 60;
  for (const line of titleLines.slice(0, 2)) {
    ctx.page.drawText(line, {
      x: MARGIN_X,
      y: titleY,
      size: 19,
      font: fontBold,
      color: COLORS.white,
    });
    titleY -= 23;
  }

  const metaLine = sanitizePdfText(
    `ID: ${blueprint.blueprintId}   |   Schema: ${blueprint.schemaVersion}   |   Mode: ${blueprint.mode.toUpperCase()}   |   Lang: ${blueprint.environment.activeLanguage.toUpperCase()}`
  );
  ctx.page.drawText(metaLine, {
    x: MARGIN_X,
    y: PAGE_HEIGHT - bannerHeight + 24,
    size: 7.5,
    font: fontMono,
    color: COLORS.slate400,
  });

  const digestLine = sanitizePdfText(`Integrity Digest: ${blueprint.integrityDigest}`);
  ctx.page.drawText(digestLine, {
    x: MARGIN_X,
    y: PAGE_HEIGHT - bannerHeight + 11,
    size: 7.2,
    font: fontMono,
    color: COLORS.slate400,
  });

  ctx.y = PAGE_HEIGHT - bannerHeight - 20;

  // Entity & Notice Profile Card
  const profileHeight = 112;
  const profileBox = drawBorderedCard(ctx, profileHeight, COLORS.slate50, COLORS.slate200, COLORS.blue700);
  const colW = (profileBox.width - 36) / 3;

  ctx.page.drawText('ENTITY & OFFICIAL NOTICE PROFILE', {
    x: profileBox.x + 12,
    y: profileBox.topY - 16,
    size: 7.5,
    font: fontBold,
    color: COLORS.blue700,
  });

  ctx.y = profileBox.topY - 26;
  drawKeyValueRow(ctx, 'Legal Entity', blueprint.entity.name, profileBox.x + 12, colW * 2 + 12, false);
  drawKeyValueRow(
    ctx,
    'EIN / Name Control',
    `${blueprint.entity.ein} / ${blueprint.entity.nameControl}`,
    profileBox.x + 12 + colW * 2 + 18,
    colW - 6,
    true
  );

  ctx.y = profileBox.topY - 62;
  drawKeyValueRow(
    ctx,
    'Notice Code & Date',
    `${blueprint.entity.noticeCode} (${blueprint.entity.noticeDate})`,
    profileBox.x + 12,
    colW,
    false
  );
  drawKeyValueRow(ctx, 'Care-Of Officer', blueprint.entity.careOf, profileBox.x + 18 + colW, colW, false);
  drawKeyValueRow(
    ctx,
    'Classification',
    blueprint.entity.classification,
    profileBox.x + 24 + colW * 2,
    colW - 12,
    false
  );

  const afterProfileY = profileBox.topY - profileHeight - 10;
  ctx.y = afterProfileY;

  // KPI Grid (6 metrics in 2 rows of 3)
  const enabledDoctrinesCount = blueprint.doctrines.filter((d) => d.enabled).length;
  const kpis = [
    {
      label: 'MASTER PDF CORPUS',
      value: `${blueprint.counts.totalPdfFiles} PDFs / ${blueprint.counts.totalPages} pp`,
      accent: COLORS.slate900,
    },
    {
      label: 'INDEXED RECORDS',
      value: `${blueprint.counts.totalCorpusItems}`,
      accent: COLORS.slate900,
    },
    {
      label: 'ROADMAP PROGRESS',
      value: `${blueprint.counts.completedRoadmapSteps}/${blueprint.counts.totalRoadmapSteps} (${
        blueprint.counts.totalRoadmapSteps > 0
          ? Math.round(
              (blueprint.counts.completedRoadmapSteps / blueprint.counts.totalRoadmapSteps) * 100
            )
          : 0
      }%)`,
      accent: COLORS.blue700,
    },
    {
      label: 'DIRECTIVES / VERDICTS',
      value: `${blueprint.counts.totalDirectives} / ${blueprint.counts.totalVerdicts}`,
      accent: COLORS.slate900,
    },
    {
      label: 'BURN NOTICES / ISSUERS',
      value: `${blueprint.counts.totalBurnNotices} / ${blueprint.counts.totalBurnIssuers}`,
      accent: blueprint.burnNoticeLedger.criticalOpen > 0 ? COLORS.red800 : COLORS.emerald800,
    },
    {
      label: 'ACTIVE DOCTRINES',
      value: `${enabledDoctrinesCount} / ${blueprint.doctrines.length}`,
      accent: COLORS.blue700,
    },
  ];

  const kpiGap = 8;
  const kpiW = (CONTENT_WIDTH - kpiGap * 2) / 3;
  const kpiH = 44;

  for (let row = 0; row < 2; row++) {
    ensureSpace(ctx, kpiH + 6);
    const rowTop = ctx.y;
    for (let col = 0; col < 3; col++) {
      const kpi = kpis[row * 3 + col];
      const kx = MARGIN_X + col * (kpiW + kpiGap);
      ctx.page.drawRectangle({
        x: kx,
        y: rowTop - kpiH,
        width: kpiW,
        height: kpiH,
        color: COLORS.white,
        borderColor: COLORS.slate200,
        borderWidth: 0.7,
      });
      ctx.page.drawRectangle({
        x: kx,
        y: rowTop - 2.5,
        width: kpiW,
        height: 2.5,
        color: kpi.accent,
      });
      ctx.page.drawText(sanitizePdfText(kpi.label), {
        x: kx + 9,
        y: rowTop - 15,
        size: 6.2,
        font: fontBold,
        color: COLORS.slate500,
      });
      ctx.page.drawText(sanitizePdfText(kpi.value), {
        x: kx + 9,
        y: rowTop - 33,
        size: 12.5,
        font: fontBold,
        color: kpi.accent,
      });
    }
    ctx.y -= kpiH + 8;
  }

  // Executive Summary
  drawSectionHeading(
    ctx,
    '01',
    'Executive Summary & Package Scope',
    'Complete institutional snapshot including entity notice metadata, doctrine configuration, roadmap compliance, risk flags, advisories, and master corpus index.'
  );

  drawWrappedBlock(
    ctx,
    blueprint.fullDocumentAnalysis.executiveSummary || 'No executive summary recorded.',
    { size: 8.8, color: COLORS.slate800, spaceAfter: 6 }
  );

  if (blueprint.entity.mailingAddress || blueprint.entity.issuingAuthority) {
    const infoText = [
      blueprint.entity.issuingAuthority ? `Issuing Authority: ${blueprint.entity.issuingAuthority}` : '',
      blueprint.entity.mailingAddress ? `Mailing Address: ${blueprint.entity.mailingAddress}` : '',
      `Generated: ${blueprint.generatedAtIso}`,
      `Operational Mode: ${blueprint.environment.operationalMode}  |  UN Frameworks: ${
        blueprint.environment.selectedUnFrameworks.length > 0
          ? blueprint.environment.selectedUnFrameworks.join(', ')
          : 'Default'
      }`,
    ]
      .filter(Boolean)
      .join('\n');

    const lines = wrapTextLines(infoText, fontRegular, 7.8, CONTENT_WIDTH - 22);
    const boxH = lines.length * 10.8 + 14;
    const box = drawBorderedCard(ctx, boxH, COLORS.blue50, COLORS.blue100, COLORS.blue700);
    let ly = box.topY - 14;
    for (const line of lines) {
      ctx.page.drawText(line, {
        x: box.x + 11,
        y: ly,
        size: 7.8,
        font: fontRegular,
        color: COLORS.slate800,
      });
      ly -= 10.8;
    }
  }

  // Snapshot Contents Summary Table
  const summaryRows = [
    ['Active Architecture Modules', `${blueprint.modules.length}`],
    ['Compliance Roadmap Steps', `${blueprint.counts.totalRoadmapSteps} (${blueprint.counts.completedRoadmapSteps} completed)`],
    ['Risk Flags / Referenced Forms', `${blueprint.fullDocumentAnalysis.riskFlags.length} flags / ${blueprint.fullDocumentAnalysis.referencedForms.length} forms`],
    ['Strategic Directives', `${blueprint.counts.totalDirectives}`],
    ['Decision Verdicts (ICD 203)', `${blueprint.counts.totalVerdicts}`],
    ['Burn Notices / Authorized Issuers', `${blueprint.counts.totalBurnNotices} notices (${blueprint.burnNoticeLedger.activeNotices} active, ${blueprint.burnNoticeLedger.criticalOpen} critical) / ${blueprint.counts.totalBurnIssuers} issuers`],
    ['Drafted Artifacts & GovComm Dispatches', `${blueprint.counts.totalArtifacts} artifacts / ${blueprint.counts.totalDispatches} dispatches`],
    ['Command Core Turns / Override Logs', `${blueprint.counts.totalTurns} turns / ${blueprint.counts.totalOverrideLogs} logs`],
  ];

  const rowH = 15;
  ensureSpace(ctx, summaryRows.length * rowH + 22);
  ctx.y -= 2;
  ctx.page.drawRectangle({
    x: MARGIN_X,
    y: ctx.y - 16,
    width: CONTENT_WIDTH,
    height: 16,
    color: COLORS.slate900,
  });
  ctx.page.drawText('SECTION / RECORD GROUP', {
    x: MARGIN_X + 8,
    y: ctx.y - 11,
    size: 6.8,
    font: fontBold,
    color: COLORS.white,
  });
  ctx.page.drawText('INCLUDED IN THIS REPORT', {
    x: MARGIN_X + 250,
    y: ctx.y - 11,
    size: 6.8,
    font: fontBold,
    color: COLORS.white,
  });
  ctx.y -= 16;

  summaryRows.forEach(([k, v], idx) => {
    ctx.page.drawRectangle({
      x: MARGIN_X,
      y: ctx.y - rowH,
      width: CONTENT_WIDTH,
      height: rowH,
      color: idx % 2 === 0 ? COLORS.white : COLORS.slate50,
      borderColor: COLORS.slate200,
      borderWidth: 0.4,
    });
    ctx.page.drawText(sanitizePdfText(k), {
      x: MARGIN_X + 8,
      y: ctx.y - 10.5,
      size: 7.8,
      font: fontBold,
      color: COLORS.slate800,
    });
    ctx.page.drawText(sanitizePdfText(v), {
      x: MARGIN_X + 250,
      y: ctx.y - 10.5,
      size: 7.8,
      font: fontMono,
      color: COLORS.slate700,
    });
    ctx.y -= rowH;
  });
  ctx.y -= 8;

  // ==================== SECTION 02: DOCTRINES & MODULES ====================
  drawSectionHeading(
    ctx,
    '02',
    'Active Doctrines & System Architecture Modules',
    'Governance frameworks and functional modules configured in this DocuLedger blueprint snapshot.'
  );

  for (const doctrine of blueprint.doctrines) {
    ensureSpace(ctx, 18);
    const badgeW = drawBadge(
      ctx.page,
      doctrine.enabled ? 'ON' : 'OFF',
      MARGIN_X,
      ctx.y - 11,
      fontBold,
      doctrine.enabled ? 'ok' : 'neutral',
      6.5
    );
    ctx.page.drawText(sanitizePdfText(doctrine.label), {
      x: MARGIN_X + badgeW + 8,
      y: ctx.y - 10,
      size: 8.5,
      font: doctrine.enabled ? fontBold : fontRegular,
      color: doctrine.enabled ? COLORS.slate900 : COLORS.slate500,
    });
    ctx.y -= 17;
  }

  ctx.y -= 6;
  for (const mod of blueprint.modules) {
    const descLines = wrapTextLines(mod.description, fontRegular, 7.8, CONTENT_WIDTH - 24);
    const h = 21 + descLines.length * 10.2;
    const box = drawBorderedCard(ctx, h, COLORS.slate50, COLORS.slate200);
    ctx.page.drawText(sanitizePdfText(mod.name), {
      x: box.x + 10,
      y: box.topY - 12,
      size: 8.8,
      font: fontBold,
      color: COLORS.slate900,
    });
    const secW = drawBadge(
      ctx.page,
      mod.section,
      box.x + box.width - 10 - fontBold.widthOfTextAtSize(sanitizePdfText(mod.section).toUpperCase(), 6.2) - 10,
      box.topY - 13,
      fontBold,
      'info',
      6.2
    );
    void secW;
    let ly = box.topY - 24;
    for (const line of descLines) {
      ctx.page.drawText(line, {
        x: box.x + 10,
        y: ly,
        size: 7.8,
        font: fontRegular,
        color: COLORS.slate600,
      });
      ly -= 10.2;
    }
  }

  // ==================== SECTION 03: RISK FLAGS, OBLIGATIONS & FORMS ====================
  drawSectionHeading(
    ctx,
    '03',
    'Risk Flags, Key Obligations & Referenced Forms',
    'Compliance findings extracted from the primary entity notice and supporting federal guidance.'
  );

  if (blueprint.fullDocumentAnalysis.riskFlags.length === 0) {
    drawWrappedBlock(ctx, 'No risk flags recorded.', { size: 8, color: COLORS.slate500, spaceAfter: 6 });
  } else {
    for (const flag of blueprint.fullDocumentAnalysis.riskFlags) {
      const detailLines = wrapTextLines(flag.detail, fontRegular, 7.8, CONTENT_WIDTH - 24);
      const tone =
        flag.severity === 'critical'
          ? 'critical'
          : flag.severity === 'warning'
            ? 'high'
            : 'info';
      const accent =
        tone === 'critical' ? COLORS.red800 : tone === 'high' ? COLORS.amber800 : COLORS.blue700;
      const boxH = 22 + detailLines.length * 10.4;
      const box = drawBorderedCard(ctx, boxH, getToneColors(tone).bg, getToneColors(tone).border, accent);

      const bw = drawBadge(ctx.page, flag.severity, box.x + 10, box.topY - 13, fontBold, tone, 6.2);
      ctx.page.drawText(sanitizePdfText(flag.title), {
        x: box.x + 16 + bw,
        y: box.topY - 12,
        size: 8.6,
        font: fontBold,
        color: COLORS.slate900,
      });

      let ly = box.topY - 25;
      for (const line of detailLines) {
        ctx.page.drawText(line, {
          x: box.x + 10,
          y: ly,
          size: 7.8,
          font: fontRegular,
          color: COLORS.slate700,
        });
        ly -= 10.4;
      }
    }
  }

  if (blueprint.fullDocumentAnalysis.keyObligations.length > 0) {
    ensureSpace(ctx, 64);
    ctx.page.drawText('Key Statutory & Filing Obligations', {
      x: MARGIN_X,
      y: ctx.y - 10,
      size: 9.2,
      font: fontBold,
      color: COLORS.slate900,
    });
    ctx.y -= 16;

    for (const ob of blueprint.fullDocumentAnalysis.keyObligations) {
      drawWrappedBlock(ctx, `* ${ob}`, {
        size: 8,
        color: COLORS.slate700,
        x: MARGIN_X + 6,
        maxWidth: CONTENT_WIDTH - 10,
        spaceAfter: 2,
      });
    }
    ctx.y -= 5;
  }

  if (blueprint.fullDocumentAnalysis.referencedForms.length > 0) {
    ensureSpace(ctx, 68);
    ctx.page.drawText('Referenced IRS / Regulatory Forms', {
      x: MARGIN_X,
      y: ctx.y - 10,
      size: 9.2,
      font: fontBold,
      color: COLORS.slate900,
    });
    ctx.y -= 16;

    for (const form of blueprint.fullDocumentAnalysis.referencedForms) {
      const purposeLines = wrapTextLines(form.purpose, fontRegular, 7.6, CONTENT_WIDTH - 24);
      const h = 21 + purposeLines.length * 9.8;
      const box = drawBorderedCard(ctx, h, COLORS.white, COLORS.slate200);
      const tone =
        form.urgency === 'immediate' ? 'critical' : form.urgency === 'annual' ? 'high' : 'neutral';
      const bw = drawBadge(ctx.page, form.urgency, box.x + 10, box.topY - 12, fontBold, tone, 6);
      ctx.page.drawText(sanitizePdfText(`${form.code}  --  ${form.title}`), {
        x: box.x + 16 + bw,
        y: box.topY - 11.5,
        size: 8.2,
        font: fontBold,
        color: COLORS.slate900,
      });
      let ly = box.topY - 23;
      for (const line of purposeLines) {
        ctx.page.drawText(line, {
          x: box.x + 10,
          y: ly,
          size: 7.6,
          font: fontRegular,
          color: COLORS.slate600,
        });
        ly -= 9.8;
      }
    }
  }

  // ==================== SECTION 04: COMPLIANCE ROADMAP ====================
  drawSectionHeading(
    ctx,
    '04',
    `Compliance Roadmap (${blueprint.counts.completedRoadmapSteps}/${blueprint.counts.totalRoadmapSteps} Completed)`,
    'Actionable filing and governance milestones with timing windows and verification criteria.'
  );

  if (blueprint.roadmap.length === 0) {
    drawWrappedBlock(ctx, 'No roadmap steps configured.', { size: 8, color: COLORS.slate500, spaceAfter: 6 });
  } else {
    for (const step of blueprint.roadmap) {
      const meta = sanitizePdfText(
        `Category: ${step.category}  |  Timing: ${step.timingWindow}  |  Ref: ${step.formOrReference}`
      );
      const metaLines = wrapTextLines(meta, fontMono, 6.8, CONTENT_WIDTH - 24);
      const actionLines = wrapTextLines(step.actionSummary, fontRegular, 7.7, CONTENT_WIDTH - 24);
      const verifLines = wrapTextLines(
        `Verification: ${step.verificationCriteria}`,
        fontRegular,
        7.3,
        CONTENT_WIDTH - 24
      );
      const h = 25 + metaLines.length * 9 + actionLines.length * 10 + verifLines.length * 9.5;
      const box = drawBorderedCard(
        ctx,
        h,
        step.completed ? COLORS.emerald50 : COLORS.white,
        step.completed ? COLORS.emerald200 : COLORS.slate200,
        step.completed ? COLORS.emerald800 : step.priority === 'high' ? COLORS.amber800 : COLORS.blue700
      );

      let cursorX = box.x + 10;
      const b1 = drawBadge(
        ctx.page,
        step.completed ? 'DONE' : 'OPEN',
        cursorX,
        box.topY - 13,
        fontBold,
        step.completed ? 'ok' : 'neutral',
        6
      );
      cursorX += b1 + 5;
      const b2 = drawBadge(
        ctx.page,
        step.priority,
        cursorX,
        box.topY - 13,
        fontBold,
        step.priority === 'high' ? 'high' : 'info',
        6
      );
      cursorX += b2 + 6;
      const stepTitle = sanitizePdfText(`Step ${step.stepNumber}: ${step.title}`);
      const titleFitted = wrapTextLines(stepTitle, fontBold, 8.4, box.width - (cursorX - box.x) - 10)[0] ?? stepTitle;
      ctx.page.drawText(titleFitted, {
        x: cursorX,
        y: box.topY - 12,
        size: 8.4,
        font: fontBold,
        color: COLORS.slate900,
      });

      let ly = box.topY - 23.5;
      for (const mLine of metaLines) {
        ctx.page.drawText(mLine, {
          x: box.x + 10,
          y: ly,
          size: 6.8,
          font: fontMono,
          color: COLORS.slate500,
        });
        ly -= 9;
      }
      ly -= 2;
      for (const line of actionLines) {
        ctx.page.drawText(line, {
          x: box.x + 10,
          y: ly,
          size: 7.7,
          font: fontRegular,
          color: COLORS.slate800,
        });
        ly -= 10;
      }
      ly -= 1;
      for (const line of verifLines) {
        ctx.page.drawText(line, {
          x: box.x + 10,
          y: ly,
          size: 7.3,
          font: fontRegular,
          color: COLORS.slate600,
        });
        ly -= 9.5;
      }
    }
  }

  // ==================== SECTION 05: DIRECTIVES & VERDICTS ====================
  drawSectionHeading(
    ctx,
    '05',
    `Priority Directives (${blueprint.directives.length}) & Decision Verdicts (${blueprint.verdicts.length})`,
    'Strategic directives and ICD 203 analytic verdicts recorded in working memory.'
  );

  if (blueprint.directives.length === 0) {
    drawWrappedBlock(ctx, 'No strategic directives recorded.', { size: 8, color: COLORS.slate500, spaceAfter: 6 });
  } else {
    for (const dir of blueprint.directives) {
      const rationaleLines = wrapTextLines(dir.rationale, fontRegular, 7.6, CONTENT_WIDTH - 24);
      const citeLine = sanitizePdfText(
        `Category: ${dir.category}  |  Source: ${dir.sourceCitations || 'N/A'}  |  Created: ${dir.createdAt}`
      );
      const citeLines = wrapTextLines(citeLine, fontMono, 6.7, CONTENT_WIDTH - 24);
      const h = 22 + citeLines.length * 8.8 + rationaleLines.length * 9.8;
      const box = drawBorderedCard(
        ctx,
        h,
        COLORS.white,
        COLORS.slate200,
        dir.priority === 'critical'
          ? COLORS.red800
          : dir.priority === 'high'
            ? COLORS.amber800
            : COLORS.blue700
      );

      let cx = box.x + 10;
      const bw1 = drawBadge(
        ctx.page,
        dir.priority,
        cx,
        box.topY - 12.5,
        fontBold,
        dir.priority === 'critical' ? 'critical' : dir.priority === 'high' ? 'high' : 'info',
        6
      );
      cx += bw1 + 5;
      if (dir.completed) {
        const bw2 = drawBadge(ctx.page, 'DONE', cx, box.topY - 12.5, fontBold, 'ok', 6);
        cx += bw2 + 5;
      }
      const dTitle = wrapTextLines(dir.title, fontBold, 8.2, box.width - (cx - box.x) - 10)[0] ?? '';
      ctx.page.drawText(dTitle, {
        x: cx,
        y: box.topY - 11.5,
        size: 8.2,
        font: fontBold,
        color: COLORS.slate900,
      });

      let ly = box.topY - 22.5;
      for (const cLine of citeLines) {
        ctx.page.drawText(cLine, {
          x: box.x + 10,
          y: ly,
          size: 6.7,
          font: fontMono,
          color: COLORS.slate500,
        });
        ly -= 8.8;
      }
      ly -= 1.5;
      for (const line of rationaleLines) {
        ctx.page.drawText(line, {
          x: box.x + 10,
          y: ly,
          size: 7.6,
          font: fontRegular,
          color: COLORS.slate700,
        });
        ly -= 9.8;
      }
    }
  }

  if (blueprint.verdicts.length > 0) {
    ensureSpace(ctx, 64);
    ctx.page.drawText(`Decision Verdicts (${blueprint.verdicts.length})`, {
      x: MARGIN_X,
      y: ctx.y - 10,
      size: 9.2,
      font: fontBold,
      color: COLORS.slate900,
    });
    ctx.y -= 16;

    for (const v of blueprint.verdicts) {
      const bodyText = `Authority Basis: ${v.authorityBasis}\nGaps: ${v.gaps}\nNext Step: ${v.nextStep}`;
      const bodyLines = wrapTextLines(bodyText, fontRegular, 7.5, CONTENT_WIDTH - 24);
      const tone = v.verdict === 'GO' ? 'ok' : v.verdict === 'NO-GO' ? 'critical' : 'high';
      const boxH = 26 + bodyLines.length * 9.8;
      const box = drawBorderedCard(ctx, boxH, COLORS.slate50, COLORS.slate200);

      let cx = box.x + 10;
      const bw = drawBadge(ctx.page, v.verdict, cx, box.topY - 12.5, fontBold, tone, 6.2);
      cx += bw + 5;
      if (v.confidenceLevel) {
        const cw = drawBadge(ctx.page, `${v.confidenceLevel} CONF`, cx, box.topY - 12.5, fontBold, 'info', 6);
        cx += cw + 6;
      }
      ctx.page.drawText(
        wrapTextLines(v.scenario, fontBold, 8.1, box.width - (cx - box.x) - 10)[0] ?? '',
        {
          x: cx,
          y: box.topY - 11.5,
          size: 8.1,
          font: fontBold,
          color: COLORS.slate900,
        }
      );

      let ly = box.topY - 25;
      for (const line of bodyLines) {
        ctx.page.drawText(line, {
          x: box.x + 10,
          y: ly,
          size: 7.5,
          font: fontRegular,
          color: COLORS.slate700,
        });
        ly -= 9.8;
      }
    }
  }

  // ==================== SECTION 06: BURN NOTICES & ISSUERS ====================
  drawSectionHeading(
    ctx,
    '06',
    `Burn Notice Ledger (${blueprint.burnNoticeLedger.totalNotices}) & Authorized Issuers (${blueprint.burnNoticeLedger.issuersCount})`,
    'Revocation advisories, untrusted-source alerts, integrity hashes, audit timelines, and authorized issuer registry.'
  );

  if (blueprint.burnNoticeLedger.notices.length === 0) {
    drawWrappedBlock(ctx, 'No burn notices recorded.', { size: 8, color: COLORS.slate500, spaceAfter: 6 });
  } else {
    for (const notice of blueprint.burnNoticeLedger.notices) {
      const meta1 = sanitizePdfText(
        `Target (${notice.targetType}): ${notice.targetRef}  |  Reason: ${notice.reason}${
          notice.reviewDueDate ? `  |  Due: ${notice.reviewDueDate}` : ''
        }`
      );
      const meta2 = sanitizePdfText(
        `Issuer: ${notice.issuerName} (${notice.issuerUnit})  |  Hash: ${notice.integrityHash}`
      );
      const meta1Lines = wrapTextLines(meta1, fontMono, 6.6, CONTENT_WIDTH - 24);
      const meta2Lines = wrapTextLines(meta2, fontMono, 6.5, CONTENT_WIDTH - 24);
      const summaryLines = wrapTextLines(notice.summary, fontRegular, 7.6, CONTENT_WIDTH - 24);
      const actionLines = wrapTextLines(
        `Required Action: ${notice.requiredAction}`,
        fontBold,
        7.5,
        CONTENT_WIDTH - 24
      );
      const tone =
        notice.severity === 'CRITICAL'
          ? 'critical'
          : notice.severity === 'HIGH'
            ? 'high'
            : 'info';
      const baseH =
        26 +
        meta1Lines.length * 8.6 +
        meta2Lines.length * 8.5 +
        summaryLines.length * 9.8 +
        actionLines.length * 9.8;
      const box = drawBorderedCard(
        ctx,
        baseH,
        COLORS.white,
        COLORS.slate200,
        tone === 'critical' ? COLORS.red800 : tone === 'high' ? COLORS.amber800 : COLORS.blue700
      );

      let cx = box.x + 10;
      const bSev = drawBadge(ctx.page, notice.severity, cx, box.topY - 12.5, fontBold, tone, 6);
      cx += bSev + 4;
      const bStat = drawBadge(ctx.page, notice.status, cx, box.topY - 12.5, fontBold, 'neutral', 6);
      cx += bStat + 6;
      ctx.page.drawText(
        wrapTextLines(`${notice.noticeCode} -- ${notice.title}`, fontBold, 8.2, box.width - (cx - box.x) - 10)[0] ?? '',
        {
          x: cx,
          y: box.topY - 11.5,
          size: 8.2,
          font: fontBold,
          color: COLORS.slate900,
        }
      );

      let ly = box.topY - 22.5;
      for (const mLine of meta1Lines) {
        ctx.page.drawText(mLine, {
          x: box.x + 10,
          y: ly,
          size: 6.6,
          font: fontMono,
          color: COLORS.slate500,
        });
        ly -= 8.6;
      }
      for (const mLine of meta2Lines) {
        ctx.page.drawText(mLine, {
          x: box.x + 10,
          y: ly,
          size: 6.5,
          font: fontMono,
          color: COLORS.slate500,
        });
        ly -= 8.5;
      }

      ly -= 2;
      for (const line of summaryLines) {
        ctx.page.drawText(line, {
          x: box.x + 10,
          y: ly,
          size: 7.6,
          font: fontRegular,
          color: COLORS.slate700,
        });
        ly -= 9.8;
      }
      for (const line of actionLines) {
        ctx.page.drawText(line, {
          x: box.x + 10,
          y: ly,
          size: 7.5,
          font: fontBold,
          color: COLORS.slate900,
        });
        ly -= 9.8;
      }

      if (notice.timeline && notice.timeline.length > 0) {
        for (const ev of notice.timeline) {
          drawWrappedBlock(
            ctx,
            `  [TIMELINE] ${ev.timestampIso.slice(0, 19).replace('T', ' ')}Z | ${ev.action} (${ev.actor}): ${ev.note}`,
            {
              font: fontMono,
              size: 6.5,
              color: COLORS.slate500,
              x: MARGIN_X + 10,
              maxWidth: CONTENT_WIDTH - 16,
              lineHeight: 8.8,
            }
          );
        }
        ctx.y -= 4;
      }
    }
  }

  if (blueprint.burnNoticeLedger.issuers.length > 0) {
    ensureSpace(ctx, 64);
    ctx.page.drawText(`Authorized Burn Notice Issuers (${blueprint.burnNoticeLedger.issuers.length})`, {
      x: MARGIN_X,
      y: ctx.y - 10,
      size: 9.2,
      font: fontBold,
      color: COLORS.slate900,
    });
    ctx.y -= 16;

    for (const iss of blueprint.burnNoticeLedger.issuers) {
      const authLines = wrapTextLines(
        `Authority: ${iss.authorityBasis}  |  Contact: ${iss.contactRef}`,
        fontMono,
        6.8,
        CONTENT_WIDTH - 24
      );
      const h = 21 + authLines.length * 9.2;
      const box = drawBorderedCard(ctx, h, COLORS.slate50, COLORS.slate200);
      const bw = drawBadge(
        ctx.page,
        iss.status,
        box.x + 10,
        box.topY - 12.5,
        fontBold,
        iss.status === 'ACTIVE' ? 'ok' : iss.status === 'SUSPENDED' ? 'high' : 'neutral',
        6
      );
      ctx.page.drawText(
        sanitizePdfText(`${iss.name}  --  ${iss.role} (${iss.unit})`),
        {
          x: box.x + 16 + bw,
          y: box.topY - 11.5,
          size: 8.1,
          font: fontBold,
          color: COLORS.slate900,
        }
      );
      let ly = box.topY - 23;
      for (const line of authLines) {
        ctx.page.drawText(line, {
          x: box.x + 10,
          y: ly,
          size: 6.8,
          font: fontMono,
          color: COLORS.slate600,
        });
        ly -= 9.2;
      }
    }
  }

  // ==================== SECTION 07: MASTER PDF CORPUS ====================
  drawSectionHeading(
    ctx,
    '07',
    `Master PDF Corpus (${blueprint.pdfFiles.length} Files, ${blueprint.counts.totalPages} Pages)`,
    'All PDF documents bundled or uploaded into this DocuLedger blueprint package.'
  );

  for (let i = 0; i < blueprint.pdfFiles.length; i++) {
    const file = blueprint.pdfFiles[i];
    const desc = `${file.fileName} (${file.pageCount} pp | ${file.issuer} | ${file.category}) -- ${file.summary}`;
    const lines = wrapTextLines(desc, fontRegular, 7.2, CONTENT_WIDTH - 14);
    const h = lines.length * 9.2 + 5;
    ensureSpace(ctx, h);
    if (i % 2 === 1) {
      ctx.page.drawRectangle({
        x: MARGIN_X,
        y: ctx.y - h + 2,
        width: CONTENT_WIDTH,
        height: h,
        color: COLORS.slate50,
      });
    }
    let ly = ctx.y - 7.5;
    for (const line of lines) {
      ctx.page.drawText(line, {
        x: MARGIN_X + 6,
        y: ly,
        size: 7.2,
        font: fontRegular,
        color: COLORS.slate800,
      });
      ly -= 9.2;
    }
    ctx.y -= h;
  }

  // ==================== SECTION 08: INDEXED CORPUS RECORDS ====================
  drawSectionHeading(
    ctx,
    '08',
    `Indexed Corpus Records (${blueprint.corpusItems.length})`,
    'Complete record ledger mapping certificates, notices, accreditation status, and source citations.'
  );

  for (let i = 0; i < blueprint.corpusItems.length; i++) {
    const item = blueprint.corpusItems[i];
    const pageTag = item.pageNumber ? ` p.${item.pageNumber}` : '';
    const line1 = `[${item.status.toUpperCase()}] ${item.title} -- ${item.issuer} (${item.date}) | ${item.domain}`;
    const line2 = `${item.fileName}${pageTag}${item.code ? ` | Code: ${item.code}` : ''} -- ${item.summary}`;
    const wrapped1 = wrapTextLines(line1, fontBold, 7.2, CONTENT_WIDTH - 14);
    const wrapped2 = wrapTextLines(line2, fontRegular, 6.9, CONTENT_WIDTH - 14);
    const h = wrapped1.length * 9 + wrapped2.length * 8.6 + 6;
    ensureSpace(ctx, h);

    if (i % 2 === 0) {
      ctx.page.drawRectangle({
        x: MARGIN_X,
        y: ctx.y - h + 2,
        width: CONTENT_WIDTH,
        height: h,
        color: COLORS.slate50,
      });
    }

    let ly = ctx.y - 7;
    const statusColor =
      item.status === 'Passed'
        ? COLORS.emerald800
        : item.status === 'Needs Improvement'
          ? COLORS.amber800
          : COLORS.slate900;
    for (const l of wrapped1) {
      ctx.page.drawText(l, {
        x: MARGIN_X + 6,
        y: ly,
        size: 7.2,
        font: fontBold,
        color: statusColor,
      });
      ly -= 9;
    }
    for (const l of wrapped2) {
      ctx.page.drawText(l, {
        x: MARGIN_X + 6,
        y: ly,
        size: 6.9,
        font: fontRegular,
        color: COLORS.slate600,
      });
      ly -= 8.6;
    }
    ctx.y -= h;
  }

  // ==================== SECTION 09: ARTIFACTS, DISPATCHES & TRANSCRIPT ====================
  if (
    blueprint.artifacts.length > 0 ||
    blueprint.dispatches.length > 0 ||
    blueprint.turns.length > 0 ||
    blueprint.commOverrideLogs.length > 0
  ) {
    drawSectionHeading(
      ctx,
      '09',
      'Drafted Artifacts, GovComm Dispatches & Operational Logs',
      `Preserved workspace outputs: ${blueprint.artifacts.length} artifacts, ${blueprint.dispatches.length} dispatches, ${blueprint.turns.length} transcript turns, ${blueprint.commOverrideLogs.length} override logs.`
    );

    for (const art of blueprint.artifacts) {
      ensureSpace(ctx, 28);
      drawWrappedBlock(
        ctx,
        `ARTIFACT: ${art.title} (${art.artifactType} | ${art.language ?? blueprint.environment.activeLanguage} | ${art.createdAt})`,
        { font: fontBold, size: 8.5, color: COLORS.blue800, spaceAfter: 2 }
      );
      drawWrappedBlock(ctx, stripMarkdownNoise(art.content), {
        size: 7.5,
        color: COLORS.slate700,
        x: MARGIN_X + 6,
        maxWidth: CONTENT_WIDTH - 10,
        spaceAfter: 8,
      });
    }

    for (const disp of blueprint.dispatches) {
      ensureSpace(ctx, 28);
      drawWrappedBlock(
        ctx,
        `DISPATCH ${disp.dispatchId}: ${disp.subject}`,
        { font: fontBold, size: 8.5, color: COLORS.slate900, spaceAfter: 1 }
      );
      drawWrappedBlock(
        ctx,
        `To: ${disp.targetAgency} | Channel: ${disp.channel} | Verified: ${disp.verifiedBy} | Created: ${disp.createdAt}`,
        { font: fontMono, size: 6.8, color: COLORS.slate500, spaceAfter: 2 }
      );
      drawWrappedBlock(
        ctx,
        stripMarkdownNoise(disp.fullMarkdown || disp.executiveBrief),
        {
          size: 7.4,
          color: COLORS.slate700,
          x: MARGIN_X + 6,
          maxWidth: CONTENT_WIDTH - 10,
          spaceAfter: 8,
        }
      );
    }

    if (blueprint.commOverrideLogs.length > 0) {
      ensureSpace(ctx, 24);
      drawWrappedBlock(ctx, `Communication Override Audit Logs (${blueprint.commOverrideLogs.length})`, {
        font: fontBold,
        size: 8.5,
        color: COLORS.slate900,
        spaceAfter: 3,
      });
      for (const log of blueprint.commOverrideLogs) {
        drawWrappedBlock(
          ctx,
          `[${log.status}] ${log.timestampIso.slice(0, 19).replace('T', ' ')}Z | ${log.target}/${log.action} (${log.actor}): ${log.summary}`,
          { font: fontMono, size: 6.7, color: COLORS.slate600, spaceAfter: 2 }
        );
      }
      ctx.y -= 4;
    }

    if (blueprint.turns.length > 0) {
      ensureSpace(ctx, 24);
      drawWrappedBlock(ctx, `Command Core Transcript (${blueprint.turns.length} Turns)`, {
        font: fontBold,
        size: 8.5,
        color: COLORS.slate900,
        spaceAfter: 3,
      });
      for (const turn of blueprint.turns) {
        drawWrappedBlock(ctx, `${turn.role.toUpperCase()} (${turn.timestamp}):`, {
          font: fontBold,
          size: 7.2,
          color: turn.role === 'user' ? COLORS.blue800 : COLORS.slate800,
          spaceAfter: 1,
        });
        drawWrappedBlock(ctx, stripMarkdownNoise(turn.content), {
          size: 7.2,
          color: COLORS.slate700,
          x: MARGIN_X + 6,
          maxWidth: CONTENT_WIDTH - 10,
          spaceAfter: 5,
        });
      }
    }
  }

  // Final stamp & footers on every page
  addFootersToAllPages(pdfDoc, blueprint, fontRegular, fontMono);

  const pdfBytes = await pdfDoc.save();
  const slug = blueprint.blueprintId.toLowerCase();
  const fileName = `doculedger-compliance-report-${slug}.pdf`;

  return {
    pdfBytes,
    fileName,
    pageCount: pdfDoc.getPageCount(),
    byteLength: pdfBytes.byteLength,
    blueprintId: blueprint.blueprintId,
    generatedAtIso: blueprint.generatedAtIso,
  };
}

export function formatPdfExportStatus(result: BlueprintPdfReportResult): string {
  return `Exported formatted PDF report ${result.fileName} (${result.pageCount} ${
    result.pageCount === 1 ? 'page' : 'pages'
  } · ${formatBytes(result.byteLength)}).`;
}
