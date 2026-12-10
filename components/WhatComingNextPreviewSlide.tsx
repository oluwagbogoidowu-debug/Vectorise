import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, Lock, Sparkles, X } from 'lucide-react';
import { ActionPreviewCardConfig, DailyContent, ParticipantSprint, Sprint, User } from '../types';
import FormattedText from './FormattedText';
import { PollStepInput } from '../src/components/PollStepInput';
import {
  formatInterpolatedText,
  getAllStepPollOptions,
  getStepInputType,
  getStepMultiTextLabels,
  getStepPollLabelOptions,
  getStepPollOptions,
  getStepVersionValue,
  resolveStepVersionIndex,
} from '../src/utils/stepPlaceholderUtils';
import { triggerHaptic, hapticPatterns } from '../utils/haptics';

interface WhatComingNextPreviewSlideProps {
  isOpen: boolean;
  sprint: Sprint | null;
  cards: ActionPreviewCardConfig[];
  enrollment?: ParticipantSprint | null;
  user?: User | null;
  onContinue: () => void;
  onClose?: () => void;
}

interface ResolvedPreviewCard {
  day: number;
  stepIndex: number;
  dayContent: DailyContent;
  prompt: string;
  footnote: string;
  inputType: string;
  pollOptions: string[];
  labelOptions: string[];
  isMultiSelect: boolean;
  isArrange: boolean;
  isEditable: boolean;
  isLabelEnabled: boolean;
  multiTextLabels: string[];
}

export const getMoveActionSteps = (dc?: DailyContent | null): Array<{ stepIndex: number; prompt: string; inputType: string }> => {
  if (!dc) return [];
  const prompts =
    Array.isArray(dc.taskPrompts) && dc.taskPrompts.length > 0
      ? dc.taskPrompts
      : dc.taskPrompt
        ? [dc.taskPrompt]
        : [];
  return prompts.map((raw, idx) => ({
    stepIndex: idx,
    prompt: getStepVersionValue(raw, 0, raw || ''),
    inputType: dc.taskInputTypes?.[idx] || 'text',
  }));
};

export const resolveValidPreviewCards = (
  sprint: Sprint | null | undefined,
  cards: ActionPreviewCardConfig[] | undefined | null
): ActionPreviewCardConfig[] => {
  if (!sprint || !Array.isArray(cards) || cards.length === 0) return [];
  const dailyList = Array.isArray(sprint.dailyContent) ? sprint.dailyContent : [];
  return cards
    .filter((c) => c && typeof c.day === 'number' && typeof c.stepIndex === 'number' && c.stepIndex >= 0)
    .slice(0, 3)
    .filter((c) => {
      const dc = dailyList.find((d) => Number(d.day) === Number(c.day));
      if (!dc) return false;
      const steps = getMoveActionSteps(dc);
      return Boolean(steps[c.stepIndex]);
    });
};

export const WhatComingNextPreviewSlide: React.FC<WhatComingNextPreviewSlideProps> = ({
  isOpen,
  sprint,
  cards,
  enrollment = null,
  user = null,
  onContinue,
  onClose,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(0);
    }
  }, [isOpen]);

  const resolvedCards = useMemo<ResolvedPreviewCard[]>(() => {
    if (!sprint || !Array.isArray(sprint.dailyContent)) return [];
    const validConfigs = resolveValidPreviewCards(sprint, cards);
    return validConfigs
      .map((cfg): ResolvedPreviewCard | null => {
        const dc = sprint.dailyContent.find((d) => Number(d.day) === Number(cfg.day));
        if (!dc) return null;
        const idx = cfg.stepIndex;
        const steps = getMoveActionSteps(dc);
        const rawPrompt = dc.taskPrompts?.[idx] ?? (idx === 0 ? dc.taskPrompt : '') ?? '';
        if (!steps[idx] && !rawPrompt) return null;

        const verIdx = resolveStepVersionIndex(idx, dc, [], sprint.dailyContent, enrollment?.progress);
        const versionedPrompt = getStepVersionValue(rawPrompt, verIdx, rawPrompt);
        const prompt = formatInterpolatedText(
          versionedPrompt,
          dc,
          [],
          sprint.dailyContent,
          enrollment?.progress,
          user
        );

        const rawFootnote = dc.taskFootnotes?.[idx];
        const versionedFootnote = rawFootnote ? getStepVersionValue(rawFootnote, verIdx, '') : '';
        const footnote = versionedFootnote
          ? formatInterpolatedText(
              versionedFootnote,
              dc,
              [],
              sprint.dailyContent,
              enrollment?.progress,
              user
            )
          : '';

        const inputType = getStepInputType(dc, idx, [], sprint.dailyContent, enrollment?.progress);

        let pollOptions: string[] = [];
        const versionedPollStr = getStepPollOptions(dc, idx, [], sprint.dailyContent, enrollment?.progress);
        try {
          const parsed = JSON.parse(versionedPollStr || dc.taskPollOptions?.[idx] || '[]');
          if (Array.isArray(parsed)) {
            pollOptions = parsed.map((o) => String(o || '').trim()).filter(Boolean);
          }
        } catch {
          pollOptions = [];
        }
        if (pollOptions.length === 0) {
          pollOptions = getAllStepPollOptions(dc, idx, [], sprint.dailyContent, enrollment?.progress);
        }

        const multiTextLabels = getStepMultiTextLabels(dc, idx, [], sprint.dailyContent, enrollment?.progress);

        return {
          day: Number(cfg.day),
          stepIndex: idx,
          dayContent: dc,
          prompt,
          footnote,
          inputType,
          pollOptions,
          labelOptions: getStepPollLabelOptions(dc, idx, true),
          isMultiSelect: Boolean(dc.taskPollMultiSelect?.[idx]),
          isArrange: Boolean(dc.taskPollArrange?.[idx]),
          isEditable: Boolean(dc.taskPollEditable?.[idx]),
          isLabelEnabled: Boolean(dc.taskPollLabelEnabled?.[idx]),
          multiTextLabels,
        };
      })
      .filter((item): item is ResolvedPreviewCard => item !== null);
  }, [sprint, cards, enrollment?.progress, user]);

  if (!isOpen || resolvedCards.length === 0) return null;

  const safeIdx = Math.min(currentIndex, resolvedCards.length - 1);
  const activeCard = resolvedCards[safeIdx];
  const isLastScreen = safeIdx >= resolvedCards.length - 1;

  const handlePrimaryClick = () => {
    triggerHaptic(hapticPatterns.light);
    if (!isLastScreen) {
      setCurrentIndex((prev) => Math.min(prev + 1, resolvedCards.length - 1));
    } else {
      onContinue();
    }
  };

  const renderLockedInput = (card: ResolvedPreviewCard) => {
    if (card.inputType === 'none') {
      return null;
    }

    if (card.inputType === 'mark') {
      return (
        <div className="relative pointer-events-none select-none opacity-85">
          <div className="w-full p-5 sm:p-6 rounded-2xl border-2 border-primary/15 bg-white flex items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-3.5">
              <div className="w-7 h-7 rounded-xl border-2 border-gray-300 bg-gray-50 shrink-0" />
              <span className="text-base sm:text-lg md:text-xl font-extrabold text-gray-500 tracking-wide">
                Mark as Completed
              </span>
            </div>
            <div className="w-8 h-8 rounded-xl bg-gray-100 text-gray-500 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
          </div>
        </div>
      );
    }

    if (card.inputType === 'tags') {
      return (
        <div className="relative pointer-events-none select-none opacity-90">
          <div className="w-full px-5 sm:px-6 py-4 sm:py-5 rounded-2xl border-2 border-primary/15 bg-white flex items-center justify-between gap-3 shadow-sm">
            <span className="text-base sm:text-lg font-bold text-gray-400">
              Type one answer at a time and press Enter to add more...
            </span>
            <div className="w-8 h-8 rounded-xl bg-gray-100 text-gray-500 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
          </div>
        </div>
      );
    }

    if (card.inputType === 'poll' || card.inputType === 'dual') {
      const displayOpts =
        card.pollOptions.length > 0
          ? card.pollOptions
          : ['Linked choices from earlier moves appear here'];
      return (
        <div className="space-y-3 relative pointer-events-none select-none opacity-90">
          <PollStepInput
            pollOptions={displayOpts}
            value=""
            onChange={() => {}}
            isMultiSelect={card.isMultiSelect}
            isArrange={card.isArrange}
            isEditable={card.isEditable}
            isLabelEnabled={card.isLabelEnabled}
            labelOptions={card.labelOptions}
            isFullBleed={true}
            disabled={true}
          />
          {card.inputType === 'dual' && (
            <div className="w-full px-5 sm:px-6 py-4 sm:py-5 rounded-2xl border-2 border-primary/15 bg-white flex items-center justify-between gap-3 min-h-[96px]">
              <span className="text-base sm:text-lg font-bold text-gray-400">
                Add your note or reflection here...
              </span>
              <Lock className="w-4 h-4 text-gray-400 shrink-0" />
            </div>
          )}
        </div>
      );
    }

    if (card.multiTextLabels.length > 0) {
      return (
        <div className="space-y-4 pointer-events-none select-none opacity-90">
          {card.multiTextLabels.slice(0, 3).map((lbl, idx) => (
            <div
              key={idx}
              className="space-y-2.5 pl-4 border-l-2 border-primary/25 bg-primary/[0.02] py-2.5 pr-3 rounded-r-2xl"
            >
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm sm:text-base font-black uppercase tracking-wider bg-primary/10 text-primary rounded-xl">
                {lbl}
              </span>
              <div className="w-full px-5 py-4 rounded-2xl bg-white border-2 border-primary/15 flex items-center justify-between gap-3">
                <span className="text-base sm:text-lg font-bold text-gray-400">
                  Unlock to enter your response...
                </span>
                <Lock className="w-4 h-4 text-gray-400 shrink-0" />
              </div>
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="relative pointer-events-none select-none opacity-90">
        <div className="w-full px-5 sm:px-6 py-5 rounded-2xl bg-white border-2 border-primary/15 shadow-sm flex items-start justify-between gap-3 min-h-[115px]">
          <span className="text-base sm:text-lg font-bold text-gray-400">
            Unlock Move {activeCard.day} to write your reflection...
          </span>
          <div className="w-8 h-8 rounded-xl bg-gray-100 text-gray-500 flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" />
          </div>
        </div>
      </div>
    );
  };

  const content = (
    <div className="fixed inset-0 z-[120] min-h-[100dvh] w-screen bg-[#FDFDFD] flex flex-col justify-between p-6 md:p-12 overflow-y-auto overflow-x-hidden">
      {/* Subtle Ambient Background matching Bridge Note & SprintView */}
      <div className="fixed top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
        <div className="absolute -top-[20%] -left-[10%] w-[60%] h-[50%] bg-[#0E7850]/5 rounded-full blur-[120px]" />
        <div className="absolute -bottom-[10%] -right-[10%] w-[50%] h-[50%] bg-[#0E7850]/5 rounded-full blur-[120px]" />
      </div>

      {/* Top Header Bar */}
      <div className="relative z-10 w-full max-w-2xl mx-auto flex justify-between items-center pt-2 pb-3 gap-3">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-[#0E7850]/10 border border-[#0E7850]/20 rounded-full text-[#0E7850]">
          <Sparkles className="w-3.5 h-3.5 text-[#0E7850] animate-pulse" />
          <span className="text-xs font-black uppercase tracking-wider whitespace-nowrap">
            What&apos;s Coming Next
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gray-100 text-gray-600 text-[11px] font-black uppercase tracking-wider whitespace-nowrap">
            <Lock className="w-3 h-3 text-gray-500" />
            <span>Preview {safeIdx + 1} of {resolvedCards.length}</span>
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-full transition-all cursor-pointer flex items-center justify-center shadow-xs active:scale-95 shrink-0"
              title="Close Preview"
              aria-label="Close Preview"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Full-Bleed Action Step Preview */}
      <main className="relative z-10 max-w-2xl w-full mx-auto flex-1 flex flex-col justify-center py-4 sm:py-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${activeCard.day}-${activeCard.stepIndex}-${safeIdx}`}
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -18 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
            className="w-full space-y-6 text-left"
          >
            {/* SprintView-matching Action Step Section Heading */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-black uppercase tracking-[0.25em] text-[#0E7850]">
                <span className="w-2 h-2 rounded-full bg-[#0E7850] inline-block shrink-0" />
                <span>
                  Move {activeCard.day} • Action Step {activeCard.stepIndex + 1}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-widest text-amber-700 bg-amber-50 border border-amber-200/80 px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0">
                <Lock className="w-3 h-3" />
                <span>Locked</span>
              </span>
            </div>

            {/* Action Step Prompt — Bigger & Bold */}
            <div className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-gray-950 tracking-tight leading-[1.25]">
              <FormattedText
                bold={true}
                className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-gray-950 leading-[1.25]"
                text={activeCard.prompt}
              />
            </div>

            {activeCard.footnote && (
              <div className="text-sm sm:text-base font-bold text-emerald-600 leading-relaxed">
                <FormattedText
                  bold={true}
                  className="text-sm sm:text-base font-bold text-emerald-600"
                  text={activeCard.footnote}
                />
              </div>
            )}

            {/* Locked Input Matching SprintView */}
            <div className="pt-1">
              {renderLockedInput(activeCard)}
            </div>
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Bottom Footer with Progress Dots & Next / Continue CTA */}
      <footer className="relative z-10 w-full max-w-2xl mx-auto py-3 space-y-4">
        {resolvedCards.length > 1 && (
          <div className="flex items-center justify-center gap-2">
            {resolvedCards.map((_, dotIdx) => (
              <button
                key={dotIdx}
                type="button"
                onClick={() => {
                  triggerHaptic(hapticPatterns.light);
                  setCurrentIndex(dotIdx);
                }}
                aria-label={`Preview step ${dotIdx + 1}`}
                className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                  dotIdx === safeIdx
                    ? 'w-8 bg-[#0E7850]'
                    : dotIdx < safeIdx
                      ? 'w-2.5 bg-[#0E7850]/40 hover:bg-[#0E7850]/60'
                      : 'w-2.5 bg-gray-200 hover:bg-gray-300'
                }`}
              />
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={handlePrimaryClick}
          className="w-full py-4 bg-gray-900 hover:bg-gray-800 text-white rounded-3xl font-black uppercase tracking-[0.15em] text-xs transition-all shadow-lg active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>{isLastScreen ? 'Continue' : 'Next'}</span>
          <ArrowRight className="w-4 h-4 text-white" />
        </button>
      </footer>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }

  return content;
};

export default WhatComingNextPreviewSlide;
