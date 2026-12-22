import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import FormattedText from './FormattedText';

export interface SplitPromptResult {
  mainPrompt: string;
  exploreQuestions: string[];
  trailingPrompt: string;
}

interface QuestionSpan {
  start: number;
  end: number;
  lineIndex: number;
  rawText: string;
}

const LINE_PREFIX_REGEX = /^(\s*(?:(?:[↠•→\-\*\+]|->|=>|\d+[\.\)]|>+)\s+|#{1,6}\s+))/;
const SENTENCE_REGEX =
  /(?:[^.!?\n]|[.!?](?!["'”’\)\]\*_~]*(?:\s|$)))+[.!?]*["'”’\)\]\*_~]*|[.!?]+["'”’\)\]\*_~]*/g;

const stripPlainMarkdown = (text: string): string => {
  return text
    .replace(LINE_PREFIX_REGEX, '')
    .replace(/\*\*([\s\S]*?)\*\*/g, '$1')
    .replace(/__([\s\S]*?)__/g, '$1')
    .replace(/(^|\s)\*([^\s*](?:[\s\S]*?[^\s*])?)\*(?=\s|[.,!?;:\)\]]|$)/g, '$1$2')
    .replace(/(^|\s)_([^\s_](?:[\s\S]*?[^\s_])?)_(?=\s|[.,!?;:\)\]]|$)/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^\s*(?:[↠•→\-\*\+]|->|=>|\d+[\.\)])\s+/, '')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
};

const isQuestionChunk = (chunk: string): boolean => {
  const core = chunk.trim();
  if (!core) return false;
  const strippedTrailing = core.replace(/["'”’\)\]\*_~]+$/g, '');
  if (!/\?[!]*$/.test(strippedTrailing)) return false;
  // Require at least one alphanumeric character before the '?'
  const beforeQ = strippedTrailing.replace(/\?[!]*$/g, '');
  return /[A-Za-z0-9]/.test(beforeQ);
};

/**
 * Splits an action step prompt into:
 * - mainPrompt: everything up through the first question (plus any clarifying non-question text before question 2)
 * - exploreQuestions: question 2..N as clean ordinary plain text
 * - trailingPrompt: optional separate paragraph after the last question containing no questions
 *
 * Returns empty exploreQuestions if the prompt has 0 or 1 questions.
 * Run this on the raw template text BEFORE interpolating user answers so '?'
 * inside a participant's previous answer cannot falsely trigger Explore Further.
 */
export const splitPromptIntoMainAndExploreFurther = (rawText: string): SplitPromptResult => {
  if (!rawText || typeof rawText !== 'string' || !rawText.includes('?')) {
    return { mainPrompt: rawText || '', exploreQuestions: [], trailingPrompt: '' };
  }

  // Protect URLs, inline code, markdown links, and template placeholders from splitting on '?'
  const placeholders: string[] = [];
  const protectedText = rawText.replace(
    /(`[^`]*`|\[[^\]]*\]\([^)]*\)|https?:\/\/[^\s)]+|\{\{[\s\S]*?\}\})/g,
    (match) => {
      const token = `\u0000EXPF${placeholders.length}\u0000`;
      placeholders.push(match);
      return token;
    }
  );

  if (!protectedText.includes('?')) {
    return { mainPrompt: rawText, exploreQuestions: [], trailingPrompt: '' };
  }

  const restore = (segment: string): string =>
    segment.replace(/\u0000EXPF(\d+)\u0000/g, (_, idx) => placeholders[Number(idx)] ?? '');

  // Walk line by line so we keep exact offsets and recognize line prefixes cleanly
  const spans: QuestionSpan[] = [];
  const lines = protectedText.split('\n');
  let offset = 0;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const lineStart = offset;
    offset += line.length + 1; // +1 for '\n'

    if (!line.trim() || !line.includes('?')) continue;

    const prefixMatch = line.match(LINE_PREFIX_REGEX);
    const prefixLen = prefixMatch ? prefixMatch[1].length : 0;
    const body = line.slice(prefixLen);

    SENTENCE_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = SENTENCE_REGEX.exec(body)) !== null) {
      const chunk = match[0];
      if (!isQuestionChunk(chunk)) continue;

      const leadingWs = chunk.length - chunk.trimStart().length;
      const trailingWs = chunk.length - chunk.trimEnd().length;
      const absStart = lineStart + prefixLen + match.index + leadingWs;
      const absEnd = lineStart + prefixLen + match.index + chunk.length - trailingWs;

      spans.push({
        start: absStart,
        end: absEnd,
        lineIndex: lineIdx,
        rawText: protectedText.slice(absStart, absEnd),
      });
    }
  }

  if (spans.length <= 1) {
    return { mainPrompt: rawText, exploreQuestions: [], trailingPrompt: '' };
  }

  const firstQ = spans[0];
  const secondQ = spans[1];

  // Keep any non-question clarifying text between Q1 and Q2 inside mainPrompt,
  // but avoid dragging Q2's bullet/number marker into mainPrompt.
  let mainEnd = firstQ.end;
  const betweenFirstAndSecond = protectedText.slice(firstQ.end, secondQ.start);
  if (secondQ.lineIndex > firstQ.lineIndex) {
    // Include everything up to the start of secondQ's line (trimmed of trailing blank lines)
    const linesBetween = protectedText.slice(firstQ.end, secondQ.start);
    const lastNewline = linesBetween.lastIndexOf('\n');
    if (lastNewline !== -1) {
      const beforeSecondLine = protectedText.slice(firstQ.end, firstQ.end + lastNewline);
      if (beforeSecondLine.trim().length > 0) {
        mainEnd = firstQ.end + lastNewline;
      }
    }
  } else if (betweenFirstAndSecond.trim().length > 0) {
    // Same line: keep non-question note right after Q1, unless it's just a separator/bullet
    const trimmedBetween = betweenFirstAndSecond.trim();
    if (!/^[\-\*\+•→↠]+$/.test(trimmedBetween)) {
      mainEnd = secondQ.start;
    }
  }

  const mainPrompt = restore(protectedText.slice(0, mainEnd)).trimEnd();

  // Extract trailing separate paragraph after the last question if present
  const lastQ = spans[spans.length - 1];
  const afterLast = protectedText.slice(lastQ.end);
  let trailingPrompt = '';
  let lastExploreLimit = protectedText.length;

  const blankLineBreakMatch = afterLast.match(/\n\s*\n([\s\S]+)$/);
  if (blankLineBreakMatch && blankLineBreakMatch.index !== undefined) {
    const candidate = blankLineBreakMatch[1].trim();
    if (candidate.length > 0) {
      trailingPrompt = restore(candidate);
      lastExploreLimit = lastQ.end + blankLineBreakMatch.index;
    }
  }

  // Build Explore Further questions (starting from Q2), attaching any short same-paragraph clarifier
  const exploreQuestions: string[] = [];
  for (let i = 1; i < spans.length; i++) {
    const current = spans[i];
    const next = spans[i + 1];
    let sliceEnd = current.end;

    if (next) {
      if (next.lineIndex > current.lineIndex) {
        const segmentAfter = protectedText.slice(current.end, next.start);
        const lastNewline = segmentAfter.lastIndexOf('\n');
        if (lastNewline !== -1) {
          const betweenContent = segmentAfter.slice(0, lastNewline);
          if (betweenContent.trim().length > 0) {
            sliceEnd = current.end + lastNewline;
          }
        }
      } else {
        const segmentAfter = protectedText.slice(current.end, next.start);
        if (segmentAfter.trim().length > 0 && !/^[\-\*\+•→↠]+$/.test(segmentAfter.trim())) {
          sliceEnd = next.start;
        }
      }
    } else if (lastExploreLimit > current.end) {
      const remainder = protectedText.slice(current.end, lastExploreLimit);
      if (remainder.trim().length > 0) {
        sliceEnd = lastExploreLimit;
      }
    }

    const cleaned = stripPlainMarkdown(restore(protectedText.slice(current.start, sliceEnd)));
    if (cleaned) {
      exploreQuestions.push(cleaned);
    }
  }

  if (exploreQuestions.length === 0) {
    return { mainPrompt: rawText, exploreQuestions: [], trailingPrompt: '' };
  }

  return {
    mainPrompt,
    exploreQuestions,
    trailingPrompt,
  };
};

interface ExploreFurtherPromptProps {
  rawPrompt: string;
  formatText?: (segment: string) => string;
  boldQuestions?: boolean;
  className?: string;
  wrapperClassName?: string;
  isFullBleed?: boolean;
  resetKey?: string | number;
}

const slideVariants = {
  enter: (direction: number) => ({
    x: direction >= 0 ? 48 : -48,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction >= 0 ? -48 : 48,
    opacity: 0,
  }),
};

const ExploreFurtherPrompt: React.FC<ExploreFurtherPromptProps> = ({
  rawPrompt,
  formatText,
  boldQuestions = false,
  className = '',
  wrapperClassName = '',
  isFullBleed = false,
  resetKey,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState(1);

  const parsed = useMemo(() => splitPromptIntoMainAndExploreFurther(rawPrompt), [rawPrompt]);

  const formattedMain = useMemo(
    () => (formatText ? formatText(parsed.mainPrompt) : parsed.mainPrompt),
    [parsed.mainPrompt, formatText]
  );

  const formattedTrailing = useMemo(
    () => (parsed.trailingPrompt ? (formatText ? formatText(parsed.trailingPrompt) : parsed.trailingPrompt) : ''),
    [parsed.trailingPrompt, formatText]
  );

  const formattedExploreQuestions = useMemo(
    () => parsed.exploreQuestions.map((q) => (formatText ? formatText(q) : q)),
    [parsed.exploreQuestions, formatText]
  );

  useEffect(() => {
    setIsOpen(false);
    setActiveIndex(0);
    setDirection(1);
  }, [resetKey]);

  const total = formattedExploreQuestions.length;
  const safeIndex = total > 0 ? Math.min(activeIndex, total - 1) : 0;

  const goToIndex = (nextIdx: number) => {
    if (total <= 1) return;
    const bounded = Math.max(0, Math.min(total - 1, nextIdx));
    if (bounded === safeIndex) return;
    setDirection(bounded > safeIndex ? 1 : -1);
    setActiveIndex(bounded);
  };

  const handleDragEnd = (_event: any, info: { offset: { x: number }; velocity: { x: number } }) => {
    if (total <= 1) return;
    const swipeThreshold = 36;
    const velocityThreshold = 280;
    if (info.offset.x < -swipeThreshold || info.velocity.x < -velocityThreshold) {
      if (safeIndex < total - 1) {
        setDirection(1);
        setActiveIndex(safeIndex + 1);
      }
    } else if (info.offset.x > swipeThreshold || info.velocity.x > velocityThreshold) {
      if (safeIndex > 0) {
        setDirection(-1);
        setActiveIndex(safeIndex - 1);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (total <= 1) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goToIndex(safeIndex + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goToIndex(safeIndex - 1);
    }
  };

  if (total === 0) {
    return (
      <div className={wrapperClassName}>
        <FormattedText
          boldQuestions={boldQuestions}
          className={className}
          text={formattedMain}
        />
      </div>
    );
  }

  return (
    <div className={wrapperClassName}>
      <FormattedText
        boldQuestions={boldQuestions}
        className={className}
        text={formattedMain}
      />

      {/* Explore Further trigger inscribed right after the first question */}
      <div className="mt-3 flex flex-col items-start w-full">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          className={`inline-flex items-center gap-1.5 ${
            isFullBleed
              ? 'px-2.5 py-1 rounded-lg text-[11px] font-extrabold'
              : 'px-2 py-1 rounded-md text-[10px] font-extrabold'
          } uppercase tracking-widest transition-all cursor-pointer select-none ${
            isOpen
              ? 'bg-gray-200/80 dark:bg-zinc-700/80 text-gray-700 dark:text-zinc-200'
              : 'bg-gray-100 dark:bg-zinc-800/80 text-gray-400 dark:text-zinc-400 hover:text-primary hover:bg-primary/5'
          }`}
        >
          <span>Explore Further</span>
          <ChevronDown
            className={`${isFullBleed ? 'w-3.5 h-3.5' : 'w-3 h-3'} transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        <AnimatePresence initial={false}>
          {isOpen && (
            <motion.div
              key="explore-further-card"
              initial={{ opacity: 0, height: 0, y: -4 }}
              animate={{ opacity: 1, height: 'auto', y: 0 }}
              exit={{ opacity: 0, height: 0, y: -4 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-[60ch] overflow-hidden"
            >
              <div
                tabIndex={total > 1 ? 0 : undefined}
                onKeyDown={handleKeyDown}
                className={`mt-2.5 ${
                  isFullBleed ? 'px-4 py-3.5 rounded-xl' : 'px-3 py-2.5 rounded-lg'
                } bg-gray-50/90 dark:bg-zinc-800/50 border border-gray-200/70 dark:border-zinc-700/60 focus:outline-none focus:ring-1 focus:ring-gray-300 dark:focus:ring-zinc-600`}
              >
                <div className={`relative overflow-hidden ${total > 1 ? 'touch-pan-y cursor-grab active:cursor-grabbing' : ''}`}>
                  <AnimatePresence mode="wait" initial={false} custom={direction}>
                    <motion.div
                      key={safeIndex}
                      custom={direction}
                      variants={slideVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      drag={total > 1 ? 'x' : false}
                      dragConstraints={{ left: 0, right: 0 }}
                      dragElastic={0.22}
                      dragMomentum={false}
                      onDragEnd={handleDragEnd}
                      className="text-xs sm:text-sm font-normal text-gray-700 dark:text-zinc-200 leading-relaxed whitespace-pre-line select-none sm:select-text"
                    >
                      {formattedExploreQuestions[safeIndex]}
                    </motion.div>
                  </AnimatePresence>
                </div>

                {total > 1 && (
                  <div className="mt-2.5 pt-2 border-t border-gray-200/60 dark:border-zinc-700/50 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-medium text-gray-400 dark:text-zinc-500 tabular-nums">
                      {safeIndex + 1} / {total}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {formattedExploreQuestions.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => goToIndex(idx)}
                          aria-label={`Question ${idx + 1} of ${total}`}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            idx === safeIndex
                              ? 'w-4 bg-gray-500 dark:bg-zinc-300'
                              : 'w-1.5 bg-gray-300 dark:bg-zinc-600 hover:bg-gray-400 dark:hover:bg-zinc-500'
                          }`}
                        />
                      ))}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => goToIndex(safeIndex - 1)}
                        disabled={safeIndex === 0}
                        aria-label="Previous question"
                        className="p-1 rounded-md text-gray-400 dark:text-zinc-500 hover:text-gray-700 dark:hover:text-zinc-200 hover:bg-gray-200/60 dark:hover:bg-zinc-700/60 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => goToIndex(safeIndex + 1)}
                        disabled={safeIndex === total - 1}
                        aria-label="Next question"
                        className="p-1 rounded-md text-gray-400 dark:text-zinc-500 hover:text-gray-700 dark:hover:text-zinc-200 hover:bg-gray-200/60 dark:hover:bg-zinc-700/60 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {formattedTrailing && (
        <div className="mt-4">
          <FormattedText
            boldQuestions={boldQuestions}
            className={className}
            text={formattedTrailing}
          />
        </div>
      )}
    </div>
  );
};

export default ExploreFurtherPrompt;
