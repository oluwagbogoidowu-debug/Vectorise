import { jsPDF } from 'jspdf';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { Sprint, DailyContent } from '../types';
import {
  parseStepVersions,
  parseHintVersions,
  getStepVersionValue,
} from '../src/utils/stepPlaceholderUtils';

const INPUT_TYPE_LABELS: Record<string, string> = {
  text: 'Text Response',
  'multi-text': 'Multi-Field Text',
  tags: 'Tags / Keywords',
  poll: 'Poll / Selection',
  note: 'Journal / Note',
  mark: 'Confirmation Check',
  none: 'Read-Only Information',
};

interface CompiledStepVersion {
  versionIndex: number;
  prompt: string;
  inputTypeLabel: string;
  pollOptions: string[];
  multiTextLabels: string[];
  fillTemplate: string;
  hint: string;
  footnote: string;
  coachNote: string;
}

interface CompiledActionStep {
  stepNumber: number;
  versions: CompiledStepVersion[];
}

interface CompiledMoveData {
  moveNumber: number;
  totalMoves: number;
  insightText: string;
  actionSteps: CompiledActionStep[];
  progressNote: string;
  bridgeNote: string;
  completionNote: string;
  riseReportIntro: string;
  riseReportFramings: { stepNumber: number; framing: string }[];
  submissionPrompt: string;
}

const stripMarkdownInline = (text: string): string =>
  text
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?;:]|$)/g, '$1$2')
    .replace(/(^|\s)_([^_\n]+)_(?=\s|[.,!?;:]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1');

const sanitizeMovePdfText = (input: string): string =>
  input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2192|->/g, '->')
    .replace(/\u21A0|=>/g, '=>')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
    .trimEnd();

const buildSprintSlug = (title?: string): string => {
  const cleaned = (title || 'sprint')
    .trim()
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  return cleaned || 'sprint';
};

const parsePollOptionsForVersion = (rawField: any, vIdx: number): string[] => {
  const raw = getStepVersionValue(rawField, vIdx, '');
  if (!raw || !raw.trim()) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((o) => String(o || '').trim()).filter(Boolean);
      }
    } catch {
      // Fallback to line/delimiter split
    }
  }
  return trimmed
    .split(/\r?\n|;/)
    .map((o) => o.trim())
    .filter(Boolean);
};

const extractCompiledMoveData = (sprint: Sprint, dayContent: DailyContent): CompiledMoveData => {
  const moveNumber = Number(dayContent?.day || 1);
  const totalMoves = Number(sprint?.duration || 7);

  const prompts =
    Array.isArray(dayContent?.taskPrompts) && dayContent.taskPrompts.length > 0
      ? dayContent.taskPrompts
      : [dayContent?.taskPrompt || ''];

  const actionSteps: CompiledActionStep[] = [];

  prompts.forEach((rawPrompt, index) => {
    const stepVersions = parseStepVersions(rawPrompt || '');
    const hintVersions = parseHintVersions(dayContent?.taskHints?.[index]);
    const rawInputType = dayContent?.taskInputTypes?.[index] || 'text';
    const rawPollOpts = dayContent?.taskPollOptions?.[index];
    const footnote = (dayContent?.taskFootnotes?.[index] || '').trim();
    const coachNote = (dayContent?.taskNotes?.[index] || '').trim();
    const fillRaw = dayContent?.taskFills?.[index] || '';
    const rawMultiLabels = dayContent?.taskMultiTextLabels?.[index];
    const multiTextLabels = Array.isArray(rawMultiLabels)
      ? rawMultiLabels.map((l) => String(l || '').trim()).filter(Boolean)
      : [];

    const compiledVersions: CompiledStepVersion[] = [];

    stepVersions.forEach((promptVer, vIdx) => {
      const cleanPrompt = (promptVer || '').trim();
      const inputTypeKey = String(
        getStepVersionValue(rawInputType, vIdx, getStepVersionValue(rawInputType, 0, 'text'))
      )
        .trim()
        .toLowerCase();
      const pollOptions =
        inputTypeKey === 'poll' ? parsePollOptionsForVersion(rawPollOpts, vIdx) : [];
      const hint = (
        hintVersions[vIdx] !== undefined ? hintVersions[vIdx] : hintVersions[0] || ''
      ).trim();
      const fillTemplate = getStepVersionValue(fillRaw, vIdx, '').trim();

      const hasAnyStepData = Boolean(
        cleanPrompt ||
          pollOptions.length > 0 ||
          hint ||
          (vIdx === 0 && (footnote || coachNote || multiTextLabels.length > 0 || fillTemplate))
      );

      if (hasAnyStepData) {
        compiledVersions.push({
          versionIndex: vIdx,
          prompt: cleanPrompt,
          inputTypeLabel: INPUT_TYPE_LABELS[inputTypeKey] || 'Text Response',
          pollOptions,
          multiTextLabels: vIdx === 0 ? multiTextLabels : [],
          fillTemplate,
          hint,
          footnote: vIdx === 0 ? footnote : '',
          coachNote: vIdx === 0 ? coachNote : '',
        });
      }
    });

    if (compiledVersions.length > 0) {
      actionSteps.push({
        stepNumber: index + 1,
        versions: compiledVersions,
      });
    }
  });

  const riseReportFramings: { stepNumber: number; framing: string }[] = [];
  if (dayContent?.mirrorActive && Array.isArray(dayContent.mirrorFraming)) {
    dayContent.mirrorFraming.forEach((framing, idx) => {
      if (!dayContent.mirrorDisabledSteps?.[idx] && framing && framing.trim()) {
        riseReportFramings.push({ stepNumber: idx + 1, framing: framing.trim() });
      }
    });
  }

  return {
    moveNumber,
    totalMoves,
    insightText: (dayContent?.lessonText || '').trim(),
    actionSteps,
    progressNote: (dayContent?.progressNote || '').trim(),
    bridgeNote: moveNumber < totalMoves ? (dayContent?.bridgeNote || '').trim() : '',
    completionNote: moveNumber >= totalMoves ? (dayContent?.completionNote || '').trim() : '',
    riseReportIntro: dayContent?.mirrorActive ? (dayContent?.mirrorIntro || '').trim() : '',
    riseReportFramings,
    submissionPrompt: (dayContent?.submissionPrompt || '').trim(),
  };
};

// ---------------------------------------------------------------------------
// Unified Rich Progress Report Parser & Sanitization Helpers
// (Matches ProgressNoteRichContent & FullBleedProgressNoteSlide on-screen)
// ---------------------------------------------------------------------------

const STEP_REPORT_HEADING_REGEX =
  /^(?:#{1,4}\s*)?(?:\*{1,2})?(Step\s+\d+\s*:\s*.+?)(?:\*{1,2})?\s*$/i;

const PROGRESS_INLINE_TOKEN_REGEX =
  /(__BTBLOCK_\d+__|`[^`]+`|\{(?:\s*[dDmM](?:ay|ove)?\s*\d+\s+)?\s*[sS]?tep\s*\d+(?:[.:_]\d+)?(?:\s*[oO][pP]\s*\d+(?:[.:_]\d+)?)?(?:\s*(?:list|normal|hide|sentence|disconnect|main|h|s|l|n|d|m))?\}|\*\*[^*]+\*\*|\*[^*]+\*)/gi;

const STANDALONE_PLACEHOLDER_REGEX =
  /^\{(?:\s*[dDmM](?:ay|ove)?\s*\d+\s+)?\s*[sS]?tep\s*\d+(?:[.:_]\d+)?(?:\s*[oO][pP]\s*\d+(?:[.:_]\d+)?)?(?:\s*(?:list|normal|hide|sentence|disconnect|main|h|s|l|n|d|m))?\}$/i;

type RichInlineSegment = {
  kind: 'text' | 'bold' | 'italic' | 'chip';
  text: string;
};

type ProgressRichBlock =
  | { kind: 'blank' }
  | { kind: 'hr' }
  | { kind: 'stepHeading'; text: string }
  | { kind: 'heading'; level: number; segments: RichInlineSegment[] }
  | { kind: 'bullet'; segments: RichInlineSegment[] }
  | { kind: 'quote'; segments: RichInlineSegment[] }
  | { kind: 'chipBlock'; text: string }
  | { kind: 'paragraph'; segments: RichInlineSegment[] };

const sanitizeForPdf = (input: string): string =>
  (input || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2192|->/g, '->')
    .replace(/\u21A0|=>/g, '=>')
    .replace(/\u2022/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
    .trimEnd();

/**
 * Strips XML 1.0 illegal control characters and unpaired UTF-16 surrogates so Word/Docs/Pages
 * never flag the generated .docx as corrupted regardless of pasted characters.
 */
const sanitizeXmlText = (input: string): string =>
  (input || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/g, (m) =>
      m.length === 2 ? m[0] : ''
    );

const extractBacktickBlocks = (input: string): { masked: string; blocks: string[] } => {
  const blocks: string[] = [];
  const masked = (input || '').replace(/`([^`]+)`/g, (_m, inner) => {
    const idx = blocks.length;
    blocks.push(String(inner).trim());
    return `__BTBLOCK_${idx}__`;
  });
  return { masked, blocks };
};

const parseRichInlineSegments = (
  text: string,
  backtickBlocks: string[]
): RichInlineSegment[] => {
  const segments: RichInlineSegment[] = [];
  PROGRESS_INLINE_TOKEN_REGEX.lastIndex = 0;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = PROGRESS_INLINE_TOKEN_REGEX.exec(text)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ kind: 'text', text: text.slice(lastIdx, match.index) });
    }
    const tok = match[0];
    if (tok.startsWith('__BTBLOCK_') && tok.endsWith('__')) {
      const idx = parseInt(tok.slice(10, -2), 10);
      segments.push({ kind: 'chip', text: backtickBlocks[idx] ?? '' });
    } else if (tok.startsWith('`') && tok.endsWith('`') && tok.length >= 2) {
      segments.push({ kind: 'chip', text: tok.slice(1, -1).trim() });
    } else if (tok.startsWith('{') && tok.endsWith('}')) {
      segments.push({ kind: 'chip', text: tok });
    } else if (tok.startsWith('**') && tok.endsWith('**')) {
      segments.push({ kind: 'bold', text: tok.slice(2, -2) });
    } else if (tok.startsWith('*') && tok.endsWith('*')) {
      segments.push({ kind: 'italic', text: tok.slice(1, -1) });
    } else {
      segments.push({ kind: 'text', text: tok });
    }
    lastIdx = match.index + tok.length;
  }

  if (lastIdx < text.length) {
    segments.push({ kind: 'text', text: text.slice(lastIdx) });
  }

  return segments.filter((s) => s.text.length > 0);
};

const parseProgressRichBlocks = (rawText: string): ProgressRichBlock[] => {
  if (!rawText || !rawText.trim()) return [];
  const { masked, blocks } = extractBacktickBlocks(rawText);
  const lines = masked.split(/\r?\n/);
  const result: ProgressRichBlock[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      result.push({ kind: 'blank' });
      continue;
    }

    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      result.push({ kind: 'hr' });
      continue;
    }

    const stepHeadingMatch = trimmed.match(STEP_REPORT_HEADING_REGEX);
    if (stepHeadingMatch) {
      result.push({ kind: 'stepHeading', text: stepHeadingMatch[1].trim() });
      continue;
    }

    const mdHeadingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (mdHeadingMatch) {
      result.push({
        kind: 'heading',
        level: mdHeadingMatch[1].length,
        segments: parseRichInlineSegments(mdHeadingMatch[2].trim(), blocks),
      });
      continue;
    }

    const standaloneBoldMatch = trimmed.match(/^\*\*([^*]+)\*\*$/);
    if (standaloneBoldMatch) {
      result.push({
        kind: 'heading',
        level: 3,
        segments: [{ kind: 'bold', text: standaloneBoldMatch[1].trim() }],
      });
      continue;
    }

    const bulletMatch = trimmed.match(/^([•\-\*\+↠→]|->|=>)\s+(.+)$/);
    if (bulletMatch) {
      result.push({
        kind: 'bullet',
        segments: parseRichInlineSegments(bulletMatch[2].trim(), blocks),
      });
      continue;
    }

    const btOnlyMatch = trimmed.match(/^__BTBLOCK_(\d+)__$/);
    if (btOnlyMatch) {
      const idx = parseInt(btOnlyMatch[1], 10);
      result.push({ kind: 'chipBlock', text: blocks[idx] ?? '' });
      continue;
    }

    if (STANDALONE_PLACEHOLDER_REGEX.test(trimmed)) {
      result.push({ kind: 'chipBlock', text: trimmed });
      continue;
    }

    if (trimmed.startsWith('> ')) {
      result.push({
        kind: 'quote',
        segments: parseRichInlineSegments(trimmed.slice(2).trim(), blocks),
      });
      continue;
    }

    result.push({
      kind: 'paragraph',
      segments: parseRichInlineSegments(trimmed, blocks),
    });
  }

  return result;
};

const renderProgressRichBlocksToPDF = (
  doc: jsPDF,
  rawText: string,
  opts: {
    margin: number;
    pageWidth: number;
    leftIndent?: number;
    getY: () => number;
    setY: (nextY: number) => void;
    checkPageBreak: (neededHeight: number) => void;
    baseFontSize?: number;
  }
) => {
  const {
    margin,
    pageWidth,
    leftIndent = 0,
    getY,
    setY,
    checkPageBreak,
    baseFontSize = 10,
  } = opts;
  const contentWidth = pageWidth - margin * 2;
  const blocks = parseProgressRichBlocks(rawText);

  const applyPdfFontForSegment = (kind: RichInlineSegment['kind'], fontSize: number, forceItalic = false) => {
    if (kind === 'chip') {
      doc.setFont('Courier', 'normal');
      doc.setFontSize(Math.max(8.5, fontSize - 0.5));
      doc.setTextColor(17, 24, 39);
    } else if (kind === 'bold') {
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(fontSize);
      doc.setTextColor(17, 24, 39);
    } else if (kind === 'italic' || forceItalic) {
      doc.setFont('Helvetica', 'oblique');
      doc.setFontSize(fontSize);
      doc.setTextColor(75, 85, 99);
    } else {
      doc.setFont('Helvetica', 'normal');
      doc.setFontSize(fontSize);
      doc.setTextColor(55, 65, 81);
    }
  };

  const renderInlineSegmentsLineWrapped = (
    segments: RichInlineSegment[],
    startX: number,
    maxWidth: number,
    fontSize: number,
    lineHeight: number,
    forceItalic = false,
    beforeFirstLine?: (lineY: number) => void
  ) => {
    type WordPiece = {
      text: string;
      kind: RichInlineSegment['kind'];
      width: number;
    };

    const pieces: WordPiece[] = [];
    for (const seg of segments) {
      const cleaned = sanitizeForPdf(seg.text).replace(/\n+/g, ' ');
      if (!cleaned) continue;
      applyPdfFontForSegment(seg.kind, fontSize, forceItalic);
      if (seg.kind === 'chip') {
        const chipWords = cleaned.split(/(\s+)/).filter((p) => p.length > 0);
        // Keep short chips intact if they fit on a line, split long ones gently
        const totalChipW = doc.getTextWidth(cleaned) + 3.2;
        if (totalChipW <= maxWidth) {
          pieces.push({ text: cleaned, kind: 'chip', width: totalChipW });
        } else {
          for (const cw of chipWords) {
            pieces.push({ text: cw, kind: 'chip', width: doc.getTextWidth(cw) + 2 });
          }
        }
      } else {
        const tokens = cleaned.split(/(\s+)/).filter((p) => p.length > 0);
        for (const t of tokens) {
          pieces.push({ text: t, kind: seg.kind, width: doc.getTextWidth(t) });
        }
      }
    }

    if (pieces.length === 0) return;

    const lines: WordPiece[][] = [];
    let currentLine: WordPiece[] = [];
    let currentLineW = 0;

    for (const piece of pieces) {
      const isWhitespace = /^\s+$/.test(piece.text);
      if (currentLine.length === 0 && isWhitespace) continue;

      if (currentLine.length > 0 && currentLineW + piece.width > maxWidth) {
        while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
          currentLine.pop();
        }
        if (currentLine.length > 0) lines.push(currentLine);
        currentLine = isWhitespace ? [] : [piece];
        currentLineW = isWhitespace ? 0 : piece.width;
      } else {
        currentLine.push(piece);
        currentLineW += piece.width;
      }
    }
    if (currentLine.length > 0) lines.push(currentLine);

    lines.forEach((linePieces, lineIdx) => {
      checkPageBreak(lineHeight + 1);
      const y = getY();
      if (lineIdx === 0 && beforeFirstLine) {
        beforeFirstLine(y);
      }

      let cursorX = startX;
      for (const p of linePieces) {
        applyPdfFontForSegment(p.kind, fontSize, forceItalic);
        if (p.kind === 'chip') {
          const textW = doc.getTextWidth(p.text);
          const boxW = Math.min(maxWidth, textW + 3.2);
          doc.setFillColor(242, 243, 245);
          doc.roundedRect(cursorX, y - 3.6, boxW, 4.8, 1.1, 1.1, 'F');
          doc.setTextColor(17, 24, 39);
          doc.text(p.text, cursorX + 1.6, y);
          cursorX += boxW + 0.6;
        } else {
          doc.text(p.text, cursorX, y);
          cursorX += doc.getTextWidth(p.text);
        }
      }
      setY(y + lineHeight);
    });
  };

  for (const block of blocks) {
    if (block.kind === 'blank') {
      setY(getY() + 2.6);
      continue;
    }

    if (block.kind === 'hr') {
      checkPageBreak(5);
      const y = getY();
      doc.setDrawColor(229, 231, 235);
      doc.setLineWidth(0.3);
      doc.line(margin + leftIndent, y, pageWidth - margin, y);
      setY(y + 4);
      continue;
    }

    if (block.kind === 'stepHeading') {
      setY(getY() + 1.8);
      const cleanHeading = sanitizeForPdf(block.text);
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(17, 24, 39);
      const wrapped = doc.splitTextToSize(cleanHeading, contentWidth - leftIndent);
      for (const line of wrapped) {
        checkPageBreak(6);
        const y = getY();
        doc.text(line, margin + leftIndent, y);
        setY(y + 5.4);
      }
      setY(getY() + 1.2);
      continue;
    }

    if (block.kind === 'heading') {
      setY(getY() + 1.4);
      const headingSize = block.level <= 2 ? 12 : 11;
      renderInlineSegmentsLineWrapped(
        block.segments.map((s) => ({ ...s, kind: s.kind === 'chip' ? 'chip' : 'bold' })),
        margin + leftIndent,
        contentWidth - leftIndent,
        headingSize,
        5.5
      );
      setY(getY() + 1.2);
      continue;
    }

    if (block.kind === 'chipBlock') {
      const cleanChip = sanitizeForPdf(block.text) || ' ';
      const chipFontSize = Math.max(9, baseFontSize - 0.5);
      doc.setFont('Courier', 'normal');
      doc.setFontSize(chipFontSize);
      const chipLinesRaw = cleanChip.split(/\r?\n/);
      const wrappedChipLines: string[] = [];
      for (const cl of chipLinesRaw) {
        const subLines = doc.splitTextToSize(cl || ' ', contentWidth - leftIndent - 8);
        wrappedChipLines.push(...subLines);
      }
      const lineStep = 4.9;
      const boxHeight = wrappedChipLines.length * lineStep + 3.4;
      checkPageBreak(boxHeight + 3.5);
      const maxLineW = wrappedChipLines.reduce(
        (maxW: number, l: string) => Math.max(maxW, doc.getTextWidth(l)),
        0
      );
      const pillWidth = Math.min(contentWidth - leftIndent, Math.max(12, maxLineW + 7));
      const startY = getY();
      doc.setFillColor(242, 243, 245);
      doc.roundedRect(margin + leftIndent, startY - 3.8, pillWidth, boxHeight, 1.5, 1.5, 'F');
      doc.setTextColor(17, 24, 39);
      let cy = startY;
      for (const line of wrappedChipLines) {
        doc.text(line, margin + leftIndent + 3.5, cy);
        cy += lineStep;
      }
      setY(cy + 3.0);
      continue;
    }

    if (block.kind === 'bullet') {
      renderInlineSegmentsLineWrapped(
        block.segments,
        margin + leftIndent + 6.5,
        contentWidth - leftIndent - 8,
        baseFontSize,
        5.1,
        false,
        (lineY) => {
          doc.setFillColor(14, 120, 80);
          doc.circle(margin + leftIndent + 2.5, lineY - 1.1, 0.8, 'F');
        }
      );
      setY(getY() + 0.9);
      continue;
    }

    if (block.kind === 'quote') {
      renderInlineSegmentsLineWrapped(
        block.segments,
        margin + leftIndent + 5,
        contentWidth - leftIndent - 6,
        baseFontSize,
        5.2,
        true,
        (lineY) => {
          doc.setDrawColor(14, 120, 80);
          doc.setLineWidth(0.7);
          doc.line(margin + leftIndent + 1.5, lineY - 3.5, margin + leftIndent + 1.5, lineY + 1);
        }
      );
      setY(getY() + 1.2);
      continue;
    }

    renderInlineSegmentsLineWrapped(
      block.segments,
      margin + leftIndent,
      contentWidth - leftIndent,
      baseFontSize,
      5.2
    );
    setY(getY() + 1.2);
  }
};

const renderMovesToPDF = (
  sprint: Sprint,
  moves: DailyContent[],
  filename: string,
  isFullCurriculum: boolean
) => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  const contentWidth = pageWidth - margin * 2;
  const displaySprintTitle = sanitizeMovePdfText(sprint.title || 'Sprint') || 'Sprint';
  const dateLabel = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  let y = 24;
  let pageNum = 1;
  const firstMoveNum = moves[0]?.day || 1;
  const footerContext = isFullCurriculum
    ? `Full Curriculum (${sprint.duration || moves.length} Moves)`
    : `Move ${firstMoveNum} of ${sprint.duration || 1}`;

  const drawPageChrome = (currentPage: number) => {
    doc.setFillColor(14, 120, 80); // #0E7850
    doc.rect(0, 0, pageWidth, 5, 'F');

    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(145, 145, 145);
    doc.text(`${displaySprintTitle} - ${footerContext}`, margin, pageHeight - 10);
    doc.text(`Page ${currentPage}`, pageWidth - margin, pageHeight - 10, { align: 'right' });
  };

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - margin - 14) {
      doc.addPage();
      pageNum += 1;
      drawPageChrome(pageNum);
      y = margin + 8;
    }
  };

  const renderMarkdownBlockPDF = (rawText: string, leftIndent = 0, fontSize = 10) => {
    const lines = rawText.split(/\r?\n/);
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        y += 2.8;
        continue;
      }

      if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        checkPageBreak(5);
        doc.setDrawColor(229, 231, 235);
        doc.setLineWidth(0.3);
        doc.line(margin + leftIndent, y, pageWidth - margin, y);
        y += 4;
        continue;
      }

      const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        const headingText = sanitizeMovePdfText(stripMarkdownInline(headingMatch[2]));
        checkPageBreak(7);
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(headingMatch[1].length === 1 ? 12 : 11);
        doc.setTextColor(17, 24, 39);
        const wrapped = doc.splitTextToSize(headingText, contentWidth - leftIndent);
        for (const w of wrapped) {
          checkPageBreak(5.5);
          doc.text(w, margin + leftIndent, y);
          y += 5.5;
        }
        y += 1;
        continue;
      }

      const bulletMatch = trimmed.match(/^([•\-\*\+↠→]|->|=>)\s+(.+)$/);
      if (bulletMatch) {
        const cleanBody = sanitizeMovePdfText(stripMarkdownInline(bulletMatch[2]));
        const wrapped = doc.splitTextToSize(cleanBody, contentWidth - leftIndent - 8);
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(fontSize);
        doc.setTextColor(55, 65, 81);
        wrapped.forEach((w: string, wIdx: number) => {
          checkPageBreak(5.2);
          if (wIdx === 0) {
            doc.setFillColor(14, 120, 80);
            doc.circle(margin + leftIndent + 2.5, y - 1.1, 0.8, 'F');
          }
          doc.text(w, margin + leftIndent + 6.5, y);
          y += 5;
        });
        y += 0.8;
        continue;
      }

      const numMatch = trimmed.match(/^(\d+[\.\)])\s+(.+)$/);
      if (numMatch) {
        const marker = numMatch[1];
        const cleanBody = sanitizeMovePdfText(stripMarkdownInline(numMatch[2]));
        const wrapped = doc.splitTextToSize(cleanBody, contentWidth - leftIndent - 9);
        wrapped.forEach((w: string, wIdx: number) => {
          checkPageBreak(5.2);
          if (wIdx === 0) {
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(fontSize);
            doc.setTextColor(14, 120, 80);
            doc.text(marker, margin + leftIndent + 1, y);
          }
          doc.setFont('Helvetica', 'normal');
          doc.setFontSize(fontSize);
          doc.setTextColor(55, 65, 81);
          doc.text(w, margin + leftIndent + 8, y);
          y += 5;
        });
        y += 0.8;
        continue;
      }

      const isQuote = trimmed.startsWith('> ');
      const cleanPara = sanitizeMovePdfText(
        stripMarkdownInline(isQuote ? trimmed.slice(2).trim() : trimmed)
      );
      if (!cleanPara) continue;

      doc.setFont('Helvetica', isQuote ? 'oblique' : 'normal');
      doc.setFontSize(fontSize);
      doc.setTextColor(isQuote ? 100 : 55, isQuote ? 105 : 65, isQuote ? 115 : 81);
      const wrapped = doc.splitTextToSize(
        cleanPara,
        contentWidth - leftIndent - (isQuote ? 6 : 0)
      );
      for (const w of wrapped) {
        checkPageBreak(5.2);
        if (isQuote) {
          doc.setDrawColor(14, 120, 80);
          doc.setLineWidth(0.7);
          doc.line(margin + leftIndent + 1.5, y - 3.5, margin + leftIndent + 1.5, y + 1);
        }
        doc.text(w, margin + leftIndent + (isQuote ? 5 : 0), y);
        y += 5.2;
      }
      y += 1.2;
    }
  };

  drawPageChrome(pageNum);

  if (isFullCurriculum) {
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(14, 120, 80);
    doc.text('FULL SPRINT CURRICULUM', margin, y);
    y += 7;

    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(20);
    doc.setTextColor(17, 24, 39);
    const titleLines = doc.splitTextToSize(displaySprintTitle, contentWidth);
    for (const line of titleLines) {
      checkPageBreak(8);
      doc.text(line, margin, y);
      y += 7.5;
    }
    y += 1;

    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(107, 114, 128);
    doc.text(`${sprint.duration || moves.length} Moves  |  Compiled ${dateLabel}`, margin, y);
    y += 7;

    doc.setDrawColor(229, 231, 235);
    doc.setLineWidth(0.4);
    doc.line(margin, y, pageWidth - margin, y);
    y += 10;
  }

  moves.forEach((rawMove, mIdx) => {
    if (isFullCurriculum && mIdx > 0) {
      doc.addPage();
      pageNum += 1;
      drawPageChrome(pageNum);
      y = 24;
    }

    const compiled = extractCompiledMoveData(sprint, rawMove);

    // Move Header Block
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(isFullCurriculum ? 18 : 21);
    doc.setTextColor(14, 120, 80);
    doc.text(`MOVE ${compiled.moveNumber} CURRICULUM`, margin, y);
    y += 7.5;

    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(107, 114, 128);
    doc.text(`Sprint: ${displaySprintTitle}`, margin, y);
    y += 4.5;
    doc.text(`Move ${compiled.moveNumber} of ${compiled.totalMoves}  |  ${dateLabel}`, margin, y);
    y += 7;

    doc.setDrawColor(229, 231, 235);
    doc.setLineWidth(0.4);
    doc.line(margin, y, pageWidth - margin, y);
    y += 9;

    // 1. Move's Insight
    checkPageBreak(14);
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(17, 24, 39);
    doc.text("Move's Insight", margin, y);
    y += 6.5;

    if (compiled.insightText) {
      renderMarkdownBlockPDF(compiled.insightText, 0, 10);
    } else {
      doc.setFont('Helvetica', 'oblique');
      doc.setFontSize(10);
      doc.setTextColor(156, 163, 175);
      doc.text('No insight compiled for this move.', margin, y);
      y += 6;
    }
    y += 6;

    // 2. Action Steps
    checkPageBreak(14);
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(17, 24, 39);
    doc.text('Action Steps', margin, y);
    y += 7;

    if (compiled.actionSteps.length > 0) {
      compiled.actionSteps.forEach((step) => {
        checkPageBreak(16);

        // Action Step Header Pill-like Bar
        doc.setFillColor(246, 250, 248);
        doc.setDrawColor(220, 235, 228);
        doc.roundedRect(margin, y - 4.3, contentWidth, 7.8, 1.5, 1.5, 'FD');

        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(14, 120, 80);
        doc.text(`Action Step ${step.stepNumber}`, margin + 3, y + 0.8);

        if (step.versions.length === 1) {
          doc.setFont('Helvetica', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(107, 114, 128);
          doc.text(step.versions[0].inputTypeLabel, pageWidth - margin - 3, y + 0.8, {
            align: 'right',
          });
        }
        y += 8;

        step.versions.forEach((ver) => {
          if (step.versions.length > 1) {
            checkPageBreak(10);
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(9.5);
            doc.setTextColor(79, 70, 229);
            doc.text(
              `Context Version ${ver.versionIndex + 1} (${ver.inputTypeLabel})`,
              margin + 2,
              y
            );
            y += 5;
          }

          if (ver.prompt) {
            renderMarkdownBlockPDF(ver.prompt, step.versions.length > 1 ? 4 : 2, 10);
            y += 1.5;
          }

          if (ver.pollOptions.length > 0) {
            checkPageBreak(10);
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(75, 85, 99);
            doc.text('Poll Options:', margin + 4, y);
            y += 4.5;

            ver.pollOptions.forEach((opt, oIdx) => {
              const cleanOpt = sanitizeMovePdfText(stripMarkdownInline(opt));
              const wrappedOpt = doc.splitTextToSize(`${oIdx + 1}. ${cleanOpt}`, contentWidth - 10);
              doc.setFont('Helvetica', 'normal');
              doc.setFontSize(9.5);
              doc.setTextColor(55, 65, 81);
              for (const line of wrappedOpt) {
                checkPageBreak(4.8);
                doc.text(line, margin + 7, y);
                y += 4.8;
              }
            });
            y += 2;
          }

          if (ver.multiTextLabels.length > 0) {
            checkPageBreak(10);
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(75, 85, 99);
            doc.text('Input Fields:', margin + 4, y);
            y += 4.5;

            ver.multiTextLabels.forEach((lbl) => {
              const cleanLbl = sanitizeMovePdfText(stripMarkdownInline(lbl));
              const wrappedLbl = doc.splitTextToSize(`- ${cleanLbl}`, contentWidth - 10);
              doc.setFont('Helvetica', 'normal');
              doc.setFontSize(9.5);
              doc.setTextColor(55, 65, 81);
              for (const line of wrappedLbl) {
                checkPageBreak(4.8);
                doc.text(line, margin + 7, y);
                y += 4.8;
              }
            });
            y += 2;
          }

          if (ver.fillTemplate) {
            checkPageBreak(10);
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(14, 120, 80);
            doc.text('Pre-filled Template', margin + 4, y);
            y += 4.5;
            renderMarkdownBlockPDF(ver.fillTemplate, 6, 9.5);
          }

          if (ver.hint) {
            checkPageBreak(10);
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(180, 100, 10);
            doc.text('Hint', margin + 4, y);
            y += 4.5;
            renderMarkdownBlockPDF(ver.hint, 6, 9.5);
          }

          if (ver.coachNote) {
            checkPageBreak(10);
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(14, 120, 80);
            doc.text('Coach Note', margin + 4, y);
            y += 4.5;
            renderMarkdownBlockPDF(ver.coachNote, 6, 9);
          }

          if (ver.footnote) {
            checkPageBreak(10);
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(79, 70, 229);
            doc.text('Footnote', margin + 4, y);
            y += 4.5;
            renderMarkdownBlockPDF(ver.footnote, 6, 9);
          }
        });

        y += 4;
      });
    } else {
      doc.setFont('Helvetica', 'oblique');
      doc.setFontSize(10);
      doc.setTextColor(156, 163, 175);
      doc.text('No action steps compiled for this move.', margin, y);
      y += 8;
    }

    // 3. Progress Note
    if (compiled.progressNote) {
      checkPageBreak(14);
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(12.5);
      doc.setTextColor(17, 24, 39);
      doc.text(`Move ${compiled.moveNumber} Progress Note`, margin, y);
      y += 6;
      renderProgressRichBlocksToPDF(doc, compiled.progressNote, {
        margin,
        pageWidth,
        leftIndent: 2,
        getY: () => y,
        setY: (nextY) => {
          y = nextY;
        },
        checkPageBreak,
        baseFontSize: 10,
      });
      y += 5;
    }

    // 4. Bridge Note
    if (compiled.bridgeNote) {
      checkPageBreak(14);
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(12.5);
      doc.setTextColor(126, 34, 206);
      doc.text(`Bridge Note (Move ${compiled.moveNumber} -> Move ${compiled.moveNumber + 1})`, margin, y);
      y += 6;
      renderMarkdownBlockPDF(compiled.bridgeNote, 2, 10);
      y += 5;
    }

    // 5. Completion Note
    if (compiled.completionNote) {
      checkPageBreak(14);
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(12.5);
      doc.setTextColor(14, 120, 80);
      doc.text('Completion Note (End of Sprint)', margin, y);
      y += 6;
      renderMarkdownBlockPDF(compiled.completionNote, 2, 10);
      y += 5;
    }

    // 6. Rise Report Setup (if configured)
    if (compiled.riseReportIntro || compiled.riseReportFramings.length > 0) {
      checkPageBreak(14);
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(12.5);
      doc.setTextColor(17, 24, 39);
      doc.text('Rise Report Framing', margin, y);
      y += 6;
      if (compiled.riseReportIntro) {
        renderMarkdownBlockPDF(compiled.riseReportIntro, 2, 9.5);
      }
      compiled.riseReportFramings.forEach((rf) => {
        renderMarkdownBlockPDF(`- Step ${rf.stepNumber}: ${rf.framing}`, 2, 9.5);
      });
      y += 4;
    }

    // 7. Submission Prompt (if set)
    if (compiled.submissionPrompt) {
      checkPageBreak(14);
      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(12.5);
      doc.setTextColor(17, 24, 39);
      doc.text('Completion Proof Prompt', margin, y);
      y += 6;
      renderMarkdownBlockPDF(compiled.submissionPrompt, 2, 10);
      y += 4;
    }
  });

  doc.save(filename);
};

const buildDocxInlineRuns = (
  segments: RichInlineSegment[],
  options: {
    sizeHalfPt?: number;
    defaultColor?: string;
    forceBold?: boolean;
    forceItalics?: boolean;
  } = {}
): TextRun[] => {
  const {
    sizeHalfPt = 21,
    defaultColor = '374151',
    forceBold = false,
    forceItalics = false,
  } = options;

  const runs: TextRun[] = [];
  for (const seg of segments) {
    const cleanText = sanitizeXmlText(seg.text);
    if (!cleanText) continue;

    if (seg.kind === 'chip') {
      runs.push(
        new TextRun({
          text: ` ${cleanText} `,
          font: 'Consolas',
          size: Math.max(18, sizeHalfPt - 2),
          color: '111827',
          shading: {
            type: ShadingType.CLEAR,
            color: 'auto',
            fill: 'F2F3F5',
          },
        })
      );
    } else if (seg.kind === 'bold' || forceBold) {
      runs.push(
        new TextRun({
          text: cleanText,
          font: 'Arial',
          size: sizeHalfPt,
          bold: true,
          italics: forceItalics,
          color: '111827',
        })
      );
    } else if (seg.kind === 'italic' || forceItalics) {
      runs.push(
        new TextRun({
          text: cleanText,
          font: 'Arial',
          size: sizeHalfPt,
          italics: true,
          color: '4B5563',
        })
      );
    } else {
      runs.push(
        new TextRun({
          text: cleanText,
          font: 'Arial',
          size: sizeHalfPt,
          color: defaultColor,
        })
      );
    }
  }
  return runs;
};

const renderProgressRichBlocksToDocx = (
  rawText: string,
  sizeHalfPt = 21
): (Paragraph | Table)[] => {
  const blocks = parseProgressRichBlocks(rawText);
  const children: (Paragraph | Table)[] = [];

  for (const block of blocks) {
    if (block.kind === 'blank') {
      continue;
    }

    if (block.kind === 'hr') {
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 120 },
          border: {
            bottom: {
              style: BorderStyle.SINGLE,
              size: 4,
              color: 'E5E7EB',
              space: 4,
            },
          },
          children: [],
        })
      );
      continue;
    }

    if (block.kind === 'stepHeading') {
      children.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 220, after: 70 },
          children: [
            new TextRun({
              text: sanitizeXmlText(block.text),
              font: 'Arial',
              size: 24,
              bold: true,
              color: '111827',
            }),
          ],
        })
      );
      continue;
    }

    if (block.kind === 'heading') {
      const runs = buildDocxInlineRuns(block.segments, {
        sizeHalfPt: block.level <= 2 ? 25 : 22,
        defaultColor: '111827',
        forceBold: true,
      });
      children.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 180, after: 70 },
          children: runs,
        })
      );
      continue;
    }

    if (block.kind === 'chipBlock') {
      const cleanLines = sanitizeXmlText(block.text).split(/\r?\n/);
      const isMultiLine = cleanLines.length > 1;
      if (isMultiLine) {
        const chipRuns: TextRun[] = [];
        cleanLines.forEach((ln, idx) => {
          chipRuns.push(
            new TextRun({
              text: ln || ' ',
              font: 'Consolas',
              size: 20,
              color: '111827',
              break: idx > 0 ? 1 : undefined,
            })
          );
        });
        children.push(
          new Paragraph({
            spacing: { before: 40, after: 140, line: 300 },
            shading: {
              type: ShadingType.CLEAR,
              color: 'auto',
              fill: 'F2F3F5',
            },
            indent: { left: 120, right: 120 },
            children: chipRuns,
          })
        );
      } else {
        const single = cleanLines[0] ?? '';
        children.push(
          new Paragraph({
            spacing: { before: 20, after: 140 },
            children: [
              new TextRun({
                text: `  ${single}  `,
                font: 'Consolas',
                size: 20,
                color: '111827',
                shading: {
                  type: ShadingType.CLEAR,
                  color: 'auto',
                  fill: 'F2F3F5',
                },
              }),
            ],
          })
        );
      }
      continue;
    }

    if (block.kind === 'bullet') {
      const runs = buildDocxInlineRuns(block.segments, { sizeHalfPt });
      children.push(
        new Paragraph({
          indent: { left: 320, hanging: 180 },
          spacing: { before: 40, after: 80, line: 320 },
          children: [
            new TextRun({
              text: '•  ',
              font: 'Arial',
              size: sizeHalfPt,
              bold: true,
              color: '0E7850',
            }),
            ...runs,
          ],
        })
      );
      continue;
    }

    if (block.kind === 'quote') {
      const runs = buildDocxInlineRuns(block.segments, {
        sizeHalfPt,
        defaultColor: '4B5563',
        forceItalics: true,
      });
      children.push(
        new Paragraph({
          indent: { left: 220 },
          spacing: { before: 80, after: 100, line: 320 },
          border: {
            left: {
              style: BorderStyle.SINGLE,
              size: 18,
              color: '0E7850',
              space: 10,
            },
          },
          children: runs,
        })
      );
      continue;
    }

    const runs = buildDocxInlineRuns(block.segments, { sizeHalfPt });
    children.push(
      new Paragraph({
        spacing: { before: 50, after: 100, line: 320 },
        children: runs,
      })
    );
  }

  return children;
};

const renderCurriculumMarkdownToDocx = (rawText: string, sizeHalfPt = 20): Paragraph[] => {
  if (!rawText || !rawText.trim()) return [];
  const lines = rawText.split(/\r?\n/);
  const paragraphs: Paragraph[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      paragraphs.push(
        new Paragraph({
          spacing: { before: 100, after: 100 },
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB', space: 4 },
          },
          children: [],
        })
      );
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const hRuns = buildDocxInlineRuns(parseRichInlineSegments(headingMatch[2].trim(), []), {
        sizeHalfPt: headingMatch[1].length === 1 ? 25 : 22,
        defaultColor: '111827',
        forceBold: true,
      });
      paragraphs.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 140, after: 60 },
          children: hRuns,
        })
      );
      continue;
    }

    const bulletMatch = trimmed.match(/^([•\-\*\+↠→]|->|=>)\s+(.+)$/);
    if (bulletMatch) {
      const runs = buildDocxInlineRuns(parseRichInlineSegments(bulletMatch[2].trim(), []), {
        sizeHalfPt,
      });
      paragraphs.push(
        new Paragraph({
          indent: { left: 300, hanging: 180 },
          spacing: { before: 30, after: 60, line: 300 },
          children: [
            new TextRun({
              text: '•  ',
              font: 'Arial',
              size: sizeHalfPt,
              bold: true,
              color: '0E7850',
            }),
            ...runs,
          ],
        })
      );
      continue;
    }

    const numMatch = trimmed.match(/^(\d+[\.\)])\s+(.+)$/);
    if (numMatch) {
      const runs = buildDocxInlineRuns(parseRichInlineSegments(numMatch[2].trim(), []), {
        sizeHalfPt,
      });
      paragraphs.push(
        new Paragraph({
          indent: { left: 320, hanging: 220 },
          spacing: { before: 30, after: 60, line: 300 },
          children: [
            new TextRun({
              text: `${sanitizeXmlText(numMatch[1])} `,
              font: 'Arial',
              size: sizeHalfPt,
              bold: true,
              color: '0E7850',
            }),
            ...runs,
          ],
        })
      );
      continue;
    }

    if (trimmed.startsWith('> ')) {
      const runs = buildDocxInlineRuns(parseRichInlineSegments(trimmed.slice(2).trim(), []), {
        sizeHalfPt,
        defaultColor: '4B5563',
        forceItalics: true,
      });
      paragraphs.push(
        new Paragraph({
          indent: { left: 200 },
          spacing: { before: 60, after: 80, line: 300 },
          border: {
            left: { style: BorderStyle.SINGLE, size: 18, color: '0E7850', space: 10 },
          },
          children: runs,
        })
      );
      continue;
    }

    const runs = buildDocxInlineRuns(parseRichInlineSegments(trimmed, []), { sizeHalfPt });
    paragraphs.push(
      new Paragraph({
        spacing: { before: 40, after: 80, line: 300 },
        children: runs,
      })
    );
  }

  return paragraphs;
};

const triggerDocxDownload = async (doc: Document, filename: string): Promise<void> => {
  const rawBlob = await Packer.toBlob(doc);
  const typedBlob = new Blob([rawBlob], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const url = URL.createObjectURL(typedBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.docx') ? filename : `${filename}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

const renderMovesToDOC = async (
  sprint: Sprint,
  moves: DailyContent[],
  filename: string,
  isFullCurriculum: boolean
): Promise<void> => {
  const displayTitle = sanitizeXmlText(sprint.title || 'Sprint') || 'Sprint';
  const dateLabel = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const children: (Paragraph | Table)[] = [];

  if (isFullCurriculum) {
    children.push(
      new Paragraph({
        spacing: { before: 0, after: 60 },
        border: { top: { style: BorderStyle.SINGLE, size: 24, color: '0E7850', space: 10 } },
        children: [
          new TextRun({
            text: 'FULL SPRINT CURRICULUM',
            font: 'Arial',
            size: 18,
            bold: true,
            color: '0E7850',
          }),
        ],
      }),
      new Paragraph({
        spacing: { before: 0, after: 60 },
        children: [
          new TextRun({
            text: displayTitle,
            font: 'Arial',
            size: 38,
            bold: true,
            color: '111827',
          }),
        ],
      }),
      new Paragraph({
        spacing: { before: 0, after: 200 },
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB', space: 10 } },
        children: [
          new TextRun({
            text: `${sprint.duration || moves.length} Moves  |  Compiled ${dateLabel}`,
            font: 'Arial',
            size: 19,
            color: '6B7280',
          }),
        ],
      })
    );
  }

  moves.forEach((rawMove, idx) => {
    if (isFullCurriculum && idx > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    const compiled = extractCompiledMoveData(sprint, rawMove);

    children.push(
      new Paragraph({
        spacing: { before: 0, after: 60 },
        border: { top: { style: BorderStyle.SINGLE, size: 24, color: '0E7850', space: 10 } },
        children: [
          new TextRun({
            text: `MOVE ${compiled.moveNumber} CURRICULUM`,
            font: 'Arial',
            size: isFullCurriculum ? 34 : 38,
            bold: true,
            color: '0E7850',
          }),
        ],
      }),
      new Paragraph({
        spacing: { before: 0, after: 180 },
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB', space: 10 } },
        children: [
          new TextRun({
            text: `Sprint: ${displayTitle}  •  Move ${compiled.moveNumber} of ${compiled.totalMoves}  •  ${dateLabel}`,
            font: 'Arial',
            size: 19,
            color: '6B7280',
          }),
        ],
      }),
      new Paragraph({
        keepNext: true,
        spacing: { before: 120, after: 80 },
        children: [
          new TextRun({
            text: "Move's Insight",
            font: 'Arial',
            size: 26,
            bold: true,
            color: '111827',
          }),
        ],
      })
    );

    if (compiled.insightText) {
      children.push(...renderCurriculumMarkdownToDocx(compiled.insightText, 20));
    } else {
      children.push(
        new Paragraph({
          spacing: { before: 40, after: 100 },
          children: [
            new TextRun({
              text: 'No insight compiled for this move.',
              font: 'Arial',
              size: 20,
              italics: true,
              color: '9CA3AF',
            }),
          ],
        })
      );
    }

    children.push(
      new Paragraph({
        keepNext: true,
        spacing: { before: 220, after: 100 },
        children: [
          new TextRun({
            text: 'Action Steps',
            font: 'Arial',
            size: 26,
            bold: true,
            color: '111827',
          }),
        ],
      })
    );

    if (compiled.actionSteps.length > 0) {
      compiled.actionSteps.forEach((step) => {
        const stepBodyChildren: Paragraph[] = [];
        step.versions.forEach((ver, vIdx) => {
          if (vIdx > 0) {
            stepBodyChildren.push(
              new Paragraph({
                spacing: { before: 80, after: 80 },
                border: { bottom: { style: BorderStyle.DASHED, size: 4, color: 'E5E7EB', space: 4 } },
                children: [],
              })
            );
          }
          if (step.versions.length > 1) {
            stepBodyChildren.push(
              new Paragraph({
                spacing: { before: 60, after: 40 },
                children: [
                  new TextRun({
                    text: `Context Version ${ver.versionIndex + 1} (${sanitizeXmlText(ver.inputTypeLabel)})`,
                    font: 'Arial',
                    size: 19,
                    bold: true,
                    color: '4F46E5',
                  }),
                ],
              })
            );
          }
          if (ver.prompt) {
            stepBodyChildren.push(...renderCurriculumMarkdownToDocx(ver.prompt, 20));
          }
          if (ver.pollOptions.length > 0) {
            stepBodyChildren.push(
              new Paragraph({
                spacing: { before: 80, after: 30 },
                children: [
                  new TextRun({
                    text: 'Poll Options:',
                    font: 'Arial',
                    size: 18,
                    bold: true,
                    color: '4B5563',
                  }),
                ],
              })
            );
            ver.pollOptions.forEach((opt, oIdx) => {
              stepBodyChildren.push(
                new Paragraph({
                  indent: { left: 240 },
                  spacing: { before: 20, after: 30 },
                  children: [
                    new TextRun({
                      text: `${oIdx + 1}. ${sanitizeXmlText(opt)}`,
                      font: 'Arial',
                      size: 19,
                      color: '374151',
                    }),
                  ],
                })
              );
            });
          }
          if (ver.multiTextLabels.length > 0) {
            stepBodyChildren.push(
              new Paragraph({
                spacing: { before: 80, after: 30 },
                children: [
                  new TextRun({
                    text: 'Input Fields:',
                    font: 'Arial',
                    size: 18,
                    bold: true,
                    color: '4B5563',
                  }),
                ],
              })
            );
            ver.multiTextLabels.forEach((lbl) => {
              stepBodyChildren.push(
                new Paragraph({
                  indent: { left: 240 },
                  spacing: { before: 20, after: 30 },
                  children: [
                    new TextRun({
                      text: `•  ${sanitizeXmlText(lbl)}`,
                      font: 'Arial',
                      size: 19,
                      color: '374151',
                    }),
                  ],
                })
              );
            });
          }
          if (ver.fillTemplate) {
            stepBodyChildren.push(
              new Paragraph({
                spacing: { before: 80, after: 20 },
                children: [
                  new TextRun({
                    text: 'Pre-filled Template:',
                    font: 'Arial',
                    size: 18,
                    bold: true,
                    color: '0E7850',
                  }),
                ],
              }),
              ...renderCurriculumMarkdownToDocx(ver.fillTemplate, 19)
            );
          }
          if (ver.hint) {
            stepBodyChildren.push(
              new Paragraph({
                spacing: { before: 80, after: 20 },
                children: [
                  new TextRun({
                    text: 'Hint:',
                    font: 'Arial',
                    size: 18,
                    bold: true,
                    color: 'B4640A',
                  }),
                ],
              }),
              ...renderCurriculumMarkdownToDocx(ver.hint, 19)
            );
          }
          if (ver.coachNote) {
            stepBodyChildren.push(
              new Paragraph({
                spacing: { before: 80, after: 20 },
                children: [
                  new TextRun({
                    text: 'Coach Note:',
                    font: 'Arial',
                    size: 18,
                    bold: true,
                    color: '0E7850',
                  }),
                ],
              }),
              ...renderCurriculumMarkdownToDocx(ver.coachNote, 18)
            );
          }
          if (ver.footnote) {
            stepBodyChildren.push(
              new Paragraph({
                spacing: { before: 80, after: 20 },
                children: [
                  new TextRun({
                    text: 'Footnote:',
                    font: 'Arial',
                    size: 18,
                    bold: true,
                    color: '4F46E5',
                  }),
                ],
              }),
              ...renderCurriculumMarkdownToDocx(ver.footnote, 18)
            );
          }
        });

        if (stepBodyChildren.length === 0) {
          stepBodyChildren.push(new Paragraph({ children: [] }));
        }

        const headerTextRuns: TextRun[] = [
          new TextRun({
            text: `Action Step ${step.stepNumber}`,
            font: 'Arial',
            size: 21,
            bold: true,
            color: '0E7850',
          }),
        ];
        if (step.versions.length === 1) {
          headerTextRuns.push(
            new TextRun({
              text: `   •   ${sanitizeXmlText(step.versions[0].inputTypeLabel)}`,
              font: 'Arial',
              size: 18,
              color: '6B7280',
            })
          );
        }

        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            columnWidths: [9746],
            borders: {
              top: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB' },
              bottom: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB' },
              left: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB' },
              right: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB' },
              insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
            },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 100, type: WidthType.PERCENTAGE },
                    shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F6FAF8' },
                    margins: { top: 100, bottom: 100, left: 160, right: 160 },
                    children: [new Paragraph({ children: headerTextRuns })],
                  }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 100, type: WidthType.PERCENTAGE },
                    margins: { top: 110, bottom: 110, left: 160, right: 160 },
                    children: stepBodyChildren,
                  }),
                ],
              }),
            ],
          }),
          new Paragraph({ spacing: { before: 0, after: 100 }, children: [] })
        );
      });
    } else {
      children.push(
        new Paragraph({
          spacing: { before: 40, after: 120 },
          children: [
            new TextRun({
              text: 'No action steps compiled for this move.',
              font: 'Arial',
              size: 20,
              italics: true,
              color: '9CA3AF',
            }),
          ],
        })
      );
    }

    if (compiled.progressNote) {
      children.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 200, after: 80 },
          children: [
            new TextRun({
              text: `Move ${compiled.moveNumber} Progress Note`,
              font: 'Arial',
              size: 25,
              bold: true,
              color: '111827',
            }),
          ],
        }),
        ...renderProgressRichBlocksToDocx(compiled.progressNote, 20)
      );
    }

    if (compiled.bridgeNote) {
      children.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 200, after: 80 },
          children: [
            new TextRun({
              text: `Bridge Note (Move ${compiled.moveNumber} → Move ${compiled.moveNumber + 1})`,
              font: 'Arial',
              size: 25,
              bold: true,
              color: '7E22CE',
            }),
          ],
        }),
        ...renderCurriculumMarkdownToDocx(compiled.bridgeNote, 20)
      );
    }

    if (compiled.completionNote) {
      children.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 200, after: 80 },
          children: [
            new TextRun({
              text: 'Completion Note (End of Sprint)',
              font: 'Arial',
              size: 25,
              bold: true,
              color: '0E7850',
            }),
          ],
        }),
        ...renderCurriculumMarkdownToDocx(compiled.completionNote, 20)
      );
    }

    if (compiled.riseReportIntro || compiled.riseReportFramings.length > 0) {
      children.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 200, after: 80 },
          children: [
            new TextRun({
              text: 'Rise Report Framing',
              font: 'Arial',
              size: 25,
              bold: true,
              color: '111827',
            }),
          ],
        })
      );
      if (compiled.riseReportIntro) {
        children.push(...renderCurriculumMarkdownToDocx(compiled.riseReportIntro, 19));
      }
      compiled.riseReportFramings.forEach((rf) => {
        children.push(
          new Paragraph({
            spacing: { before: 40, after: 60 },
            children: [
              new TextRun({
                text: `Step ${rf.stepNumber}: `,
                font: 'Arial',
                size: 20,
                bold: true,
                color: '111827',
              }),
              new TextRun({
                text: sanitizeXmlText(rf.framing),
                font: 'Arial',
                size: 20,
                color: '374151',
              }),
            ],
          })
        );
      });
    }

    if (compiled.submissionPrompt) {
      children.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 200, after: 80 },
          children: [
            new TextRun({
              text: 'Completion Proof Prompt',
              font: 'Arial',
              size: 25,
              bold: true,
              color: '111827',
            }),
          ],
        }),
        ...renderCurriculumMarkdownToDocx(compiled.submissionPrompt, 20)
      );
    }
  });

  const footerContext = isFullCurriculum
    ? `Full Curriculum (${sprint.duration || moves.length} Moves)`
    : `Move ${moves[0]?.day || 1} of ${sprint.duration || 1}`;

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: `${displayTitle} - ${footerContext}`,
                    font: 'Arial',
                    size: 16,
                    color: '9CA3AF',
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  await triggerDocxDownload(doc, filename);
};

export const generateMovePDF = (sprint: Sprint, moveContent: DailyContent) => {
  const moveNum = Number(moveContent?.day || 1);
  const filename = `${buildSprintSlug(sprint.title)}_move_${moveNum}.pdf`;
  renderMovesToPDF(sprint, [moveContent], filename, false);
};

export const generateMoveDOC = async (sprint: Sprint, moveContent: DailyContent) => {
  const moveNum = Number(moveContent?.day || 1);
  const filename = `${buildSprintSlug(sprint.title)}_move_${moveNum}.docx`;
  await renderMovesToDOC(sprint, [moveContent], filename, false);
};

export const generateSprintCurriculumPDF = (sprint: Sprint, orderedMoves: DailyContent[]) => {
  const filename = `${buildSprintSlug(sprint.title)}_full_curriculum.pdf`;
  renderMovesToPDF(sprint, orderedMoves, filename, true);
};

export const generateSprintCurriculumDOC = async (sprint: Sprint, orderedMoves: DailyContent[]) => {
  const filename = `${buildSprintSlug(sprint.title)}_full_curriculum.docx`;
  await renderMovesToDOC(sprint, orderedMoves, filename, true);
};

/**
 * Legacy alias updated to compile Move curriculum cleanly.
 */
export const generateDayPDF = (sprint: Sprint, dayContent: DailyContent) => {
  generateMovePDF(sprint, dayContent);
};

export interface ProgressReportSection {
  number: string;
  title: string;
  bodyLines: string[];
}

export interface ParsedProgressReportNote {
  headerLines: string[];
  sections: ProgressReportSection[];
}

export interface ProgressReportMoveLayer {
  day: number;
  noteText: string;
  headerLines?: string[];
  sections?: ProgressReportSection[];
}

export interface ProgressReportExportOptions {
  sprintTitle: string;
  sprintSubtitle?: string;
  day: number;
  totalDays?: number;
  noteText: string;
  headerLines?: string[];
  sections?: ProgressReportSection[];
  moveLayers?: ProgressReportMoveLayer[];
}

export const parseProgressNoteSections = (rawText: string): ParsedProgressReportNote => {
  const lines = (rawText || '').split(/\r?\n/);
  const headerLines: string[] = [];
  const sections: ProgressReportSection[] = [];
  let currentSection: ProgressReportSection | null = null;

  const headingRegex = /^\s*(0?\d{1,2})[.\):]\s+(.+?)\s*$/;

  for (const line of lines) {
    const match = line.match(headingRegex);
    if (match) {
      if (currentSection) {
        sections.push(currentSection);
      }
      currentSection = {
        number: match[1],
        title: match[2].trim(),
        bodyLines: [],
      };
    } else if (currentSection) {
      currentSection.bodyLines.push(line);
    } else {
      headerLines.push(line);
    }
  }

  if (currentSection) {
    sections.push(currentSection);
  }

  const trimBlankEdges = (arr: string[]) => {
    let start = 0;
    let end = arr.length - 1;
    while (start <= end && !arr[start].trim()) start++;
    while (end >= start && !arr[end].trim()) end--;
    return arr.slice(start, end + 1);
  };

  return {
    headerLines: trimBlankEdges(headerLines),
    sections: sections.map((sec) => ({
      ...sec,
      bodyLines: trimBlankEdges(sec.bodyLines),
    })),
  };
};

const buildReportFilenameBase = (sprintTitle: string): string => {
  const cleaned = (sprintTitle || 'sprint')
    .trim()
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  return `${cleaned || 'sprint'}_progress_report`;
};

const formatLayerHeaderText = (headerLines: string[]): string => {
  const cleaned = (headerLines || []).map((l) => l.trim()).filter(Boolean);
  if (cleaned.length === 0) return '';
  return cleaned
    .map((line, idx) => {
      if (
        idx === 0 &&
        !/^(#{1,4}\s|\*\*|`|\{|>\s|Step\s+\d+\s*:|[•\-*+↠→]\s|->\s|=>\s)/i.test(line)
      ) {
        return `## ${line}`;
      }
      return line;
    })
    .join('\n');
};

export const generateProgressReportPDF = (options: ProgressReportExportOptions) => {
  const {
    sprintTitle,
    sprintSubtitle,
    day,
    totalDays,
    noteText,
    headerLines = [],
    sections = [],
    moveLayers = [],
  } = options;
  const displayTitle = sanitizeForPdf(sprintTitle || 'Sprint') || 'Sprint';
  const displaySubtitle = sanitizeForPdf(sprintSubtitle || '').trim();
  const dateLabel = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const orderedLayers: ProgressReportMoveLayer[] =
    Array.isArray(moveLayers) && moveLayers.length > 0
      ? [...moveLayers]
          .filter((l) => l && typeof l.noteText === 'string' && l.noteText.trim().length > 0)
          .sort((a, b) => a.day - b.day)
      : [
          {
            day,
            noteText,
            headerLines,
            sections,
          },
        ];

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  const contentWidth = pageWidth - margin * 2;
  let y = 24;
  let pageNum = 1;

  const drawPageChrome = (currentPage: number) => {
    doc.setFillColor(14, 120, 80); // #0E7850
    doc.rect(0, 0, pageWidth, 5, 'F');

    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(145, 145, 145);
    doc.text(`${displayTitle} - Progress report`, margin, pageHeight - 10);
    doc.text(`Page ${currentPage}`, pageWidth - margin, pageHeight - 10, { align: 'right' });
  };

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - margin - 14) {
      doc.addPage();
      pageNum += 1;
      drawPageChrome(pageNum);
      y = margin + 8;
    }
  };

  drawPageChrome(pageNum);

  // Header Block (Sprint Title, Subtitle, Move Progression Notation)
  doc.setFont('Helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(14, 120, 80);
  doc.text('PROGRESS REPORT', margin, y);
  y += 7;

  doc.setFont('Helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(17, 24, 39);
  const titleLines = doc.splitTextToSize(displayTitle, contentWidth);
  for (const line of titleLines) {
    checkPageBreak(8);
    doc.text(line, margin, y);
    y += 7.5;
  }

  if (displaySubtitle) {
    y += 0.5;
    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(75, 85, 99);
    const subLines = doc.splitTextToSize(displaySubtitle, contentWidth);
    for (const line of subLines) {
      checkPageBreak(5.5);
      doc.text(line, margin, y);
      y += 5.2;
    }
  }
  y += 1.5;

  doc.setFont('Helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(107, 114, 128);
  const progressionChain =
    orderedLayers.length > 1
      ? `Moves ${orderedLayers.map((l) => l.day).join(' -> ')}${totalDays ? ` (of ${totalDays})` : ''}`
      : totalDays
        ? `Move ${day} of ${totalDays}`
        : `Move ${day}`;
  doc.text(`${progressionChain}  |  ${dateLabel}`, margin, y);
  y += 6.5;

  doc.setDrawColor(229, 231, 235);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8.5;

  const renderMoveLayerBodyPDF = (layer: ProgressReportMoveLayer) => {
    const parsedLayer =
      Array.isArray(layer.sections) && layer.sections.length > 0
        ? {
            headerLines: Array.isArray(layer.headerLines) ? layer.headerLines : [],
            sections: layer.sections,
          }
        : parseProgressNoteSections(layer.noteText || '');

    if (parsedLayer.sections.length > 0) {
      const cleanHeaderText = formatLayerHeaderText(parsedLayer.headerLines);
      if (cleanHeaderText) {
        renderProgressRichBlocksToPDF(doc, cleanHeaderText, {
          margin,
          pageWidth,
          leftIndent: 0,
          getY: () => y,
          setY: (nextY) => {
            y = nextY;
          },
          checkPageBreak,
          baseFontSize: 11.5,
        });
        y += 3;
      }

      parsedLayer.sections.forEach((section) => {
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(10.5);
        const numLabel = `${sanitizeForPdf(section.number)}.`;
        const numWidth = doc.getTextWidth(numLabel) + 3;
        const secTitle = sanitizeForPdf(section.title);
        const wrappedTitleLines = doc.splitTextToSize(
          secTitle,
          Math.max(30, contentWidth - 6 - numWidth)
        );
        const barHeight = Math.max(8.5, wrappedTitleLines.length * 4.8 + 3.6);

        checkPageBreak(barHeight + 10);

        doc.setFillColor(246, 250, 248);
        doc.setDrawColor(224, 236, 230);
        doc.roundedRect(margin, y - 4.5, contentWidth, barHeight, 1.5, 1.5, 'FD');

        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(14, 120, 80);
        doc.text(numLabel, margin + 3, y + 0.8);

        doc.setTextColor(17, 24, 39);
        wrappedTitleLines.forEach((tLine: string, tIdx: number) => {
          doc.text(tLine, margin + 3 + numWidth, y + 0.8 + tIdx * 4.8);
        });
        y += barHeight + 1.5;

        const bodyText = section.bodyLines.join('\n');
        if (bodyText.trim()) {
          renderProgressRichBlocksToPDF(doc, bodyText, {
            margin,
            pageWidth,
            leftIndent: 2,
            getY: () => y,
            setY: (nextY) => {
              y = nextY;
            },
            checkPageBreak,
            baseFontSize: 10,
          });
        } else {
          checkPageBreak(6);
          doc.setFont('Helvetica', 'oblique');
          doc.setFontSize(9.5);
          doc.setTextColor(156, 163, 175);
          doc.text('No items recorded', margin + 3, y);
          y += 5.5;
        }

        y += 4.5;
      });
    } else {
      renderProgressRichBlocksToPDF(doc, layer.noteText || '', {
        margin,
        pageWidth,
        leftIndent: 0,
        getY: () => y,
        setY: (nextY) => {
          y = nextY;
        },
        checkPageBreak,
        baseFontSize: 10.5,
      });
    }
  };

  orderedLayers.forEach((layer, idx) => {
    if (idx > 0) {
      checkPageBreak(22);
      y += 3;
      doc.setDrawColor(229, 231, 235);
      doc.setLineWidth(0.35);
      doc.line(margin, y, pageWidth - margin, y);
      y += 8;
    }

    // Move Notation & Layer Banner
    checkPageBreak(18);
    doc.setFillColor(237, 247, 242); // #EDF7F2
    doc.setDrawColor(209, 231, 221); // #D1E7DD
    doc.roundedRect(margin, y - 5, contentWidth, 9.5, 1.5, 1.5, 'FD');

    doc.setFillColor(14, 120, 80); // Left emerald accent bar
    doc.rect(margin, y - 5, 1.8, 9.5, 'F');

    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(14, 120, 80);
    const moveBadgeText = totalDays ? `MOVE ${layer.day} OF ${totalDays}` : `MOVE ${layer.day}`;
    doc.text(moveBadgeText, margin + 4.5, y + 1);

    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(75, 85, 99);
    const stepTag =
      orderedLayers.length > 1
        ? `Stage ${idx + 1} of ${orderedLayers.length}`
        : `Move ${layer.day} Progress`;
    doc.text(stepTag, pageWidth - margin - 3.5, y + 0.9, { align: 'right' });
    y += 10.5;

    renderMoveLayerBodyPDF(layer);
    y += 2;
  });

  doc.save(`${buildReportFilenameBase(sprintTitle)}.pdf`);
};

export const generateProgressReportDOC = async (
  options: ProgressReportExportOptions
): Promise<void> => {
  const {
    sprintTitle,
    sprintSubtitle,
    day,
    totalDays,
    noteText,
    headerLines = [],
    sections = [],
    moveLayers = [],
  } = options;
  const displayTitle = sanitizeXmlText(sprintTitle || 'Sprint') || 'Sprint';
  const displaySubtitle = sanitizeXmlText(sprintSubtitle || '').trim();
  const dateLabel = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const orderedLayers: ProgressReportMoveLayer[] =
    Array.isArray(moveLayers) && moveLayers.length > 0
      ? [...moveLayers]
          .filter((l) => l && typeof l.noteText === 'string' && l.noteText.trim().length > 0)
          .sort((a, b) => a.day - b.day)
      : [
          {
            day,
            noteText,
            headerLines,
            sections,
          },
        ];

  const moveProgressionLabel =
    orderedLayers.length > 1
      ? `Moves ${orderedLayers.map((l) => l.day).join(' → ')}${totalDays ? ` (of ${totalDays})` : ''}`
      : totalDays
        ? `Move ${day} of ${totalDays}`
        : `Move ${day}`;

  const children: (Paragraph | Table)[] = [
    new Paragraph({
      spacing: { before: 0, after: 60 },
      border: {
        top: { style: BorderStyle.SINGLE, size: 24, color: '0E7850', space: 10 },
      },
      children: [
        new TextRun({
          text: 'PROGRESS REPORT',
          font: 'Arial',
          size: 18,
          bold: true,
          color: '0E7850',
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 0, after: displaySubtitle ? 40 : 60 },
      children: [
        new TextRun({
          text: displayTitle,
          font: 'Arial',
          size: 38,
          bold: true,
          color: '111827',
        }),
      ],
    }),
  ];

  if (displaySubtitle) {
    children.push(
      new Paragraph({
        spacing: { before: 0, after: 70 },
        children: [
          new TextRun({
            text: displaySubtitle,
            font: 'Arial',
            size: 22,
            color: '4B5563',
          }),
        ],
      })
    );
  }

  children.push(
    new Paragraph({
      spacing: { before: 0, after: 200 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB', space: 10 },
      },
      children: [
        new TextRun({
          text: `${moveProgressionLabel}  •  ${dateLabel}`,
          font: 'Arial',
          size: 19,
          color: '6B7280',
        }),
      ],
    })
  );

  orderedLayers.forEach((layer, idx) => {
    if (idx > 0) {
      children.push(
        new Paragraph({
          spacing: { before: 220, after: 180 },
          border: {
            top: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB', space: 12 },
          },
          children: [],
        })
      );
    }

    const moveBadgeText = totalDays ? `MOVE ${layer.day} OF ${totalDays}` : `MOVE ${layer.day}`;
    const stageTag =
      orderedLayers.length > 1
        ? `Stage ${idx + 1} of ${orderedLayers.length}`
        : `Move ${layer.day} Progress`;

    // Move Notation Banner (kept together with first content block)
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        columnWidths: [9746],
        borders: {
          top: { style: BorderStyle.SINGLE, size: 6, color: 'D1E7DD' },
          bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D1E7DD' },
          left: { style: BorderStyle.SINGLE, size: 24, color: '0E7850' },
          right: { style: BorderStyle.SINGLE, size: 6, color: 'D1E7DD' },
        },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 100, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'EDF7F2' },
                margins: { top: 100, bottom: 100, left: 170, right: 170 },
                children: [
                  new Paragraph({
                    keepNext: true,
                    children: [
                      new TextRun({
                        text: moveBadgeText,
                        font: 'Arial',
                        size: 22,
                        bold: true,
                        color: '0E7850',
                      }),
                      new TextRun({
                        text: `   •   ${stageTag}`,
                        font: 'Arial',
                        size: 18,
                        color: '4B5563',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      new Paragraph({ spacing: { before: 0, after: 80 }, keepNext: true, children: [] })
    );

    const parsedLayer =
      Array.isArray(layer.sections) && layer.sections.length > 0
        ? {
            headerLines: Array.isArray(layer.headerLines) ? layer.headerLines : [],
            sections: layer.sections,
          }
        : parseProgressNoteSections(layer.noteText || '');

    if (parsedLayer.sections.length > 0) {
      const cleanHeaderText = formatLayerHeaderText(parsedLayer.headerLines);
      if (cleanHeaderText) {
        children.push(...renderProgressRichBlocksToDocx(cleanHeaderText, 23));
      }

      parsedLayer.sections.forEach((section) => {
        const bodyText = section.bodyLines.join('\n');
        const bodyChildren = bodyText.trim()
          ? renderProgressRichBlocksToDocx(bodyText, 20)
          : [
              new Paragraph({
                spacing: { before: 40, after: 40 },
                children: [
                  new TextRun({
                    text: 'No items recorded',
                    font: 'Arial',
                    size: 20,
                    italics: true,
                    color: '9CA3AF',
                  }),
                ],
              }),
            ];

        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            columnWidths: [9746],
            borders: {
              top: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB' },
              bottom: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB' },
              left: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB' },
              right: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB' },
              insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
            },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 100, type: WidthType.PERCENTAGE },
                    shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F6FAF8' },
                    margins: { top: 110, bottom: 110, left: 170, right: 170 },
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: `${sanitizeXmlText(section.number)}.  `,
                            font: 'Arial',
                            size: 22,
                            bold: true,
                            color: '0E7850',
                          }),
                          new TextRun({
                            text: sanitizeXmlText(section.title),
                            font: 'Arial',
                            size: 22,
                            bold: true,
                            color: '111827',
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 100, type: WidthType.PERCENTAGE },
                    margins: { top: 110, bottom: 110, left: 170, right: 170 },
                    children: bodyChildren,
                  }),
                ],
              }),
            ],
          }),
          new Paragraph({ spacing: { before: 0, after: 110 }, children: [] })
        );
      });
    } else {
      children.push(...renderProgressRichBlocksToDocx(layer.noteText || '', 21));
    }
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: `${displayTitle} - Progress report`,
                    font: 'Arial',
                    size: 16,
                    color: '9CA3AF',
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  await triggerDocxDownload(doc, `${buildReportFilenameBase(sprintTitle)}.docx`);
};


