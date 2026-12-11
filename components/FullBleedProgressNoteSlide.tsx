import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Coins, Download, FileText, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../services/firebase';
import { useAuth } from '../contexts/AuthContext';
import { userService } from '../services/userService';
import { Participant, ParticipantSprint, Sprint } from '../types';
import { triggerHaptic, hapticPatterns } from '../utils/haptics';
import { generateProgressReportDOC, generateProgressReportPDF, parseProgressNoteSections } from '../utils/pdfGenerator';
import { ClaimCoinQuickDrawer } from './ClaimCoinQuickDrawer';

const PROGRESS_REPORT_DOWNLOAD_COIN_COST = 25;

interface FullBleedProgressNoteSlideProps {
  isOpen: boolean;
  day: number;
  totalDays?: number;
  sprintId?: string;
  enrollmentId?: string;
  sprintTitle?: string;
  noteText: string;
  moveNotes?: Array<{ day: number; noteText: string }>;
  onContinue: () => void;
  isCoachPreview?: boolean;
  onExitPreview?: () => void;
  sprint?: Partial<Sprint> | null;
  enrollment?: Partial<ParticipantSprint> | null;
  selectedTier?: 'standard' | 'complete' | null;
  onDownloadUnlocked?: () => void;
}

const STEP_REPORT_HEADING_REGEX = /^(?:#{1,4}\s*)?(?:\*{1,2})?(Step\s+\d+\s*:\s*.+?)(?:\*{1,2})?\s*$/i;

const isStructuredProgressReport = (rawText: string): boolean => {
  if (!rawText) return false;
  if (/`[^`]+`/.test(rawText)) return true;
  const lines = rawText.split(/\r?\n/);
  if (lines.some((line) => STEP_REPORT_HEADING_REGEX.test(line.trim()))) return true;
  if (/^\s*#{1,4}\s+\S+/m.test(rawText)) return true;
  if (/^\s*\{(?:\s*[dDmM](?:ay|ove)?\s*\d+\s+)?\s*[sS]?tep\s*\d+[^}]*\}\s*$/im.test(rawText)) return true;
  return false;
};

const renderInlineRichSegments = (
  text: string,
  backtickBlocks: string[],
  compact: boolean = false
): React.ReactNode[] => {
  const pillClass = compact
    ? 'inline-block bg-[#F2F3F5] text-gray-900 font-mono text-[11px] font-normal px-2 py-0.5 rounded-md leading-relaxed whitespace-pre-wrap break-words max-w-full align-baseline'
    : 'inline-block bg-[#F2F3F5] text-gray-900 font-mono text-[13.5px] sm:text-[14px] font-normal px-2.5 py-1 rounded-md leading-relaxed whitespace-pre-wrap break-words max-w-full align-baseline';

  // Match __BTBLOCK_N__, inline `code`, standalone `{Step X ...}` placeholders, `**bold**`, or `*italic*`
  const tokenRegex =
    /(__BTBLOCK_\d+__|`[^`]+`|\{(?:\s*[dDmM](?:ay|ove)?\s*\d+\s+)?\s*[sS]?tep\s*\d+(?:[.:_]\d+)?(?:\s*[oO][pP]\s*\d+(?:[.:_]\d+)?)?(?:\s*(?:list|normal|hide|sentence|disconnect|main|h|s|l|n|d|m))?\}|\*\*[^*]+\*\*|\*[^*]+\*)/gi;

  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }

    const tok = match[0];
    if (tok.startsWith('__BTBLOCK_') && tok.endsWith('__')) {
      const idx = parseInt(tok.slice(10, -2), 10);
      const inner = backtickBlocks[idx] ?? '';
      nodes.push(
        <code key={`bt-${keyCounter++}`} className={pillClass}>
          {inner}
        </code>
      );
    } else if (tok.startsWith('`') && tok.endsWith('`') && tok.length >= 2) {
      nodes.push(
        <code key={`code-${keyCounter++}`} className={pillClass}>
          {tok.slice(1, -1).trim()}
        </code>
      );
    } else if (tok.startsWith('{') && tok.endsWith('}')) {
      nodes.push(
        <code key={`ph-${keyCounter++}`} className={pillClass}>
          {tok}
        </code>
      );
    } else if (tok.startsWith('**') && tok.endsWith('**')) {
      nodes.push(
        <strong key={`b-${keyCounter++}`} className="font-bold text-gray-950">
          {tok.slice(2, -2)}
        </strong>
      );
    } else if (tok.startsWith('*') && tok.endsWith('*')) {
      nodes.push(
        <em key={`i-${keyCounter++}`} className="italic text-gray-800">
          {tok.slice(1, -1)}
        </em>
      );
    } else {
      nodes.push(tok);
    }

    lastIdx = match.index + tok.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }

  return nodes;
};

const extractBacktickBlocks = (input: string): { masked: string; blocks: string[] } => {
  const blocks: string[] = [];
  const masked = input.replace(/`([^`]+)`/g, (_m, inner) => {
    const idx = blocks.length;
    blocks.push(String(inner).trim());
    return `__BTBLOCK_${idx}__`;
  });
  return { masked, blocks };
};

export const ProgressNoteRichContent: React.FC<{
  noteText: string;
  compact?: boolean;
}> = ({ noteText, compact = false }) => {
  const { masked, blocks } = useMemo(() => extractBacktickBlocks(noteText || ''), [noteText]);
  const lines = useMemo(() => masked.split(/\r?\n/), [masked]);

  const headingClass = compact
    ? 'text-xs sm:text-[13px] font-bold text-gray-950 tracking-tight leading-snug mt-3 first:mt-0 mb-1.5'
    : 'text-[16px] sm:text-[17px] font-bold text-gray-950 tracking-[-0.01em] leading-snug mt-6 first:mt-0 mb-2.5';

  const bodyClass = compact
    ? 'text-xs text-gray-800 font-normal leading-relaxed mb-1.5 last:mb-0'
    : 'text-[15px] sm:text-base text-gray-800 font-normal leading-relaxed mb-3 last:mb-0';

  const elements: React.ReactNode[] = [];

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      return;
    }

    const stepHeadingMatch = trimmed.match(STEP_REPORT_HEADING_REGEX);
    if (stepHeadingMatch) {
      elements.push(
        <h3 key={`step-h-${idx}`} className={headingClass}>
          {stepHeadingMatch[1].trim()}
        </h3>
      );
      return;
    }

    const mdHeadingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (mdHeadingMatch) {
      elements.push(
        <h3 key={`md-h-${idx}`} className={headingClass}>
          {renderInlineRichSegments(mdHeadingMatch[1].trim(), blocks, compact)}
        </h3>
      );
      return;
    }

    const standaloneBoldMatch = trimmed.match(/^\*\*([^*]+)\*\*$/);
    if (standaloneBoldMatch) {
      elements.push(
        <h3 key={`b-h-${idx}`} className={headingClass}>
          {standaloneBoldMatch[1].trim()}
        </h3>
      );
      return;
    }

    const bulletMatch = trimmed.match(/^[•\-*]\s+(.+)$/);
    if (bulletMatch) {
      elements.push(
        <div key={`bul-${idx}`} className={`flex items-start gap-2 ${bodyClass}`}>
          <span className="text-[#0E7850] font-bold select-none mt-0.5">•</span>
          <span className="flex-1 min-w-0">
            {renderInlineRichSegments(bulletMatch[1].trim(), blocks, compact)}
          </span>
        </div>
      );
      return;
    }

    // Check if the trimmed line is purely a backtick pill / placeholder chip
    if (/^__BTBLOCK_\d+__$/.test(trimmed)) {
      elements.push(
        <div key={`pill-${idx}`} className="mb-1.5 last:mb-0">
          {renderInlineRichSegments(trimmed, blocks, compact)}
        </div>
      );
      return;
    }

    elements.push(
      <p key={`p-${idx}`} className={bodyClass}>
        {renderInlineRichSegments(trimmed, blocks, compact)}
      </p>
    );
  });

  return <div className="w-full text-left">{elements}</div>;
};

export const FullBleedProgressNoteSlide: React.FC<FullBleedProgressNoteSlideProps> = ({
  isOpen,
  day,
  totalDays,
  sprintId,
  enrollmentId,
  sprintTitle,
  noteText,
  moveNotes,
  onContinue,
  isCoachPreview,
  onExitPreview,
  sprint = null,
  enrollment = null,
  selectedTier = null,
  onDownloadUnlocked,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const MAX_PAGINATION_SLOTS = 3;

  const moveEntries = useMemo(() => {
    if (Array.isArray(moveNotes) && moveNotes.length > 0) {
      return moveNotes
        .filter((m) => m && typeof m.noteText === 'string' && m.noteText.trim().length > 0)
        .sort((a, b) => a.day - b.day);
    }
    if (noteText && noteText.trim()) {
      return [{ day, noteText }];
    }
    return [];
  }, [moveNotes, noteText, day]);

  const defaultMoveDay = useMemo(() => {
    if (moveEntries.some((m) => m.day === day)) return day;
    return moveEntries.length > 0 ? moveEntries[moveEntries.length - 1].day : day;
  }, [moveEntries, day]);

  const [activeMoveDay, setActiveMoveDay] = useState<number>(defaultMoveDay);
  const [movePageOffset, setMovePageOffset] = useState<number>(0);
  const [openIndices, setOpenIndices] = useState<Set<number>>(() => new Set([0]));
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [isCoinGateModalOpen, setIsCoinGateModalOpen] = useState(false);
  const [isUnlockingDownload, setIsUnlockingDownload] = useState(false);
  const [progressDownloadUnlockedLocal, setProgressDownloadUnlockedLocal] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<'doc' | 'pdf' | null>(null);

  const activeEntry = useMemo(
    () =>
      moveEntries.find((m) => m.day === activeMoveDay) ||
      moveEntries[moveEntries.length - 1] ||
      null,
    [moveEntries, activeMoveDay]
  );

  const activeDisplayDay = activeEntry?.day || day;
  const displayedNoteText = activeEntry?.noteText || noteText || '';

  const downloadNoteText = useMemo(() => {
    if (moveEntries.length > 0) {
      return moveEntries.map((m) => m.noteText).join('\n\n');
    }
    return noteText || '';
  }, [moveEntries, noteText]);

  const parsed = useMemo(() => parseProgressNoteSections(displayedNoteText), [displayedNoteText]);
  const hasAccordion = parsed.sections.length > 0;
  const isStructured = useMemo(
    () => !hasAccordion && isStructuredProgressReport(displayedNoteText),
    [hasAccordion, displayedNoteText]
  );

  // Download starts showing on Move 3, 4, 5+ (Move 1 and Move 2 show report only without download button)
  const canShowDownloadButton = day >= 3;

  const effectiveTier = selectedTier || enrollment?.selectedTier || null;
  const isFreeSprint = sprint?.pricingType === 'free';
  const hasCompleteDownloadAccess = Boolean(
    isCoachPreview ||
    progressDownloadUnlockedLocal ||
    enrollment?.progressReportDownloadUnlocked ||
    effectiveTier === 'complete' ||
    (isFreeSprint && effectiveTier !== 'standard')
  );

  const userBalance = (user as Participant)?.walletBalance ?? 0;
  const resolvedSprintId = sprintId || sprint?.id || enrollment?.sprint_id || '';
  const resolvedEnrollmentId =
    enrollmentId ||
    enrollment?.id ||
    (user?.id && resolvedSprintId ? `enrollment_${user.id}_${resolvedSprintId}` : '');

  useEffect(() => {
    if (isOpen) {
      setActiveMoveDay(defaultMoveDay);
      const activeIdx = moveEntries.findIndex((m) => m.day === defaultMoveDay);
      const totalMoves = moveEntries.length;
      const initialOffset =
        totalMoves <= MAX_PAGINATION_SLOTS || activeIdx <= 1
          ? 0
          : activeIdx >= totalMoves - 2
            ? totalMoves - 2
            : activeIdx;
      setMovePageOffset(initialOffset);
      setOpenIndices(new Set([0]));
      setIsDownloadModalOpen(false);
      setIsCoinGateModalOpen(false);
      setIsUnlockingDownload(false);
      setDownloadingFormat(null);
    }
  }, [isOpen, defaultMoveDay, moveEntries.length]);

  if (!isOpen || !displayedNoteText.trim()) return null;

  const handleOpenDownloadAction = () => {
    triggerHaptic(hapticPatterns.light);
    if (hasCompleteDownloadAccess) {
      setIsDownloadModalOpen(true);
    } else {
      setIsCoinGateModalOpen(true);
    }
  };

  const handlePayCoinsForDownload = async () => {
    if (isUnlockingDownload) return;
    if (!user?.id) {
      toast.error('Please sign in to unlock downloads with 25 Coins.');
      return;
    }
    if (userBalance < PROGRESS_REPORT_DOWNLOAD_COIN_COST) {
      toast.error(`You need ${PROGRESS_REPORT_DOWNLOAD_COIN_COST - userBalance} more Coins to unlock download.`);
      return;
    }

    setIsUnlockingDownload(true);
    try {
      await userService.processWalletTransaction(user.id, {
        amount: -PROGRESS_REPORT_DOWNLOAD_COIN_COST,
        type: 'purchase',
        description: `Progress Report Download - ${sprintTitle || 'Sprint'}`,
        auditId: resolvedSprintId || resolvedEnrollmentId || 'progress_report_download',
      });

      if (resolvedEnrollmentId) {
        const enrollmentRef = doc(db, 'users', user.id, 'enrollments', resolvedEnrollmentId);
        await updateDoc(enrollmentRef, {
          progressReportDownloadUnlocked: true,
          last_activity_at: new Date().toISOString(),
        }).catch(() => {});
      }

      setProgressDownloadUnlockedLocal(true);
      onDownloadUnlocked?.();
      triggerHaptic(hapticPatterns.success);
      toast.success('Progress report download unlocked!');
      setIsCoinGateModalOpen(false);
      setIsDownloadModalOpen(true);
    } catch (error) {
      console.error('[FullBleedProgressNoteSlide] Failed to spend coins for download:', error);
      toast.error('Could not complete coin unlock. Please try again.');
    } finally {
      setIsUnlockingDownload(false);
    }
  };

  const handleDownloadFormat = async (format: 'doc' | 'pdf') => {
    if (downloadingFormat) return;
    triggerHaptic(hapticPatterns.light);
    setDownloadingFormat(format);
    const orderedMoveLayers = moveEntries.map((entry) => {
      const entryParsed = parseProgressNoteSections(entry.noteText);
      return {
        day: entry.day,
        noteText: entry.noteText,
        headerLines: entryParsed.headerLines,
        sections: entryParsed.sections,
      };
    });
    const payload = {
      sprintTitle: sprintTitle?.trim() || sprint?.title?.trim() || 'Sprint',
      sprintSubtitle: sprint?.subtitle?.trim() || undefined,
      day,
      totalDays,
      noteText: downloadNoteText,
      moveLayers: orderedMoveLayers,
    };
    try {
      if (format === 'pdf') {
        generateProgressReportPDF(payload);
      } else {
        await generateProgressReportDOC(payload);
      }
      setIsDownloadModalOpen(false);
    } finally {
      setDownloadingFormat(null);
    }
  };

  const toggleIndex = (idx: number) => {
    triggerHaptic(hapticPatterns.light);
    setOpenIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  };

  const content = (
    <MotionConfig reducedMotion="user">
    <div className="fixed inset-0 z-[120] min-h-[100dvh] w-screen bg-[#FDFDFD] flex flex-col justify-between p-6 md:p-12 overflow-y-auto overflow-x-hidden">
      {/* Background Ambience matching Bridge Card */}
      <div className="fixed top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
        <div className="absolute -top-[20%] -left-[10%] w-[60%] h-[50%] bg-[#0E7850]/5 rounded-full blur-[120px]" />
        <div className="absolute -bottom-[10%] -right-[10%] w-[50%] h-[50%] bg-[#0E7850]/5 rounded-full blur-[120px]" />
      </div>

      {/* Top Header Bar */}
      <div className="relative z-10 w-full max-w-md mx-auto flex justify-between items-center gap-2 pt-2 pb-2">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#0E7850]/10 border border-[#0E7850]/20 rounded-full text-[#0E7850] shrink-0">
          <Sparkles className="w-3.5 h-3.5 text-[#0E7850] animate-pulse" />
          <span className="text-xs font-black uppercase tracking-wider">
            Move {activeDisplayDay} Progress
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {moveEntries.length > 1 && (() => {
            const totalMoves = moveEntries.length;
            const needsPagination = totalMoves > MAX_PAGINATION_SLOTS;
            const maxOffset = needsPagination ? totalMoves - 2 : 0;
            const safeOffset = needsPagination ? Math.max(0, Math.min(movePageOffset, maxOffset)) : 0;
            const canGoLeft = needsPagination && safeOffset > 0;
            const canGoRight = needsPagination && safeOffset < maxOffset;
            const visibleCount = needsPagination
              ? MAX_PAGINATION_SLOTS - (canGoLeft ? 1 : 0) - (canGoRight ? 1 : 0)
              : totalMoves;
            const visibleEntries = moveEntries.slice(safeOffset, safeOffset + visibleCount);

            return (
              <div
                className="flex items-center gap-1 bg-white border border-gray-200/80 rounded-xl p-1 shadow-2xs"
                role="navigation"
                aria-label="Switch Move progress card"
              >
                {canGoLeft && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(hapticPatterns.light);
                      setMovePageOffset(safeOffset === 2 ? 0 : Math.max(0, safeOffset - 1));
                    }}
                    className="w-6 h-6 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center transition-all cursor-pointer select-none active:scale-95"
                    title="Previous Moves"
                    aria-label="Previous Moves"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" strokeWidth={2.5} />
                  </button>
                )}

                {visibleEntries.map((entry) => {
                  const isCurrentSelected = entry.day === activeDisplayDay;
                  return (
                    <button
                      key={entry.day}
                      type="button"
                      onClick={() => {
                        triggerHaptic(hapticPatterns.light);
                        setActiveMoveDay(entry.day);
                        setOpenIndices(new Set([0]));
                      }}
                      className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-black transition-all cursor-pointer select-none active:scale-95 ${
                        isCurrentSelected
                          ? 'bg-[#0E7850] text-white shadow-xs scale-105'
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                      title={`Move ${entry.day} Progress`}
                      aria-label={`Move ${entry.day} Progress`}
                      aria-pressed={isCurrentSelected}
                    >
                      {entry.day}
                    </button>
                  );
                })}

                {canGoRight && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(hapticPatterns.light);
                      setMovePageOffset(safeOffset === 0 ? Math.min(maxOffset, 2) : Math.min(maxOffset, safeOffset + 1));
                    }}
                    className="w-6 h-6 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center transition-all cursor-pointer select-none active:scale-95"
                    title="Later Moves"
                    aria-label="Later Moves"
                  >
                    <ChevronRight className="w-3.5 h-3.5" strokeWidth={2.5} />
                  </button>
                )}
              </div>
            );
          })()}

          {isCoachPreview && onExitPreview && (
            <button
              type="button"
              onClick={onExitPreview}
              className="w-9 h-9 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-full transition-all cursor-pointer flex items-center justify-center shadow-xs active:scale-95 shrink-0"
              title="Exit Preview"
              aria-label="Exit Preview"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Progress Note Content */}
      <main className={`relative z-10 max-w-md w-full mx-auto flex-1 flex flex-col ${isStructured ? 'justify-start pt-4 pb-8' : 'justify-center py-6'} items-start`}>
        <motion.div
          key={activeDisplayDay}
          initial={{ y: 16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.06, duration: 0.32 }}
          className={`w-full text-left ${isStructured ? 'py-2' : 'my-auto py-4'}`}
        >
          {hasAccordion ? (
            <div className="w-full space-y-5">
              {parsed.headerLines.length > 0 && (
                <h2 className="text-lg sm:text-xl font-black text-gray-900 tracking-tight leading-snug whitespace-pre-line">
                  {parsed.headerLines.join('\n')}
                </h2>
              )}

              <div className="w-full bg-white rounded-2xl border border-gray-200/80 divide-y divide-gray-100 overflow-hidden shadow-xs">
                {parsed.sections.map((section, idx) => {
                  const isExpanded = openIndices.has(idx);
                  return (
                    <div key={`${section.number}-${idx}`} className="w-full">
                      <button
                        type="button"
                        onClick={() => toggleIndex(idx)}
                        aria-expanded={isExpanded}
                        className="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-gray-50/70 transition-colors cursor-pointer"
                      >
                        <div className="flex items-baseline gap-2.5 min-w-0">
                          <span className="text-xs font-bold text-[#0E7850] tabular-nums shrink-0">
                            {section.number}.
                          </span>
                          <span className="text-sm sm:text-base font-bold text-gray-900 leading-snug">
                            {section.title}
                          </span>
                        </div>
                        <motion.span
                          animate={{ rotate: isExpanded ? 180 : 0 }}
                          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                          className="shrink-0 flex items-center justify-center"
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-colors duration-200 ${
                              isExpanded ? 'text-[#0E7850]' : 'text-gray-400'
                            }`}
                          />
                        </motion.span>
                      </button>

                      <AnimatePresence initial={false}>
                        {isExpanded && (
                          <motion.div
                            key={`accordion-panel-${section.number}-${idx}`}
                            initial={{ height: 0, opacity: 0 }}
                            animate={{
                              height: 'auto',
                              opacity: 1,
                              transition: {
                                height: { duration: 0.28, ease: [0.16, 1, 0.3, 1] },
                                opacity: { duration: 0.22, ease: 'easeOut', delay: 0.04 },
                              },
                            }}
                            exit={{
                              height: 0,
                              opacity: 0,
                              transition: {
                                height: { duration: 0.24, ease: [0.16, 1, 0.3, 1] },
                                opacity: { duration: 0.14, ease: 'easeIn' },
                              },
                            }}
                            className="overflow-hidden"
                          >
                            <motion.div
                              initial={{ y: -6 }}
                              animate={{ y: 0 }}
                              exit={{ y: -6 }}
                              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                              className="px-4 sm:px-5 pb-4 pt-0.5 pl-10 sm:pl-11"
                            >
                              {section.bodyLines.length > 0 ? (
                                <ProgressNoteRichContent
                                  noteText={section.bodyLines.join('\n')}
                                />
                              ) : (
                                <p className="text-xs text-gray-400 italic">No items recorded</p>
                              )}
                            </motion.div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : isStructured ? (
            <ProgressNoteRichContent noteText={displayedNoteText} />
          ) : (
            <p className="text-2xl sm:text-3xl md:text-4xl font-black text-gray-900 tracking-tight leading-tight whitespace-pre-line">
              {displayedNoteText}
            </p>
          )}
        </motion.div>
      </main>

      {/* Continue CTA Footer */}
      <footer className="relative z-10 w-full max-w-md mx-auto py-2">
        {canShowDownloadButton && (
          <motion.div
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.2, duration: 0.4 }}
            className="flex justify-end mb-2.5"
          >
            <button
              type="button"
              onClick={handleOpenDownloadAction}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white hover:bg-gray-50 border border-gray-200/90 shadow-2xs transition-all active:scale-95 cursor-pointer max-w-[230px]"
              aria-label={`Download ${sprintTitle || 'Sprint'} Progress report`}
            >
              <Download className="w-3.5 h-3.5 text-[#0E7850] shrink-0" />
              <div className="flex flex-col text-left min-w-0 leading-tight">
                <span className="text-[11px] font-bold text-gray-900 truncate">
                  {sprintTitle || 'Sprint'}
                </span>
                <span className="text-[10px] font-light text-gray-500">
                  Progress report
                </span>
              </div>
            </button>
          </motion.div>
        )}

        <motion.button
          type="button"
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.25, duration: 0.45 }}
          onClick={() => {
            triggerHaptic(hapticPatterns.light);
            onContinue();
          }}
          className="w-full py-4 bg-gray-900 hover:bg-gray-800 text-white rounded-3xl font-black uppercase tracking-[0.15em] text-xs transition-all shadow-lg active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>Continue</span>
          <ArrowRight className="w-4 h-4 text-white" />
        </motion.button>
      </footer>

      {/* 25-Coin Download Prompt Modal for Standard Access */}
      <AnimatePresence>
        {isCoinGateModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[140] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-5"
            onClick={() => !isUnlockingDownload && setIsCoinGateModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 8 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs bg-white rounded-3xl border border-gray-100 shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-600 flex items-center justify-center shrink-0">
                    <Coins className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-gray-900 truncate">
                      Unlock Report Download
                    </h3>
                    <p className="text-[11px] font-light text-gray-500 truncate">
                      {sprintTitle || 'Sprint'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isUnlockingDownload}
                  onClick={() => setIsCoinGateModalOpen(false)}
                  className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                  aria-label="Close download unlock modal"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="text-xs text-gray-600 leading-relaxed">
                Free progress report downloads are included with <span className="font-bold text-gray-900">Complete Access</span>. Unlock PDF &amp; Word download on Standard Access for <span className="font-bold text-[#0E7850]">{PROGRESS_REPORT_DOWNLOAD_COIN_COST} Coins</span>.
              </p>

              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-gray-50 border border-gray-100 text-xs">
                <span className="text-gray-500 font-medium">Download Unlock</span>
                <span className="font-black text-gray-900 flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5 text-amber-500" />
                  {PROGRESS_REPORT_DOWNLOAD_COIN_COST} Coins
                </span>
              </div>

              <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-emerald-50/50 border border-emerald-100 text-[11px]">
                <span className="text-gray-600 font-medium">Your Balance</span>
                <span className={`font-black tabular-nums ${userBalance >= PROGRESS_REPORT_DOWNLOAD_COIN_COST ? 'text-[#0E7850]' : 'text-amber-700'}`}>
                  {userBalance} Coins
                </span>
              </div>

              {userBalance >= PROGRESS_REPORT_DOWNLOAD_COIN_COST ? (
                <button
                  type="button"
                  disabled={isUnlockingDownload}
                  onClick={handlePayCoinsForDownload}
                  className="w-full py-3.5 bg-[#0E7850] hover:bg-[#0b6140] text-white rounded-2xl font-black uppercase tracking-[0.12em] text-[11px] transition-all shadow-md active:scale-95 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>{isUnlockingDownload ? 'Unlocking...' : `Pay ${PROGRESS_REPORT_DOWNLOAD_COIN_COST} Coins to Download`}</span>
                </button>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-[11px] text-amber-700 font-semibold text-center">
                    You need {PROGRESS_REPORT_DOWNLOAD_COIN_COST - userBalance} more Coins to download.
                  </p>
                  <ClaimCoinQuickDrawer isCoinSprint={true} />
                  <button
                    type="button"
                    onClick={() => {
                      setIsCoinGateModalOpen(false);
                      navigate('/buy-coins');
                    }}
                    className="w-full py-3 bg-gray-900 hover:bg-gray-800 text-white rounded-2xl font-black uppercase tracking-[0.12em] text-[11px] transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Coins className="w-3.5 h-3.5 text-amber-400" />
                    <span>Get Coins</span>
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* File Format Selection Modal */}
      <AnimatePresence>
        {isDownloadModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[140] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-5"
            onClick={() => setIsDownloadModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 8 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs bg-white rounded-3xl border border-gray-100 shadow-2xl p-5"
            >
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-gray-900 truncate">
                    {sprintTitle || 'Sprint'}
                  </h3>
                  <p className="text-xs font-light text-gray-500 mt-0.5">
                    Select file format to download progress report
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDownloadModalOpen(false)}
                  className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                  aria-label="Close download modal"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={downloadingFormat !== null}
                  onClick={() => handleDownloadFormat('doc')}
                  className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-3 rounded-2xl border border-gray-200 hover:border-[#0E7850]/50 hover:bg-[#0E7850]/5 transition-all active:scale-95 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                >
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                    <FileText className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold text-gray-900 uppercase tracking-wide">
                    {downloadingFormat === 'doc' ? 'Saving...' : 'DOC'}
                  </span>
                  <span className="text-[10px] font-light text-gray-500">
                    Word (.docx)
                  </span>
                </button>

                <button
                  type="button"
                  disabled={downloadingFormat !== null}
                  onClick={() => handleDownloadFormat('pdf')}
                  className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-3 rounded-2xl border border-gray-200 hover:border-[#0E7850]/50 hover:bg-[#0E7850]/5 transition-all active:scale-95 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#0E7850]/10 text-[#0E7850] flex items-center justify-center">
                    <FileText className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold text-gray-900 uppercase tracking-wide">
                    {downloadingFormat === 'pdf' ? 'Saving...' : 'PDF'}
                  </span>
                  <span className="text-[10px] font-light text-gray-500">
                    Document (.pdf)
                  </span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );

  if (typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }

  return content;
};

export default FullBleedProgressNoteSlide;
