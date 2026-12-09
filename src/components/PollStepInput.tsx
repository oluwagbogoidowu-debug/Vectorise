import React, { useState } from 'react';
import { Pencil, Check, X } from 'lucide-react';
import TagInput from '../../components/TagInput';
import { ArrangePollOptions } from './ArrangePollOptions';
import { parseDualInputState, serializeDualInputState } from '../utils/stepPlaceholderUtils';

export interface PollStepInputProps {
  pollOptions: string[];
  value: string;
  onChange: (newValue: string) => void;
  isMultiSelect?: boolean;
  isArrange?: boolean;
  isAddEnabled?: boolean;
  isEditable?: boolean;
  isLabelEnabled?: boolean;
  labelOptions?: string[];
  isFullBleed?: boolean;
  disabled?: boolean;
}

export const PollStepInput: React.FC<PollStepInputProps> = ({
  pollOptions: initialPollOptions,
  value,
  onChange,
  isMultiSelect = false,
  isArrange = false,
  isAddEnabled = false,
  isEditable = false,
  isLabelEnabled = false,
  labelOptions = [],
  isFullBleed = false,
  disabled = false,
}) => {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState<string>('');

  const activeLabels = (labelOptions || []).map(l => String(l || '').trim()).filter(Boolean).slice(0, 4);
  const hasLabels = Boolean(isLabelEnabled && activeLabels.length > 0);

  // Parse raw input state cleanly
  const rawInput = value || '';
  let selectedOpts: string[] = [];
  let singleSelected = '';
  let customAdditionalText = '';
  let optionLabels: Record<string, string> = {};
  let optionEdits: Record<string, string> = {};

  if (typeof rawInput === 'string' && rawInput.trim().startsWith('{')) {
    const dual = parseDualInputState(rawInput);
    singleSelected = dual.choice || '';
    selectedOpts = dual.selectedChoices && dual.selectedChoices.length > 0
      ? dual.selectedChoices
      : (dual.choice ? [dual.choice] : []);
    customAdditionalText = dual.text || '';
    optionLabels = dual.optionLabels || {};
    optionEdits = dual.optionEdits || {};
  } else if (typeof rawInput === 'string' && rawInput.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(rawInput);
      if (Array.isArray(parsed)) {
        selectedOpts = parsed.map(String).filter(Boolean);
        singleSelected = selectedOpts[0] || '';
      }
    } catch (e) {
      selectedOpts = [];
    }
  } else if (rawInput) {
    singleSelected = String(rawInput);
    selectedOpts = [String(rawInput)];
  }
  if (!Array.isArray(selectedOpts)) selectedOpts = [];

  if (isArrange) {
    const arrangedBaseOptions = initialPollOptions.map(rawOpt => optionEdits[rawOpt] || rawOpt).filter(Boolean);
    return (
      <ArrangePollOptions
        options={arrangedBaseOptions}
        value={rawInput}
        onChange={onChange}
        isFullBleed={isFullBleed}
        disabled={disabled}
      />
    );
  }

  // Build base list preserving original key + display value
  const baseItems: { rawOpt: string; displayOpt: string }[] = initialPollOptions
    .filter(Boolean)
    .map(rawOpt => ({
      rawOpt,
      displayOpt: optionEdits[rawOpt] || rawOpt,
    }));

  // Ensure any previously selected option (e.g. AI pick or edited custom answer) still appears
  const knownDisplays = new Set(baseItems.map(item => item.displayOpt));
  const knownRaws = new Set(baseItems.map(item => item.rawOpt));
  const extraOpts: string[] = [];
  if (singleSelected && !knownDisplays.has(singleSelected) && !knownRaws.has(singleSelected)) {
    extraOpts.push(singleSelected);
  }
  selectedOpts.forEach(opt => {
    if (opt && !knownDisplays.has(opt) && !knownRaws.has(opt) && !extraOpts.includes(opt)) {
      extraOpts.push(opt);
    }
  });
  extraOpts.forEach(ext => {
    baseItems.push({ rawOpt: ext, displayOpt: optionEdits[ext] || ext });
  });

  if (baseItems.length === 0) {
    return (
      <div className="p-3 text-center text-xs text-gray-400 font-semibold italic bg-white border border-gray-100 rounded-xl">
        No poll options defined yet.
      </div>
    );
  }

  const lastItem = baseItems[baseItems.length - 1];
  const lastDisplayOpt = lastItem?.displayOpt || '';

  const emitState = (
    nextSelected: string[],
    nextText: string,
    nextLabels: Record<string, string>,
    nextEdits: Record<string, string>
  ) => {
    const cleanSelected = Array.from(new Set(nextSelected.filter(Boolean)));
    const hasCustomLabels = Object.keys(nextLabels).length > 0;
    const hasCustomEdits = Object.keys(nextEdits).length > 0;
    const includesLastWithAdd = Boolean(isAddEnabled && lastDisplayOpt && cleanSelected.includes(lastDisplayOpt));

    if (!hasCustomLabels && !hasCustomEdits && !includesLastWithAdd && !nextText) {
      if (isMultiSelect) {
        onChange(cleanSelected.length > 0 ? JSON.stringify(cleanSelected) : '');
      } else {
        onChange(cleanSelected[0] || '');
      }
      return;
    }

    onChange(
      serializeDualInputState({
        choice: cleanSelected[0] || '',
        selectedChoices: cleanSelected,
        text: nextText,
        optionLabels: nextLabels,
        optionEdits: nextEdits,
      })
    );
  };

  const handleToggleOption = (item: { rawOpt: string; displayOpt: string }) => {
    if (disabled || editingIndex !== null) return;
    const opt = item.displayOpt;
    const isAlreadySel = selectedOpts.includes(opt) || (item.rawOpt !== opt && selectedOpts.includes(item.rawOpt));

    if (isMultiSelect) {
      const nextSelected = isAlreadySel
        ? selectedOpts.filter(o => o !== opt && o !== item.rawOpt)
        : [...selectedOpts, opt];
      const nextText = isAddEnabled && nextSelected.includes(lastDisplayOpt)
        ? (customAdditionalText || '[]')
        : '';
      emitState(nextSelected, nextText, optionLabels, optionEdits);
    } else {
      const isLast = isAddEnabled && item.displayOpt === lastDisplayOpt;
      if (isAlreadySel && (hasLabels || isEditable || isLast)) {
        emitState([], '', optionLabels, optionEdits);
      } else {
        const nextText = isLast ? (customAdditionalText || '') : '';
        emitState([opt], nextText, optionLabels, optionEdits);
      }
    }
  };

  const handleSelectLabel = (displayOpt: string, label: string) => {
    if (disabled) return;
    const nextLabels = { ...optionLabels };
    if (nextLabels[displayOpt] === label) {
      delete nextLabels[displayOpt];
    } else {
      nextLabels[displayOpt] = label;
    }
    emitState(selectedOpts, customAdditionalText, nextLabels, optionEdits);
  };

  const startEditing = (e: React.MouseEvent, idx: number, currentText: string) => {
    e.stopPropagation();
    if (disabled) return;
    setEditingIndex(idx);
    setEditingDraft(currentText);
  };

  const commitEdit = (item: { rawOpt: string; displayOpt: string }) => {
    const trimmed = editingDraft.trim();
    setEditingIndex(null);
    if (!trimmed || trimmed === item.displayOpt) return;

    const nextEdits = { ...optionEdits };
    if (trimmed === item.rawOpt) {
      delete nextEdits[item.rawOpt];
    } else {
      nextEdits[item.rawOpt] = trimmed;
    }

    const nextSelected = selectedOpts.map(s =>
      (s === item.displayOpt || s === item.rawOpt) ? trimmed : s
    );

    const nextLabels = { ...optionLabels };
    if (nextLabels[item.displayOpt]) {
      nextLabels[trimmed] = nextLabels[item.displayOpt];
      delete nextLabels[item.displayOpt];
    } else if (nextLabels[item.rawOpt]) {
      nextLabels[trimmed] = nextLabels[item.rawOpt];
      delete nextLabels[item.rawOpt];
    }

    emitState(nextSelected, customAdditionalText, nextLabels, nextEdits);
  };

  const cancelEdit = () => {
    setEditingIndex(null);
    setEditingDraft('');
  };

  // Compact chip layout ONLY when >6 options AND neither editable nor labels enabled (matches legacy behavior)
  if (baseItems.length > 6 && !isEditable && !hasLabels) {
    if (isMultiSelect) {
      return (
        <>
          <p className={`${isFullBleed ? 'text-xs sm:text-sm font-black' : 'text-[10px] font-black'} uppercase text-primary tracking-widest pl-1 mb-3 animate-pulse flex items-center gap-2`}>
            <span>☑️ Select one or more:</span>
          </p>
          <div className="flex flex-wrap gap-2 w-full">
            {baseItems.map((item, optIndex) => {
              const isSel = selectedOpts.includes(item.displayOpt) || selectedOpts.includes(item.rawOpt);
              return (
                <button
                  key={optIndex}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleToggleOption(item)}
                  className={`${isFullBleed ? 'px-4 sm:px-5 py-2.5 sm:py-3 text-xs sm:text-sm' : 'px-3 py-1.5 text-[9px]'} rounded-full font-black uppercase tracking-widest transition-all border ${disabled ? 'cursor-default' : 'cursor-pointer'} ${isSel ? 'bg-primary text-white border-primary shadow-md' : 'bg-gray-50 border-gray-100 text-gray-400 hover:bg-gray-100 hover:text-gray-600'}`}
                >
                  {item.displayOpt}
                </button>
              );
            })}
          </div>
          {isAddEnabled && selectedOpts.includes(lastDisplayOpt) && !disabled && (
            <div
              className={`mt-3 ${isFullBleed ? 'p-4 sm:p-5 rounded-2xl' : 'p-3.5 rounded-xl'} bg-gray-50/90 border border-primary/20 shadow-xs animate-fade-in text-left`}
              onClick={(e) => e.stopPropagation()}
            >
              <label className={`block ${isFullBleed ? 'text-xs sm:text-sm' : 'text-[11px]'} font-bold text-gray-600 mb-2`}>
                Add items for this option:
              </label>
              <TagInput
                value={customAdditionalText || '[]'}
                onChange={(newTags) => emitState(selectedOpts, newTags, optionLabels, optionEdits)}
                placeholder="Type one answer at a time and press Enter to add more...."
                isFullBleed={isFullBleed}
              />
            </div>
          )}
        </>
      );
    }

    return (
      <div className="space-y-3 w-full">
        <div className="flex flex-wrap gap-2 w-full">
          {baseItems.map((item, optIndex) => {
            const isSel = singleSelected === item.displayOpt || singleSelected === item.rawOpt;
            return (
              <button
                key={optIndex}
                type="button"
                disabled={disabled}
                onClick={() => handleToggleOption(item)}
                className={`${isFullBleed ? 'px-4 sm:px-5 py-2.5 sm:py-3 text-xs sm:text-sm' : 'px-3 py-1.5 text-[9px]'} rounded-full font-black uppercase tracking-widest transition-all border ${disabled ? 'cursor-default' : 'cursor-pointer'} ${isSel ? 'bg-primary text-white border-primary shadow-md' : 'bg-gray-50 border-gray-100 text-gray-400 hover:bg-gray-100 hover:text-gray-600'}`}
              >
                {item.displayOpt}
              </button>
            );
          })}
        </div>
        {isAddEnabled && (singleSelected === lastDisplayOpt || singleSelected === lastItem?.rawOpt) && !disabled && (
          <div
            className={`mt-2.5 ${isFullBleed ? 'p-4 sm:p-5 rounded-2xl' : 'p-3.5 rounded-xl'} bg-gray-50/90 border border-primary/20 shadow-xs animate-fade-in text-left`}
            onClick={(e) => e.stopPropagation()}
          >
            <label className={`block ${isFullBleed ? 'text-xs sm:text-sm' : 'text-[11px]'} font-bold text-gray-600 mb-2`}>
              Specify your answer:
            </label>
            <input
              type="text"
              value={customAdditionalText}
              onChange={(e) => emitState([lastDisplayOpt], e.target.value, optionLabels, optionEdits)}
              placeholder="Type your answer here..."
              className={`w-full ${isFullBleed ? 'px-4 py-3 text-base' : 'px-3.5 py-2.5 text-sm'} bg-white border border-gray-300 focus:border-primary focus:ring-2 focus:ring-primary/20 rounded-xl text-gray-900 placeholder-gray-400 outline-none transition-all font-medium`}
              autoFocus
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full space-y-3">
      {isMultiSelect && (
        <p className={`${isFullBleed ? 'text-xs sm:text-sm font-black' : 'text-[10px] font-black'} uppercase text-primary tracking-widest pl-1 animate-pulse flex items-center gap-2`}>
          <span>☑️ Select one or more:</span>
        </p>
      )}
      <div className="space-y-3 w-full">
        {baseItems.map((item, optIndex) => {
          const isSel = isMultiSelect
            ? (selectedOpts.includes(item.displayOpt) || selectedOpts.includes(item.rawOpt))
            : (singleSelected === item.displayOpt || singleSelected === item.rawOpt || selectedOpts.includes(item.displayOpt));
          const isLast = isAddEnabled && optIndex === baseItems.length - 1;
          const isCurrentlyEditing = editingIndex === optIndex;
          const assignedLabel = optionLabels[item.displayOpt] || optionLabels[item.rawOpt] || '';

          return (
            <div key={optIndex} className="w-full">
              {isCurrentlyEditing ? (
                <div
                  className={`w-full ${isFullBleed ? 'py-3 px-4 sm:px-5 rounded-2xl' : 'py-2.5 px-3.5 rounded-xl'} bg-white border-2 border-primary shadow-sm flex items-center gap-2`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-xs font-black text-primary shrink-0">
                    {String.fromCharCode(65 + optIndex)}.
                  </span>
                  <input
                    type="text"
                    value={editingDraft}
                    onChange={(e) => setEditingDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitEdit(item);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        cancelEdit();
                      }
                    }}
                    autoFocus
                    className={`flex-1 min-w-0 bg-transparent outline-none font-bold text-gray-900 ${isFullBleed ? 'text-base sm:text-lg' : 'text-sm'}`}
                    placeholder="Edit option text..."
                  />
                  <button
                    type="button"
                    onClick={() => commitEdit(item)}
                    className="p-1.5 rounded-lg bg-primary text-white hover:bg-primary/90 transition-colors shrink-0 cursor-pointer"
                    title="Save option"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={cancelEdit}
                    className="p-1.5 rounded-lg bg-gray-100 text-gray-500 hover:bg-gray-200 transition-colors shrink-0 cursor-pointer"
                    title="Cancel"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={disabled ? -1 : 0}
                  onClick={() => handleToggleOption(item)}
                  onKeyDown={(e) => {
                    if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      handleToggleOption(item);
                    }
                  }}
                  className={`w-full ${isFullBleed ? 'py-4 sm:py-5 px-5 sm:px-6 rounded-2xl text-base sm:text-lg md:text-xl font-bold' : 'py-3 px-4 rounded-xl text-sm font-bold'} transition-all text-left border flex items-center justify-between gap-3 ${disabled ? 'cursor-default' : 'cursor-pointer'} ${isSel ? 'bg-primary/10 border-primary text-primary' : 'bg-white border-primary/10 hover:border-primary/30 text-gray-700'}`}
                >
                  <span className="min-w-0 break-words flex-1">
                    {String.fromCharCode(65 + optIndex)}. {item.displayOpt}
                    {item.displayOpt !== item.rawOpt && (
                      <span className="ml-2 text-[10px] font-semibold text-gray-400 italic">
                        (edited)
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {isEditable && !disabled && (
                      <button
                        type="button"
                        onClick={(e) => startEditing(e, optIndex, item.displayOpt)}
                        className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                          isSel
                            ? 'border-primary/30 bg-white/80 text-primary hover:bg-white'
                            : 'border-gray-200 bg-gray-50 text-gray-500 hover:text-primary hover:border-primary/30 hover:bg-primary/5'
                        }`}
                        title="Edit option"
                        aria-label={`Edit ${item.displayOpt}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {isMultiSelect ? (
                      <div className={`${isFullBleed ? 'w-6 h-6 rounded-lg' : 'w-4 h-4 rounded'} border flex items-center justify-center shrink-0 transition-colors ${isSel ? 'border-primary bg-primary text-white' : 'border-gray-300 bg-white'}`}>
                        {isSel && (
                          <svg className={isFullBleed ? 'w-4 h-4 text-white animate-fade-in' : 'w-2.5 h-2.5 text-white animate-fade-in'} fill="none" stroke="currentColor" strokeWidth={4} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                          </svg>
                        )}
                      </div>
                    ) : (
                      <div className={`${isFullBleed ? 'w-6 h-6 rounded-full' : 'w-4 h-4 rounded-full'} border flex items-center justify-center shrink-0 transition-colors ${isSel ? 'border-primary bg-primary' : 'border-gray-300 bg-white'}`}>
                        {isSel && (
                          <div className={`${isFullBleed ? 'w-2.5 h-2.5' : 'w-1.5 h-1.5'} rounded-full bg-white`} />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Horizontal Classification Labels rendered directly below this poll option */}
              {hasLabels && (
                <div
                  className="mt-2 pl-2 flex flex-wrap items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {activeLabels.map((lbl, lblIdx) => {
                    const isLblActive = assignedLabel === lbl;
                    return (
                      <button
                        key={lblIdx}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleSelectLabel(item.displayOpt, lbl)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold border transition-all whitespace-nowrap shrink-0 ${disabled ? 'cursor-default' : 'cursor-pointer'} ${
                          isLblActive
                            ? 'bg-primary text-white border-primary shadow-xs'
                            : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100 hover:border-gray-300'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              )}

              {isLast && isSel && !disabled && (
                <div
                  className={`mt-2.5 ${isFullBleed ? 'p-4 sm:p-5 rounded-2xl' : 'p-3.5 rounded-xl'} bg-gray-50/90 border border-primary/20 shadow-xs animate-fade-in text-left`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <label className={`block ${isFullBleed ? 'text-xs sm:text-sm' : 'text-[11px]'} font-bold text-gray-600 mb-2`}>
                    {isMultiSelect ? 'Add items for this option:' : 'Specify your answer:'}
                  </label>
                  {isMultiSelect ? (
                    <TagInput
                      value={customAdditionalText || '[]'}
                      onChange={(newTags) => emitState(selectedOpts, newTags, optionLabels, optionEdits)}
                      placeholder="Type one answer at a time and press Enter to add more...."
                      isFullBleed={isFullBleed}
                    />
                  ) : (
                    <input
                      type="text"
                      value={customAdditionalText}
                      onChange={(e) => emitState([item.displayOpt], e.target.value, optionLabels, optionEdits)}
                      placeholder="Type your answer here..."
                      className={`w-full ${isFullBleed ? 'px-4 py-3 text-base' : 'px-3.5 py-2.5 text-sm'} bg-white border border-gray-300 focus:border-primary focus:ring-2 focus:ring-primary/20 rounded-xl text-gray-900 placeholder-gray-400 outline-none transition-all font-medium`}
                      autoFocus
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface PollAnswerSummaryProps {
  value: string;
  isFullBleed?: boolean;
}

export const PollAnswerSummary: React.FC<PollAnswerSummaryProps> = ({ value, isFullBleed = false }) => {
  const cleanVal = (value || '').trim();
  if (!cleanVal) return null;

  if (cleanVal.startsWith('{')) {
    const parsed = parseDualInputState(cleanVal);
    const chosen = parsed.selectedChoices.length > 0
      ? parsed.selectedChoices
      : (parsed.choice ? [parsed.choice] : []);
    const labels = parsed.optionLabels || {};
    const labelEntries = Object.entries(labels).filter(([, lbl]) => Boolean(lbl));

    return (
      <div className="flex flex-col gap-2 w-full text-left not-italic">
        {chosen.length > 0 && (
          <div className="flex flex-wrap gap-2 items-center">
            {chosen.map((opt, idx) => (
              <span
                key={idx}
                className={`inline-flex items-center gap-1.5 ${isFullBleed ? 'px-3.5 py-1.5 text-sm sm:text-base' : 'px-2.5 py-1 text-xs'} font-semibold bg-primary/10 text-primary uppercase tracking-wider rounded-md`}
              >
                <span>{opt}</span>
                {labels[opt] && (
                  <span className="text-[10px] font-black text-white bg-primary px-1.5 py-0.5 rounded">
                    {labels[opt]}
                  </span>
                )}
              </span>
            ))}
          </div>
        )}
        {labelEntries.filter(([opt]) => !chosen.includes(opt)).length > 0 && (
          <div className="flex flex-wrap gap-2 items-center pt-1">
            {labelEntries
              .filter(([opt]) => !chosen.includes(opt))
              .map(([opt, lbl], idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-gray-100 text-gray-700 rounded-md"
                >
                  <span>{opt}</span>
                  <span className="text-[10px] font-black text-primary">· {lbl}</span>
                </span>
              ))}
          </div>
        )}
        {parsed.text && parsed.text !== '[]' && (
          <p className="text-xs text-gray-700 font-medium pl-1">{parsed.text}</p>
        )}
      </div>
    );
  }

  let tags: string[] = [];
  if (cleanVal.startsWith('[') && cleanVal.endsWith(']')) {
    try {
      const parsed = JSON.parse(cleanVal);
      if (Array.isArray(parsed)) tags = parsed.map(String).filter(Boolean);
      else tags = [cleanVal];
    } catch (e) {
      tags = [cleanVal];
    }
  } else {
    tags = [cleanVal];
  }

  return (
    <>
      {tags.map((tag: string, tIndex: number) => (
        <span
          key={tIndex}
          className={`inline-flex items-center ${isFullBleed ? 'px-3.5 py-1.5 text-sm sm:text-base' : 'px-2.5 py-1 text-xs'} font-semibold bg-primary/10 text-primary uppercase tracking-wider rounded-md`}
        >
          {tag}
        </span>
      ))}
    </>
  );
};
