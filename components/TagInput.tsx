import React, { useState, useMemo, useRef, useEffect } from 'react';
import { toast } from 'sonner';
import { Edit2, Check, X, Plus, ClipboardPaste } from 'lucide-react';

export interface TagInputProps {
  value: string;
  onChange: (newVal: string) => void;
  maxTags?: number;
  placeholder?: string;
  onNext?: () => void;
  isFullBleed?: boolean;
}

// Helper to strip bullet list / numbered list / dash prefixes
export const cleanListItemPrefix = (line: string): string => {
  return line
    .replace(/^(?:\(\d+\)|\[\d+\]|\d+[\.\)\-:]\s+|(?:\-|\+)\s+|\*\s*|[•▪▫◦●✓✔▸▹➤➣➢➔→]\s*|[–—]\s+)/, '')
    .trim();
};

// Check if string contains bullet or numbered list indicators
export const hasListFormat = (text: string): boolean => {
  const lines = text.split(/\r\n|\r|\n|\u2028|\u2029/).map(l => l.trim()).filter(Boolean);
  if (lines.length > 1) return true;
  if (/^\s*(?:\d+[\.\)]|\(\d+\)|[•▪▫◦●✓✔▸▹➤➣→\-])\s+/.test(text)) {
    return true;
  }
  return false;
};

// Sentence splitter that respects abbreviations / decimals / URLs
export const splitIntoSentences = (text: string): string[] => {
  const normalized = text
    .replace(/\r\n|\r|\n|\u2028|\u2029/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return [];

  const ABBREV_DOT = '__TAG_ABBREV_DOT__';
  const masked = normalized.replace(
    /\b(e\.g|i\.e|etc|vs|Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|No|Fig|approx|U\.S|U\.K)\./gi,
    (match) => match.replace(/\./g, ABBREV_DOT)
  );

  // Split at sentence-ending punctuation (. ! ?) optionally followed by closing quotes/parens before whitespace & next token
  const parts = masked.split(/([.!?]+["'”’\)\]]*)\s+(?=[A-Za-z0-9"'“‘\(\[])/g);
  const rebuilt: string[] = [];

  for (let i = 0; i < parts.length; i += 2) {
    const body = parts[i] || '';
    const punct = parts[i + 1] || '';
    const combined = `${body}${punct}`.replace(new RegExp(ABBREV_DOT, 'g'), '.').trim();
    if (combined) {
      rebuilt.push(combined);
    }
  }

  return rebuilt.length > 0 ? rebuilt : [normalized];
};

const splitSingleSegmentIntoItems = (segment: string): string[] => {
  const trimmed = segment.trim();
  if (!trimmed) return [];

  // 1. Inline numbered list (e.g. "1. First 2. Second" or "(1) First (2) Second")
  if (/^\s*(?:\d+[\.\)]|\(\d+\))\s+/.test(trimmed)) {
    const splitMatches = trimmed
      .split(/(?:^|\s)(?=(?:\d+[\.\)]|\(\d+\))\s+)/)
      .map(cleanListItemPrefix)
      .map(item => item.replace(/^[,\s;]+|[,\s;]+$/g, ''))
      .filter(Boolean);
    if (splitMatches.length > 1) {
      return splitMatches.flatMap((m) => {
        const sents = splitIntoSentences(m);
        return sents.length > 1 ? sents : [m];
      });
    }
  }

  // 2. Inline bullet/check/arrow list (e.g. "• Design • Code • Ship")
  if (/(?:^|\s)[•▪▫◦●✓✔▸▹➤➣➢➔→]\s+/.test(trimmed)) {
    const splitBullets = trimmed
      .split(/(?:^|\s)(?=[•▪▫◦●✓✔▸▹➤➣➢➔→]\s+)/)
      .map(cleanListItemPrefix)
      .map(item => item.replace(/^[,\s;]+|[,\s;]+$/g, ''))
      .filter(Boolean);
    if (splitBullets.length > 1) {
      return splitBullets.flatMap((m) => {
        const sents = splitIntoSentences(m);
        return sents.length > 1 ? sents : [m];
      });
    }
  }

  // Inline repeated dash bullets (e.g. "- One - Two - Three" or "A — B — C")
  if (/^\s*[-–—]\s+.+\s+[-–—]\s+/.test(trimmed) || (trimmed.match(/\s+[-–—]\s+/g)?.length || 0) >= 2) {
    const splitDashes = trimmed
      .replace(/^\s*[-–—]\s+/, '')
      .split(/\s+[-–—]\s+/)
      .map(cleanListItemPrefix)
      .map(item => item.replace(/^[,\s;]+|[,\s;]+$/g, ''))
      .filter(Boolean);
    if (splitDashes.length > 1) {
      return splitDashes;
    }
  }

  // 3. Auto-detect multiple sentences and turn each sentence into its own tag
  const sentences = splitIntoSentences(trimmed);
  if (sentences.length > 1) {
    return sentences
      .map(s => cleanListItemPrefix(s).replace(/^[,\s;]+|[,\s;]+$/g, ''))
      .filter(Boolean);
  }

  // 4. Semicolon or comma separated items when single-sentence
  if (trimmed.includes(';') || (trimmed.includes(',') && !/\.\s/.test(trimmed))) {
    const tokens = trimmed
      .split(/[,;]+/)
      .map(t => cleanListItemPrefix(t.trim()))
      .map(item => item.replace(/^[,\s;]+|[,\s;]+$/g, ''))
      .filter(Boolean);
    if (tokens.length > 1) {
      return tokens;
    }
  }

  // 5. Single item
  const cleaned = cleanListItemPrefix(trimmed).replace(/^[,\s;]+|[,\s;]+$/g, '').trim();
  return cleaned ? [cleaned] : [];
};

// Parse pasted text, auto-detecting lines, list items, and sentences into distinct tags
export const parsePastedInput = (text: string): { items: string[]; isMultiSentenceParagraph: boolean } => {
  const trimmed = text.trim();
  if (!trimmed) return { items: [], isMultiSentenceParagraph: false };

  // 1. Check for multiline content (newlines, carriage returns, unicode line/paragraph separators)
  const rawLines = trimmed
    .split(/\r\n|\r|\n|\u2028|\u2029/)
    .map(l => l.trim())
    .filter(Boolean);

  if (rawLines.length > 1) {
    const items = rawLines
      .flatMap((line) => {
        const cleanedLine = cleanListItemPrefix(line)
          .replace(/^[,\s;]+|[,\s;]+$/g, '')
          .trim();
        if (!cleanedLine) return [];

        // If a single line contains inline bullets or inline numbered sub-items, split those too
        if (/^\s*(?:\d+[\.\)]|\(\d+\))\s+/.test(cleanedLine) || /(?:^|\s)[•▪▫◦●✓✔▸▹➤➣➢➔→]\s+/.test(cleanedLine)) {
          const sub = splitSingleSegmentIntoItems(cleanedLine);
          if (sub.length > 1) return sub;
        }

        // If a line contains multiple distinct sentences, split them into individual tags
        const sents = splitIntoSentences(cleanedLine);
        if (sents.length > 1) return sents;

        return [cleanedLine];
      })
      .filter(Boolean);

    return { items, isMultiSentenceParagraph: false };
  }

  // 2. Single-line content: detect inline numbered/bulleted lists, multiple sentences, or comma/semicolon lists
  return {
    items: splitSingleSegmentIntoItems(trimmed),
    isMultiSentenceParagraph: false,
  };
};

export const TagInput: React.FC<TagInputProps> = ({
  value,
  onChange,
  maxTags,
  placeholder = "One answer at a time, press Enter.",
  onNext,
  isFullBleed = false
}) => {
  const effectiveMaxTags = typeof maxTags === 'number' && Number.isFinite(maxTags) ? maxTags : Infinity;
  const [inputValue, setInputValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  
  // State for inline tag editing
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingValue, setEditingValue] = useState<string>("");
  const editInputRef = useRef<HTMLInputElement>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  const tags = useMemo<string[]>(() => {
    if (!value) return [];
    const trimmed = String(value).trim();
    if (!trimmed || trimmed === "[]" || trimmed === "{}") return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map((v) => String(v).trim()).filter(Boolean);
      } catch {
        return [];
      }
    }
    if (trimmed.startsWith("{")) {
      return [];
    }
    return trimmed.split(",").map((s) => s.trim()).filter(Boolean);
  }, [value]);

  useEffect(() => {
    if (editingIndex !== null && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingIndex]);

  const addTag = (tag: string) => {
    const cleaned = tag.trim().replace(/^[,\s;]+|[,\s;]+$/g, "");
    if (!cleaned) return;

    if (tags.length >= effectiveMaxTags) {
      setError(`Maximum of ${effectiveMaxTags} items allowed`);
      toast.error(`You can only add up to ${effectiveMaxTags} items.`);
      return;
    }

    if (tags.some(t => t.toLowerCase() === cleaned.toLowerCase())) {
      setError("This item is already added");
      return;
    }

    const newTags = [...tags, cleaned];
    onChange(JSON.stringify(newTags));
    setInputValue("");
    setError(null);
  };

  const removeTag = (tIndex: number) => {
    const newTags = [...tags];
    newTags.splice(tIndex, 1);
    onChange(JSON.stringify(newTags));
    setError(null);
    if (editingIndex === tIndex) {
      setEditingIndex(null);
    }
  };

  const startEditTag = (tIndex: number) => {
    setEditingIndex(tIndex);
    setEditingValue(tags[tIndex] || "");
    setError(null);
  };

  const saveEditTag = () => {
    if (editingIndex === null) return;
    const cleaned = editingValue.trim().replace(/^[,\s;]+|[,\s;]+$/g, "");
    if (!cleaned) {
      removeTag(editingIndex);
      setEditingIndex(null);
      return;
    }

    const isDuplicate = tags.some((t, idx) => idx !== editingIndex && t.toLowerCase() === cleaned.toLowerCase());
    if (isDuplicate) {
      setError("This item is already added");
      return;
    }

    const newTags = [...tags];
    newTags[editingIndex] = cleaned;
    onChange(JSON.stringify(newTags));
    setEditingIndex(null);
    setEditingValue("");
    setError(null);
  };

  const cancelEditTag = () => {
    setEditingIndex(null);
    setEditingValue("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === "," || e.key === ";") {
      e.preventDefault();
      const val = inputValue.trim();
      if (val) {
        addTag(val);
      } else if (e.key === "Enter" && onNext) {
        onNext();
      }
    } else if (e.key === "Backspace" && !inputValue && tags.length > 0) {
      removeTag(tags.length - 1);
    }
  };

  const handleEditKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      saveEditTag();
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancelEditTag();
    }
  };

  const processPastedContent = (rawText: string, rawHtml = "") => {
    let text = rawText || "";

    // Extract distinct list/block items from HTML clipboard when plain text collapses line breaks
    if (rawHtml && !/\r|\n|\u2028|\u2029/.test(text) && /<(?:li|p|div|tr|h[1-6]|br)\b[^>]*>/i.test(rawHtml)) {
      try {
        const doc = new DOMParser().parseFromString(rawHtml, "text/html");
        doc.body.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
        const blockEls = doc.body.querySelectorAll("li, p, div, h1, h2, h3, h4, h5, h6, tr");
        if (blockEls.length > 1) {
          const leafTexts = Array.from(blockEls)
            .filter((el) => el.querySelectorAll("li, p, div, h1, h2, h3, h4, h5, h6, tr").length === 0)
            .map((el) => (el.textContent || "").trim())
            .filter(Boolean);
          if (leafTexts.length > 1) {
            text = leafTexts.join("\n");
          }
        } else {
          const brText = (doc.body.textContent || "").trim();
          if (/\n/.test(brText)) {
            text = brText;
          }
        }
      } catch {}
    }

    if (!text || !text.trim()) return;

    const { items } = parsePastedInput(text);
    if (items.length === 0) return;

    // Add pending typed text if present before pasting multiple items, otherwise add pasted items directly
    let addedCount = 0;
    const currentTags = [...tags];

    if (inputValue.trim()) {
      const preTyped = inputValue.trim().replace(/^[,\s;]+|[,\s;]+$/g, "");
      if (preTyped && currentTags.length < effectiveMaxTags && !currentTags.some(t => t.toLowerCase() === preTyped.toLowerCase())) {
        currentTags.push(preTyped);
        addedCount++;
      }
    }

    for (const item of items) {
      if (currentTags.length >= effectiveMaxTags) {
        setError(`Maximum of ${effectiveMaxTags} items allowed. Paste truncated.`);
        toast.error(`You can only add up to ${effectiveMaxTags} items.`);
        break;
      }
      if (!currentTags.some(t => t.toLowerCase() === item.toLowerCase())) {
        currentTags.push(item);
        addedCount++;
      }
    }

    if (addedCount > 0) {
      onChange(JSON.stringify(currentTags));
      setInputValue("");
      setError(null);
      if (items.length > 1 && addedCount > 1) {
        toast.success(`Separated into ${addedCount} distinct tags.`);
      }
    }
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain") || e.clipboardData.getData("text") || "";
    const html = e.clipboardData.getData("text/html") || "";
    processPastedContent(text, html);
  };

  const handleClipboardButtonClick = async () => {
    if (tags.length >= effectiveMaxTags) {
      toast.error(`You can only add up to ${effectiveMaxTags} items.`);
      inputRef.current?.focus();
      return;
    }

    try {
      let text = "";
      let html = "";

      if (navigator.clipboard?.readText) {
        text = await navigator.clipboard.readText();
      }

      if (!text && navigator.clipboard?.read) {
        try {
          const clipboardItems = await navigator.clipboard.read();
          for (const item of clipboardItems) {
            if (item.types.includes("text/plain")) {
              const blob = await item.getType("text/plain");
              text = await blob.text();
            }
            if (item.types.includes("text/html")) {
              const blob = await item.getType("text/html");
              html = await blob.text();
            }
          }
        } catch {}
      }

      if (!text.trim() && !html.trim()) {
        toast.info("Clipboard is empty.");
        inputRef.current?.focus();
        return;
      }

      processPastedContent(text, html);
    } catch {
      toast.error("Clipboard permission needed — press Ctrl+V or Cmd+V inside the box.");
      inputRef.current?.focus();
    }
  };

  return (
    <div className="w-full text-left space-y-2">
      {/* Container: Stack tags cleanly above or wrapped, keeping input field always prominently visible */}
      <div
        className={`w-full bg-white border border-gray-200 focus-within:ring-4 focus-within:ring-primary/5 focus-within:border-primary transition-all duration-200 rounded-2xl flex flex-col justify-between ${
          isFullBleed ? 'p-4 sm:p-5' : 'p-3'
        }`}
      >
        {/* Tag chips list area: scrollable if long to prevent overwhelming viewport, with max height */}
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-2 items-center mb-2.5 max-h-56 overflow-y-auto pr-1 pb-1">
            {tags.map((tag, tIndex) => {
              const isEditing = editingIndex === tIndex;

              if (isEditing) {
                return (
                  <div
                    key={tIndex}
                    className="inline-flex items-center gap-1.5 p-1 bg-white border-2 border-primary rounded-xl shadow-xs"
                  >
                    <input
                      ref={editInputRef}
                      type="text"
                      value={editingValue}
                      onChange={(e) => setEditingValue(e.target.value)}
                      onKeyDown={handleEditKeyDown}
                      onBlur={saveEditTag}
                      className="px-2 py-0.5 text-xs sm:text-sm font-semibold text-gray-900 outline-none min-w-[120px] max-w-[260px]"
                    />
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        saveEditTag();
                      }}
                      className="p-1 text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors"
                      title="Save"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        cancelEditTag();
                      }}
                      className="p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-md transition-colors"
                      title="Cancel"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              }

              return (
                <span
                  key={tIndex}
                  className={`group inline-flex items-center gap-1.5 rounded-xl font-bold tracking-tight bg-primary/5 text-primary border border-primary/10 hover:border-primary/30 transition-all select-none max-w-full ${
                    isFullBleed ? 'px-3.5 py-1.5 text-sm sm:text-base' : 'px-2.5 py-1 text-xs sm:text-sm'
                  }`}
                >
                  {/* Truncate long tags with title tooltip so long text never blows up container */}
                  <span
                    className="max-w-[240px] sm:max-w-[340px] md:max-w-[420px] truncate cursor-pointer hover:underline underline-offset-2"
                    title={`Click to edit: "${tag}"`}
                    onClick={() => startEditTag(tIndex)}
                  >
                    {tag}
                  </span>

                  {/* Edit Button */}
                  <button
                    type="button"
                    onClick={() => startEditTag(tIndex)}
                    className="text-primary/40 hover:text-primary transition-colors p-0.5 rounded-md hover:bg-primary/10"
                    title="Edit item"
                    aria-label={`Edit ${tag}`}
                  >
                    <Edit2 className="w-3 h-3" />
                  </button>

                  {/* Remove Button */}
                  <button
                    type="button"
                    onClick={() => removeTag(tIndex)}
                    className="text-primary/40 hover:text-rose-600 transition-colors p-0.5 rounded-md hover:bg-rose-50"
                    title={`Remove ${tag}`}
                    aria-label={`Remove ${tag}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {/* Input area: Always clearly visible and prominent at the bottom */}
        <div className="flex items-center gap-2 pt-1 border-t border-gray-100/80">
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={placeholder}
            className={`flex-1 min-w-0 font-medium text-gray-900 outline-none bg-transparent placeholder:text-gray-400 ${
              isFullBleed ? 'px-2 py-2 text-base sm:text-lg' : 'px-1.5 py-1 text-sm'
            }`}
          />
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleClipboardButtonClick}
              className={`${
                isFullBleed ? 'p-2 rounded-xl' : 'p-1.5 rounded-lg'
              } text-gray-500 hover:text-primary hover:bg-primary/5 border border-gray-200/80 hover:border-primary/25 transition-all active:scale-95 shrink-0 cursor-pointer flex items-center justify-center`}
              title="Paste from clipboard"
              aria-label="Paste from clipboard"
            >
              <ClipboardPaste className={isFullBleed ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
            </button>
            {inputValue.trim() && (
              <button
                type="button"
                onClick={() => addTag(inputValue)}
                className={`${
                  isFullBleed ? 'p-2 rounded-xl' : 'p-1.5 rounded-lg'
                } bg-[#0E7850] hover:bg-[#0b6342] text-white transition-all shadow-xs active:scale-95 shrink-0 cursor-pointer flex items-center justify-center`}
                title="Add tag"
                aria-label="Add tag"
              >
                <Plus className={isFullBleed ? 'w-4 h-4' : 'w-3.5 h-3.5'} strokeWidth={2.5} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Error message */}
      {error && (
        <p className={`mt-1.5 text-rose-500 font-bold animate-fade-in ${isFullBleed ? 'text-sm' : 'text-xs'}`}>
          {error}
        </p>
      )}
    </div>
  );
};

export default TagInput;
