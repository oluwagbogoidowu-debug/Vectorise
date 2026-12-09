import React, { useState } from 'react';
import { Pencil, Check, X } from 'lucide-react';
import { ArrangePollOptions } from './ArrangePollOptions';
import { parseDualInputState, serializeDualInputState } from '../utils/stepPlaceholderUtils';

export interface PollStepInputProps {
  pollOptions: string[];
  value: string;
  onChange: (newValue: string) => void;
  onOptionEdit?: (oldText: string, newText: string, originalRawKey: string) => void;
  isMultiSelect?: boolean;
  isArrange?: boolean;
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
  onOptionEdit,
  isMultiSelect = false,
  isArrange = false,
  isEditable = false,
  isLabelEnabled = false,
  labelOptions = [],
  isFullBleed = false,
  disabled = false,
}) => {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState<string>('');

  const activeLabels = (labelOptions || []).map(l => String(l || '').trim()).filter(Boolean);
  const hasLabels = Boolean(isLabelEnabled && activeLabels.length > 0);

  // Parse raw input state cleanly
  const rawInput = value || '';
  let selectedOpts: string[] = [];
  let singleSelected = '';
  let optionLabels: Record<string, string> = {};
  let optionEdits: Record<string, string> = {};

  if (typeof rawInput === 'string' && rawInput.trim().startsWith('{')) {
    const dual = parseDualInputState(rawInput);
    singleSelected = dual.choice || '';
    selectedOpts = dual.selectedChoices && dual.selectedChoices.length > 0
      ? dual.selectedChoices
      : (dual.choice ? [dual.choice] : []);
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

  // When Edit mode is ON, options are edit-only and never selectable
  if (isEditable) {
    selectedOpts = [];
    singleSelected = '';
  }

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

  // Ensure any previously selected option (e.g. AI pick) still appears when selectable
  if (!isEditable) {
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
  }

  if (baseItems.length === 0) {
    return (
      <div className="p-3 text-center text-xs text-gray-400 font-semibold italic bg-white border border-gray-100 rounded-xl">
        No poll options defined yet.
      </div>
    );
  }

  const emitState = (
    nextSelected: string[],
    nextLabels: Record<string, string>,
    nextEdits: Record<string, string>
  ) => {
    const cleanSelected = isEditable ? [] : Array.from(new Set(nextSelected.filter(Boolean)));
    const hasCustomLabels = Object.keys(nextLabels).length > 0;
    const hasCustomEdits = Object.keys(nextEdits).length > 0;

    if (!hasCustomLabels && !hasCustomEdits) {
      if (isEditable) {
        onChange('');
        return;
      }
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
        text: '',
        optionLabels: nextLabels,
        optionEdits: nextEdits,
      })
    );
  };

  const handleToggleOption = (item: { rawOpt: string; displayOpt: string }) => {
    if (disabled || editingIndex !== null || isEditable) return;
    const opt = item.displayOpt;
    const isAlreadySel = selectedOpts.includes(opt) || (item.rawOpt !== opt && selectedOpts.includes(item.rawOpt));

    if (isMultiSelect) {
      const nextSelected = isAlreadySel
        ? selectedOpts.filter(o => o !== opt && o !== item.rawOpt)
        : [...selectedOpts, opt];
      emitState(nextSelected, optionLabels, optionEdits);
    } else {
      if (isAlreadySel && hasLabels) {
        emitState([], optionLabels, optionEdits);
      } else {
        emitState([opt], optionLabels, optionEdits);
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
    emitState(selectedOpts, nextLabels, optionEdits);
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

    const existingOrigKey = Object.keys(optionEdits).find(
      (k) => optionEdits[k] === item.displayOpt || k === item.rawOpt
    );
    const baseOrigKey = existingOrigKey || item.rawOpt;

    const nextEdits = { ...optionEdits };
    if (trimmed === baseOrigKey && !onOptionEdit) {
      delete nextEdits[baseOrigKey];
    } else {
      nextEdits[baseOrigKey] = trimmed;
    }

    const nextSelected = isEditable
      ? []
      : selectedOpts.map(s => (s === item.displayOpt || s === item.rawOpt) ? trimmed : s);

    const nextLabels = { ...optionLabels };
    if (nextLabels[item.displayOpt]) {
      nextLabels[trimmed] = nextLabels[item.displayOpt];
      delete nextLabels[item.displayOpt];
    } else if (nextLabels[item.rawOpt]) {
      nextLabels[trimmed] = nextLabels[item.rawOpt];
      delete nextLabels[item.rawOpt];
    }

    if (onOptionEdit) {
      onOptionEdit(item.displayOpt, trimmed, baseOrigKey);
    }
    emitState(nextSelected, nextLabels, nextEdits);
  };

  const cancelEdit = () => {
    setEditingIndex(null);
    setEditingDraft('');
  };

  // Compact chip layout ONLY when >6 options AND neither editable nor labels enabled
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
      </div>
    );
  }

  return (
    <div className="w-full space-y-3">
      {!isEditable && isMultiSelect && (
        <p className={`${isFullBleed ? 'text-xs sm:text-sm font-black' : 'text-[10px] font-black'} uppercase text-primary tracking-widest pl-1 animate-pulse flex items-center gap-2`}>
          <span>☑️ Select one or more:</span>
        </p>
      )}
      <div className="space-y-3 w-full">
        {baseItems.map((item, optIndex) => {
          const isSel = isEditable
            ? false
            : isMultiSelect
              ? (selectedOpts.includes(item.displayOpt) || selectedOpts.includes(item.rawOpt))
              : (singleSelected === item.displayOpt || singleSelected === item.rawOpt || selectedOpts.includes(item.displayOpt));
          const isCurrentlyEditing = editingIndex === optIndex;
          const assignedLabel = optionLabels[item.displayOpt] || optionLabels[item.rawOpt] || '';
          const isEditedItem =
            item.displayOpt !== item.rawOpt ||
            Object.values(optionEdits).includes(item.displayOpt);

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
                  role={disabled ? undefined : 'button'}
                  tabIndex={disabled ? -1 : 0}
                  onClick={(e) => {
                    if (disabled) return;
                    if (isEditable) {
                      startEditing(e, optIndex, item.displayOpt);
                    } else {
                      handleToggleOption(item);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (disabled) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (isEditable) {
                        setEditingIndex(optIndex);
                        setEditingDraft(item.displayOpt);
                      } else {
                        handleToggleOption(item);
                      }
                    }
                  }}
                  className={`w-full ${isFullBleed ? 'py-4 sm:py-5 px-5 sm:px-6 rounded-2xl text-base sm:text-lg md:text-xl font-bold' : 'py-3 px-4 rounded-xl text-sm font-bold'} transition-all text-left border flex items-center justify-between gap-3 ${disabled ? 'cursor-default' : 'cursor-pointer'} ${
                    isSel
                      ? 'bg-primary/10 border-primary text-primary'
                      : isEditable && isEditedItem
                        ? 'bg-amber-50/50 border-amber-300 text-gray-900'
                        : 'bg-white border-primary/10 hover:border-primary/30 text-gray-700'
                  }`}
                >
                  <span className="min-w-0 break-words flex-1">
                    {String.fromCharCode(65 + optIndex)}. {item.displayOpt}
                    {isEditedItem && (
                      <span className="ml-2 text-[10px] font-semibold text-amber-600 italic">
                        (edited)
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {isEditable && !disabled && (
                      <button
                        type="button"
                        onClick={(e) => startEditing(e, optIndex, item.displayOpt)}
                        className="p-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:border-amber-300 transition-colors cursor-pointer"
                        title="Edit option"
                        aria-label={`Edit ${item.displayOpt}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {!isEditable && (
                      isMultiSelect ? (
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
                      )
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
    const edits = parsed.optionEdits || {};
    const editedValues = Object.values(edits).filter(Boolean);
    const labelEntries = Object.entries(labels).filter(([, lbl]) => Boolean(lbl));

    const displayedKeys = new Set<string>([...chosen, ...editedValues]);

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
        {editedValues.filter(ev => !chosen.includes(ev)).length > 0 && (
          <div className="flex flex-wrap gap-2 items-center">
            {editedValues
              .filter(ev => !chosen.includes(ev))
              .map((editedText, idx) => (
                <span
                  key={idx}
                  className={`inline-flex items-center gap-1.5 ${isFullBleed ? 'px-3.5 py-1.5 text-sm sm:text-base' : 'px-2.5 py-1 text-xs'} font-semibold bg-amber-50 border border-amber-200 text-amber-900 rounded-md`}
                >
                  <span>{editedText}</span>
                  {labels[editedText] && (
                    <span className="text-[10px] font-black text-white bg-primary px-1.5 py-0.5 rounded">
                      {labels[editedText]}
                    </span>
                  )}
                </span>
              ))}
          </div>
        )}
        {labelEntries.filter(([opt]) => !displayedKeys.has(opt)).length > 0 && (
          <div className="flex flex-wrap gap-2 items-center pt-1">
            {labelEntries
              .filter(([opt]) => !displayedKeys.has(opt))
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

