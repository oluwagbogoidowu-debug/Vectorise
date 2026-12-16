import { DailyContent, Sprint } from '../types';

export type CurriculumStepInputType = 'text' | 'tags' | 'poll' | 'mark' | 'note' | 'none';

export interface ParsedCurriculumStep {
  stepNumber: number;
  prompt: string;
  footnote: string | null;
  hint: string | null;
  researchPrompt: string | null;
  fill: string | null;
  askAi: string | null;
  inputType: CurriculumStepInputType;
  pollOptions: string[];
  pollMultiSelect: boolean;
  pollArrange: boolean;
  pollAdd: boolean;
}

export interface ParsedCurriculumMove {
  day: number;
  hasInsightSection: boolean;
  insightText: string;
  steps: ParsedCurriculumStep[];
  progressNote?: string;
  bridgeNote?: string;
  completionNote?: string;
}

export interface ParsedCurriculumDocument {
  normalizedText: string;
  moves: ParsedCurriculumMove[];
}

function stripFormattingWrappers(input: string): string {
  let out = input.trim();
  let changed = true;
  while (changed && out.length >= 2) {
    changed = false;
    if (
      (out.startsWith('**') && out.endsWith('**')) ||
      (out.startsWith('__') && out.endsWith('__'))
    ) {
      out = out.slice(2, -2).trim();
      changed = true;
    } else if (
      ((out.startsWith('*') && out.endsWith('*')) ||
        (out.startsWith('_') && out.endsWith('_'))) &&
      out.length > 2
    ) {
      out = out.slice(1, -1).trim();
      changed = true;
    }
  }
  return out.replace(/^#{1,6}\s+/, '').trim();
}

function parseInputTypeValue(rawVal: string): {
  inputType: CurriculumStepInputType;
  pollMultiSelect: boolean;
  pollArrange: boolean;
  pollAdd: boolean;
} {
  const lower = rawVal.toLowerCase();
  const pollMultiSelect =
    /multi(?:ple)?[\s-]*select(?:ion)?/.test(lower) || /\bselect\s+multiple\b/.test(lower);
  const pollArrange = /\barrange\b|\brank\b/.test(lower);
  const pollAdd = /\badd\b/.test(lower);

  let inputType: CurriculumStepInputType = 'text';
  if (/\bnone\b|no\s*input|read\s*only/.test(lower)) {
    inputType = 'none';
  } else if (
    /\bpoll\b|multiple[\s-]*(?:choice|select(?:ion)?)|multi[\s-]*select(?:ion)?|\bchoices?\b/.test(
      lower
    )
  ) {
    inputType = 'poll';
  } else if (/\btags?\b|tag\s*selection/.test(lower)) {
    inputType = 'tags';
  } else if (/\bmark\b|check\s*list|checkbox/.test(lower)) {
    inputType = 'mark';
  } else if (/\bnote\b/.test(lower) && !/footnote/.test(lower)) {
    inputType = 'note';
  } else if (
    /\btext\b|long[\s-]*text|short[\s-]*text|paragraph|essay|written|freeform/.test(lower)
  ) {
    inputType = 'text';
  }

  return { inputType, pollMultiSelect, pollArrange, pollAdd };
}

function htmlToStructuredCurriculumText(html: string): string {
  if (typeof DOMParser === 'undefined') {
    return html
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<xml[\s\S]*?<\/xml>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'");
  }

  const cleanedHtml = html
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '')
    .replace(/<xml[\s\S]*?<\/xml>/gi, '');

  const parser = new DOMParser();
  const doc = parser.parseFromString(cleanedHtml, 'text/html');
  doc.querySelectorAll('style, script, head, meta, link, xml').forEach((el) => el.remove());

  const lines: string[] = [];

  const extractInlineText = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || '').replace(/\u00A0/g, ' ');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') return '\n';
    let acc = '';
    el.childNodes.forEach((child) => {
      acc += extractInlineText(child);
    });
    return acc;
  };

  const normalizeBulletGlyphs = (str: string): string =>
    str
      .replace(/^[\uF0B7\uF0A7\uF076\uF0D8\uF0FC●▪▫◦‣⁃○■➢➣➤]\s*/, '• ');

  const pushBlockLines = (raw: string) => {
    const split = raw.replace(/\r\n?/g, '\n').split('\n');
    for (const part of split) {
      const trimmed = normalizeBulletGlyphs(part.replace(/[ \t]+/g, ' ').trim());
      if (trimmed) {
        lines.push(trimmed);
      }
    }
  };

  const BLOCK_TAGS = new Set([
    'p',
    'div',
    'section',
    'article',
    'header',
    'footer',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'blockquote',
    'pre',
    'tr',
  ]);

  const walk = (node: Node, listDepth = 0) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = normalizeBulletGlyphs((node.textContent || '').replace(/\u00A0/g, ' ').trim());
      if (txt) lines.push(txt);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'ol' || tag === 'ul') {
      const isOrdered = tag === 'ol';
      const startAttr = el.getAttribute('start');
      let counter = startAttr && !isNaN(Number(startAttr)) ? Number(startAttr) : 1;
      const indent = listDepth > 0 ? '  '.repeat(listDepth) : '';

      Array.from(el.children).forEach((child) => {
        if (child.tagName.toLowerCase() !== 'li') {
          walk(child, listDepth);
          return;
        }
        const childBlocks: string[] = [];
        const subLists: HTMLElement[] = [];

        let inlineBuffer = '';
        const flushInline = () => {
          if (inlineBuffer.trim()) {
            pushStrLines(childBlocks, inlineBuffer);
          }
          inlineBuffer = '';
        };

        child.childNodes.forEach((liChild) => {
          if (liChild.nodeType === Node.ELEMENT_NODE) {
            const liChildEl = liChild as HTMLElement;
            const cTag = liChildEl.tagName.toLowerCase();
            if (cTag === 'ol' || cTag === 'ul') {
              flushInline();
              subLists.push(liChildEl);
              return;
            }
            if (BLOCK_TAGS.has(cTag)) {
              flushInline();
              pushStrLines(childBlocks, extractInlineText(liChildEl));
              return;
            }
          }
          inlineBuffer += extractInlineText(liChild);
        });
        flushInline();

        if (isOrdered) {
          if (childBlocks.length === 0) {
            lines.push(`${indent}${counter}. `);
          } else {
            const first = childBlocks[0];
            if (/^\d+[.)]\s*/.test(first)) {
              lines.push(`${indent}${first}`);
            } else {
              lines.push(`${indent}${counter}. ${first}`);
            }
            for (let i = 1; i < childBlocks.length; i++) {
              lines.push(`${indent}${childBlocks[i]}`);
            }
          }
          counter += 1;
        } else {
          if (childBlocks.length > 0) {
            const first = normalizeBulletGlyphs(childBlocks[0]);
            if (/^(?:[↠•→\-\*\+]|->|=>)\s/.test(first)) {
              lines.push(`${indent}${first}`);
            } else {
              lines.push(`${indent}• ${first}`);
            }
            for (let i = 1; i < childBlocks.length; i++) {
              lines.push(`${indent}${normalizeBulletGlyphs(childBlocks[i])}`);
            }
          }
        }

        subLists.forEach((sl) => walk(sl, listDepth + 1));
      });
      if (listDepth === 0) {
        lines.push('');
      }
      return;
    }

    if (tag === 'li') {
      const blocks: string[] = [];
      pushStrLines(blocks, extractInlineText(el));
      blocks.forEach((b, idx) => {
        const norm = normalizeBulletGlyphs(b);
        if (idx === 0 && !/^(?:[↠•→\-\*\+]|\d+[.)]|->|=>)\s/.test(norm)) {
          lines.push(`• ${norm}`);
        } else {
          lines.push(norm);
        }
      });
      return;
    }

    if (BLOCK_TAGS.has(tag)) {
      const hasNestedBlocks = Array.from(el.children).some((c) => {
        const cTag = c.tagName.toLowerCase();
        return BLOCK_TAGS.has(cTag) || cTag === 'ol' || cTag === 'ul';
      });
      if (hasNestedBlocks) {
        el.childNodes.forEach((child) => walk(child, listDepth));
      } else {
        pushBlockLines(extractInlineText(el));
      }
      if (tag !== 'tr') {
        lines.push('');
      }
      return;
    }

    if (tag === 'hr') {
      lines.push('');
      return;
    }

    el.childNodes.forEach((child) => walk(child, listDepth));
  };

  function pushStrLines(target: string[], raw: string) {
    raw
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .forEach((line) => {
        const cleaned = line.replace(/[ \t]+/g, ' ').trim();
        if (cleaned) target.push(cleaned);
      });
  }

  walk(doc.body);

  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractTextFromRtf(rtf: string): string {
  let depth = 0;
  let skipDepth = -1;
  const ignoreGroups = new Set([
    'fonttbl',
    'colortbl',
    'stylesheet',
    'info',
    'pict',
    'object',
    'header',
    'footer',
    'headerl',
    'headerr',
    'headerf',
    'footerl',
    'footerr',
    'footerf',
    'fldinst',
  ]);
  let out = '';
  let i = 0;
  while (i < rtf.length) {
    const ch = rtf[i];
    if (ch === '{') {
      depth++;
      const lookahead = rtf.slice(i + 1, i + 25).match(/^\\\*?\\?([a-z]+)/i);
      if (skipDepth === -1 && lookahead && ignoreGroups.has(lookahead[1].toLowerCase())) {
        skipDepth = depth;
      }
      i++;
      continue;
    }
    if (ch === '}') {
      if (skipDepth === depth) skipDepth = -1;
      depth = Math.max(0, depth - 1);
      i++;
      continue;
    }
    if (skipDepth !== -1) {
      i++;
      continue;
    }
    if (ch === '\\') {
      const next = rtf[i + 1];
      if (next === '\\' || next === '{' || next === '}') {
        out += next;
        i += 2;
        continue;
      }
      if (next === "'") {
        const hex = rtf.slice(i + 2, i + 4);
        const code = parseInt(hex, 16);
        if (!isNaN(code)) out += String.fromCharCode(code);
        i += 4;
        continue;
      }
      const ctrlMatch = rtf.slice(i + 1).match(/^([a-z]+)(-?\d+)?\s?/i);
      if (ctrlMatch) {
        const word = ctrlMatch[1].toLowerCase();
        if (word === 'par' || word === 'line') {
          out += '\n';
        } else if (word === 'tab') {
          out += ' ';
        } else if (word === 'u' && ctrlMatch[2]) {
          const code = Number(ctrlMatch[2]);
          if (!isNaN(code)) {
            out += String.fromCharCode(code < 0 ? code + 65536 : code);
          }
          i += 1 + ctrlMatch[0].length;
          if (rtf[i] === '?') i++;
          continue;
        }
        i += 1 + ctrlMatch[0].length;
        continue;
      }
      i += 2;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }
    out += ch;
    i++;
  }
  return out
    .replace(/\u00A0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractReadableTextFromBinaryDoc(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  // Try UTF-16LE sequences of printable ASCII/Latin chars (Word binary .doc stores main text as UTF-16LE or CP1252)
  const utf16Runs: string[] = [];
  let current = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    if (code === 0x000d || code === 0x000a) {
      current += '\n';
    } else if (code === 0x0009) {
      current += ' ';
    } else if (code >= 0x0020 && code <= 0x007e) {
      current += String.fromCharCode(code);
    } else {
      if (current.trim().length >= 12 && /[a-zA-Z]{3,}/.test(current)) {
        utf16Runs.push(current);
      }
      current = '';
    }
  }
  if (current.trim().length >= 12 && /[a-zA-Z]{3,}/.test(current)) {
    utf16Runs.push(current);
  }

  const joined = utf16Runs
    .join('\n')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (joined.length >= 20) return joined;

  // Fallback ASCII run extraction
  const asciiRuns: string[] = [];
  let ascii = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 13 || b === 10) {
      ascii += '\n';
    } else if ((b >= 32 && b <= 126) || b === 9) {
      ascii += String.fromCharCode(b);
    } else {
      if (ascii.trim().length >= 20 && /[a-zA-Z]{3,}/.test(ascii)) {
        asciiRuns.push(ascii);
      }
      ascii = '';
    }
  }
  if (ascii.trim().length >= 20 && /[a-zA-Z]{3,}/.test(ascii)) {
    asciiRuns.push(ascii);
  }
  return asciiRuns
    .join('\n')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractTextFromDocumentFile(file: File): Promise<string> {
  const name = (file.name || '').toLowerCase();
  const arrayBuffer = await file.arrayBuffer();
  const headerBytes = new Uint8Array(arrayBuffer.slice(0, 8));

  const isZipDocx =
    headerBytes.length >= 2 && headerBytes[0] === 0x50 && headerBytes[1] === 0x4b;
  const isOleBinaryDoc =
    headerBytes.length >= 4 &&
    headerBytes[0] === 0xd0 &&
    headerBytes[1] === 0xcf &&
    headerBytes[2] === 0x11 &&
    headerBytes[3] === 0xe0;

  if (isZipDocx || name.endsWith('.docx')) {
    const mammothMod: any = await import('mammoth');
    const mammoth = mammothMod.default || mammothMod;

    let htmlText = '';
    try {
      const htmlResult = await mammoth.convertToHtml({ arrayBuffer });
      if (htmlResult?.value) {
        htmlText = htmlToStructuredCurriculumText(htmlResult.value);
      }
    } catch {
      // fall through to raw text extraction
    }

    let rawText = '';
    try {
      const rawResult = await mammoth.extractRawText({ arrayBuffer });
      if (rawResult?.value) {
        rawText = rawResult.value.replace(/\r\n?/g, '\n').replace(/\u00A0/g, ' ').trim();
      }
    } catch {
      // ignore if HTML worked
    }

    // Prefer HTML-converted text whenever it preserves numbered steps or richer blocks
    const chosen = htmlText.trim() || rawText;
    if (!chosen) {
      throw new Error('Could not read any text from this .docx file.');
    }
    return chosen;
  }

  const decodedUtf8 = new TextDecoder('utf-8', { fatal: false })
    .decode(arrayBuffer)
    .replace(/^\uFEFF/, '');

  if (
    name.endsWith('.html') ||
    name.endsWith('.htm') ||
    /<html\b|<body\b|<w:WordDocument|<p[\s>]/i.test(decodedUtf8.slice(0, 1500))
  ) {
    const extracted = htmlToStructuredCurriculumText(decodedUtf8);
    if (extracted) return extracted;
  }

  if (name.endsWith('.rtf') || decodedUtf8.trimStart().startsWith('{\\rtf')) {
    const extracted = extractTextFromRtf(decodedUtf8);
    if (extracted) return extracted;
  }

  if (isOleBinaryDoc) {
    const extracted = extractReadableTextFromBinaryDoc(arrayBuffer);
    if (!extracted || !/(?:move|insight|action\s*steps?|1\.)/i.test(extracted)) {
      throw new Error(
        'Legacy binary .doc files have limited browser support. Please save as .docx or .txt and re-upload.'
      );
    }
    return extracted;
  }

  const plainText = decodedUtf8.replace(/\r\n?/g, '\n').replace(/\u00A0/g, ' ').trim();
  if (!plainText) {
    throw new Error('The uploaded document appears to be empty.');
  }
  return plainText;
}

interface StepBuilder {
  stepNumber: number;
  promptLines: string[];
  pendingInlineTitle?: string;
  isFollowUpStep?: boolean;
  footnoteLines: string[];
  hintLines: string[];
  researchPromptLines: string[];
  fillLines: string[];
  askAiLines: string[];
  hasFootnoteMarker: boolean;
  hasHintMarker: boolean;
  hasResearchPromptMarker: boolean;
  hasFillMarker: boolean;
  hasAskAiMarker: boolean;
  inputType: CurriculumStepInputType;
  pollOptions: string[];
  pollMultiSelect: boolean;
  pollArrange: boolean;
  pollAdd: boolean;
}

interface MoveBuilder {
  day: number;
  hasInsightSection: boolean;
  usesNamedSteps: boolean;
  insightLines: string[];
  steps: StepBuilder[];
  progressNoteLines: string[];
  bridgeNoteLines: string[];
  completionNoteLines: string[];
}

function joinCleanLines(lines: string[]): string {
  const trimmed = [...lines];
  while (trimmed.length > 0 && trimmed[0].trim() === '') trimmed.shift();
  while (trimmed.length > 0 && trimmed[trimmed.length - 1].trim() === '') trimmed.pop();
  return trimmed.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function createEmptyStep(stepNumber: number): StepBuilder {
  return {
    stepNumber,
    promptLines: [],
    pendingInlineTitle: undefined,
    isFollowUpStep: false,
    footnoteLines: [],
    hintLines: [],
    researchPromptLines: [],
    fillLines: [],
    askAiLines: [],
    hasFootnoteMarker: false,
    hasHintMarker: false,
    hasResearchPromptMarker: false,
    hasFillMarker: false,
    hasAskAiMarker: false,
    inputType: 'text',
    pollOptions: [],
    pollMultiSelect: false,
    pollArrange: false,
    pollAdd: false,
  };
}

export function parseSprintCurriculumText(
  rawText: string,
  fallbackDay = 1
): ParsedCurriculumDocument {
  const normalizedText = rawText
    .replace(/\r\n?/g, '\n')
    .replace(/\u00A0/g, ' ')
    .trim();

  const lines = normalizedText.split('\n');
  const moveMap = new Map<number, MoveBuilder>();

  let currentMove: MoveBuilder | null = null;
  let section:
    | 'preamble'
    | 'insight'
    | 'steps'
    | 'progressNote'
    | 'bridgeNote'
    | 'completionNote' = 'preamble';
  let currentStep: StepBuilder | null = null;
  let stepSubSection:
    | 'prompt'
    | 'footnote'
    | 'hint'
    | 'researchPrompt'
    | 'fill'
    | 'askAi'
    | 'pollOptions'
    | 'postMeta' = 'prompt';

  const ensureMove = (dayNum: number): MoveBuilder => {
    const safeDay = Math.max(1, Math.floor(dayNum) || 1);
    let existing = moveMap.get(safeDay);
    if (!existing) {
      existing = {
        day: safeDay,
        hasInsightSection: false,
        usesNamedSteps: false,
        insightLines: [],
        steps: [],
        progressNoteLines: [],
        bridgeNoteLines: [],
        completionNoteLines: [],
      };
      moveMap.set(safeDay, existing);
    }
    return existing;
  };

  const flushStep = () => {
    if (currentMove && currentStep) {
      if (
        currentStep.promptLines.every((l) => !l.trim()) &&
        currentStep.pendingInlineTitle &&
        /\?\s*$/.test(currentStep.pendingInlineTitle)
      ) {
        currentStep.promptLines = [currentStep.pendingInlineTitle];
      }
      currentMove.steps.push(currentStep);
      currentStep = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmedRaw = rawLine
      .trim()
      .replace(/^[\uF0B7\uF0A7\uF076\uF0D8\uF0FC●▪▫◦‣⁃○■➢➣➤]\s*/, '• ');
    const clean = stripFormattingWrappers(trimmedRaw);
    const cleanHeader = clean
      .replace(/^(?:\*\*|__)([^*_]+?(?::\s*)?)(?:\*\*|__)(?=\s|$|[:—–\-(])/, '$1')
      .trim();

    if (!clean) {
      if (section === 'insight' && currentMove && currentMove.insightLines.length > 0) {
        currentMove.insightLines.push('');
      } else if (
        section === 'steps' &&
        currentStep &&
        stepSubSection === 'prompt' &&
        currentStep.promptLines.length > 0
      ) {
        currentStep.promptLines.push('');
      } else if (
        section === 'steps' &&
        currentStep &&
        stepSubSection === 'footnote' &&
        currentStep.footnoteLines.length > 0
      ) {
        currentStep.footnoteLines.push('');
      } else if (
        section === 'steps' &&
        currentStep &&
        stepSubSection === 'hint' &&
        currentStep.hintLines.length > 0
      ) {
        currentStep.hintLines.push('');
      } else if (
        section === 'steps' &&
        currentStep &&
        stepSubSection === 'researchPrompt' &&
        currentStep.researchPromptLines.length > 0
      ) {
        currentStep.researchPromptLines.push('');
      } else if (section === 'progressNote' && currentMove && currentMove.progressNoteLines.length > 0) {
        currentMove.progressNoteLines.push('');
      }
      continue;
    }

    // Check Deliverable / Progress Report before Move Header so "Move 2 Deliverable" or "Move 2: Deliverable"
    // is never mistaken for a new Move header.
    const progressNoteMatch = cleanHeader.match(
      /^(?:(?:move(?:\s*#?\s*\d+)?(?:'s|s)?(?:\s*[:\-—–])?|today(?:'s|s)?)\s+)?(?:progress\s+(?:note|report)|deliverables?)(?:\s*\([^)]*\))?\s*(?:[:—–]\s*(.*)|\s+-\s+(.*)|\s*$)/i
    );
    if (progressNoteMatch) {
      flushStep();
      if (!currentMove) currentMove = ensureMove(fallbackDay);
      section = 'progressNote';
      const inlineProgress = (progressNoteMatch[1] ?? progressNoteMatch[2] ?? '').trim();
      if (inlineProgress) {
        currentMove.progressNoteLines.push(inlineProgress);
      }
      continue;
    }

    // 1. Move Header: "Move 1", "MOVE 1 CURRICULUM", "Day 1", "Move 2:"
    const moveHeaderMatch = clean.match(
      /^(?:move|day)\s*#?\s*(\d+)\s*(?:curriculum\b.*|[:\-—–(]\s*.*)?$/i
    );
    if (moveHeaderMatch) {
      flushStep();
      const dayNum = parseInt(moveHeaderMatch[1], 10);
      currentMove = ensureMove(dayNum);
      section = 'preamble';
      stepSubSection = 'prompt';
      continue;
    }

    // Skip exported doc subtitle line "Sprint: ... • Move X of Y • ..."
    if (section === 'preamble' && /^sprint:\s*.*•\s*move\s+\d+\s+of\s+\d+/i.test(clean)) {
      continue;
    }

    // 2. Move-level Section Headers
    const insightHeaderMatch =
      section !== 'insight'
        ? clean.match(
            /^(?:move(?:'s|s)?\s+)?(?:insight(?:\s+content)?|lesson(?:\s+text|\s+content)?)\s*(?::\s*(.*))?$/i
          )
        : null;
    if (insightHeaderMatch) {
      flushStep();
      if (!currentMove) currentMove = ensureMove(fallbackDay);
      currentMove.hasInsightSection = true;
      section = 'insight';
      stepSubSection = 'prompt';
      if (insightHeaderMatch[1] && insightHeaderMatch[1].trim()) {
        currentMove.insightLines.push(insightHeaderMatch[1].trim());
      }
      continue;
    }

    const actionStepsHeaderMatch = clean.match(
      /^(?:today(?:'s|s)?\s+)?action\s*steps?\s*(?::\s*(.*))?$/i
    );
    if (actionStepsHeaderMatch) {
      flushStep();
      if (!currentMove) currentMove = ensureMove(fallbackDay);
      section = 'steps';
      stepSubSection = 'prompt';
      if (actionStepsHeaderMatch[1] && actionStepsHeaderMatch[1].trim()) {
        const inlineRest = actionStepsHeaderMatch[1].trim();
        const inlineNumMatch = inlineRest.match(/^(\d+)\s*[.)]\s*(.*)$/);
        if (inlineNumMatch) {
          currentStep = createEmptyStep(parseInt(inlineNumMatch[1], 10));
          if (inlineNumMatch[2].trim()) {
            currentStep.promptLines.push(inlineNumMatch[2].trim());
          }
        }
      }
      continue;
    }

    const bridgeNoteMatch = clean.match(
      /^bridge\s+note(?:\s*\([^)]*\))?\s*(?::\s*(.*))?$/i
    );
    if (bridgeNoteMatch) {
      flushStep();
      if (!currentMove) currentMove = ensureMove(fallbackDay);
      section = 'bridgeNote';
      if (bridgeNoteMatch[1] && bridgeNoteMatch[1].trim()) {
        currentMove.bridgeNoteLines.push(bridgeNoteMatch[1].trim());
      }
      continue;
    }

    const completionNoteMatch = clean.match(
      /^completion\s+note(?:\s*\([^)]*\))?\s*(?::\s*(.*))?$/i
    );
    if (completionNoteMatch) {
      flushStep();
      if (!currentMove) currentMove = ensureMove(fallbackDay);
      section = 'completionNote';
      if (completionNoteMatch[1] && completionNoteMatch[1].trim()) {
        currentMove.completionNoteLines.push(completionNoteMatch[1].trim());
      }
      continue;
    }

    // 3. Explicit Step Header ("Action Step 1 ...", "Step 1: ...") OR Follow-up step OR top-level numbered step ("1. ...", "2. ")
    const isInsidePostNoteSection =
      section === 'progressNote' || section === 'bridgeNote' || section === 'completionNote';
    const namedStepMatch = !isInsidePostNoteSection
      ? clean.match(/^(?:action\s+)?step\s*#?\s*(\d+)\s*(?:[:.\-—–]|\s|$)\s*(.*)$/i)
      : null;
    const isResearchOrFollowUpPromptLine =
      section === 'steps' &&
      currentStep !== null &&
      /^(?:(?:research|follow[\s-]*up)\s+prompts?(?:\s*\/\s*(?:research|follow[\s-]*up)\s+prompts?)?)(?:\s*\([^)]*\))?(?:\s*[:—–]|\s+-\s+|\s*$)/i.test(
        cleanHeader
      );
    const followUpMatch =
      !namedStepMatch &&
      !isInsidePostNoteSection &&
      !isResearchOrFollowUpPromptLine &&
      (section === 'steps' || currentStep !== null)
        ? cleanHeader.match(
            /^follow[\s-]*up(?:\s*(?:question|step))?(?:\s*[:—–]\s*(.*)|\s+-\s+(.*)|\s*$)/i
          )
        : null;
    const isIndentedNestedLine = /^\s{2,}/.test(rawLine);
    const rawNumberedMatch =
      !namedStepMatch &&
      !followUpMatch &&
      !isIndentedNestedLine &&
      section !== 'insight' &&
      section !== 'progressNote' &&
      section !== 'bridgeNote' &&
      section !== 'completionNote' &&
      !(currentMove?.usesNamedSteps)
        ? clean.match(/^(\d+)\s*[.)]\s*(.*)$/)
        : null;

    // If a numbered line (like 1. Sub-item) appears inside an already-active step's prompt before any metadata, treat it as part of that step's content
    const parsedCandidateNum = rawNumberedMatch ? parseInt(rawNumberedMatch[1], 10) : null;
    const isSubListInsidePrompt = Boolean(
      rawNumberedMatch &&
        currentStep &&
        stepSubSection === 'prompt' &&
        currentStep.promptLines.some((l) => l.trim().length > 0) &&
        parsedCandidateNum !== null &&
        parsedCandidateNum <= currentStep.stepNumber &&
        !(currentStep.isFollowUpStep && parsedCandidateNum > 1)
    );
    const numberedStepMatch = isSubListInsidePrompt ? null : rawNumberedMatch;

    if (followUpMatch) {
      const prevStepNumber = currentStep
        ? currentStep.stepNumber
        : currentMove?.steps.length || 0;
      flushStep();
      if (!currentMove) currentMove = ensureMove(fallbackDay);
      section = 'steps';
      const nextStepNum = Math.max((currentMove.steps.length || 0) + 1, prevStepNumber + 1);
      currentStep = createEmptyStep(nextStepNum);
      currentStep.isFollowUpStep = true;
      stepSubSection = 'prompt';
      const followUpRest = (followUpMatch[1] ?? followUpMatch[2] ?? '').trim();
      if (followUpRest) {
        currentStep.promptLines.push(followUpRest);
      }
      continue;
    }

    if (namedStepMatch || numberedStepMatch) {
      flushStep();
      if (!currentMove) currentMove = ensureMove(fallbackDay);
      if (namedStepMatch) {
        currentMove.usesNamedSteps = true;
      }
      section = 'steps';
      const stepNum = parseInt((namedStepMatch || numberedStepMatch)![1], 10);
      let rest = ((namedStepMatch || numberedStepMatch)![2] || '').trim();
      currentStep = createEmptyStep(stepNum);
      stepSubSection = 'prompt';

      // Handle Vectorise DOC export where "Action Step 1  •  Multiple-Choice Poll" might share one line
      if (namedStepMatch && rest) {
        const exportedTypeMatch = rest.match(
          /^(?:[•\-—|]\s*)?(Text Input|Multiple-Choice Poll|Tag Selection|Mark Complete|No Input \(Read Only\)|Note)\s*(.*)$/i
        );
        if (exportedTypeMatch) {
          const parsedMeta = parseInputTypeValue(exportedTypeMatch[1]);
          currentStep.inputType = parsedMeta.inputType;
          currentStep.pollMultiSelect =
            currentStep.pollMultiSelect || parsedMeta.pollMultiSelect;
          rest = (exportedTypeMatch[2] || '').trim();
        }
      }

      if (rest) {
        if (namedStepMatch) {
          // Ignore explicit Action Step titles (e.g. "Action Step 3: Understand What You Enjoy Doing");
          // only fall back to it at flush time if no body prompt lines follow AND it ends with "?".
          currentStep.pendingInlineTitle = rest;
        } else {
          currentStep.promptLines.push(rest);
        }
      }
      continue;
    }

    // 4. Inside Action Step sub-fields
    if (section === 'steps' && currentStep) {
      // Footnote header: "Footnote:", "Footnote/Hint:", or standalone "Footnote"
      const footnoteMatch = cleanHeader.match(
        /^(?:task\s+)?footnotes?(?:\s*\/\s*hints?)?\s*:\s*(.*)$/i
      );
      const isStandaloneFootnote = /^(?:task\s+)?footnotes?$/i.test(cleanHeader);
      if (footnoteMatch || isStandaloneFootnote) {
        currentStep.hasFootnoteMarker = true;
        stepSubSection = 'footnote';
        const inlineFootnote = footnoteMatch?.[1]?.trim();
        if (inlineFootnote) currentStep.footnoteLines.push(inlineFootnote);
        continue;
      }

      // Research Prompt header: "Research prompt:", "Follow-up prompt:", or standalone "Research prompt" / "Follow-up prompt"
      const researchPromptMatch = cleanHeader.match(
        /^(?:(?:research|follow[\s-]*up)\s+prompts?(?:\s*\/\s*(?:research|follow[\s-]*up)\s+prompts?)?)(?:\s*\([^)]*\))?\s*(?:[:—–]\s*(.*)|\s+-\s+(.*))$/i
      );
      const isStandaloneResearchPrompt =
        /^(?:(?:research|follow[\s-]*up)\s+prompts?(?:\s*\/\s*(?:research|follow[\s-]*up)\s+prompts?)?)(?:\s*\([^)]*\))?$/i.test(
          cleanHeader
        );
      if (researchPromptMatch || isStandaloneResearchPrompt) {
        currentStep.hasResearchPromptMarker = true;
        stepSubSection = 'researchPrompt';
        const inlineResearchPrompt = (
          researchPromptMatch?.[1] ??
          researchPromptMatch?.[2] ??
          ''
        ).trim();
        if (inlineResearchPrompt) currentStep.researchPromptLines.push(inlineResearchPrompt);
        continue;
      }

      // Hint header: "Hint:", "Task Hint:", or standalone "Hint"
      const hintMatch = cleanHeader.match(/^(?:task\s+)?hints?\s*:\s*(.*)$/i);
      const isStandaloneHint = /^(?:task\s+)?hints?$/i.test(cleanHeader);
      if (hintMatch || isStandaloneHint) {
        currentStep.hasHintMarker = true;
        stepSubSection = 'hint';
        const inlineHint = hintMatch?.[1]?.trim();
        if (inlineHint) currentStep.hintLines.push(inlineHint);
        continue;
      }

      // Fill header: "Fill:", "Pre-filled Text:"
      const fillMatch = clean.match(/^(?:pre-?filled\s+text|fill)\s*:\s*(.*)$/i);
      if (fillMatch) {
        currentStep.hasFillMarker = true;
        stepSubSection = 'fill';
        if (fillMatch[1].trim()) currentStep.fillLines.push(fillMatch[1].trim());
        continue;
      }

      // Ask AI header
      const askAiMatch = clean.match(/^ask\s*ai(?:\s+guidance)?\s*:\s*(.*)$/i);
      if (askAiMatch) {
        currentStep.hasAskAiMarker = true;
        stepSubSection = 'askAi';
        if (askAiMatch[1].trim()) currentStep.askAiLines.push(askAiMatch[1].trim());
        continue;
      }

      // Input Type header: "Input type: None", "Input Type: MULTIPLE SELECTION", "INPUT TYPE: LONG TEXT", etc.
      const inputTypeColonMatch = clean.match(/^input\s*type\s*:\s*(.*)$/i);
      const inputTypeNoColonMatch = !inputTypeColonMatch
        ? clean.match(
            /^input\s*type\s+(none|long[\s-]*text|short[\s-]*text|text|tags?|multiple[\s-]*select(?:ion)?|multi[\s-]*select(?:ion)?|multiple[\s-]*choice|poll|mark(?:\s+complete)?|note)\b(.*)$/i
          )
        : null;
      if (inputTypeColonMatch || inputTypeNoColonMatch) {
        const val = inputTypeColonMatch
          ? inputTypeColonMatch[1].trim()
          : `${inputTypeNoColonMatch![1]} ${inputTypeNoColonMatch![2] || ''}`.trim();
        if (val) {
          const parsedType = parseInputTypeValue(val);
          currentStep.inputType = parsedType.inputType;
          currentStep.pollMultiSelect =
            currentStep.pollMultiSelect || parsedType.pollMultiSelect;
          currentStep.pollArrange = currentStep.pollArrange || parsedType.pollArrange;
          currentStep.pollAdd = currentStep.pollAdd || parsedType.pollAdd;
        }
        if (
          (currentStep.inputType === 'poll' || currentStep.inputType === 'tags') &&
          currentStep.promptLines.length > 0
        ) {
          stepSubSection = 'pollOptions';
        } else {
          stepSubSection = 'postMeta';
        }
        continue;
      }

      // Poll Options / Options header: "Poll Options", "Poll Options:", "Options:"
      const pollOptionsMatch = clean.match(
        /^(?:poll|tag|tags)?\s*options?\s*(?::\s*(.*))?$/i
      );
      const pollChoicesMatch = !pollOptionsMatch
        ? clean.match(/^(?:poll\s+)?choices?\s*(?::\s*(.*))?$/i)
        : null;
      if (
        (pollOptionsMatch &&
          (/^(?:poll|tag|tags)\s*options?/i.test(clean) || clean.includes(':'))) ||
        (pollChoicesMatch &&
          (/^(?:poll)\s*choices?/i.test(clean) || clean.includes(':')))
      ) {
        const inlineOpts = (pollOptionsMatch?.[1] || pollChoicesMatch?.[1] || '').trim();
        if (currentStep.inputType === 'text') {
          currentStep.inputType = /^tags?/i.test(clean) ? 'tags' : 'poll';
        }
        stepSubSection = 'pollOptions';
        if (inlineOpts) {
          const splitOpts =
            inlineOpts.includes(',') || inlineOpts.includes('|')
              ? inlineOpts.split(/[,|]/)
              : [inlineOpts];
          splitOpts.forEach((opt) => {
            const cleanedOpt = opt.replace(/^[•●\-*□☐]\s*/, '').trim();
            if (cleanedOpt) currentStep!.pollOptions.push(cleanedOpt);
          });
        }
        continue;
      }

      // Accumulate line into current step sub-section
      if (stepSubSection === 'prompt') {
        currentStep.promptLines.push(trimmedRaw);
      } else if (stepSubSection === 'footnote') {
        currentStep.footnoteLines.push(trimmedRaw);
      } else if (stepSubSection === 'hint') {
        currentStep.hintLines.push(trimmedRaw);
      } else if (stepSubSection === 'researchPrompt') {
        currentStep.researchPromptLines.push(trimmedRaw);
      } else if (stepSubSection === 'fill') {
        currentStep.fillLines.push(trimmedRaw);
      } else if (stepSubSection === 'askAi') {
        currentStep.askAiLines.push(trimmedRaw);
      } else if (stepSubSection === 'pollOptions') {
        let optionVal = trimmedRaw.replace(/^[•●\-*□☐]\s*/, '').trim();
        if (currentMove?.usesNamedSteps) {
          optionVal = optionVal.replace(/^\d+\s*[.)]\s+/, '').trim();
        }
        if (optionVal) currentStep.pollOptions.push(optionVal);
      } else if (stepSubSection === 'postMeta') {
        // If Input Type appeared before the question text, still capture the prompt text;
        // or if this is a bulleted option under a poll/tags input type, capture it as an option.
        if (
          (currentStep.inputType === 'poll' || currentStep.inputType === 'tags') &&
          /^[•●\-*□☐]\s+/.test(trimmedRaw)
        ) {
          const optionVal = trimmedRaw.replace(/^[•●\-*□☐]\s*/, '').trim();
          if (optionVal) {
            currentStep.pollOptions.push(optionVal);
            stepSubSection = 'pollOptions';
          }
        } else if (currentStep.promptLines.length === 0) {
          currentStep.promptLines.push(trimmedRaw);
        }
      }
      continue;
    }

    // 5. Move-level body accumulation
    if (!currentMove) currentMove = ensureMove(fallbackDay);
    if (section === 'insight' || section === 'preamble') {
      currentMove.insightLines.push(trimmedRaw);
    } else if (section === 'progressNote') {
      currentMove.progressNoteLines.push(trimmedRaw);
    } else if (section === 'bridgeNote') {
      currentMove.bridgeNoteLines.push(trimmedRaw);
    } else if (section === 'completionNote') {
      currentMove.completionNoteLines.push(trimmedRaw);
    }
  }

  flushStep();

  const moves: ParsedCurriculumMove[] = Array.from(moveMap.values())
    .sort((a, b) => a.day - b.day)
    .map((m) => ({
      day: m.day,
      hasInsightSection: m.hasInsightSection || m.insightLines.some((l) => l.trim().length > 0),
      insightText: joinCleanLines(m.insightLines),
      steps: m.steps.map((s) => ({
        stepNumber: s.stepNumber,
        prompt: joinCleanLines(s.promptLines),
        footnote: s.hasFootnoteMarker ? joinCleanLines(s.footnoteLines) : null,
        hint: s.hasHintMarker ? joinCleanLines(s.hintLines) : null,
        researchPrompt: s.hasResearchPromptMarker ? joinCleanLines(s.researchPromptLines) : null,
        fill: s.hasFillMarker ? joinCleanLines(s.fillLines) : null,
        askAi: s.hasAskAiMarker ? joinCleanLines(s.askAiLines) : null,
        inputType:
          s.pollOptions.length > 0 && s.inputType === 'text' ? 'poll' : s.inputType,
        pollOptions: s.pollOptions,
        pollMultiSelect: s.pollMultiSelect,
        pollArrange: s.pollArrange,
        pollAdd: s.pollAdd,
      })),
      progressNote: joinCleanLines(m.progressNoteLines) || undefined,
      bridgeNote: joinCleanLines(m.bridgeNoteLines) || undefined,
      completionNote: joinCleanLines(m.completionNoteLines) || undefined,
    }));

  return { normalizedText, moves };
}

export function mergeParsedCurriculumIntoSprint(
  sprint: Sprint,
  parsed: ParsedCurriculumDocument,
  options?: { syncText?: boolean }
): Sprint {
  const existingList = Array.isArray(sprint.dailyContent) ? [...sprint.dailyContent] : [];
  const syncText = options?.syncText !== false;

  let maxDay = sprint.duration || 7;

  parsed.moves.forEach((m) => {
    if (m.day > maxDay) maxDay = m.day;
    const idx = existingList.findIndex((dc) => Number(dc.day) === m.day);
    const baseDay: DailyContent =
      idx >= 0
        ? { ...existingList[idx] }
        : {
            day: m.day,
            lessonText: '',
            taskPrompt: '',
            taskPrompts: ['', '', ''],
            taskHints: [],
          };

    if (m.hasInsightSection || m.insightText) {
      baseDay.lessonText = m.insightText;
    }

    if (m.steps.length > 0) {
      baseDay.taskPrompts = m.steps.map((s) => s.prompt);
      baseDay.taskPrompt = baseDay.taskPrompts[0] || '';
      baseDay.taskInputTypes = m.steps.map((s) => s.inputType);
      baseDay.taskFootnotes = m.steps.map((s) => (s.footnote !== null ? s.footnote : (null as any)));
      baseDay.taskHints = m.steps.map((s) => (s.hint !== null ? s.hint : (null as any)));
      baseDay.taskResearchPrompts = m.steps.map((s) =>
        s.researchPrompt !== null ? s.researchPrompt : (null as any)
      );
      baseDay.taskFills = m.steps.map((s) => (s.fill !== null ? s.fill : (null as any)));
      baseDay.taskAskAis = m.steps.map((s) => (s.askAi !== null ? s.askAi : (null as any)));
      baseDay.taskPollOptions = m.steps.map((s) =>
        s.inputType === 'poll' || s.inputType === 'tags' || s.pollOptions.length > 0
          ? JSON.stringify(s.pollOptions)
          : '[]'
      );
      baseDay.taskPollMultiSelect = m.steps.map((s) => s.pollMultiSelect);
      baseDay.taskPollArrange = m.steps.map((s) => s.pollArrange);
      baseDay.taskPollAdd = m.steps.map((s) => s.pollAdd);
    }

    if (m.progressNote !== undefined) baseDay.progressNote = m.progressNote;
    if (m.bridgeNote !== undefined) baseDay.bridgeNote = m.bridgeNote;
    if (m.completionNote !== undefined) baseDay.completionNote = m.completionNote;

    if (idx >= 0) {
      existingList[idx] = baseDay;
    } else {
      existingList.push(baseDay);
    }
  });

  existingList.sort((a, b) => Number(a.day) - Number(b.day));

  return {
    ...sprint,
    duration: maxDay,
    dailyContent: existingList,
    ...(syncText ? { curriculumSource: parsed.normalizedText } : {}),
  };
}
