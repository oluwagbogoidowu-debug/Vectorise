import React, { useMemo } from 'react';
import { Eye, Layers, Lock, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ActionPreviewCardConfig, Sprint } from '../types';
import { getMoveActionSteps, resolveValidPreviewCards } from './WhatComingNextPreviewSlide';

interface ActionPreviewCardsConfiguratorProps {
  sprint: Sprint | null | undefined;
  cards: ActionPreviewCardConfig[];
  onChange: (next: ActionPreviewCardConfig[]) => void;
  onPreviewClick: () => void;
  isLoading?: boolean;
  compactHeader?: boolean;
}

export const ActionPreviewCardsConfigurator: React.FC<ActionPreviewCardsConfiguratorProps> = ({
  sprint,
  cards,
  onChange,
  onPreviewClick,
  isLoading = false,
  compactHeader = false,
}) => {
  const availableMoves = useMemo(() => {
    const dailyList = Array.isArray(sprint?.dailyContent) ? sprint!.dailyContent : [];
    return [...dailyList]
      .filter((dc) => getMoveActionSteps(dc).length > 0)
      .sort((a, b) => Number(a.day || 0) - Number(b.day || 0));
  }, [sprint]);

  const normalizedCards = useMemo(
    () => (Array.isArray(cards) ? cards.slice(0, 3) : []),
    [cards]
  );

  const handleAddCard = () => {
    if (normalizedCards.length >= 3) {
      toast.info('Maximum of 3 preview cards allowed.');
      return;
    }
    if (availableMoves.length === 0) {
      toast.error('This sprint has no moves with action steps yet.');
      return;
    }

    const postMove2 = availableMoves.filter((dc) => Number(dc.day) >= 3);
    const pool = postMove2.length > 0 ? postMove2 : availableMoves;

    let picked: ActionPreviewCardConfig = { day: Number(pool[0].day), stepIndex: 0 };
    outer: for (const dc of pool) {
      const steps = getMoveActionSteps(dc);
      for (const s of steps) {
        const already = normalizedCards.some(
          (c) => Number(c.day) === Number(dc.day) && Number(c.stepIndex) === Number(s.stepIndex)
        );
        if (!already) {
          picked = { day: Number(dc.day), stepIndex: s.stepIndex };
          break outer;
        }
      }
    }

    onChange([...normalizedCards, picked].slice(0, 3));
  };

  const handleUpdateMove = (cardIdx: number, nextDay: number) => {
    onChange(
      normalizedCards.map((c, idx) => (idx === cardIdx ? { day: nextDay, stepIndex: 0 } : c))
    );
  };

  const handleUpdateStep = (cardIdx: number, nextStepIndex: number) => {
    onChange(
      normalizedCards.map((c, idx) => (idx === cardIdx ? { ...c, stepIndex: nextStepIndex } : c))
    );
  };

  const handleRemoveCard = (cardIdx: number) => {
    onChange(normalizedCards.filter((_, idx) => idx !== cardIdx));
  };

  const handleOpenPreview = () => {
    const valid = resolveValidPreviewCards(sprint, normalizedCards);
    if (valid.length === 0) {
      toast.info('Select at least 1 action step to preview.');
      return;
    }
    onPreviewClick();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-gray-100 pb-4">
        <div className="space-y-1 flex-1 min-w-[200px]">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200/80 text-[9px] font-black uppercase tracking-widest">
            <Lock className="w-3 h-3" />
            <span>Post-Move 2 Teaser (Max 3)</span>
          </div>
          <h4 className={compactHeader ? 'text-base font-black text-gray-900 tracking-tight' : 'text-xl font-black text-gray-900 tracking-tight'}>
            Action Step Preview Cards
          </h4>
          <p className="text-xs text-gray-500 font-medium leading-relaxed">
            Select up to 3 upcoming action steps shown full-bleed (&quot;What&apos;s Coming Next&quot;) right after the Move 2 bridge note. Inputs stay locked with Next below, and the final screen&apos;s Continue button pops up the payment bar.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenPreview}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#0E7850] border border-emerald-200 text-xs font-black uppercase tracking-wider transition-all active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
          title="Preview live What's Coming Next flow"
        >
          <Eye className="w-4 h-4" />
          <span>Preview</span>
        </button>
      </div>

      {isLoading && availableMoves.length === 0 ? (
        <div className="py-6 text-center text-xs font-bold text-gray-400">
          Loading moves &amp; action steps...
        </div>
      ) : availableMoves.length === 0 ? (
        <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100 text-xs font-semibold text-gray-500">
          This sprint does not have any moves or action steps configured yet.
        </div>
      ) : (
        <div className="space-y-3">
          {normalizedCards.length === 0 ? (
            <div className="p-5 rounded-2xl border border-dashed border-gray-200 bg-gray-50/60 text-center space-y-2.5">
              <p className="text-xs font-bold text-gray-500">
                No action step preview cards configured for this sprint yet.
              </p>
              <button
                type="button"
                onClick={handleAddCard}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Preview Card</span>
              </button>
            </div>
          ) : (
            normalizedCards.map((card, cIdx) => {
              const moveDc =
                availableMoves.find((m) => Number(m.day) === Number(card.day)) || availableMoves[0];
              const moveSteps = getMoveActionSteps(moveDc);
              const isLastCard = cIdx === normalizedCards.length - 1;

              return (
                <div
                  key={cIdx}
                  className="p-4 rounded-2xl bg-white border border-gray-200/90 space-y-3 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0E7850]/10 text-[#0E7850] text-[10px] font-black uppercase tracking-widest">
                        <Layers className="w-3 h-3" />
                        <span>Screen {cIdx + 1}</span>
                      </span>
                      <span className="text-[10px] font-bold text-gray-400">
                        {isLastCard
                          ? 'Continue button → Payment Bar'
                          : `Next button → Screen ${cIdx + 2}`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveCard(cIdx)}
                      className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      title="Remove preview card"
                      aria-label={`Remove Screen ${cIdx + 1}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest block">
                        Select Move
                      </label>
                      <select
                        value={Number(moveDc?.day || card.day)}
                        onChange={(e) => handleUpdateMove(cIdx, Number(e.target.value))}
                        className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:border-[#0E7850] focus:ring-2 focus:ring-[#0E7850]/15 outline-none"
                      >
                        {availableMoves.map((dc) => (
                          <option key={dc.day} value={dc.day}>
                            Move {dc.day} ({getMoveActionSteps(dc).length} steps)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest block">
                        Select Action Step
                      </label>
                      <select
                        value={card.stepIndex < moveSteps.length ? card.stepIndex : 0}
                        onChange={(e) => handleUpdateStep(cIdx, Number(e.target.value))}
                        className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 focus:bg-white focus:border-[#0E7850] focus:ring-2 focus:ring-[#0E7850]/15 outline-none"
                      >
                        {moveSteps.map((st) => {
                          const cleanPrompt = st.prompt.replace(/\s+/g, ' ').trim();
                          const snippet =
                            cleanPrompt.length > 52
                              ? `${cleanPrompt.slice(0, 52)}...`
                              : cleanPrompt || 'Untitled step';
                          return (
                            <option key={st.stepIndex} value={st.stepIndex}>
                              Step {st.stepIndex + 1} ({st.inputType}): {snippet}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {normalizedCards.length > 0 && normalizedCards.length < 3 && (
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={handleAddCard}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add More ({normalizedCards.length}/3)</span>
              </button>
              <span className="text-[11px] font-bold text-gray-400">
                {normalizedCards.length}/3 screens
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ActionPreviewCardsConfigurator;
