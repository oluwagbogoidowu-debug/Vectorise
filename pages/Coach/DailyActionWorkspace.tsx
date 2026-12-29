import React, { useState, useEffect, useRef } from 'react';
import { Sprint, DailyContent } from '../../types';
import { Plus, Trash2, X, Sparkles, Layers, Save, CheckCircle2, ArrowLeft, BookOpen, ListFilter, Youtube, ChevronLeft, ChevronRight, Sliders, Tag, Type as TypeIcon, Upload, RefreshCw, Maximize2, Search } from 'lucide-react';
import { toast } from 'sonner';
import LocalLogo from '../../components/LocalLogo';
import CustomSelect from '../../components/CustomSelect';

import { validateStepPlaceholders, hasAnyInvalidPlaceholdersInContent, togglePlaceholderMode, getHintTokensForContent, getHintTokensForBridgeNote, formatInterpolatedText, compileCumulativeProgressReportNote, compileProgressReportMoveEntries, ProgressReportMoveEntry, handlePlusHintClick, insertHintToken, parseHintVersions, serializeHintVersions, resolveTaskHintForUser, parseStepVersions, serializeStepVersions, getStepVersionValue, updateStepVersionValue, isStepOrSubStepPoll, getAllStepPollOptions, getStepPollLabelOptions, METADATA_FIELDS, getMetadataFields, updateMetadataTokenInPrompt, findMetadataSourceStepAcrossSprints } from '../../src/utils/stepPlaceholderUtils';
import { normalizeMultiTextDailyContent, sprintService } from '../../services/sprintService';
import { extractTextFromDocumentFile, parseSprintCurriculumText, mergeParsedCurriculumIntoSprint } from '../../utils/curriculumDocImporter';
import FullBleedProgressNoteSlide, { ProgressNoteRichContent } from '../../components/FullBleedProgressNoteSlide';

const extractYouTubeId = (url: string): string | null => {
  if (!url) return null;
  const cleanUrl = url.trim();
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = cleanUrl.match(regExp);
  if (match && match[2].length === 11) {
    return match[2];
  }
  if (/^[a-zA-Z0-9_-]{11}$/.test(cleanUrl)) {
    return cleanUrl;
  }
  return null;
};

const parseTimeToSeconds = (timeStr?: string | number): number => {
  if (timeStr === undefined || timeStr === null || timeStr === '') return 0;
  if (typeof timeStr === 'number') return timeStr;
  const str = String(timeStr).trim();
  if (!str) return 0;
  if (str.includes(':')) {
    const parts = str.split(':').map(Number);
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      return parts[0] * 60 + parts[1];
    }
    if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
  }
  const parsed = parseInt(str, 10);
  return isNaN(parsed) ? 0 : parsed;
};

interface DailyActionWorkspaceProps {
  sprint: Sprint | null;
  setSprint: React.Dispatch<React.SetStateAction<Sprint | null>>;
  selectedDay: number;
  setSelectedDay: (day: number) => void;
  onClose: () => void;
  onSaveDraft?: () => Promise<void>;
  saveStatus?: 'idle' | 'saving' | 'saved';
  allCatalogSprints?: Sprint[];
}

export default function DailyActionWorkspace({
  sprint,
  setSprint,
  selectedDay,
  setSelectedDay,
  onClose,
  onSaveDraft,
  saveStatus = 'idle',
  allCatalogSprints,
}: DailyActionWorkspaceProps) {
  const [internalCatalogSprints, setInternalCatalogSprints] = useState<Sprint[]>([]);
  useEffect(() => {
    if (!allCatalogSprints || allCatalogSprints.length === 0) {
      sprintService.getAdminSprints().then((sprints: Sprint[]) => {
        if (sprints && Array.isArray(sprints)) setInternalCatalogSprints(sprints);
      }).catch(() => {});
    }
  }, [allCatalogSprints]);
  const catalogList = allCatalogSprints && allCatalogSprints.length > 0 ? allCatalogSprints : internalCatalogSprints;

  const [advancedGeneralInput, setAdvancedGeneralInput] = useState('');
  const [selectedText, setSelectedText] = useState('');
  const [activeStepIndices, setActiveStepIndices] = useState<Record<number, number>>({});
  const [stepPageOffsetMap, setStepPageOffsetMap] = useState<Record<number, number>>({});
  const [activeLinkSelectorIndex, setActiveLinkSelectorIndex] = useState<number | null>(null);
  const [activeLinkSelectorType, setActiveLinkSelectorType] = useState<'tag' | 'text' | 'poll' | null>(null);
  const [expandedStepEarlierDays, setExpandedStepEarlierDays] = useState<Record<number, boolean>>({});
  const [selectedPollTarget, setSelectedPollTarget] = useState<Record<number, number>>({});
  const [addingCustomOption, setAddingCustomOption] = useState<Record<number, boolean>>({});
  const [lastAssignedField, setLastAssignedField] = useState<string | null>(null);
  const [activeHintTabMap, setActiveHintTabMap] = useState<Record<string, number>>({});
  const [activeStepVersionMap, setActiveStepVersionMap] = useState<Record<string, number>>({});
  const [showHelpSheet, setShowHelpSheet] = useState(false);
  const [fullBleedProgressPreview, setFullBleedProgressPreview] = useState<{ day: number; noteText: string; moveNotes?: ProgressReportMoveEntry[] } | null>(null);
  const [activeSignalEditor, setActiveSignalEditor] = useState<{ dayNum: number; stepIdx: number; lblIndex: number } | null>(null);
  const [signalInputDraft, setSignalInputDraft] = useState('');
  const [activeLabelLinkSelector, setActiveLabelLinkSelector] = useState<{ dayNum: number; stepIdx: number; lblIndex: number } | null>(null);

  // Long press drag reorder state for Action Steps (e.g. 1 2 3 4 5)
  const [dragStepState, setDragStepState] = useState<{
    dayNum: number;
    fromIndex: number;
    currentIndex: number;
    isDragging: boolean;
  } | null>(null);

  const stepPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const stepStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const stepButtonsContainerRef = useRef<{ [dayNum: number]: HTMLDivElement | null }>({});
  const curriculumImportInputRef = useRef<HTMLInputElement>(null);
  const [isImportingCurriculum, setIsImportingCurriculum] = useState(false);

  // Load from database/sprint or fallback to local storage
  useEffect(() => {
    if (sprint) {
      if (sprint.curriculumSource !== undefined) {
        if (sprint.curriculumSource !== advancedGeneralInput) {
          setAdvancedGeneralInput(sprint.curriculumSource || '');
        }
      } else {
        const saved = localStorage.getItem(`curriculum_source_${sprint.id || 'temp'}`);
        if (saved) {
          setAdvancedGeneralInput(saved);
          setSprint(prev => prev ? { ...prev, curriculumSource: saved } : null);
        }
      }
    }
  }, [sprint?.id, sprint?.curriculumSource]);

  const handleGeneralInputChange = (val: string) => {
    setAdvancedGeneralInput(val);
    setSprint(prev => {
      if (!prev) return null;
      return { ...prev, curriculumSource: val };
    });
    localStorage.setItem(`curriculum_source_${sprint?.id || 'temp'}`, val);
  };

  const applyParsedCurriculumText = (rawText: string, source: 'upload' | 'sync') => {
    const parsed = parseSprintCurriculumText(rawText, selectedDay || 1);
    const syncedText = parsed.normalizedText || rawText;

    setAdvancedGeneralInput(syncedText);
    localStorage.setItem(`curriculum_source_${sprint?.id || 'temp'}`, syncedText);

    if (parsed.moves.length === 0) {
      setSprint(prev => (prev ? { ...prev, curriculumSource: syncedText } : null));
      toast.error(
        source === 'upload'
          ? 'Document text synced, but no Move or Action Step headings were found.'
          : 'No Move or Action Step structure detected to sync.'
      );
      return;
    }

    setSprint(prev =>
      prev ? mergeParsedCurriculumIntoSprint(prev, parsed, { syncText: true }) : null
    );

    setActiveStepIndices(prev => {
      const next = { ...prev };
      parsed.moves.forEach(m => {
        next[m.day] = 0;
      });
      return next;
    });
    setActiveStepVersionMap({});
    setSelectedDay(parsed.moves[0].day);

    const moveLabel =
      parsed.moves.length === 1 ? `Move ${parsed.moves[0].day}` : `${parsed.moves.length} Moves`;
    const stepCount = parsed.moves.reduce((sum, m) => sum + m.steps.length, 0);
    toast.success(
      `Synced ${moveLabel}${stepCount > 0 ? ` (${stepCount} action steps)` : ''} from text.`
    );
  };

  const handleImportCurriculumFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsImportingCurriculum(true);
    try {
      const extractedText = await extractTextFromDocumentFile(file);
      applyParsedCurriculumText(extractedText, 'upload');
    } catch (err: any) {
      console.error('Curriculum import failed:', err);
      toast.error(err?.message || 'Could not read this document.');
    } finally {
      setIsImportingCurriculum(false);
    }
  };

  const handleTextareaSelect = (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    const target = e.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    if (start !== end) {
      const selected = target.value.substring(start, end).trim();
      if (selected.length > 0) {
        setSelectedText(selected);
      }
    }
  };

  const getDailyContentForDay = (dayNum: number): DailyContent => {
    if (!sprint) return { day: dayNum, lessonText: '', taskPrompt: '', taskPrompts: ['', '', ''], taskHints: [] };
    const rawContent = (Array.isArray(sprint.dailyContent) ? sprint.dailyContent.find(c => c.day === dayNum) : undefined) || {
      day: dayNum, lessonText: '', taskPrompt: '', taskPrompts: ['', '', ''], taskHints: []
    };
    const content = normalizeMultiTextDailyContent(rawContent);
    
    const safePrompts = Array.isArray((content as any).taskPrompts) && (content as any).taskPrompts.length > 0
      ? (content as any).taskPrompts
      : [content.taskPrompt || '', '', ''];
      
    const paddedPrompts = [...safePrompts];
    while (paddedPrompts.length < 3) paddedPrompts.push('');

    const safeHints = Array.isArray((content as any).taskHints) ? (content as any).taskHints : [];
    const safeNotes = Array.isArray((content as any).taskNotes) ? (content as any).taskNotes : [];
    const safeTagNotes = Array.isArray((content as any).taskTagNotes) ? (content as any).taskTagNotes : [];
    const safeFootnotes = Array.isArray((content as any).taskFootnotes) ? (content as any).taskFootnotes : [];
    const safeThoughts = Array.isArray((content as any).taskThoughts) ? (content as any).taskThoughts : [];
    const safeFills = Array.isArray((content as any).taskFills) ? (content as any).taskFills : [];
    const safeResearchPrompts = Array.isArray((content as any).taskResearchPrompts) ? (content as any).taskResearchPrompts : [];
    const safePollMultiSelect = Array.isArray((content as any).taskPollMultiSelect) ? (content as any).taskPollMultiSelect : [];
    const safePollArrange = Array.isArray((content as any).taskPollArrange) ? (content as any).taskPollArrange : [];
    const safePollAdd = Array.isArray((content as any).taskPollAdd) ? (content as any).taskPollAdd : [];
    const safePollEditable = Array.isArray((content as any).taskPollEditable) ? (content as any).taskPollEditable : [];
    const safePollAddTag = Array.isArray((content as any).taskPollAddTag) ? (content as any).taskPollAddTag : [];
    const safePollLabelEnabled = Array.isArray((content as any).taskPollLabelEnabled) ? (content as any).taskPollLabelEnabled : [];
    const safePollLabelOptions = Array.isArray((content as any).taskPollLabelOptions) ? (content as any).taskPollLabelOptions : [];
    const safeMetadataEnabled = Array.isArray((content as any).taskMetadataEnabled) ? (content as any).taskMetadataEnabled : [];
    const safeMetadataConfigs = Array.isArray((content as any).taskMetadataConfigs) ? (content as any).taskMetadataConfigs : [];
    const safePrerequisiteEnabled = Array.isArray((content as any).taskPrerequisiteEnabled) ? (content as any).taskPrerequisiteEnabled : [];
    const safePrerequisiteConfigs = Array.isArray((content as any).taskPrerequisiteConfigs) ? (content as any).taskPrerequisiteConfigs : [];
    const safeMultiTextLabels = Array.isArray((content as any).taskMultiTextLabels) ? (content as any).taskMultiTextLabels : [];
    const safeMultiTextSignals = Array.isArray((content as any).taskMultiTextSignals) ? (content as any).taskMultiTextSignals : [];
    const safeMultiTextTags = Array.isArray((content as any).taskMultiTextTags) ? (content as any).taskMultiTextTags : [];
    const safeMultiTextLinks = Array.isArray((content as any).taskMultiTextLinks) ? (content as any).taskMultiTextLinks : [];

    return {
        ...content,
        taskPrompts: paddedPrompts,
        taskHints: safeHints,
        taskNotes: safeNotes,
        taskTagNotes: safeTagNotes,
        taskFootnotes: safeFootnotes,
        
        taskFills: safeFills,
        taskResearchPrompts: safeResearchPrompts,
        taskPollMultiSelect: safePollMultiSelect,
        taskPollArrange: safePollArrange,
        taskPollAdd: safePollAdd,
        taskPollEditable: safePollEditable,
        taskPollAddTag: safePollAddTag,
        taskPollLabelEnabled: safePollLabelEnabled,
        taskPollLabelOptions: safePollLabelOptions,
        taskMetadataEnabled: safeMetadataEnabled,
        taskMetadataConfigs: safeMetadataConfigs,
        taskPrerequisiteEnabled: safePrerequisiteEnabled,
        taskPrerequisiteConfigs: safePrerequisiteConfigs,
        taskMultiTextLabels: safeMultiTextLabels,
        taskMultiTextSignals: safeMultiTextSignals,
        taskMultiTextTags: safeMultiTextTags,
        taskMultiTextLinks: safeMultiTextLinks,
        taskInputTypes: Array.isArray((content as any).taskInputTypes) ? (content as any).taskInputTypes : paddedPrompts.map(() => 'text'),
        taskSpread: Array.isArray((content as any).taskSpread) ? (content as any).taskSpread : [],
        taskLinkedToNext: Array.isArray((content as any).taskLinkedToNext) ? (content as any).taskLinkedToNext : [],
        taskLinkedSources: Array.isArray((content as any).taskLinkedSources) ? (content as any).taskLinkedSources : []
    } as any;
  };

  const handleAddStepForDay = (dayNum: number) => {
    setSprint(prev => {
      if (!prev) return null;
      const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === dayNum) : -1;
      let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
      
      const dayContent = existingContentIndex >= 0 ? updatedDailyContent[existingContentIndex] : {
        day: dayNum, lessonText: '', taskPrompt: '', taskPrompts: ['', '', '']
      };
      
      const currentPrompts = Array.isArray(dayContent.taskPrompts) ? [...dayContent.taskPrompts] : [dayContent.taskPrompt || '', '', ''];
      currentPrompts.push('');
      
      const currentTypes = Array.isArray(dayContent.taskInputTypes) ? [...dayContent.taskInputTypes] : Array(currentPrompts.length - 1).fill('text');
      currentTypes.push('text');

      const currentHints = Array.isArray(dayContent.taskHints) ? [...dayContent.taskHints] : [];
      while (currentHints.length < currentPrompts.length) currentHints.push(null as any);

      const currentNotes = Array.isArray(dayContent.taskNotes) ? [...dayContent.taskNotes] : [];
      while (currentNotes.length < currentPrompts.length) currentNotes.push(null as any);

      const currentFootnotes = Array.isArray(dayContent.taskFootnotes) ? [...dayContent.taskFootnotes] : [];
      while (currentFootnotes.length < currentPrompts.length) currentFootnotes.push(null as any);

      const currentFills = Array.isArray(dayContent.taskFills) ? [...dayContent.taskFills] : [];
      while (currentFills.length < currentPrompts.length) currentFills.push(null as any);

      const currentResearchPrompts = Array.isArray(dayContent.taskResearchPrompts) ? [...dayContent.taskResearchPrompts] : [];
      while (currentResearchPrompts.length < currentPrompts.length) currentResearchPrompts.push(null as any);

      const currentPollLinks = Array.isArray(dayContent.taskPollOptionLinks) ? [...dayContent.taskPollOptionLinks] : [];
      while (currentPollLinks.length < currentPrompts.length) currentPollLinks.push(null as any);

      if (existingContentIndex >= 0) {
        updatedDailyContent[existingContentIndex] = {
          ...dayContent,
          taskPrompts: currentPrompts,
          taskInputTypes: currentTypes,
          taskHints: currentHints,
          taskNotes: currentNotes,
          taskFootnotes: currentFootnotes,
          
          taskFills: currentFills,
          taskResearchPrompts: currentResearchPrompts,
          taskPollOptionLinks: currentPollLinks
        };
      } else {
        updatedDailyContent.push({
          day: dayNum,
          lessonText: '',
          taskPrompt: '',
          taskPrompts: currentPrompts,
          taskInputTypes: currentTypes,
          taskHints: currentHints,
          taskNotes: currentNotes,
          taskFootnotes: currentFootnotes,
          
          taskPollOptionLinks: currentPollLinks
        });
      }
      return { ...prev, dailyContent: updatedDailyContent };
    });
  };

  const handleRemoveStepForDay = (dayNum: number, index: number) => {
    setSprint(prev => {
      if (!prev) return null;
      const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === dayNum) : -1;
      if (existingContentIndex < 0) return prev;
      let updatedDailyContent = [...prev.dailyContent];
      const dayContent = normalizeMultiTextDailyContent(updatedDailyContent[existingContentIndex]);

      const currentPrompts = Array.isArray(dayContent.taskPrompts) ? [...dayContent.taskPrompts] : [];
      if (currentPrompts.length <= 1) return prev; // Keep at least 1 step

      const spliceArr = (arr: any[] | undefined) => {
        if (!Array.isArray(arr)) return arr;
        const copy = [...arr];
        if (copy.length > index) copy.splice(index, 1);
        return copy;
      };

      currentPrompts.splice(index, 1);

      updatedDailyContent[existingContentIndex] = {
        ...dayContent,
        taskPrompts: currentPrompts,
        taskInputTypes: spliceArr(dayContent.taskInputTypes),
        taskHints: spliceArr(dayContent.taskHints),
        taskNotes: spliceArr(dayContent.taskNotes),
        taskTagNotes: spliceArr(dayContent.taskTagNotes),
        taskTagNoteActive: spliceArr(dayContent.taskTagNoteActive),
        taskFootnotes: spliceArr(dayContent.taskFootnotes),
        taskFills: spliceArr(dayContent.taskFills),
        taskResearchPrompts: spliceArr(dayContent.taskResearchPrompts),
        taskVideos: spliceArr(dayContent.taskVideos),
        taskPollOptionLinks: spliceArr(dayContent.taskPollOptionLinks),
        taskMultiTextLabels: spliceArr(dayContent.taskMultiTextLabels),
        taskMultiTextSignals: spliceArr(dayContent.taskMultiTextSignals),
        taskMultiTextTags: spliceArr(dayContent.taskMultiTextTags),
        taskMultiTextLinks: spliceArr(dayContent.taskMultiTextLinks),
        taskPollOptions: spliceArr(dayContent.taskPollOptions as any),
        taskPollMultiSelect: spliceArr(dayContent.taskPollMultiSelect),
        taskPollArrange: spliceArr(dayContent.taskPollArrange),
        taskPollAdd: spliceArr(dayContent.taskPollAdd),
        taskPollEditable: spliceArr(dayContent.taskPollEditable),
        taskPollAddTag: spliceArr(dayContent.taskPollAddTag),
        taskPollLabelEnabled: spliceArr(dayContent.taskPollLabelEnabled),
        taskPollLabelOptions: spliceArr(dayContent.taskPollLabelOptions),
        taskMetadataEnabled: spliceArr(dayContent.taskMetadataEnabled),
        taskMetadataConfigs: spliceArr(dayContent.taskMetadataConfigs),
        taskPrerequisiteEnabled: spliceArr(dayContent.taskPrerequisiteEnabled),
        taskPrerequisiteConfigs: spliceArr(dayContent.taskPrerequisiteConfigs),
        taskSpread: spliceArr(dayContent.taskSpread),
        taskLinkedToNext: spliceArr(dayContent.taskLinkedToNext),
        taskLinkedSources: spliceArr(dayContent.taskLinkedSources),
      };

      return { ...prev, dailyContent: updatedDailyContent };
    });

    setActiveStepIndices(prev => ({ ...prev, [dayNum]: Math.max(0, (prev[dayNum] || 0) - 1) }));
  };

  const triggerHaptic = (pattern: number | number[]) => {
    if (typeof window !== 'undefined' && window.navigator && window.navigator.vibrate) {
      try {
        window.navigator.vibrate(pattern);
      } catch (e) {
        // Haptics not available or supported
      }
    }
  };

  const handleReorderStepsForDay = (dayNum: number, fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;

    setSprint(prev => {
      if (!prev) return null;
      const existingIndex = Array.isArray(prev.dailyContent)
        ? prev.dailyContent.findIndex(c => c.day === dayNum)
        : -1;
      if (existingIndex < 0) return prev;

      const updatedDailyContent = [...prev.dailyContent];
      const dayContent = { ...updatedDailyContent[existingIndex] };

      const reorderArr = <T,>(arr: T[] | undefined): T[] | undefined => {
        if (!Array.isArray(arr) || arr.length === 0) return arr;
        const maxIdx = Math.max(fromIndex, toIndex);
        const copy = [...arr];
        while (copy.length <= maxIdx) {
          copy.push(undefined as any);
        }
        const [item] = copy.splice(fromIndex, 1);
        copy.splice(toIndex, 0, item);
        return copy;
      };

      dayContent.taskPrompts = reorderArr(dayContent.taskPrompts);
      dayContent.taskInputTypes = reorderArr(dayContent.taskInputTypes);
      dayContent.taskHints = reorderArr(dayContent.taskHints);
      dayContent.taskNotes = reorderArr(dayContent.taskNotes);
      dayContent.taskTagNotes = reorderArr(dayContent.taskTagNotes);
      dayContent.taskTagNoteActive = reorderArr(dayContent.taskTagNoteActive);
      dayContent.taskFootnotes = reorderArr(dayContent.taskFootnotes);
      dayContent.taskFills = reorderArr(dayContent.taskFills);
      dayContent.taskResearchPrompts = reorderArr(dayContent.taskResearchPrompts);
      dayContent.taskVideos = reorderArr(dayContent.taskVideos);
      dayContent.taskPollOptionLinks = reorderArr(dayContent.taskPollOptionLinks);
      dayContent.taskMultiTextLabels = reorderArr(dayContent.taskMultiTextLabels);
      dayContent.taskMultiTextSignals = reorderArr(dayContent.taskMultiTextSignals);
      dayContent.taskMultiTextTags = reorderArr(dayContent.taskMultiTextTags);
      dayContent.taskMultiTextLinks = reorderArr(dayContent.taskMultiTextLinks);
      dayContent.taskPollOptions = reorderArr(dayContent.taskPollOptions as any);
      if ((dayContent as any).taskTags) {
        (dayContent as any).taskTags = reorderArr((dayContent as any).taskTags);
      }
      dayContent.taskPollMultiSelect = reorderArr(dayContent.taskPollMultiSelect);
      dayContent.taskPollArrange = reorderArr(dayContent.taskPollArrange);
      dayContent.taskPollAdd = reorderArr(dayContent.taskPollAdd);
      dayContent.taskPollEditable = reorderArr(dayContent.taskPollEditable);
      dayContent.taskPollAddTag = reorderArr(dayContent.taskPollAddTag);
      dayContent.taskPollLabelEnabled = reorderArr(dayContent.taskPollLabelEnabled);
      dayContent.taskPollLabelOptions = reorderArr(dayContent.taskPollLabelOptions);
      dayContent.taskMetadataEnabled = reorderArr(dayContent.taskMetadataEnabled);
      dayContent.taskMetadataConfigs = reorderArr(dayContent.taskMetadataConfigs);
      dayContent.taskPrerequisiteEnabled = reorderArr(dayContent.taskPrerequisiteEnabled);
      dayContent.taskPrerequisiteConfigs = reorderArr(dayContent.taskPrerequisiteConfigs);
      dayContent.taskSpread = reorderArr(dayContent.taskSpread);
      dayContent.taskLinkedToNext = reorderArr(dayContent.taskLinkedToNext);
      dayContent.taskLinkedSources = reorderArr(dayContent.taskLinkedSources);

      updatedDailyContent[existingIndex] = dayContent;
      return { ...prev, dailyContent: updatedDailyContent };
    });

    setActiveStepIndices(prev => ({ ...prev, [dayNum]: toIndex }));
  };

  const handleStepPointerDown = (dayNum: number, index: number, e: React.TouchEvent | React.MouseEvent) => {
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
    stepStartPosRef.current = { x: clientX, y: clientY };

    if (stepPressTimerRef.current) clearTimeout(stepPressTimerRef.current);

    stepPressTimerRef.current = setTimeout(() => {
      setDragStepState({
        dayNum,
        fromIndex: index,
        currentIndex: index,
        isDragging: true
      });
      triggerHaptic([50]);
    }, 300);
  };

  useEffect(() => {
    if (!dragStepState || !dragStepState.isDragging) return;

    const onPointerMove = (e: TouchEvent | MouseEvent) => {
      const dayNum = dragStepState.dayNum;
      const clientX = 'touches' in e ? (e as TouchEvent).touches[0].clientX : (e as MouseEvent).clientX;
      const clientY = 'touches' in e ? (e as TouchEvent).touches[0].clientY : (e as MouseEvent).clientY;

      if (stepStartPosRef.current && (!dragStepState || !dragStepState.isDragging)) {
        const dist = Math.hypot(clientX - stepStartPosRef.current.x, clientY - stepStartPosRef.current.y);
        if (dist > 8 && stepPressTimerRef.current) {
          clearTimeout(stepPressTimerRef.current);
          stepPressTimerRef.current = null;
        }
      }

      const container = stepButtonsContainerRef.current[dayNum];
      if (container) {
        if (e.cancelable) e.preventDefault();
        const rect = container.getBoundingClientRect();
        const relativeX = clientX - rect.left;

        const dayContent = sprint?.dailyContent?.find(c => c.day === dayNum);
        const totalSteps = dayContent?.taskPrompts?.length || 1;

        const stepWidth = rect.width / totalSteps;
        const targetIdx = Math.max(0, Math.min(totalSteps - 1, Math.floor(relativeX / stepWidth)));

        if (targetIdx !== dragStepState.currentIndex) {
          setDragStepState(prev => prev ? { ...prev, currentIndex: targetIdx } : null);
          triggerHaptic(25);
        }
      }
    };

    const onPointerUp = () => {
      if (stepPressTimerRef.current) {
        clearTimeout(stepPressTimerRef.current);
        stepPressTimerRef.current = null;
      }

      if (dragStepState && dragStepState.isDragging) {
        if (dragStepState.fromIndex !== dragStepState.currentIndex) {
          handleReorderStepsForDay(dragStepState.dayNum, dragStepState.fromIndex, dragStepState.currentIndex);
          triggerHaptic([30, 30, 30]);
        }
        setDragStepState(null);
      }
    };

    window.addEventListener('mousemove', onPointerMove);
    window.addEventListener('mouseup', onPointerUp);
    window.addEventListener('touchmove', onPointerMove, { passive: false });
    window.addEventListener('touchend', onPointerUp);
    window.addEventListener('touchcancel', onPointerUp);

    return () => {
      window.removeEventListener('mousemove', onPointerMove);
      window.removeEventListener('mouseup', onPointerUp);
      window.removeEventListener('touchmove', onPointerMove);
      window.removeEventListener('touchend', onPointerUp);
      window.removeEventListener('touchcancel', onPointerUp);
    };
  }, [dragStepState, sprint]);

  const updateFieldForDay = (dayNum: number, field: keyof DailyContent, value: any) => {
    setSprint(prev => {
      if (!prev) return null;
      const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === dayNum) : -1;
      let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
      
      if (existingContentIndex >= 0) {
        updatedDailyContent[existingContentIndex] = {
          ...updatedDailyContent[existingContentIndex],
          [field]: value
        };
      } else {
        updatedDailyContent.push({
          day: dayNum,
          lessonText: '',
          taskPrompt: '',
          [field]: value
        } as any);
      }
      return { ...prev, dailyContent: updatedDailyContent };
    });
  };

  const handleTaskPromptChange = (dayNum: number, index: number, value: string) => {
    const dayContent = getDailyContentForDay(dayNum);
    const prompts = [...(dayContent.taskPrompts || ['', '', ''])];
    while (prompts.length <= index) prompts.push('');
    prompts[index] = value;
    updateFieldForDay(dayNum, 'taskPrompts', prompts);
  };

  const handleTaskNoteChange = (dayNum: number, index: number, value: string | null) => {
    const dayContent = getDailyContentForDay(dayNum);
    const notes = [...(dayContent.taskNotes || [])];
    while (notes.length <= index) notes.push(null as any);
    notes[index] = value as any;
    updateFieldForDay(dayNum, 'taskNotes', notes);
  };

  const handleTaskHintChange = (dayNum: number, index: number, value: string | null) => {
    const dayContent = getDailyContentForDay(dayNum);
    const hints = [...(dayContent.taskHints || [])];
    while (hints.length <= index) hints.push(null as any);
    hints[index] = value as any;
    updateFieldForDay(dayNum, 'taskHints', hints);
  };

  const handleTaskFootnoteChange = (dayNum: number, index: number, value: string | null) => {
    const dayContent = getDailyContentForDay(dayNum);
    const footnotes = [...(dayContent.taskFootnotes || [])];
    while (footnotes.length <= index) footnotes.push(null as any);
    footnotes[index] = value as any;
    updateFieldForDay(dayNum, 'taskFootnotes', footnotes);
  };

  
  
  const handleTaskAskAiChange = (dayNum: number, index: number, value: string | null) => {
    const dayContent = getDailyContentForDay(dayNum);
    const askAis = [...(dayContent.taskAskAis || [])];
    while (askAis.length <= index) askAis.push(null as any);
    askAis[index] = value as any;
    updateFieldForDay(dayNum, 'taskAskAis', askAis);
  };

  const handleTaskFillChange = (dayNum: number, index: number, value: string | null) => {
    const dayContent = getDailyContentForDay(dayNum);
    const fills = [...(dayContent.taskFills || [])];
    while (fills.length <= index) fills.push(null as any);
    fills[index] = value as any;
    updateFieldForDay(dayNum, 'taskFills', fills);
  };

  const handleTaskResearchPromptChange = (dayNum: number, index: number, value: string | null) => {
    const dayContent = getDailyContentForDay(dayNum);
    const researchPrompts = [...(dayContent.taskResearchPrompts || [])];
    while (researchPrompts.length <= index) researchPrompts.push(null as any);
    researchPrompts[index] = value as any;
    updateFieldForDay(dayNum, 'taskResearchPrompts', researchPrompts);
  };

  const handleTaskVideoChange = (dayNum: number, index: number, value: { url: string; start?: string | number; end?: string | number } | null) => {
    const dayContent = getDailyContentForDay(dayNum);
    const videos = [...(dayContent.taskVideos || [])];
    while (videos.length <= index) videos.push(null as any);
    videos[index] = value as any;
    updateFieldForDay(dayNum, 'taskVideos', videos);
  };

  const handleTaskPromptTypeChange = (dayNum: number, index: number, value: 'text' | 'tags' | 'poll' | 'mark' | 'none') => {
    if ((value === 'none' || value === 'mark') && activeLinkSelectorIndex === index && selectedDay === dayNum) {
      setActiveLinkSelectorIndex(null);
    }
    const stepVerKey = `${dayNum}-${index}`;
    const activeVerIdx = activeStepVersionMap[stepVerKey] || 0;

    setSprint(prev => {
      if (!prev) return null;
      const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === dayNum) : -1;
      let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
      const currentDC: DailyContent = existingContentIndex >= 0
        ? updatedDailyContent[existingContentIndex]
        : { day: dayNum, lessonText: '', taskPrompt: '' };

      const types = [...(currentDC.taskInputTypes || [])];
      while (types.length <= index) types.push('text');
      const rawType = types[index] || 'text';
      types[index] = updateStepVersionValue(rawType, activeVerIdx, value) as any;

      let currentLinked = [...(currentDC.taskLinkedToNext || [])];
      let currentSources = Array.isArray(currentDC.taskLinkedSources)
        ? currentDC.taskLinkedSources.map(s => (Array.isArray(s) ? [...s] : []))
        : [];
      let currentSpread = Array.isArray(currentDC.taskSpread) ? [...currentDC.taskSpread] : [];
      let currentPollLinks = Array.isArray(currentDC.taskPollOptionLinks) ? [...currentDC.taskPollOptionLinks] : [];

      const padSpreadPreservingTags = (arr: (boolean | null | undefined)[], targetIdx: number) => {
        while (arr.length <= targetIdx) {
          const padIdx = arr.length;
          const padVerIdx = activeStepVersionMap[`${dayNum}-${padIdx}`] || 0;
          const padType = getStepVersionValue(types[padIdx] || 'text', padVerIdx, 'text').trim().toLowerCase();
          const padHasIncoming =
            (padIdx > 0 && Boolean(currentLinked[padIdx - 1])) ||
            (Array.isArray(currentSources[padIdx]) && currentSources[padIdx].length > 0);
          arr.push(padType === 'tags' && padHasIncoming ? true : false);
        }
      };

      const updatedStepVersions = parseStepVersions(types[index]).map(v => v.trim().toLowerCase());
      const updatedHasTagsVersion = updatedStepVersions.includes('tags');
      if (!updatedHasTagsVersion && currentLinked.length > index) {
        currentLinked[index] = false;
      }

      if (value === 'none' || value === 'mark') {
        while (currentSources.length <= index) currentSources.push([]);
        currentSources[index] = [];
        if (index > 0 && currentLinked.length > index - 1) {
          currentLinked[index - 1] = false;
        }
        padSpreadPreservingTags(currentSpread, index);
        currentSpread[index] = false;
        if (currentPollLinks.length > index) {
          currentPollLinks[index] = undefined;
        }
      } else if (value === 'tags') {
        const hasIncoming = (index > 0 && Boolean(currentLinked[index - 1])) || (Array.isArray(currentSources[index]) && currentSources[index].length > 0);
        padSpreadPreservingTags(currentSpread, index);
        currentSpread[index] = hasIncoming ? true : false;
      } else if (value === 'text') {
        if (currentSpread.length > index && currentSpread[index] === true) {
          const prevEffType = getStepVersionValue(rawType, activeVerIdx, 'text').trim().toLowerCase();
          if (prevEffType !== 'text' && prevEffType !== '') {
            currentSpread[index] = false;
          }
        }
      }

      for (let i = 0; i < types.length; i++) {
        const versionsForI = parseStepVersions(types[i] || 'text').map(v => (v || 'text').trim().toLowerCase());
        const hasTagsVer = versionsForI.includes('tags');
        const allNonInput = versionsForI.length > 0 && versionsForI.every(v => v === 'none' || v === 'mark' || v === 'note');
        if (!hasTagsVer && currentLinked.length > i) {
          currentLinked[i] = false;
        }
        if (allNonInput) {
          currentSources = currentSources.map(sources =>
            Array.isArray(sources) ? sources.filter(srcIdx => srcIdx !== i) : []
          );
        }
      }

      const updatedEntry: DailyContent = {
        ...currentDC,
        taskInputTypes: types,
        taskLinkedToNext: currentLinked,
        taskLinkedSources: currentSources,
        taskSpread: currentSpread,
        taskPollOptionLinks: currentPollLinks
      };

      if (existingContentIndex >= 0) {
        updatedDailyContent[existingContentIndex] = updatedEntry;
      } else {
        updatedDailyContent.push(updatedEntry);
      }

      return { ...prev, dailyContent: updatedDailyContent };
    });
  };

  const handleTaskMultiTextLabelsChange = (dayNum: number, index: number, value: string[] | null) => {
    const dayContent = getDailyContentForDay(dayNum);
    const labels = [...(dayContent.taskMultiTextLabels || [])];
    while (labels.length <= index) labels.push([]);
    labels[index] = value as any;
    updateFieldForDay(dayNum, 'taskMultiTextLabels', labels);
  };

  const handleTaskMultiTextSignalsChange = (dayNum: number, index: number, lblIndex: number, signals: string[]) => {
    const dayContent = getDailyContentForDay(dayNum);
    let allSignals = Array.isArray(dayContent.taskMultiTextSignals) ? [...dayContent.taskMultiTextSignals] : [];
    while (allSignals.length <= index) allSignals.push([]);
    let stepSignals = Array.isArray(allSignals[index]) ? [...allSignals[index]] : [];
    while (stepSignals.length <= lblIndex) stepSignals.push([]);
    stepSignals[lblIndex] = signals;
    allSignals[index] = stepSignals;
    updateFieldForDay(dayNum, 'taskMultiTextSignals', allSignals);
  };

  const handleTaskMultiTextTagsChange = (dayNum: number, index: number, lblIndex: number, tags: string[]) => {
    const dayContent = getDailyContentForDay(dayNum);
    let allTags = Array.isArray(dayContent.taskMultiTextTags) ? [...dayContent.taskMultiTextTags] : [];
    while (allTags.length <= index) allTags.push([]);
    let stepTags = Array.isArray(allTags[index]) ? [...allTags[index]] : [];
    while (stepTags.length <= lblIndex) stepTags.push([]);
    stepTags[lblIndex] = tags;
    allTags[index] = stepTags;
    updateFieldForDay(dayNum, 'taskMultiTextTags', allTags);
  };

  const handleTaskMultiTextLinksChange = (dayNum: number, index: number, lblIndex: number, link: string | null) => {
    const dayContent = getDailyContentForDay(dayNum);
    let allLinks = Array.isArray(dayContent.taskMultiTextLinks) ? [...dayContent.taskMultiTextLinks] : [];
    while (allLinks.length <= index) allLinks.push([]);
    let stepLinks = Array.isArray(allLinks[index]) ? [...allLinks[index]] : [];
    while (stepLinks.length <= lblIndex) stepLinks.push(null);
    stepLinks[lblIndex] = link;
    allLinks[index] = stepLinks;
    updateFieldForDay(dayNum, 'taskMultiTextLinks', allLinks);
  };

  const formatMultiTextLinkName = (linkId: string | null | undefined): string => {
    if (!linkId) return '';
    if (linkId.startsWith('step')) {
      if (linkId.includes(':poll')) {
        const parts = linkId.split(':');
        const stepIdx = parseInt(parts[0].replace('step', ''), 10);
        const pollNum = parts[1].replace('poll ', '');
        return `Step ${stepIdx + 1} (Option ${pollNum})`;
      }
      const stepIdx = parseInt(linkId.replace('step', ''), 10);
      return `Step ${stepIdx + 1}`;
    }
    if (linkId.startsWith('prev-')) {
      const parts = linkId.split('-');
      return `Move ${parts[1]} - Step ${parseInt(parts[2], 10) + 1}`;
    }
    return String(linkId);
  };

  const getAvailableMultiTextLinkOptions = (dNum: number, stepIdx: number) => {
    const options: { id: string; label: string }[] = [];
    const currentDayContent = getDailyContentForDay(dNum);
    
    // 1. Preceding steps on today's move
    const prompts = currentDayContent.taskPrompts || [];
    prompts.forEach((_, sIdx) => {
      if (sIdx >= stepIdx) return;
      const type = currentDayContent.taskInputTypes?.[sIdx] || 'text';
      if (type === 'tags') {
        options.push({ id: `step${sIdx}`, label: `Step ${sIdx + 1} (Tags)` });
      } else if (type === 'poll') {
        options.push({ id: `step${sIdx}`, label: `Step ${sIdx + 1} (Poll Choice)` });
        const pollOpts = getAllStepPollOptions(currentDayContent, sIdx).filter(Boolean);
        pollOpts.forEach((opt, oIdx) => {
          options.push({ id: `step${sIdx}:poll ${oIdx + 1}`, label: `Step ${sIdx + 1}: Option ${oIdx + 1} ("${opt}")` });
        });
      } else {
        options.push({ id: `step${sIdx}`, label: `Step ${sIdx + 1}` });
      }
    });

    // 2. Preceding days
    if (dNum > 1 && Array.isArray(sprint?.dailyContent)) {
      for (let d = 1; d < dNum; d++) {
        const prevDC = sprint.dailyContent.find(c => c.day === d);
        if (prevDC && Array.isArray(prevDC.taskPrompts)) {
          prevDC.taskPrompts.forEach((_, sIdx) => {
            const type = prevDC.taskInputTypes?.[sIdx] || 'text';
            const encodedVal = `prev-${d}-${sIdx}`;
            if (type === 'tags') {
              options.push({ id: encodedVal, label: `Move ${d} - Step ${sIdx + 1} (Tags)` });
            } else if (type === 'poll') {
              options.push({ id: encodedVal, label: `Move ${d} - Step ${sIdx + 1} (Poll Choice)` });
            } else {
              options.push({ id: encodedVal, label: `Move ${d} - Step ${sIdx + 1}` });
            }
          });
        }
      }
    }

    return options;
  };

  const handleTogglePollMultiSelect = (dayNum: number, index: number) => {
    const dayContent = getDailyContentForDay(dayNum);
    const multi = [...(dayContent.taskPollMultiSelect || [])];
    while (multi.length <= index) multi.push(false);
    multi[index] = !multi[index];
    updateFieldForDay(dayNum, 'taskPollMultiSelect', multi);
  };

  const handleTogglePollArrange = (dayNum: number, index: number) => {
    const dayContent = getDailyContentForDay(dayNum);
    const arrange = [...(dayContent.taskPollArrange || [])];
    while (arrange.length <= index) arrange.push(false);
    arrange[index] = !arrange[index];
    updateFieldForDay(dayNum, 'taskPollArrange', arrange);
  };

  const handleTogglePollEditable = (dayNum: number, index: number) => {
    const dayContent = getDailyContentForDay(dayNum);
    const editArr = [...(dayContent.taskPollEditable || [])];
    while (editArr.length <= index) editArr.push(false);
    editArr[index] = !editArr[index];
    updateFieldForDay(dayNum, 'taskPollEditable', editArr);
  };

  const handleTogglePollAddTag = (dayNum: number, index: number) => {
    const dayContent = getDailyContentForDay(dayNum);
    const addTagArr = [...(dayContent.taskPollAddTag || [])];
    while (addTagArr.length <= index) addTagArr.push(false);
    addTagArr[index] = !addTagArr[index];
    updateFieldForDay(dayNum, 'taskPollAddTag', addTagArr);
  };

  const handleTogglePollLabel = (dayNum: number, index: number) => {
    const dayContent = getDailyContentForDay(dayNum);
    const lblArr = [...(dayContent.taskPollLabelEnabled || [])];
    while (lblArr.length <= index) lblArr.push(false);
    lblArr[index] = !lblArr[index];
    updateFieldForDay(dayNum, 'taskPollLabelEnabled', lblArr);
  };

  const handleTaskPollLabelOptionChange = (dayNum: number, index: number, labelIndex: number, value: string) => {
    const dayContent = getDailyContentForDay(dayNum);
    const allOpts = [...(dayContent.taskPollLabelOptions || [])];
    while (allOpts.length <= index) allOpts.push(JSON.stringify(['', '', '', '']));
    const currentLabels = getStepPollLabelOptions(dayContent, index, false);
    currentLabels[labelIndex] = value;
    allOpts[index] = JSON.stringify(currentLabels);
    updateFieldForDay(dayNum, 'taskPollLabelOptions', allOpts);
  };

  const handleAddPollLabelOption = (dayNum: number, index: number) => {
    const dayContent = getDailyContentForDay(dayNum);
    const allOpts = [...(dayContent.taskPollLabelOptions || [])];
    while (allOpts.length <= index) allOpts.push(JSON.stringify(['', '', '', '']));
    const currentLabels = getStepPollLabelOptions(dayContent, index, false);
    currentLabels.push('');
    allOpts[index] = JSON.stringify(currentLabels);
    updateFieldForDay(dayNum, 'taskPollLabelOptions', allOpts);
  };

  const handleRemovePollLabelOption = (dayNum: number, index: number, labelIndex: number) => {
    const dayContent = getDailyContentForDay(dayNum);
    const allOpts = [...(dayContent.taskPollLabelOptions || [])];
    while (allOpts.length <= index) allOpts.push(JSON.stringify(['', '', '', '']));
    const currentLabels = getStepPollLabelOptions(dayContent, index, false);
    if (currentLabels.length <= 4) return;
    currentLabels.splice(labelIndex, 1);
    allOpts[index] = JSON.stringify(currentLabels);
    updateFieldForDay(dayNum, 'taskPollLabelOptions', allOpts);
  };

  const handleToggleStepMetadata = (dayNum: number, index: number) => {
    const dayContent = getDailyContentForDay(dayNum);
    const metaArr = [...(dayContent.taskMetadataEnabled || [])];
    while (metaArr.length <= index) metaArr.push(false);
    metaArr[index] = !metaArr[index];
    updateFieldForDay(dayNum, 'taskMetadataEnabled', metaArr);

    if (metaArr[index]) {
      const cfgArr = [...(dayContent.taskMetadataConfigs || [])];
      while (cfgArr.length <= index) cfgArr.push(null);
      if (!cfgArr[index]) {
        cfgArr[index] = { attribute: 'primary_goal', mode: 'receive' };
        updateFieldForDay(dayNum, 'taskMetadataConfigs', cfgArr);
      }
    }
  };

  const handleToggleSpread = (dayNum: number, index: number) => {
    const dayContent = getDailyContentForDay(dayNum);
    const spread: any[] = [...(dayContent.taskSpread || [])];
    while (spread.length <= index) {
      const padIdx = spread.length;
      const padVerIdx = activeStepVersionMap[`${dayNum}-${padIdx}`] || 0;
      const padType = getStepVersionValue(dayContent.taskInputTypes?.[padIdx] || 'text', padVerIdx, 'text').trim().toLowerCase();
      const padHasIncoming =
        (padIdx > 0 && Boolean(dayContent.taskLinkedToNext?.[padIdx - 1])) ||
        (Array.isArray(dayContent.taskLinkedSources?.[padIdx]) && dayContent.taskLinkedSources[padIdx].length > 0);
      spread.push(padType === 'tags' && padHasIncoming ? true : false);
    }
    const targetVerIdx = activeStepVersionMap[`${dayNum}-${index}`] || 0;
    const targetType = getStepVersionValue(dayContent.taskInputTypes?.[index] || 'text', targetVerIdx, 'text').trim().toLowerCase();
    const currentIsOn = targetType === 'tags'
      ? spread[index] !== false
      : spread[index] === true;
    spread[index] = !currentIsOn;
    updateFieldForDay(dayNum, 'taskSpread', spread);
  };

  const handleAssignSelectedToPoll = (dayNum: number, index: number, textToAssign: string) => {
    if (!textToAssign) return;
    const lines = textToAssign
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(line => line.length > 0);

    const pollOptionsList = lines.length > 0 ? lines : [textToAssign.trim()];

    const dayContent = getDailyContentForDay(dayNum);
    const stepVerKey = `${dayNum}-${index}`;
    const activeVerIdx = activeStepVersionMap[stepVerKey] || 0;
    
    // Set input type to 'poll' for this version if not already
    const types = [...(dayContent.taskInputTypes || [])];
    while (types.length <= index) types.push('text');
    const rawType = types[index] || 'text';
    types[index] = updateStepVersionValue(rawType, activeVerIdx, 'poll') as any;
    updateFieldForDay(dayNum, 'taskInputTypes', types);

    // Set poll options for this version
    const options = [...(dayContent.taskPollOptions || [])];
    while (options.length <= index) options.push('[]');
    const rawOpts = options[index] || '[]';
    options[index] = updateStepVersionValue(rawOpts, activeVerIdx, JSON.stringify(pollOptionsList));
    updateFieldForDay(dayNum, 'taskPollOptions', options);

    setLastAssignedField(`poll-${index}`);
    setTimeout(() => setLastAssignedField(null), 1500);
    setSelectedText('');
  };

  const handleTaskPollOptionChange = (dayNum: number, index: number, optIndex: number, value: string) => {
    const dayContent = getDailyContentForDay(dayNum);
    const stepVerKey = `${dayNum}-${index}`;
    const activeVerIdx = activeStepVersionMap[stepVerKey] || 0;

    const options = [...(dayContent.taskPollOptions || [])];
    while (options.length <= index) options.push('[]');
    
    const rawOpts = options[index] || '[]';
    const activeVerOptsStr = getStepVersionValue(rawOpts, activeVerIdx, '[]');

    let currentOptionsList: string[] = [];
    try {
      currentOptionsList = JSON.parse(activeVerOptsStr || '[]');
    } catch (e) {}
    
    while (currentOptionsList.length <= optIndex) currentOptionsList.push('');
    currentOptionsList[optIndex] = value;
    options[index] = updateStepVersionValue(rawOpts, activeVerIdx, JSON.stringify(currentOptionsList));
    updateFieldForDay(dayNum, 'taskPollOptions', options);
  };

  const removeTaskPollOption = (dayNum: number, index: number, optIndex: number) => {
    const dayContent = getDailyContentForDay(dayNum);
    const stepVerKey = `${dayNum}-${index}`;
    const activeVerIdx = activeStepVersionMap[stepVerKey] || 0;

    const options = [...(dayContent.taskPollOptions || [])];
    while (options.length <= index) options.push('[]');
    
    const rawOpts = options[index] || '[]';
    const activeVerOptsStr = getStepVersionValue(rawOpts, activeVerIdx, '[]');

    let currentOptionsList: string[] = [];
    try {
      currentOptionsList = JSON.parse(activeVerOptsStr || '[]');
    } catch (e) {}
    
    if (currentOptionsList.length > optIndex) {
      currentOptionsList.splice(optIndex, 1);
    }
    options[index] = updateStepVersionValue(rawOpts, activeVerIdx, JSON.stringify(currentOptionsList));
    updateFieldForDay(dayNum, 'taskPollOptions', options);
  };

  const handleToggleLinkToNext = (dayNum: number, index: number) => {
    setSprint(prev => {
      if (!prev) return null;
      const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === dayNum) : -1;
      let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
      const currentDC: DailyContent = existingContentIndex >= 0
        ? updatedDailyContent[existingContentIndex]
        : { day: dayNum, lessonText: '', taskPrompt: '' };

      const linked = [...(currentDC.taskLinkedToNext || [])];
      while (linked.length <= index) linked.push(false);
      const newState = !linked[index];

      const prompts = currentDC.taskPrompts || [];
      const types = currentDC.taskInputTypes || [];
      const nextExists = prompts.length > index + 1;
      const nextVerIdx = activeStepVersionMap[`${dayNum}-${index + 1}`] || 0;
      const nextType = nextExists ? getStepVersionValue(types[index + 1] || 'text', nextVerIdx, 'text') : null;
      if (newState && (nextType === 'none' || nextType === 'mark' || nextType === 'note')) {
        return prev;
      }

      linked[index] = newState;
      const spread = [...(currentDC.taskSpread || [])];
      if (newState && nextType?.trim().toLowerCase() === 'tags') {
        while (spread.length <= index + 1) {
          const padIdx = spread.length;
          const padVerIdx = activeStepVersionMap[`${dayNum}-${padIdx}`] || 0;
          const padType = getStepVersionValue(types[padIdx] || 'text', padVerIdx, 'text').trim().toLowerCase();
          const padHasIncoming =
            (padIdx > 0 && Boolean(linked[padIdx - 1])) ||
            (Array.isArray(currentDC.taskLinkedSources?.[padIdx]) && currentDC.taskLinkedSources[padIdx].length > 0);
          spread.push(padType === 'tags' && padHasIncoming ? true : false);
        }
        spread[index + 1] = true;
      }

      const updatedEntry: DailyContent = {
        ...currentDC,
        taskLinkedToNext: linked,
        taskSpread: spread
      };

      if (existingContentIndex >= 0) {
        updatedDailyContent[existingContentIndex] = updatedEntry;
      } else {
        updatedDailyContent.push(updatedEntry);
      }

      return { ...prev, dailyContent: updatedDailyContent };
    });
  };

  const findNearestPrecedingPoll = (dayContent: DailyContent | undefined, currentIndex: number) => {
    if (!dayContent) return -1;
    for (let i = currentIndex - 1; i >= 0; i--) {
      const type = dayContent.taskInputTypes?.[i];
      if (isStepOrSubStepPoll(type) || (i === 0 && (!dayContent.taskInputTypes || dayContent.taskInputTypes.length === 0))) {
        return i;
      }
    }
    return -1;
  };

  const handleSetPollOptionLink = (dayNum: number, index: number, linkValue: string | null) => {
    const dayContent = getDailyContentForDay(dayNum);
    const links = [...(dayContent.taskPollOptionLinks || [])];
    while (links.length <= index) links.push(undefined);
    links[index] = linkValue || undefined;
    updateFieldForDay(dayNum, 'taskPollOptionLinks', links);
  };

  const handleToggleSourceLink = (dayNum: number, index: number, val: number) => {
    const activeVerIdx = activeStepVersionMap[`${dayNum}-${index}`] || 0;
    setSprint(prev => {
      if (!prev) return null;
      const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === dayNum) : -1;
      let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
      const currentDC: DailyContent = existingContentIndex >= 0
        ? updatedDailyContent[existingContentIndex]
        : { day: dayNum, lessonText: '', taskPrompt: '' };

      const targetType = getStepVersionValue(currentDC.taskInputTypes?.[index] || 'text', activeVerIdx, 'text');
      if (targetType === 'none' || targetType === 'mark' || targetType === 'note') {
        return prev;
      }

      const sources = Array.isArray(currentDC.taskLinkedSources)
        ? currentDC.taskLinkedSources.map(s => (Array.isArray(s) ? [...s] : []))
        : [];
      while (sources.length <= index) sources.push([]);

      const currentSources = Array.isArray(sources[index]) ? [...sources[index]] : [];
      const updatedSources = currentSources.includes(val)
        ? currentSources.filter(v => v !== val)
        : [...currentSources, val];
      sources[index] = updatedSources;

      const spread = [...(currentDC.taskSpread || [])];
      if (targetType.trim().toLowerCase() === 'tags') {
        while (spread.length <= index) {
          const padIdx = spread.length;
          const padVerIdx = activeStepVersionMap[`${dayNum}-${padIdx}`] || 0;
          const padType = getStepVersionValue(currentDC.taskInputTypes?.[padIdx] || 'text', padVerIdx, 'text').trim().toLowerCase();
          const padHasIncoming =
            (padIdx > 0 && Boolean(currentDC.taskLinkedToNext?.[padIdx - 1])) ||
            (Array.isArray(sources[padIdx]) && sources[padIdx].length > 0);
          spread.push(padType === 'tags' && padHasIncoming ? true : false);
        }
        const hasPrevLink = index > 0 && Boolean(currentDC.taskLinkedToNext?.[index - 1]);
        spread[index] = updatedSources.length > 0 || hasPrevLink;
      }

      const updatedEntry: DailyContent = {
        ...currentDC,
        taskLinkedSources: sources,
        taskSpread: spread
      };

      if (existingContentIndex >= 0) {
        updatedDailyContent[existingContentIndex] = updatedEntry;
      } else {
        updatedDailyContent.push(updatedEntry);
      }

      return { ...prev, dailyContent: updatedDailyContent };
    });
  };

  const handleClearSourceLinks = (dayNum: number, index: number) => {
    setSprint(prev => {
      if (!prev) return null;
      const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === dayNum) : -1;
      if (existingContentIndex < 0) return prev;
      const updatedDailyContent = [...prev.dailyContent];
      const currentDC = updatedDailyContent[existingContentIndex];

      const sources = Array.isArray(currentDC.taskLinkedSources)
        ? currentDC.taskLinkedSources.map(s => (Array.isArray(s) ? [...s] : []))
        : [];
      while (sources.length <= index) sources.push([]);
      sources[index] = [];

      const spread = [...(currentDC.taskSpread || [])];
      const hasPrevLink = index > 0 && Boolean(currentDC.taskLinkedToNext?.[index - 1]);
      if (!hasPrevLink) {
        while (spread.length <= index) {
          const padIdx = spread.length;
          const padVerIdx = activeStepVersionMap[`${dayNum}-${padIdx}`] || 0;
          const padType = getStepVersionValue(currentDC.taskInputTypes?.[padIdx] || 'text', padVerIdx, 'text').trim().toLowerCase();
          const padHasIncoming =
            (padIdx > 0 && Boolean(currentDC.taskLinkedToNext?.[padIdx - 1])) ||
            (Array.isArray(sources[padIdx]) && sources[padIdx].length > 0);
          spread.push(padType === 'tags' && padHasIncoming ? true : false);
        }
        spread[index] = false;
      }

      updatedDailyContent[existingContentIndex] = {
        ...currentDC,
        taskLinkedSources: sources,
        taskSpread: spread
      };

      return { ...prev, dailyContent: updatedDailyContent };
    });
  };

  const getPrecedingDaysTagStepsForDay = (day: number) => {
    if (!sprint || day <= 1) return [];
    const result: { day: number; stepIdx: number; type: string; label: string; prompt: string; subStepsCount?: number }[] = [];
    
    const sortedContent = [...(sprint.dailyContent || [])].sort((a, b) => b.day - a.day);
    
    sortedContent.forEach(dc => {
      if (dc.day < day) {
        dc.taskInputTypes?.forEach((type, idx) => {
          const typeStr = String(type || '');
          const isPoll = isStepOrSubStepPoll(typeStr);
          const isTags = typeStr.includes('tags');
          const isMarkOrNone = typeStr === 'mark' || typeStr === 'none' || typeStr === 'note';
          let resolvedType = 'text';
          if (isPoll) resolvedType = 'poll';
          else if (isTags) resolvedType = 'tags';
          else if (isMarkOrNone) resolvedType = typeStr;

          const rawPrompt = dc.taskPrompts?.[idx] || (idx === 0 ? dc.taskPrompt : '') || `Step ${idx + 1}`;
          const promptVersions = parseStepVersions(rawPrompt);
          result.push({
            day: dc.day,
            stepIdx: idx,
            type: resolvedType,
            label: `D${dc.day} - Step ${idx + 1}`,
            prompt: promptVersions[0] || rawPrompt,
            subStepsCount: promptVersions.length
          });
        });
      }
    });
    
    return result;
  };

  const getAvailableConnectedTagsForDay = (dayNum: number, stepIndex: number): string[] => {
    const dContent = getDailyContentForDay(dayNum);
    if (!dContent) return [];

    const linkedSources = dContent.taskLinkedSources?.[stepIndex] || [];
    const allTags: string[] = [];

    let legacyLinkedIndex = -1;
    for (let prevIndex = stepIndex - 1; prevIndex >= 0; prevIndex--) {
      if (dContent.taskLinkedToNext?.[prevIndex]) {
        legacyLinkedIndex = prevIndex;
        break;
      }
    }

    const activeSources = linkedSources.length > 0
      ? linkedSources
      : (legacyLinkedIndex >= 0 ? [legacyLinkedIndex] : []);

    activeSources.forEach(srcIndex => {
      if (srcIndex < 0) {
        const absVal = Math.abs(srcIndex);
        const targetDay = Math.floor(absVal / 100);
        const targetStepIndex = absVal % 100;
        const targetDayContent = Array.isArray(sprint?.dailyContent)
          ? sprint.dailyContent.find((dc) => dc.day === targetDay)
          : undefined;
        if (targetDayContent) {
          const type = String(targetDayContent.taskInputTypes?.[targetStepIndex] || '').trim().toLowerCase();
          if (isStepOrSubStepPoll(type) || type === 'tags') {
            const opts = getAllStepPollOptions(targetDayContent, targetStepIndex);
            if (opts.length > 0) {
              allTags.push(...opts);
            } else if (type === 'tags') {
              allTags.push("Mindset Shift", "Process Scale", "Goal Alignment");
            }
          }
        }
      } else {
        const type = String(dContent.taskInputTypes?.[srcIndex] || '').trim().toLowerCase();
        if (isStepOrSubStepPoll(type) || type === 'tags') {
          const opts = getAllStepPollOptions(dContent, srcIndex);
          if (opts.length > 0) {
            allTags.push(...opts);
          } else if (type === 'tags') {
            allTags.push("Mindset Shift", "Process Scale", "Goal Alignment");
          }
        }
      }
    });

    return Array.from(new Set(allTags)).filter(Boolean);
  };

  const baseInputClasses = "w-full rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-sm font-medium transition-all placeholder-gray-400 resize-none disabled:bg-gray-50 disabled:text-gray-500 disabled:italic";
  const promptInputClasses = `${baseInputClasses} p-4 bg-white border border-gray-100 text-black`;
  const smallEditorInputClasses = "w-full p-3 bg-white border border-gray-150 rounded-xl shadow-xs focus:ring-4 focus:ring-purple-100 focus:border-purple-400 outline-none text-sm font-medium text-gray-950 transition-all placeholder-gray-400 resize-none disabled:bg-gray-50 disabled:text-gray-500 disabled:italic";

  return (
    <div className="fixed inset-0 z-[120] bg-gray-50 w-screen h-screen overflow-y-auto animate-fade-in font-sans flex flex-col">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-[130] bg-white border-b border-gray-150 px-6 py-4 flex items-center justify-between shadow-3xs shrink-0">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-purple-50 text-purple-600 rounded-xl">
            <Layers size={16} />
          </div>
          <div>
            <h1 className="text-xs font-black text-gray-900 uppercase tracking-wider leading-none">Daily Action Steps Workspace</h1>
            <p className="text-[9px] font-bold text-gray-400 mt-1 uppercase tracking-wider">{sprint?.title || "Untitled Sprint"}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onSaveDraft && (
            <button 
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSaveDraft();
              }}
              disabled={saveStatus === 'saving'}
              className="px-3.5 py-1.5 bg-[#0E7850] hover:bg-[#0b5f3f] disabled:bg-gray-100 disabled:text-gray-400 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer shadow-3xs"
            >
              {saveStatus === 'saving' ? (
                <>
                  <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  <span>Saving...</span>
                </>
              ) : saveStatus === 'saved' ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-white" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          )}

          <button 
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white hover:bg-gray-50 text-gray-500 hover:text-gray-700 transition-colors flex items-center justify-center cursor-pointer border border-gray-200 shadow-3xs"
            title="Exit"
          >
            <X size={14} />
          </button>
        </div>
      </header>

      {/* Main Full-Bleed Continuous Canvas Container */}
      <div className="max-w-6xl mx-auto w-full p-4 sm:p-6 md:p-8 flex-grow flex flex-col justify-start">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[550px] w-full">
          {/* Left Column (General Content Hub) - 5 Cols */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-gray-150 p-6 flex flex-col space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-black text-gray-400 uppercase tracking-widest">General Content Hub</label>
                
                <div className="inline-block">
                  <button 
                    type="button" 
                    onClick={() => setShowHelpSheet(true)}
                    className="text-gray-400 hover:text-[#0E7850] transition-colors p-0.5 rounded flex items-center justify-center cursor-pointer"
                    title="How to use General Content Hub"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor">
                      <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
                    </svg>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  ref={curriculumImportInputRef}
                  type="file"
                  accept=".docx,.doc,.txt,.md,.rtf,.html,.htm"
                  onChange={handleImportCurriculumFile}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isImportingCurriculum}
                  onClick={() => curriculumImportInputRef.current?.click()}
                  className={`p-1.5 rounded-lg transition-colors flex items-center justify-center cursor-pointer border ${
                    isImportingCurriculum
                      ? 'bg-[#0E7850]/10 text-[#0E7850] border-[#0E7850]/20 cursor-wait'
                      : 'bg-gray-50 hover:bg-emerald-50 text-gray-500 hover:text-[#0E7850] border-gray-200'
                  }`}
                  title="Import Move Document (.docx, .doc, .txt, .md, .rtf, .html)"
                  aria-label="Import Move Document"
                >
                  <Upload size={13} className={isImportingCurriculum ? 'animate-pulse' : ''} />
                </button>
                {advancedGeneralInput.trim() && (
                  <button
                    type="button"
                    onClick={() => applyParsedCurriculumText(advancedGeneralInput, 'sync')}
                    className="px-2 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 transition-colors flex items-center gap-1 cursor-pointer border border-purple-100 text-[10px] font-black uppercase tracking-wider"
                    title="Sync formatted Moves & Action Steps from this text"
                  >
                    <RefreshCw size={11} />
                    <span>Sync</span>
                  </button>
                )}
                {advancedGeneralInput && (
                  <button 
                    type="button"
                    onClick={() => {
                      if (window.confirm("Are you sure you want to clear the general text area?")) {
                        handleGeneralInputChange('');
                        setSelectedText('');
                      }
                    }}
                    className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-500 hover:text-red-755 transition-colors flex items-center justify-center cursor-pointer border border-red-100"
                    title="Delete Entire Content"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>

            <textarea 
              value={advancedGeneralInput}
              onChange={e => handleGeneralInputChange(e.target.value)}
              onSelect={handleTextareaSelect}
              className="w-full flex-grow min-h-[300px] lg:h-[400px] p-2 bg-transparent border-0 focus:ring-0 outline-none text-sm font-medium transition-all placeholder-gray-300 resize-none overflow-y-auto text-gray-800"
              placeholder="paste or type all your sprint actions steps and other details here...."
            />

            {/* Compact Curriculum Timeline Selector */}
            <div className="shrink-0 bg-purple-50/30 p-3 rounded-2xl border border-purple-100/40 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black text-purple-700/80 uppercase tracking-wider">
                  Curriculum Timeline
                </span>
                <span className="text-[9px] font-bold text-purple-600 uppercase tracking-widest bg-white px-2 py-0.5 rounded-md border border-purple-100 shadow-3xs">
                  Move {selectedDay} Active
                </span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 scrollbar-thin scroll-smooth">
                {Array.from({ length: sprint?.duration || 7 }, (_, i) => i + 1).map((dayNum) => {
                  const dayContent = getDailyContentForDay(dayNum);
                  const stepCount = dayContent.taskPrompts?.filter(p => p && p.trim()).length || 0;
                  const isSelected = selectedDay === dayNum;
                  return (
                    <button
                      key={dayNum}
                      type="button"
                      onClick={() => setSelectedDay(dayNum)}
                      className={`flex-shrink-0 min-w-[54px] h-10 px-2 rounded-xl border flex flex-col items-center justify-center transition-all cursor-pointer relative ${
                        isSelected
                          ? 'bg-purple-600 border-purple-600 text-white shadow-md shadow-purple-600/25 scale-102 font-black'
                          : 'bg-white border-gray-200 text-gray-500 hover:border-purple-300 hover:text-purple-600 font-semibold'
                      }`}
                    >
                      <span className="text-[7px] uppercase tracking-tight leading-none opacity-80">Move</span>
                      <span className="text-xs leading-none mt-0.5">{dayNum}</span>
                      {stepCount > 0 && (
                        <span className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-white' : 'bg-purple-500 animate-pulse'}`} />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Day Card for currently selected day, flows naturally inside unified layout */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-gray-150 p-6 sm:p-8 flex flex-col shadow-sm overflow-y-auto">
            {(() => {
              const dayNum = selectedDay;
              const dayContent = getDailyContentForDay(dayNum);
              const activeStepIdx = activeStepIndices[dayNum] !== undefined ? activeStepIndices[dayNum] : 0;
              const totalSteps = dayContent.taskPrompts?.length || 0;
              const activeIdx = activeStepIdx < totalSteps ? activeStepIdx : 0;

              const rawPrompt = dayContent.taskPrompts?.[activeIdx] || '';
              const rawInputType = dayContent.taskInputTypes?.[activeIdx] || 'text';
              const rawPollOptions = dayContent.taskPollOptions?.[activeIdx] || '';
              const stepVersions = parseStepVersions(rawPrompt);
              const stepVerKey = `${dayNum}-${activeIdx}`;
              const activeVerIdx = activeStepVersionMap[stepVerKey] || 0;
              const prompt = getStepVersionValue(rawPrompt, activeVerIdx);
              const baseInputType = getStepVersionValue(dayContent.taskInputTypes?.[activeIdx], 0, (dayContent.taskInputTypes?.[activeIdx] || 'text'));
              const activeInputType = getStepVersionValue(dayContent.taskInputTypes?.[activeIdx], activeVerIdx, baseInputType);
            const isLastAssignedPrompt = lastAssignedField === `prompt-${activeIdx}` && selectedDay === dayNum;
            const isLastAssignedNote = lastAssignedField === `note-${activeIdx}` && selectedDay === dayNum;
            const isLastAssignedHint = lastAssignedField === `hint-${activeIdx}` && selectedDay === dayNum;
            const isLastAssignedFootnote = lastAssignedField === `footnote-${activeIdx}` && selectedDay === dayNum;
            const isLastAssignedPoll = lastAssignedField === `poll-${activeIdx}` && selectedDay === dayNum;
            const isReceivingInputAllowed = activeInputType !== 'none' && activeInputType !== 'mark' && activeInputType !== 'note';
            const isLinkedFromPrevious = isReceivingInputAllowed && ((activeIdx > 0 && dayContent.taskLinkedToNext?.[activeIdx - 1]) || (Array.isArray(dayContent.taskLinkedSources?.[activeIdx]) && dayContent.taskLinkedSources[activeIdx].length > 0));

            const isActiveCard = true;

            return (
              <div 
                key={dayNum}
                className="w-full flex flex-col space-y-4 h-auto relative text-left"
              >
                {/* Move's Insight Editor */}
                <div className="space-y-1.5 pb-4 border-b border-gray-100">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BookOpen size={12} className="text-[#0E7850]" />
                      <span className="text-[11px] font-black text-gray-400 uppercase tracking-wider">
                        Move {dayNum} Insight
                      </span>
                    </div>
                    {selectedText && (
                      <button
                        type="button"
                        onClick={() => {
                          updateFieldForDay(dayNum, 'lessonText', selectedText);
                          setLastAssignedField(`insight-${dayNum}`);
                        }}
                        className="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-[#0E7850] text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        + Insight
                      </button>
                    )}
                  </div>
                  <textarea
                    value={dayContent.lessonText || ''}
                    onChange={(e) => updateFieldForDay(dayNum, 'lessonText', e.target.value)}
                    rows={3}
                    className="w-full px-3 py-2 bg-gray-50/70 border border-gray-150 rounded-xl text-xs font-medium text-gray-800 focus:ring-2 focus:ring-[#0E7850]/15 focus:border-[#0E7850] outline-none transition-all resize-y placeholder-gray-300"
                    placeholder={`Move ${dayNum} insight content...`}
                  />
                </div>

                {/* Day Header inside Card - Removed Day 1 Day 2 indicators */}
                <div className="flex items-center justify-between mb-4 pb-2 border-b border-gray-100 shrink-0">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${isActiveCard ? 'bg-purple-600' : 'bg-gray-300'}`} />
                    <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Action Steps</span>
                  </div>

                  {/* Pagination with "+" button next to it & long-press drag reordering */}
                  {(() => {
                    const isThisDayDragging = dragStepState?.isDragging && dragStepState.dayNum === dayNum;
                    const displayedIndices = Array.from({ length: totalSteps }, (_, i) => i);
                    if (isThisDayDragging && dragStepState.fromIndex !== dragStepState.currentIndex) {
                      const [moved] = displayedIndices.splice(dragStepState.fromIndex, 1);
                      displayedIndices.splice(dragStepState.currentIndex, 0, moved);
                    }

                    const PAGE_SIZE = 5;
                    const rawOffset = stepPageOffsetMap[dayNum] || 0;
                    // Auto-adjust offset if current active or dragged step is out of view
                    const focusIdx = isThisDayDragging ? dragStepState.currentIndex : activeIdx;
                    let currentOffset = rawOffset;
                    if (focusIdx < currentOffset) {
                      currentOffset = focusIdx;
                    } else if (focusIdx >= currentOffset + PAGE_SIZE) {
                      currentOffset = focusIdx - PAGE_SIZE + 1;
                    }
                    currentOffset = Math.max(0, Math.min(Math.max(0, totalSteps - PAGE_SIZE), currentOffset));

                    const hasMultiplePages = totalSteps > PAGE_SIZE;
                    const canGoLeft = hasMultiplePages && currentOffset > 0;
                    const canGoRight = hasMultiplePages && currentOffset + PAGE_SIZE < totalSteps;
                    const visibleIndices = hasMultiplePages
                      ? displayedIndices.slice(currentOffset, currentOffset + PAGE_SIZE)
                      : displayedIndices;

                    return (
                      <div 
                        ref={el => { stepButtonsContainerRef.current[dayNum] = el; }}
                        className={`flex items-center gap-1.5 bg-gray-50 p-1 border border-gray-150 rounded-xl transition-all ${
                          isThisDayDragging ? 'ring-2 ring-purple-500/80 bg-purple-50/80 shadow-md touch-none select-none scale-105' : ''
                        }`}
                        title="Hold step number (1, 2, 3...) to drag and reorder"
                      >
                        {/* Arrow Left when earlier steps are hidden */}
                        {canGoLeft && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setStepPageOffsetMap(prev => ({
                                ...prev,
                                [dayNum]: Math.max(0, currentOffset - 1)
                              }));
                            }}
                            className="w-5 h-5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center text-xs font-bold transition-all cursor-pointer select-none"
                            title="Previous steps"
                            aria-label="Previous action steps"
                          >
                            <ChevronLeft size={12} strokeWidth={2.5} />
                          </button>
                        )}

                        {visibleIndices.map((stepIdx) => {
                          const slotIdx = displayedIndices.indexOf(stepIdx);
                          const btnPlaceholderVal = validateStepPlaceholders(dayContent.taskPrompts?.[stepIdx] || '', stepIdx, dayContent.taskInputTypes || [], dayContent.taskPollOptions, dayNum, sprint?.dailyContent);
                          const isBeingHeldOrDragged = isThisDayDragging && stepIdx === dragStepState.fromIndex;
                          const isCurrentActiveStep = activeIdx === stepIdx;

                          return (
                            <button
                              key={stepIdx}
                              type="button"
                              onMouseDown={(e) => handleStepPointerDown(dayNum, stepIdx, e)}
                              onTouchStart={(e) => handleStepPointerDown(dayNum, stepIdx, e)}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (stepPressTimerRef.current) {
                                  clearTimeout(stepPressTimerRef.current);
                                  stepPressTimerRef.current = null;
                                }
                                if (dragStepState?.isDragging) return;
                                setSelectedDay(dayNum);
                                setActiveStepIndices(prev => ({ ...prev, [dayNum]: stepIdx }));
                              }}
                              className={`relative w-5 h-5 rounded-lg flex items-center justify-center text-[10px] font-black transition-all cursor-grab active:cursor-grabbing select-none ${
                                isBeingHeldOrDragged
                                  ? 'bg-purple-700 text-white shadow-lg ring-2 ring-purple-400 scale-125 z-30 animate-pulse'
                                  : isCurrentActiveStep 
                                    ? 'bg-purple-600 text-white shadow-xs scale-105' 
                                    : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                              }`}
                              title={`Action Step ${slotIdx + 1} (Hold & drag to reorder)`}
                            >
                              {slotIdx + 1}
                              {btnPlaceholderVal.hasPlaceholders && (
                                <span className={`absolute -top-1 -right-1 w-2 h-2 rounded-full ring-1 ring-white ${btnPlaceholderVal.isValid ? 'bg-red-500 animate-pulse' : 'bg-red-600 animate-ping'}`} />
                              )}
                            </button>
                          );
                        })}

                        {/* Arrow Right when later steps are hidden */}
                        {canGoRight && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setStepPageOffsetMap(prev => ({
                                ...prev,
                                [dayNum]: Math.min(totalSteps - PAGE_SIZE, currentOffset + 1)
                              }));
                            }}
                            className="w-5 h-5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center text-xs font-bold transition-all cursor-pointer select-none"
                            title="Next steps"
                            aria-label="Next action steps"
                          >
                            <ChevronRight size={12} strokeWidth={2.5} />
                          </button>
                        )}
                        
                        {/* "+" Button to add step to this card */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDay(dayNum);
                            handleAddStepForDay(dayNum);
                            // Auto scroll window to reveal newly added step
                            setStepPageOffsetMap(prev => ({
                              ...prev,
                              [dayNum]: Math.max(0, totalSteps + 1 - PAGE_SIZE)
                            }));
                          }}
                          className="w-5 h-5 rounded-lg bg-purple-50 text-purple-600 hover:bg-purple-100 border border-purple-200/50 flex items-center justify-center text-xs font-bold transition-all cursor-pointer shrink-0"
                          title="Add Action Step"
                        >
                          <Plus size={10} strokeWidth={3} />
                        </button>
                      </div>
                    );
                  })()}
                </div>

                {(() => {
                  const currentPlaceholderVal = validateStepPlaceholders(prompt, activeIdx, dayContent.taskInputTypes || [], dayContent.taskPollOptions, dayNum, sprint?.dailyContent);
                  return (
                    /* Day Action Step edit Workspace inside card - Universal EditSprint design */
                    <div className="flex-grow flex flex-col space-y-2">
                      {/* Prominent numbering inline badge with + 1 2 sub-context step versioning */}
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <span className="text-xs font-black bg-primary/10 text-primary px-3 py-1.5 rounded-lg flex items-center gap-1">
                          Action Step {activeIdx + 1}
                        </span>

                        {/* Sub-context version tabs: + 1 2 3 */}
                        <div className="flex items-center gap-1 bg-gray-100 p-0.5 rounded-lg border border-gray-200">
                          {stepVersions.map((_, vIdx) => (
                            <button
                              key={vIdx}
                              type="button"
                              onClick={() => setActiveStepVersionMap(prev => ({ ...prev, [stepVerKey]: vIdx }))}
                              className={`px-2 py-0.5 text-[10px] font-black rounded transition-all ${
                                activeVerIdx === vIdx
                                  ? 'bg-primary text-white shadow-xs'
                                  : 'text-gray-500 hover:text-gray-900 hover:bg-gray-200'
                              }`}
                            >
                              {vIdx + 1}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDay(dayNum);
                              const newVersions = [...stepVersions, ''];
                              const newVerIdx = newVersions.length - 1;
                              setActiveStepVersionMap(prev => ({ ...prev, [stepVerKey]: newVerIdx }));
                              handleTaskPromptChange(dayNum, activeIdx, serializeStepVersions(newVersions));

                              const types = [...(dayContent.taskInputTypes || [])];
                              while (types.length <= activeIdx) types.push('text');
                              const rawType = types[activeIdx] || 'text';
                              const baseType = getStepVersionValue(rawType, 0, 'text');
                              types[activeIdx] = updateStepVersionValue(rawType, newVerIdx, baseType) as any;
                              updateFieldForDay(dayNum, 'taskInputTypes', types);
                            }}
                            className="px-1.5 py-0.5 text-[10px] font-bold text-gray-500 hover:text-primary hover:bg-white rounded transition-all cursor-pointer flex items-center gap-0.5"
                            title="Add sub-context version (e.g. version for Option 1, Option 2...)"
                          >
                            <Plus size={11} strokeWidth={3} />
                          </button>
                          {stepVersions.length > 1 && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDay(dayNum);
                                  const pollIdx = findNearestPrecedingPoll(dayContent, activeIdx);
                                  if (pollIdx === -1) {
                                    alert("No preceding poll step found to auto-populate options from.");
                                    return;
                                  }
                                  const pollOpts = getAllStepPollOptions(dayContent, pollIdx);
                                  if (!pollOpts || pollOpts.length === 0) {
                                    alert("Preceding step has no poll options configured.");
                                    return;
                                  }
                                  const allRawPrompt = dayContent.taskPrompts?.[activeIdx] || '';
                                  const hasH = /\{[^}]+\s+h\}/i.test(allRawPrompt);

                                  const generatedVersions = pollOpts.map((_, oIdx) => {
                                    return `{Step ${pollIdx + 1} Op ${oIdx + 1}${hasH ? ' h' : ''}}`;
                                  });
                                  const newVersions = [...stepVersions, ...generatedVersions];
                                  const newTargetIdx = stepVersions.length;
                                  setActiveStepVersionMap(prev => ({ ...prev, [stepVerKey]: newTargetIdx }));
                                  handleTaskPromptChange(dayNum, activeIdx, serializeStepVersions(newVersions));

                                  const types = [...(dayContent.taskInputTypes || [])];
                                  while (types.length <= activeIdx) types.push('text');
                                  const rawType = types[activeIdx] || 'text';
                                  const baseType = getStepVersionValue(rawType, 0, 'text');
                                  const newTypesArr = pollOpts.map(() => baseType);
                                  types[activeIdx] = serializeStepVersions(newTypesArr) as any;
                                  updateFieldForDay(dayNum, 'taskInputTypes', types);
                                }}
                                className="px-1.5 py-0.5 text-[10px] text-purple-600 hover:text-purple-700 bg-purple-50 hover:bg-purple-100 rounded transition-all cursor-pointer flex items-center gap-0.5 font-bold"
                                title="Auto-populate sub-steps for each option of preceding poll step (Op 1, Op 2...)"
                              >
                                <Sparkles size={10} />
                                <span>Auto</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDay(dayNum);
                                  const removeVerFromRaw = (rawStr?: string | null) => {
                                    const vers = parseStepVersions(rawStr);
                                    if (vers.length <= 1) return vers[0] || '';
                                    const filtered = vers.filter((_, vIdx) => vIdx !== activeVerIdx);
                                    return serializeStepVersions(filtered);
                                  };

                                  const newVersions = stepVersions.filter((_, vIdx) => vIdx !== activeVerIdx);
                                  const newVerIdx = Math.max(0, activeVerIdx - 1);
                                  setActiveStepVersionMap(prev => ({ ...prev, [stepVerKey]: newVerIdx }));
                                  handleTaskPromptChange(dayNum, activeIdx, serializeStepVersions(newVersions));

                                  const types = [...(dayContent.taskInputTypes || [])];
                                  if (types[activeIdx] !== undefined) {
                                    types[activeIdx] = removeVerFromRaw(types[activeIdx]) as any;
                                    updateFieldForDay(dayNum, 'taskInputTypes', types);
                                  }

                                  const opts = [...(dayContent.taskPollOptions || [])];
                                  if (opts[activeIdx] !== undefined) {
                                    opts[activeIdx] = removeVerFromRaw(opts[activeIdx]);
                                    updateFieldForDay(dayNum, 'taskPollOptions', opts);
                                  }
                                }}
                                className="px-1 py-0.5 text-[10px] text-red-400 hover:text-red-600 rounded transition-all cursor-pointer"
                                title="Remove current context version"
                              >
                                <Trash2 size={10} />
                              </button>
                            </div>
                          )}
                        </div>

                        {isLinkedFromPrevious && (
                          <span className="text-[10px] font-bold text-gray-400 bg-gray-100 px-2.5 py-1 rounded-md uppercase tracking-wider flex items-center gap-1.5">
                            <svg className="w-3.5 h-3.5 text-primary shrink-0 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                            </svg>
                            <span>Linked Follow-Up</span>
                          </span>
                        )}

                        {currentPlaceholderVal.hasPlaceholders && currentPlaceholderVal.isValid && (
                          <span className="text-[10px] font-black text-red-600 bg-red-50 border border-red-200 px-2.5 py-1 rounded-md flex items-center gap-1.5 shadow-xs" title={`Dynamic text logic linked to Step ${currentPlaceholderVal.validStepLabels?.join(', ') || currentPlaceholderVal.validStepRefs.join(', ')}`}>
                            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0"></span>
                            <span>Dynamic Logic (Step {currentPlaceholderVal.validStepLabels?.join(', ') || currentPlaceholderVal.validStepRefs.join(', ')})</span>
                          </span>
                        )}
                        {currentPlaceholderVal.hasPlaceholders && !currentPlaceholderVal.isValid && (
                          <span className="text-[10px] font-black text-red-700 bg-red-100 border border-red-300 px-2.5 py-1 rounded-md flex items-center gap-1.5 shadow-xs" title={currentPlaceholderVal.errorMsg}>
                            <span className="w-2.5 h-2.5 rounded-full bg-red-600 ring-2 ring-red-300 animate-ping shrink-0"></span>
                            <span>🔴 Error: Invalid Logic Placeholder</span>
                          </span>
                        )}

                        {selectedText && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDay(dayNum);
                              handleTaskPromptChange(dayNum, activeIdx, updateStepVersionValue(rawPrompt, activeVerIdx, selectedText));
                              setLastAssignedField(`prompt-${activeIdx}`);
                              setTimeout(() => setLastAssignedField(null), 1500);
                              setSelectedText('');
                            }}
                            className="ml-auto px-2 py-1 bg-purple-100 hover:bg-purple-200 text-purple-800 text-[9px] font-black uppercase tracking-wider rounded-md border border-purple-200 transition-all cursor-pointer"
                          >
                            Assign Selected to Prompt
                          </button>
                        )}
                      </div>

                      <div className={isLastAssignedPrompt ? 'ring-2 ring-purple-500 ring-offset-2 rounded-2xl' : ''}>
                        <textarea 
                          value={prompt} 
                          onChange={e => {
                            setSelectedDay(dayNum);
                            handleTaskPromptChange(dayNum, activeIdx, updateStepVersionValue(rawPrompt, activeVerIdx, e.target.value));
                          }} 
                          rows={2} 
                          className={promptInputClasses} 
                          placeholder={`Action Step ${activeIdx + 1}...`} 
                        />
                      </div>

                      {currentPlaceholderVal.hasPlaceholders && currentPlaceholderVal.isValid && (
                        <div className="p-3 bg-red-50/80 border border-red-200/80 rounded-xl text-xs text-red-800 font-semibold flex flex-col gap-2 mt-2 animate-fade-in shadow-2xs">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0"></span>
                            <span>
                              <strong>Dynamic Logic Active:</strong> Placeholder <code className="bg-white px-1.5 py-0.5 rounded border border-red-200 text-red-700 font-mono text-[11px]">{(currentPlaceholderVal.validStepLabels || currentPlaceholderVal.validStepRefs.map(n => `Step ${n}`)).map(s => `{${s}}`).join(', ')}</code> will expand into choice(s) collected from Step {currentPlaceholderVal.validStepLabels?.map(l => l.replace(/^(?:D\d+\s+)?Step\s*/i, '')).join(', ') || currentPlaceholderVal.validStepRefs.join(', ')}.
                            </span>
                          </div>

                          {currentPlaceholderVal.placeholderDetails && currentPlaceholderVal.placeholderDetails.length > 0 && (
                            <div className="flex flex-col gap-2 pt-2 border-t border-red-200/60">
                              {currentPlaceholderVal.placeholderDetails.map((detail, dIdx) => (
                                <div key={dIdx} className="flex flex-wrap items-center justify-between gap-2 bg-white/80 p-2 rounded-lg border border-red-100">
                                  <div className="flex items-center gap-1.5">
                                    {detail.isMetadata ? (
                                      <span className="text-[10px] font-black text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded-md flex items-center gap-1 shadow-2xs font-mono">
                                        ✨ {detail.token || detail.rawLabel}
                                      </span>
                                    ) : (
                                      <span className="text-[10px] font-black text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-md flex items-center gap-1 font-mono">
                                        {detail.token || `{Step ${detail.stepNum}}`}
                                      </span>
                                    )}
                                    <span className="text-[10px] text-gray-500 italic">
                                      ({detail.mode === 'list' 
                                        ? 'List mode: bulleted list' 
                                        : detail.mode === 'hide' 
                                        ? 'Hide mode: logic linked, input hidden' 
                                        : detail.mode === 'sentence' 
                                        ? 'Sentence mode: starts input with sentence case' 
                                        : detail.mode === 'main'
                                        ? 'Main mode: second level single active connection'
                                        : 'Normal mode: inline lowercase text'})
                                    </span>
                                  </div>
                                  <div className="inline-flex p-0.5 bg-gray-100 rounded-lg shrink-0 flex-wrap gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedDay(dayNum);
                                        const newPrompt = togglePlaceholderMode(prompt, detail.stepNum, 'normal');
                                        handleTaskPromptChange(dayNum, activeIdx, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
                                      }}
                                      className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                                        detail.mode === 'normal'
                                          ? (detail.isMetadata ? 'bg-purple-600 text-white shadow-xs' : 'bg-red-600 text-white shadow-xs')
                                          : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/60'
                                      }`}
                                      title="Normal Tag: Displays data inline as lowercase text"
                                    >
                                      Normal
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedDay(dayNum);
                                        const newPrompt = togglePlaceholderMode(prompt, detail.stepNum, 'sentence');
                                        handleTaskPromptChange(dayNum, activeIdx, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
                                      }}
                                      className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                                        detail.mode === 'sentence'
                                          ? (detail.isMetadata ? 'bg-purple-600 text-white shadow-xs' : 'bg-red-600 text-white shadow-xs')
                                          : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/60'
                                      }`}
                                      title="Sentence Tag: Starts received input with sentence case"
                                    >
                                      Sentence (s)
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedDay(dayNum);
                                        const newPrompt = togglePlaceholderMode(prompt, detail.stepNum, 'list');
                                        handleTaskPromptChange(dayNum, activeIdx, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
                                      }}
                                      className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                                        detail.mode === 'list'
                                          ? (detail.isMetadata ? 'bg-purple-600 text-white shadow-xs' : 'bg-red-600 text-white shadow-xs')
                                          : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/60'
                                      }`}
                                      title="List Tag: Separates data into a bulleted list"
                                    >
                                      List
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedDay(dayNum);
                                        const newPrompt = togglePlaceholderMode(prompt, detail.stepNum, 'main');
                                        handleTaskPromptChange(dayNum, activeIdx, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
                                      }}
                                      className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                                        detail.mode === 'main'
                                          ? (detail.isMetadata ? 'bg-purple-600 text-white shadow-xs' : 'bg-red-600 text-white shadow-xs')
                                          : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/60'
                                      }`}
                                      title="Main Tag: Second layer connection narrowing multi-select to single active choice"
                                    >
                                      Main
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedDay(dayNum);
                                        const newPrompt = togglePlaceholderMode(prompt, detail.stepNum, 'hide');
                                        handleTaskPromptChange(dayNum, activeIdx, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
                                      }}
                                      className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                                        detail.mode === 'hide'
                                          ? (detail.isMetadata ? 'bg-purple-600 text-white shadow-xs' : 'bg-red-600 text-white shadow-xs')
                                          : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/60'
                                      }`}
                                      title="Hide Tag: Logic linked to step, but hides input from display text"
                                    >
                                      Hide (h)
                                    </button>
                                  </div>

                                  {detail.isMetadata && (
                                    <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 mt-1.5 border-t border-purple-100/90 bg-purple-50/40 -mx-1 px-3 py-2.5 rounded-2xl">
                                      <div className="flex flex-col gap-1.5 min-w-[200px]">
                                        <label className="text-[10px] font-black uppercase tracking-wider text-purple-900 flex items-center gap-1.5 px-1">
                                          <span>🏷️</span> Attribute:
                                        </label>
                                        <CustomSelect
                                          value={detail.metadataFieldKey || ''}
                                          onChange={(val) => {
                                            setSelectedDay(dayNum);
                                            const selectedKey = String(val);
                                            const allFields = getMetadataFields();
                                            const fieldDef = allFields.find(f => f.key === selectedKey);
                                            const newPrompt = updateMetadataTokenInPrompt(prompt, detail.token, {
                                              fieldKey: selectedKey,
                                              fieldLabel: fieldDef?.label || (selectedKey ? selectedKey : ''),
                                              mode: detail.metadataMode || 'receive',
                                              formatMode: detail.mode
                                            });
                                            handleTaskPromptChange(dayNum, activeIdx, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
                                          }}
                                          options={[
                                            { value: '', label: '✨ General Metadata' },
                                            ...getMetadataFields().map(f => ({
                                              value: f.key,
                                              label: `${f.label} (${f.placeholderSample})`
                                            }))
                                          ]}
                                          placeholder="Select Attribute..."
                                          className="w-full"
                                        />
                                      </div>

                                      <div className="flex flex-col gap-1.5 min-w-[200px]">
                                        <label className="text-[10px] font-black uppercase tracking-wider text-purple-900 flex items-center gap-1.5 px-1">
                                          <span>🔄</span> Action:
                                        </label>
                                        <CustomSelect
                                          value={detail.metadataMode || 'receive'}
                                          onChange={(val) => {
                                            setSelectedDay(dayNum);
                                            const selectedMode = String(val) as 'save' | 'receive';
                                            const newPrompt = updateMetadataTokenInPrompt(prompt, detail.token, {
                                              fieldKey: detail.metadataFieldKey,
                                              fieldLabel: detail.metadataFieldLabel,
                                              mode: selectedMode,
                                              formatMode: detail.mode
                                            });
                                            handleTaskPromptChange(dayNum, activeIdx, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
                                          }}
                                          options={[
                                            { value: 'receive', label: '📥 Receive (Read / Expand into prompt)' },
                                            { value: 'save', label: '📤 Send / Save (Store participant response)' }
                                          ]}
                                          placeholder="Select Action..."
                                          className="w-full"
                                        />
                                      </div>

                                      {((detail.metadataMode || 'receive') === 'receive' && detail.metadataFieldKey) && (() => {
                                        const sourceStepConfig = findMetadataSourceStepAcrossSprints(
                                          detail.metadataFieldKey,
                                          [sprint, ...catalogList].filter(Boolean)
                                        );
                                        const isPrerequisiteOn = !!dayContent.taskPrerequisiteEnabled?.[activeIdx];

                                        return (
                                          <div className="col-span-1 sm:col-span-2 w-full pt-3 mt-1 border-t border-purple-200/60 flex flex-col gap-2">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                              <div className="flex items-center gap-2">
                                                <span className="text-[10px] font-black uppercase tracking-wider text-purple-900 flex items-center gap-1">
                                                  <span>📍</span> Original Source:
                                                </span>
                                                {sourceStepConfig && !sourceStepConfig.isFallback ? (
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setSelectedDay(dayNum);
                                                      const nextEnabled = [...(dayContent.taskPrerequisiteEnabled || [])];
                                                      while (nextEnabled.length <= activeIdx) nextEnabled.push(false);
                                                      nextEnabled[activeIdx] = !nextEnabled[activeIdx];
                                                      updateFieldForDay(dayNum, 'taskPrerequisiteEnabled', nextEnabled);

                                                      const nextConfigs = [...(dayContent.taskPrerequisiteConfigs || [])];
                                                      while (nextConfigs.length <= activeIdx) nextConfigs.push(null);
                                                      nextConfigs[activeIdx] = nextEnabled[activeIdx] ? sourceStepConfig : null;
                                                      updateFieldForDay(dayNum, 'taskPrerequisiteConfigs', nextConfigs);
                                                    }}
                                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 border shadow-xs ${
                                                      isPrerequisiteOn
                                                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-sm'
                                                        : 'bg-white hover:bg-purple-100 text-purple-950 border-purple-300'
                                                    }`}
                                                    title="Click to toggle ON/OFF: When active, participants who haven't completed this step in the original sprint will see and finish it before proceeding."
                                                  >
                                                    <span className={`w-2 h-2 rounded-full ${isPrerequisiteOn ? 'bg-white animate-pulse' : 'bg-purple-500'}`} />
                                                    <span className="font-extrabold tracking-tight">
                                                      {sourceStepConfig.sourceSprintTitle} • M{sourceStepConfig.sourceDay || 1} Step {(sourceStepConfig.sourceStepIndex ?? 0) + 1}
                                                    </span>
                                                    <span className={`text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded font-black ${
                                                      isPrerequisiteOn ? 'bg-emerald-800 text-white' : 'bg-purple-100 text-purple-800'
                                                    }`}>
                                                      {isPrerequisiteOn ? 'ACTIVE (ON)' : 'SET ON'}
                                                    </span>
                                                  </button>
                                                ) : (
                                                  <span className="text-[11px] text-gray-500 italic bg-white/70 px-2.5 py-1 rounded-lg border border-gray-200">
                                                    {`{Metadata ${detail.metadataFieldKey} save} not found in other sprints yet`}
                                                  </span>
                                                )}
                                              </div>
                                              {sourceStepConfig && !sourceStepConfig.isFallback && (
                                                <span className="text-[10px] text-gray-600 dark:text-gray-300 font-medium italic">
                                                  {isPrerequisiteOn 
                                                    ? '✓ Exact step will show in Sprint View for participants who missed original sprint'
                                                    : 'Click to require this step before proceeding in Sprint View'}
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                      {currentPlaceholderVal.hasPlaceholders && !currentPlaceholderVal.isValid && (
                        <div className="p-3 bg-red-100/90 border border-red-300 rounded-xl text-xs text-red-900 font-bold flex items-center gap-2 mt-2 animate-shake shadow-xs">
                          <span className="text-base leading-none">🔴</span>
                          <span>{currentPlaceholderVal.errorMsg}</span>
                        </div>
                      )}

                      <div className="flex flex-col gap-2 mt-2.5 pt-2 border-t border-gray-100">
                        {/* Top Row: Input Type + Specific Input Type buttons */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <label className="text-[8px] font-bold text-gray-400 uppercase tracking-wider shrink-0 leading-tight">Input<br />Type</label>
                            <div className="flex items-center gap-1">
                              <div className="flex p-0.5 bg-gray-100 rounded-lg">
                                <button 
                                  type="button"
                                  onClick={() => {
                                    setSelectedDay(dayNum);
                                    handleTaskPromptTypeChange(dayNum, activeIdx, 'text');
                                  }}
                                  className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${(!activeInputType || activeInputType === 'text') ? 'bg-white text-primary shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                  title="Text Input: Instructs the participant to enter a freeform text response or reflection."
                                >
                                  Text
                                </button>
                                <button 
                                  type="button"
                                  onClick={() => {
                                    setSelectedDay(dayNum);
                                    handleTaskPromptTypeChange(dayNum, activeIdx, 'tags');
                                  }}
                                  className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${activeInputType === 'tags' ? 'bg-white text-primary shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                  title="Tags Input: Participants select multi-choice labels/tags to categorize their state or choices."
                                >
                                  Tags
                                </button>
                                <button 
                                  type="button"
                                  onClick={() => {
                                    setSelectedDay(dayNum);
                                    handleTaskPromptTypeChange(dayNum, activeIdx, 'poll');
                                  }}
                                  className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${activeInputType === 'poll' ? 'bg-white text-primary shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                  title="Poll Input: A multiple-choice poll. Standard polls use static choices; linked follow-ups use dynamic tags chosen earlier."
                                >
                                  Poll
                                </button>
                                <button 
                                  type="button"
                                  onClick={() => {
                                    setSelectedDay(dayNum);
                                    handleTaskPromptTypeChange(dayNum, activeIdx, 'mark');
                                  }}
                                  className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${activeInputType === 'mark' ? 'bg-white text-primary shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                  title="Mark Complete Input: A simple checklist item that participants can mark as finished once they execute the action step."
                                >
                                  Mark
                                </button>
                                <button 
                                  type="button"
                                  onClick={() => {
                                    setSelectedDay(dayNum);
                                    handleTaskPromptTypeChange(dayNum, activeIdx, 'none');
                                  }}
                                  className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${activeInputType === 'none' ? 'bg-white text-primary shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                  title="None: Action step with no input field — participants simply read and press next."
                                >
                                  None
                                </button>
                              </div>
                              {(() => {
                                const precedingTagSteps = (dayContent.taskInputTypes || [])
                                  .map((type, idx) => {
                                    const rawType = String(type || '');
                                    const isPoll = isStepOrSubStepPoll(rawType);
                                    const isTags = rawType.includes('tags');
                                    const isMarkOrNone = rawType === 'mark' || rawType === 'none' || rawType === 'note';
                                    let resolvedType = 'text';
                                    if (isPoll) resolvedType = 'poll';
                                    else if (isTags) resolvedType = 'tags';
                                    else if (isMarkOrNone) resolvedType = rawType;
                                    return { type: resolvedType, rawType, idx };
                                  })
                                  .filter(item => item.idx < activeIdx);

                                const precedingDaysSteps = getPrecedingDaysTagStepsForDay(dayNum);
                                const nextStepRawType = activeIdx + 1 < (dayContent.taskPrompts?.length || 0) ? (dayContent.taskInputTypes?.[activeIdx + 1] || 'text') : null;
                                const nextStepEffType = nextStepRawType ? getStepVersionValue(nextStepRawType, activeStepVersionMap[`${dayNum}-${activeIdx + 1}`] || 0, 'text') : null;
                                const canLinkToNext = nextStepEffType !== 'none' && nextStepEffType !== 'mark' && nextStepEffType !== 'note';
                                const showSingleLink = activeInputType === 'tags' && canLinkToNext;

                                const precedingTagOnlySteps = precedingTagSteps.filter(item => item.type === 'tags');
                                const precedingPollOnlySteps = precedingTagSteps.filter(item => item.type === 'poll');
                                const precedingTextOnlySteps = precedingTagSteps.filter(item => item.type === 'text' || !item.type);

                                const precedingDaysTagOnlySteps = precedingDaysSteps.filter(item => item.type === 'tags');
                                const precedingDaysPollOnlySteps = precedingDaysSteps.filter(item => item.type === 'poll');
                                const precedingDaysTextOnlySteps = precedingDaysSteps.filter(item => item.type === 'text' || !item.type);

                                const hasPrecedingForTagLink = activeInputType === 'poll' || activeInputType === 'tags'
                                  ? (precedingPollOnlySteps.length > 0 || precedingDaysPollOnlySteps.length > 0 || precedingTagOnlySteps.length > 0 || precedingDaysTagOnlySteps.length > 0)
                                  : (precedingTagOnlySteps.length > 0 || precedingDaysTagOnlySteps.length > 0);
                                const hasPrecedingTexts = precedingTagOnlySteps.length > 0 || precedingDaysTagOnlySteps.length > 0 || precedingPollOnlySteps.length > 0 || precedingDaysPollOnlySteps.length > 0 || precedingTextOnlySteps.length > 0 || precedingDaysTextOnlySteps.length > 0;

                                const showTagLink = isReceivingInputAllowed && hasPrecedingForTagLink && (activeInputType === 'tags' || activeInputType === 'poll');
                                const showTextLink = isReceivingInputAllowed && hasPrecedingTexts && (activeInputType === 'text' || !activeInputType);
                                const hasSelectedSources = (dayContent.taskLinkedSources?.[activeIdx]?.length || 0) > 0;

                                return (
                                  <div className="flex items-center gap-1.5 ml-2">
                                    {showSingleLink && (
                                      <button 
                                        type="button"
                                        onClick={() => {
                                          setSelectedDay(dayNum);
                                          handleToggleLinkToNext(dayNum, activeIdx);
                                        }}
                                        title={dayContent.taskLinkedToNext?.[activeIdx] ? "Link Active: This step is linked to dynamically populate choices or follow-ups for the exact next step. Click to disconnect." : "Link Step: Link this step to feed its selected tags/options as active choices or follow-ups for the exact next question."}
                                        className={`p-1.5 rounded-md transition-all flex items-center justify-center ${dayContent.taskLinkedToNext?.[activeIdx] ? 'bg-primary text-white shadow-sm' : 'bg-gray-100 text-gray-400 hover:text-gray-600'}`}
                                      >
                                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" /></svg>
                                      </button>
                                    )}
                                    {showTagLink && (
                                      <button 
                                        type="button"
                                        onClick={() => {
                                          setSelectedDay(dayNum);
                                          if (activeLinkSelectorIndex === activeIdx && activeLinkSelectorType === 'tag') {
                                            setActiveLinkSelectorIndex(null);
                                          } else {
                                            setActiveLinkSelectorIndex(activeIdx);
                                            setActiveLinkSelectorType('tag');
                                          }
                                        }}
                                        title={
                                          activeInputType === 'poll'
                                            ? (hasSelectedSources ? `Connected to ${dayContent.taskLinkedSources?.[activeIdx]?.length} preceding poll step(s). Click to configure or link more dynamic poll source questions.` : "Link Poll Sources: Pull selected options from previous poll steps to populate this question dynamically.")
                                            : (hasSelectedSources ? `Connected to ${dayContent.taskLinkedSources?.[activeIdx]?.length} preceding tag step(s). Click to configure or link more dynamic tag source questions.` : "Link Tag Sources: Pull selected tags from previous tag steps to populate this question dynamically.")
                                        }
                                        className={`p-1.5 rounded-md transition-all flex items-center justify-center ${activeLinkSelectorIndex === activeIdx && activeLinkSelectorType === 'tag' ? 'bg-primary text-white shadow-sm ring-2 ring-primary/20' : hasSelectedSources ? 'bg-primary/20 text-primary border border-primary/30 font-bold' : 'bg-gray-100 text-gray-400 hover:text-gray-600'}`}
                                      >
                                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                          <path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M6 20h.01M21 12.1a1 1 0 01-.29.7l-7 7a1 1 0 01-1.4 0l-7-7A1 1 0 015 12.1V5a2 2 0 012-2h7.1a1 1 0 01.7.3l7 7a1 1 0 01.29.7z" />
                                        </svg>
                                        {hasSelectedSources && (
                                          <span className="ml-1 text-[10px] font-black bg-primary text-white rounded-full px-1 min-w-[14px]">
                                            {dayContent.taskLinkedSources?.[activeIdx]?.length}
                                          </span>
                                        )}
                                      </button>
                                    )}
                                    {showTextLink && (
                                      <button 
                                        type="button"
                                        onClick={() => {
                                          setSelectedDay(dayNum);
                                          if (activeLinkSelectorIndex === activeIdx && activeLinkSelectorType === 'text') {
                                            setActiveLinkSelectorIndex(null);
                                          } else {
                                            setActiveLinkSelectorIndex(activeIdx);
                                            setActiveLinkSelectorType('text');
                                          }
                                        }}
                                        title={hasSelectedSources ? `Connected to ${dayContent.taskLinkedSources?.[activeIdx]?.length} preceding step(s). Click to configure or link more text source questions.` : "Text to Text Link: Pull responses from previous text/tag/poll steps to auto-spread/fill this question."}
                                        className={`p-1.5 rounded-md transition-all flex items-center justify-center ${activeLinkSelectorIndex === activeIdx && activeLinkSelectorType === 'text' ? 'bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-500/20' : hasSelectedSources ? 'bg-emerald-50 text-emerald-600 border border-emerald-200 font-bold' : 'bg-emerald-50/50 text-emerald-500 border border-emerald-100 hover:bg-emerald-100/80 hover:text-emerald-600'}`}
                                      >
                                        <TypeIcon className="w-4 h-4" />
                                        {hasSelectedSources && (
                                          <span className="ml-1 text-[10px] font-black bg-emerald-600 text-white rounded-full px-1 min-w-[14px]">
                                            {dayContent.taskLinkedSources?.[activeIdx]?.length}
                                          </span>
                                        )}
                                      </button>
                                    )}

                                    {(activeInputType === 'poll' || isStepOrSubStepPoll(activeInputType)) && (
                                      <button 
                                        type="button"
                                        onClick={() => {
                                          setSelectedDay(dayNum);
                                          handleTogglePollArrange(dayNum, activeIdx);
                                        }}
                                        title={dayContent.taskPollArrange?.[activeIdx] ? "Arrange Poll Active: In Sprint View, participants drag options up/down to reposition and rank them. Click to disable." : "Arrange Poll: In Sprint View, participants drag options up/down to reposition and rank them."}
                                        className={`p-1.5 rounded-md transition-all flex items-center justify-center ${dayContent.taskPollArrange?.[activeIdx] ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-200' : 'bg-gray-100 text-gray-400 hover:text-gray-600'}`}
                                      >
                                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                          <polyline points="7 15 12 20 17 15" />
                                          <polyline points="7 9 12 4 17 9" />
                                          <line x1="12" y1="4" x2="12" y2="20" />
                                        </svg>
                                        {dayContent.taskPollArrange?.[activeIdx] && (
                                          <span className="ml-1 text-[10px] font-black bg-indigo-800 text-white rounded-full px-1 min-w-[14px]">
                                            ✓
                                          </span>
                                        )}
                                      </button>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>

                          {/* Specific Input Type buttons (Multi Text, Fill, Spread) */}
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {(!activeInputType || activeInputType === 'text') && (
                              <button 
                                type="button"
                                onClick={() => {
                                  setSelectedDay(dayNum);
                                  const currentLabels = dayContent.taskMultiTextLabels?.[activeIdx];
                                  if (!currentLabels || currentLabels.length === 0) {
                                    const connectedTags = getAvailableConnectedTagsForDay(dayNum, activeIdx);
                                    const labelsToUse = connectedTags.length > 0 ? connectedTags : ['Label 1'];
                                    handleTaskMultiTextLabelsChange(dayNum, activeIdx, labelsToUse);
                                  } else {
                                    handleTaskMultiTextLabelsChange(dayNum, activeIdx, null as any);
                                  }
                                }}
                                className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(dayContent.taskMultiTextLabels?.[activeIdx] && dayContent.taskMultiTextLabels[activeIdx].length > 0) ? 'bg-primary/10 text-primary border border-primary/20 shadow-sm' : 'text-gray-400 hover:text-primary hover:bg-primary/5'}`}
                                title="Multi Text Option: Add multiple labeled text inputs for participants to answer contextually."
                              >
                                {(dayContent.taskMultiTextLabels?.[activeIdx] && dayContent.taskMultiTextLabels[activeIdx].length > 0) ? (
                                  <>
                                    <span className="text-[10px] text-primary mr-0.5">●</span>
                                    <span>Multi Text</span>
                                  </>
                                ) : (
                                  <>
                                    <Plus size={14} />
                                    <span>Multi Text</span>
                                  </>
                                )}
                              </button>
                            )}

                            {(!activeInputType || activeInputType === 'text') && (!dayContent.taskMultiTextLabels?.[activeIdx] || dayContent.taskMultiTextLabels[activeIdx].filter((l: any) => l && String(l).trim()).length === 0) && (
                              <button 
                                type="button"
                                onClick={() => {
                                  setSelectedDay(dayNum);
                                  const currentFill = dayContent.taskFills?.[activeIdx];
                                  if (currentFill === undefined || currentFill === null) {
                                    handleTaskFillChange(dayNum, activeIdx, '');
                                  } else {
                                    handleTaskFillChange(dayNum, activeIdx, null as any);
                                  }
                                }}
                                className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(dayContent.taskFills?.[activeIdx] !== undefined && dayContent.taskFills?.[activeIdx] !== null) ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-xs' : 'text-gray-400 hover:text-primary hover:bg-primary/5'}`}
                                title="Fill Option: Pre-fill the participant's text input with pre-written text or prior responses (e.g. m1 step 3 op 1) so they can edit and continue."
                              >
                                {(dayContent.taskFills?.[activeIdx] !== undefined && dayContent.taskFills?.[activeIdx] !== null) ? (
                                  <>
                                    <span className="text-[10px] text-emerald-500 mr-0.5">●</span>
                                    <span>Fill</span>
                                  </>
                                ) : (
                                  <>
                                    <Plus size={14} />
                                    <span>Fill</span>
                                  </>
                                )}
                              </button>
                            )}

                            {(!activeInputType || activeInputType === 'text' || activeInputType === 'tags') && isLinkedFromPrevious && (() => {
                              const isTagSpreadMode = activeInputType === 'tags';
                              const isSpreadOn = isTagSpreadMode
                                ? dayContent.taskSpread?.[activeIdx] !== false
                                : dayContent.taskSpread?.[activeIdx] === true;
                              const spreadLabel = isTagSpreadMode ? 'Tag Spread' : 'Text Spread';
                              const spreadTitle = isTagSpreadMode
                                ? 'Tag Spread: Brings items from the previous linked step into a tag input to edit, remove, or add tags.'
                                : 'Text Spread: Brings text from the previous linked step into a text input to edit or expand.';
                              return (
                                <button 
                                  type="button" 
                                  onClick={() => {
                                    setSelectedDay(dayNum);
                                    handleToggleSpread(dayNum, activeIdx);
                                  }}
                                  className={`flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg transition-all ${isSpreadOn ? 'bg-primary/10 text-primary border border-primary/20 shadow-sm' : 'text-gray-400 hover:text-primary hover:bg-primary/5 border border-transparent'}`}
                                  title={spreadTitle}
                                >
                                  {isSpreadOn ? (
                                    <>
                                      <span className="text-[10px] text-primary mr-0.5">●</span>
                                      <span>{spreadLabel}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Sparkles size={14} />
                                      <span>{spreadLabel}</span>
                                    </>
                                  )}
                                </button>
                              );
                            })()}
                          </div>
                        </div>

                        {/* Bottom Row (Horizontal Line Below): Hint, Footnote, Ask AI, Video, Metadata + Delete action */}
                        <div className="flex items-center justify-between pt-1.5 border-t border-gray-100">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button 
                              type="button"
                              onClick={() => {
                                setSelectedDay(dayNum);
                                const currentHint = dayContent.taskHints?.[activeIdx];
                                if (currentHint === undefined || currentHint === null) {
                                  handleTaskHintChange(dayNum, activeIdx, '');
                                }
                              }}
                              className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(dayContent.taskHints?.[activeIdx] !== undefined && dayContent.taskHints?.[activeIdx] !== null) ? 'bg-amber-50 text-amber-600 border border-amber-100' : 'text-gray-400 hover:text-primary hover:bg-primary/5'}`}
                              title="Hint Option: Toggle an optional expandable hint or helper prompt to guide the participant if they get stuck."
                            >
                              {(dayContent.taskHints?.[activeIdx] !== undefined && dayContent.taskHints?.[activeIdx] !== null) ? (
                                <>
                                  <span className="text-[10px] text-amber-500 mr-0.5">●</span>
                                  <span>Hint</span>
                                </>
                              ) : (
                                <>
                                  <Plus size={14} />
                                  <span>Hint</span>
                                </>
                              )}
                            </button>

                            <button 
                              type="button"
                              onClick={() => {
                                setSelectedDay(dayNum);
                                const currentFootnote = dayContent.taskFootnotes?.[activeIdx];
                                if (currentFootnote === undefined || currentFootnote === null) {
                                  handleTaskFootnoteChange(dayNum, activeIdx, '');
                                }
                              }}
                              className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(dayContent.taskFootnotes?.[activeIdx] !== undefined && dayContent.taskFootnotes?.[activeIdx] !== null) ? 'bg-indigo-50 text-indigo-600 border border-indigo-100' : 'text-gray-400 hover:text-primary hover:bg-primary/5'}`}
                              title="Footnote Option: Add normal text that appears just below the question step."
                            >
                              {(dayContent.taskFootnotes?.[activeIdx] !== undefined && dayContent.taskFootnotes?.[activeIdx] !== null) ? (
                                <>
                                  <span className="text-[10px] text-indigo-500 mr-0.5">●</span>
                                  <span>Footnote</span>
                                </>
                              ) : (
                                <>
                                  <Plus size={14} />
                                  <span>Footnote</span>
                                </>
                              )}
                            </button>

                            <button 
                              type="button"
                              onClick={() => {
                                setSelectedDay(dayNum);
                                const currentAskAi = dayContent.taskAskAis?.[activeIdx];
                                if (currentAskAi === undefined || currentAskAi === null) {
                                  handleTaskAskAiChange(dayNum, activeIdx, '');
                                }
                              }}
                              className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(dayContent.taskAskAis?.[activeIdx] !== undefined && dayContent.taskAskAis?.[activeIdx] !== null) ? 'bg-purple-50 text-purple-600 border border-purple-200' : 'text-gray-400 hover:text-purple-600 hover:bg-purple-50/50'}`}
                              title="Ask AI Option: Enable Ask AI assistance for participants on this action step with optional custom context."
                            >
                              {(dayContent.taskAskAis?.[activeIdx] !== undefined && dayContent.taskAskAis?.[activeIdx] !== null) ? (
                                <>
                                  <span className="text-[10px] text-purple-500 mr-0.5">●</span>
                                  <Sparkles size={12} className="text-purple-600" />
                                  <span>Ask AI</span>
                                </>
                              ) : (
                                <>
                                  <Plus size={14} />
                                  <span>Ask AI</span>
                                </>
                              )}
                            </button>

                            <button 
                              type="button" 
                              onClick={() => {
                                setSelectedDay(dayNum);
                                const currentResearch = dayContent.taskResearchPrompts?.[activeIdx];
                                if (currentResearch === undefined || currentResearch === null) {
                                  handleTaskResearchPromptChange(dayNum, activeIdx, '');
                                } else {
                                  handleTaskResearchPromptChange(dayNum, activeIdx, null);
                                }
                              }}
                              className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(dayContent.taskResearchPrompts?.[activeIdx] !== undefined && dayContent.taskResearchPrompts?.[activeIdx] !== null) ? 'bg-sky-50 text-sky-700 border border-sky-200 shadow-xs' : 'text-gray-400 hover:text-sky-600 hover:bg-sky-50/50'}`}
                              title="Research Option: Toggle a Copy Research Prompt button for participants right before their input."
                            >
                              {(dayContent.taskResearchPrompts?.[activeIdx] !== undefined && dayContent.taskResearchPrompts?.[activeIdx] !== null) ? (
                                <>
                                  <span className="text-[10px] text-sky-500 mr-0.5">●</span>
                                  <Search size={12} className="text-sky-600" />
                                  <span>Research</span>
                                </>
                              ) : (
                                <>
                                  <Plus size={14} />
                                  <span>Research</span>
                                </>
                              )}
                            </button>

                            <button 
                              type="button"
                              onClick={() => {
                                setSelectedDay(dayNum);
                                const currentVideo = dayContent.taskVideos?.[activeIdx];
                                if (currentVideo === undefined || currentVideo === null) {
                                  handleTaskVideoChange(dayNum, activeIdx, { url: '', start: '', end: '' });
                                }
                              }}
                              className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(dayContent.taskVideos?.[activeIdx] !== undefined && dayContent.taskVideos?.[activeIdx] !== null) ? 'bg-red-50 text-red-600 border border-red-100' : 'text-gray-400 hover:text-red-600 hover:bg-red-50/50'}`}
                              title="YouTube Video: Attach a YouTube video to this action step with custom start and end points."
                            >
                              {(dayContent.taskVideos?.[activeIdx] !== undefined && dayContent.taskVideos?.[activeIdx] !== null) ? (
                                <>
                                  <span className="text-[10px] text-red-500 mr-0.5">●</span>
                                  <Youtube size={13} className="text-red-500" />
                                  <span>Video</span>
                                </>
                              ) : (
                                <>
                                  <Plus size={14} />
                                  <Youtube size={13} />
                                  <span>Video</span>
                                </>
                              )}
                            </button>

                            <button 
                              type="button"
                              onClick={() => {
                                setSelectedDay(dayNum);
                                handleToggleStepMetadata(dayNum, activeIdx);
                              }}
                              className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${dayContent.taskMetadataEnabled?.[activeIdx] ? 'bg-purple-50 text-purple-700 border border-purple-200 shadow-xs' : 'text-gray-400 hover:text-purple-600 hover:bg-purple-50/50'}`}
                              title="Metadata Option: Configure dynamic metadata attribute receive or send (save) on this action step. When receive is on for a poll, displays as a poll option."
                            >
                              {dayContent.taskMetadataEnabled?.[activeIdx] ? (
                                <>
                                  <span className="text-[10px] text-purple-600 mr-0.5">●</span>
                                  <Tag size={12} className="text-purple-600" />
                                  <span>Metadata</span>
                                </>
                              ) : (
                                <>
                                  <Plus size={14} />
                                  <Tag size={12} />
                                  <span>Metadata</span>
                                </>
                              )}
                            </button>
                          </div>

                          {totalSteps > 1 && (
                            <button 
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDay(dayNum);
                                if (window.confirm(`Are you sure you want to delete Action Step ${activeIdx + 1} for Day ${dayNum}?`)) {
                                  handleRemoveStepForDay(dayNum, activeIdx);
                                }
                              }}
                              className="p-1 px-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50/50 rounded-lg transition-colors flex items-center justify-center ml-1 cursor-pointer"
                              title="Remove Step: Permanently delete this action step from today's active curriculum list."
                            >
                              <Trash2 size={13} strokeWidth={2} />
                            </button>
                          )}
                        </div>
                      </div>

                    {/* Multi-Link selector inside card */}
                    {(() => {
                      const rawPrecedingSteps = (dayContent.taskInputTypes || [])
                        .map((type, idx) => {
                          const rawType = String(type || '');
                          const isPoll = isStepOrSubStepPoll(rawType);
                          const isTags = rawType.includes('tags');
                          const isMarkOrNone = rawType === 'mark' || rawType === 'none' || rawType === 'note';
                          let resolvedType = 'text';
                          if (isPoll) resolvedType = 'poll';
                          else if (isTags) resolvedType = 'tags';
                          else if (isMarkOrNone) resolvedType = rawType;
                          const rawPrompt = dayContent.taskPrompts?.[idx] || (idx === 0 ? dayContent.taskPrompt : '') || `Step ${idx + 1}`;
                          const pVersions = parseStepVersions(rawPrompt);
                          return {
                            type: resolvedType,
                            rawType,
                            idx,
                            subStepsCount: pVersions.length,
                            prompt: pVersions[0] || rawPrompt
                          };
                        })
                        .filter(item => item.idx < activeIdx);
                      
                      const rawPrecedingDaysSteps = getPrecedingDaysTagStepsForDay(dayNum);

                      const isTargetPoll = activeInputType === 'poll' || activeLinkSelectorType === 'poll';
                      const isTargetTag = activeInputType === 'tags' && activeLinkSelectorType === 'tag';

                      const precedingMatchingSteps = rawPrecedingSteps.filter(item => {
                        if (isTargetPoll) {
                          return item.type === 'poll' || isStepOrSubStepPoll(item.rawType) || item.type === 'tags';
                        } else if (isTargetTag) {
                          return item.type === 'tags' || item.type === 'poll' || isStepOrSubStepPoll(item.rawType);
                        } else {
                          return item.type === 'text' || item.type === 'tags' || item.type === 'poll' || isStepOrSubStepPoll(item.rawType);
                        }
                      });

                      const precedingDaysMatchingSteps = rawPrecedingDaysSteps.filter(item => {
                        if (isTargetPoll) {
                          return item.type === 'poll' || item.type === 'tags';
                        } else if (isTargetTag) {
                          return item.type === 'tags' || item.type === 'poll';
                        } else {
                          return item.type === 'text' || item.type === 'tags' || item.type === 'poll';
                        }
                      });

                      const showSelector = isReceivingInputAllowed && activeLinkSelectorIndex === activeIdx && isActiveCard && (precedingMatchingSteps.length > 0 || precedingDaysMatchingSteps.length > 0);
                      
                      if (showSelector) {
                        const yesterdayNum = dayNum - 1;
                        const yesterdaySteps = precedingDaysMatchingSteps.filter(s => s.day === yesterdayNum);
                        const earlierSteps = precedingDaysMatchingSteps.filter(s => s.day < yesterdayNum);
                        const hasEarlier = earlierSteps.length > 0;
                        const isEarlierExpanded = !expandedStepEarlierDays || !expandedStepEarlierDays[activeIdx] ? false : expandedStepEarlierDays[activeIdx];

                        return (
                          <div className="mt-3 p-4 bg-gray-50 border border-gray-200 rounded-xl animate-fade-in relative z-30 space-y-3 text-left">
                            <div className="text-[10px] font-black text-gray-500 uppercase tracking-wider flex items-center justify-between">
                              <span>
                                {isTargetPoll
                                  ? "Link this question to receive choices/options from preceding poll or tag steps:"
                                  : isTargetTag
                                    ? "Link this question to receive choices/options from preceding tag or poll steps:"
                                    : "Link this question to pull dynamic responses/tags from preceding steps:"}
                              </span>
                              {((dayContent.taskLinkedSources?.[activeIdx]?.length || 0) > 0) && (
                                <button 
                                  type="button" 
                                  onClick={() => {
                                    setSelectedDay(dayNum);
                                    handleClearSourceLinks(dayNum, activeIdx);
                                  }}
                                  className="p-1 px-2.5 bg-red-50 hover:bg-red-100 text-red-500 hover:text-red-700 rounded-lg border border-red-100 transition-colors cursor-pointer text-[9px] font-black uppercase tracking-widest flex items-center gap-1 ml-auto mr-4"
                                  title="Delete all links: Disconnect all linked dynamic source steps from this question."
                                >
                                  <Trash2 size={10} />
                                  <span>Delete Links</span>
                                </button>
                              )}
                              <button 
                                type="button" 
                                onClick={() => setActiveLinkSelectorIndex(null)}
                                className="text-gray-400 hover:text-gray-600 text-xs font-bold"
                              >
                                ✕ Close
                              </button>
                            </div>

                            {/* Today's Preceding Steps */}
                            {precedingMatchingSteps.length > 0 && (
                              <div className="space-y-1.5">
                                <div className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Today's Preceding Steps:</div>
                                <div className="flex flex-wrap gap-2">
                                  {precedingMatchingSteps.map(step => {
                                    const isLinked = dayContent.taskLinkedSources?.[activeIdx]?.includes(step.idx);
                                    return (
                                      <button
                                        key={step.idx}
                                        type="button"
                                        onClick={() => {
                                          setSelectedDay(dayNum);
                                          handleToggleSourceLink(dayNum, activeIdx, step.idx);
                                        }}
                                        className={`px-3 py-1.5 text-xs font-black rounded-lg transition-all border flex items-center gap-1.5 ${
                                          isLinked 
                                            ? 'bg-primary text-white border-primary shadow-sm' 
                                            : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400 hover:bg-gray-50'
                                        }`}
                                      >
                                        <span>Step {step.idx + 1}</span>
                                        {isLinked ? (
                                          <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                                        ) : (
                                          <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Yesterday's steps */}
                            {yesterdaySteps.length > 0 && (
                              <div className="space-y-1.5 pt-1.5 border-t border-gray-200/50">
                                <div className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Previous (Move {yesterdayNum}):</div>
                                <div className="flex flex-wrap gap-2">
                                  {yesterdaySteps.map(step => {
                                    const encodedVal = -(step.day * 100 + step.stepIdx);
                                    const isLinked = dayContent.taskLinkedSources?.[activeIdx]?.includes(encodedVal);
                                    return (
                                      <button
                                        key={`prev-${step.day}-${step.stepIdx}`}
                                        type="button"
                                        onClick={() => {
                                          setSelectedDay(dayNum);
                                          handleToggleSourceLink(dayNum, activeIdx, encodedVal);
                                        }}
                                        className={`px-3 py-1.5 text-xs font-black rounded-lg transition-all border flex items-center gap-1.5 ${
                                          isLinked 
                                            ? 'bg-primary text-white border-primary shadow-sm' 
                                            : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400 hover:bg-gray-50'
                                        }`}
                                      >
                                        <span>Move {step.day} - Step {step.stepIdx + 1}</span>
                                        {isLinked ? (
                                          <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                                        ) : (
                                          <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Earlier days */}
                            {hasEarlier && (
                              <div className="pt-1.5 border-t border-gray-200/50">
                                {!isEarlierExpanded ? (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedStepEarlierDays(prev => ({ ...prev, [activeIdx]: true }))}
                                    className="text-[10px] font-bold text-primary hover:underline flex items-center gap-1"
                                  >
                                    ... show more previous moves
                                  </button>
                                ) : (
                                  <div className="space-y-3">
                                    {Array.from(new Set(earlierSteps.map(s => s.day))).sort((a, b) => b - a).map(pDayNum => {
                                      const daySteps = earlierSteps.filter(s => s.day === pDayNum);
                                      return (
                                        <div key={pDayNum} className="space-y-1.5">
                                          <div className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Move {pDayNum}:</div>
                                          <div className="flex flex-wrap gap-2">
                                            {daySteps.map(step => {
                                              const encodedVal = -(step.day * 100 + step.stepIdx);
                                              const isLinked = dayContent.taskLinkedSources?.[activeIdx]?.includes(encodedVal);
                                              return (
                                                <button
                                                  key={`prev-${step.day}-${step.stepIdx}`}
                                                  type="button"
                                                  onClick={() => {
                                                    setSelectedDay(dayNum);
                                                    handleToggleSourceLink(dayNum, activeIdx, encodedVal);
                                                  }}
                                                  className={`px-3 py-1.5 text-xs font-black rounded-lg transition-all border flex items-center gap-1.5 ${
                                                    isLinked 
                                                      ? 'bg-primary text-white border-primary shadow-sm' 
                                                      : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400 hover:bg-gray-50'
                                                  }`}
                                                >
                                                  <span>Move {step.day} - Step {step.stepIdx + 1}</span>
                                                  {isLinked ? (
                                                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                                                  ) : (
                                                    <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
                                                  )}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            )}

                            <p className="text-[9px] font-bold text-gray-400 mt-2 italic">
                              Click preceding step numbers to toggle. Any tags/options defined in those steps will feed into this step.
                            </p>
                          </div>
                        );
                      }
                      return null;
                    })()}

                    {/* Task Fill edit input */}
                    {dayContent.taskFills?.[activeIdx] !== undefined && dayContent.taskFills?.[activeIdx] !== null && (
                      <div className="mt-2 animate-fade-in border border-emerald-200/80 rounded-2xl p-3 bg-emerald-50/20 text-left">
                        <div className="flex justify-between items-center mb-1.5">
                          <label className="text-[9px] font-black text-emerald-700 uppercase tracking-widest px-0.5 flex items-center gap-1.5">
                            <span className="text-[11px]">✍️</span> Pre-filled Text (Fill)
                          </label>
                          <div className="flex items-center gap-1.5">
                            {selectedText && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDay(dayNum);
                                  handleTaskFillChange(dayNum, activeIdx, selectedText);
                                  setLastAssignedField(`fill-${activeIdx}`);
                                  setTimeout(() => setLastAssignedField(null), 1500);
                                  setSelectedText('');
                                }}
                                className="px-1.5 py-0.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-[8px] font-bold rounded border border-emerald-300 flex items-center gap-0.5 cursor-pointer"
                              >
                                Assign Selected
                              </button>
                            )}
                            <button 
                              type="button" 
                              onClick={() => {
                                  setSelectedDay(dayNum);
                                  handleTaskFillChange(dayNum, activeIdx, null as any);
                              }}
                              className="text-gray-400 hover:text-red-500 transition-colors p-0.5 cursor-pointer"
                              title="Remove Fill"
                            >
                              <X size={13} />
                            </button>
                          </div>
                        </div>
                        <textarea 
                          value={dayContent.taskFills[activeIdx] || ''} 
                          onChange={e => {
                            setSelectedDay(dayNum);
                            handleTaskFillChange(dayNum, activeIdx, e.target.value);
                          }} 
                          rows={2} 
                          className="w-full px-3 py-2 text-xs bg-white border border-emerald-200/90 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none text-gray-900 font-medium placeholder:text-gray-400 resize-y transition-all" 
                          placeholder="e.g. I will {m1 step 3 op 1} to produce something for {m1 step 2}..." 
                        />
                        <p className="text-[10px] text-gray-500 mt-1 px-0.5">
                          Pre-fills the participant's text field with initial text/interpolated tokens so they can edit and continue.
                        </p>
                      </div>
                    )}

                    {/* Task Footnote edit input */}
                    {dayContent.taskFootnotes?.[activeIdx] !== undefined && dayContent.taskFootnotes?.[activeIdx] !== null && (
                      <div className={`mt-2 animate-fade-in border border-indigo-100 rounded-2xl p-3 bg-indigo-50/5 ${isLastAssignedFootnote ? 'ring-2 ring-indigo-500 ring-offset-2' : ''}`}>
                        <div className="flex justify-between items-center mb-1">
                          <label className="text-[9px] font-black text-indigo-500 uppercase tracking-widest px-1">Task Footnote</label>
                          <div className="flex items-center gap-1.5">
                            {selectedText && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDay(dayNum);
                                  handleTaskFootnoteChange(dayNum, activeIdx, selectedText);
                                  setLastAssignedField(`footnote-${activeIdx}`);
                                  setTimeout(() => setLastAssignedField(null), 1500);
                                  setSelectedText('');
                                }}
                                className="px-1.5 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[8px] font-bold rounded border border-indigo-200 flex items-center gap-0.5"
                              >
                                Assign Selected
                              </button>
                            )}
                            <button 
                              type="button" 
                              onClick={() => {
                                  setSelectedDay(dayNum);
                                  handleTaskFootnoteChange(dayNum, activeIdx, null as any);
                              }}
                              className="text-gray-300 hover:text-red-500 transition-colors"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        </div>
                        <textarea 
                          value={dayContent.taskFootnotes[activeIdx] || ''} 
                          onChange={e => {
                            setSelectedDay(dayNum);
                            handleTaskFootnoteChange(dayNum, activeIdx, e.target.value);
                          }} 
                          rows={2} 
                          className={smallEditorInputClasses + " p-3 !py-2.5 w-full border-indigo-100 bg-indigo-50/20 text-gray-750 font-medium text-sm"} 
                          placeholder="Add a footnote..." 
                        />
                      </div>
                    )}



                    {/* Task Ask AI edit input */}
                    {dayContent.taskAskAis?.[activeIdx] !== undefined && dayContent.taskAskAis?.[activeIdx] !== null && (
                      <div className="mt-2 animate-fade-in border border-purple-100 rounded-2xl p-3 bg-purple-50/10">
                        <div className="flex justify-between items-center mb-1">
                          <label className="text-[9px] font-black text-purple-600 uppercase tracking-widest px-1 flex items-center gap-1.5">
                            <Sparkles size={11} className="text-purple-600" /> Task Ask AI (Optional Guidance / Context)
                          </label>
                          <div className="flex items-center gap-1.5">
                            <button 
                              type="button" 
                              onClick={() => {
                                  setSelectedDay(dayNum);
                                  handleTaskAskAiChange(dayNum, activeIdx, null as any);
                              }}
                              className="text-gray-300 hover:text-red-500 transition-colors"
                              title="Remove Ask AI from this step"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        </div>
                        <textarea 
                          value={typeof dayContent.taskAskAis[activeIdx] === 'string' ? dayContent.taskAskAis[activeIdx] : ''} 
                          onChange={e => {
                            setSelectedDay(dayNum);
                            handleTaskAskAiChange(dayNum, activeIdx, e.target.value);
                          }} 
                          rows={2} 
                          className={smallEditorInputClasses + " p-3 !py-2.5 w-full border-purple-100 bg-purple-50/20 text-gray-750 font-medium text-sm"} 
                          placeholder="Add custom context/guidance for Ask AI, or leave empty for default AI..." 
                        />
                      </div>
                    )}

                    {/* Task Research Prompt edit input */}
                    {dayContent.taskResearchPrompts?.[activeIdx] !== undefined && dayContent.taskResearchPrompts?.[activeIdx] !== null && (
                      <div className="mt-2 animate-fade-in border border-sky-200/80 rounded-2xl p-3 bg-sky-50/20">
                        <div className="flex justify-between items-center mb-1.5">
                          <label className="text-[9px] font-black text-sky-700 uppercase tracking-widest px-0.5 flex items-center gap-1.5">
                            <Search size={11} className="text-sky-600" /> Research Prompt
                          </label>
                          <button 
                            type="button" 
                            onClick={() => {
                              setSelectedDay(dayNum);
                              handleTaskResearchPromptChange(dayNum, activeIdx, null);
                            }}
                            className="text-gray-300 hover:text-red-500 transition-colors"
                            title="Turn off Research for this step"
                          >
                            <X size={12} />
                          </button>
                        </div>
                        <textarea 
                          value={typeof dayContent.taskResearchPrompts[activeIdx] === 'string' ? dayContent.taskResearchPrompts[activeIdx] : ''} 
                          onChange={e => {
                            setSelectedDay(dayNum);
                            handleTaskResearchPromptChange(dayNum, activeIdx, e.target.value);
                          }} 
                          rows={3} 
                          className={smallEditorInputClasses + " p-3 !py-2.5 w-full border-sky-200 bg-white text-gray-900 font-medium text-xs"} 
                          placeholder="Enter research prompt for participants to copy (supports tokens like {Step 1}, {m1 step 2})..." 
                        />
                      </div>
                    )}

                    {/* Task Video edit input */}
                    {dayContent.taskVideos?.[activeIdx] !== undefined && dayContent.taskVideos?.[activeIdx] !== null && (
                      <div className="mt-2.5 p-3.5 bg-red-50/20 border border-red-200/70 rounded-2xl animate-fade-in text-left space-y-2.5">
                        <div className="flex justify-between items-center pb-1 border-b border-red-100">
                          <label className="text-[9px] font-black text-red-600 uppercase tracking-widest px-0.5 flex items-center gap-1.5">
                            <Youtube size={14} className="text-red-600" /> Attached YouTube Resource
                          </label>
                          <button 
                            type="button" 
                            onClick={() => {
                              setSelectedDay(dayNum);
                              handleTaskVideoChange(dayNum, activeIdx, null as any);
                            }}
                            className="text-gray-400 hover:text-red-500 transition-colors p-1"
                            title="Remove video resource"
                          >
                            <X size={13} />
                          </button>
                        </div>
                        
                        <div className="space-y-1">
                          <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider">YouTube URL or Video ID</label>
                          <input 
                            type="text"
                            value={dayContent.taskVideos[activeIdx]?.url || ''}
                            onChange={e => {
                              setSelectedDay(dayNum);
                              const curr = dayContent.taskVideos?.[activeIdx] || { url: '', start: '', end: '' };
                              handleTaskVideoChange(dayNum, activeIdx, { ...curr, url: e.target.value });
                            }}
                            className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-red-100 focus:border-red-400 outline-none text-gray-800"
                            placeholder="e.g. https://www.youtube.com/watch?v=dQw4w9WgXcQ or dQw4w9WgXcQ"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider">Start Time (sec or mm:ss)</label>
                            <input 
                              type="text"
                              value={dayContent.taskVideos[activeIdx]?.start ?? ''}
                              onChange={e => {
                                setSelectedDay(dayNum);
                                const curr = dayContent.taskVideos?.[activeIdx] || { url: '', start: '', end: '' };
                                handleTaskVideoChange(dayNum, activeIdx, { ...curr, start: e.target.value });
                              }}
                              className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-red-100 focus:border-red-400 outline-none text-gray-800"
                              placeholder="e.g. 0:30 or 30"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider">End Time (sec or mm:ss)</label>
                            <input 
                              type="text"
                              value={dayContent.taskVideos[activeIdx]?.end ?? ''}
                              onChange={e => {
                                setSelectedDay(dayNum);
                                const curr = dayContent.taskVideos?.[activeIdx] || { url: '', start: '', end: '' };
                                handleTaskVideoChange(dayNum, activeIdx, { ...curr, end: e.target.value });
                              }}
                              className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-red-100 focus:border-red-400 outline-none text-gray-800"
                              placeholder="e.g. 2:15 or 135"
                            />
                          </div>
                        </div>

                        {/* Video Preview if valid URL/ID */}
                        {(() => {
                          const vidUrl = dayContent.taskVideos[activeIdx]?.url;
                          const videoId = vidUrl ? extractYouTubeId(vidUrl) : null;
                          if (!videoId) return null;
                          const startSec = parseTimeToSeconds(dayContent.taskVideos[activeIdx]?.start);
                          const endSec = parseTimeToSeconds(dayContent.taskVideos[activeIdx]?.end);
                          const embedUrl = `https://www.youtube.com/embed/${videoId}?start=${startSec}${endSec ? `&end=${endSec}` : ''}&rel=0`;
                          return (
                            <div className="pt-1">
                              <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Coach Preview (Embed)</p>
                              <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-gray-200 shadow-xs bg-black">
                                <iframe 
                                  src={embedUrl}
                                  title="Video Preview"
                                  frameBorder="0"
                                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                  allowFullScreen
                                  className="absolute top-0 left-0 w-full h-full"
                                  referrerPolicy="no-referrer"
                                />
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {/* Metadata Step Configuration Card */}
                    {dayContent.taskMetadataEnabled?.[activeIdx] && (
                      <div className="mt-2.5 p-3.5 bg-purple-50/40 border border-purple-200/80 rounded-2xl animate-fade-in text-left space-y-3">
                        <div className="flex justify-between items-center pb-1 border-b border-purple-100">
                          <label className="text-[9px] font-black text-purple-700 uppercase tracking-widest px-0.5 flex items-center gap-1.5">
                            <Tag size={13} className="text-purple-700" /> Metadata Step Configuration
                          </label>
                          <button 
                            type="button" 
                            onClick={() => {
                              setSelectedDay(dayNum);
                              const nextEnabled = [...(dayContent.taskMetadataEnabled || [])];
                              nextEnabled[activeIdx] = false;
                              updateFieldForDay(dayNum, 'taskMetadataEnabled', nextEnabled);
                            }}
                            className="text-gray-400 hover:text-red-500 transition-colors p-1 cursor-pointer"
                            title="Turn off Metadata for this step"
                          >
                            <X size={13} />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider">
                              Attribute Selection
                            </label>
                            <CustomSelect
                              value={dayContent.taskMetadataConfigs?.[activeIdx]?.attribute || 'primary_goal'}
                              onChange={(val) => {
                                setSelectedDay(dayNum);
                                const nextConfigs = [...(dayContent.taskMetadataConfigs || [])];
                                while (nextConfigs.length <= activeIdx) nextConfigs.push(null);
                                const current = nextConfigs[activeIdx] || { attribute: 'primary_goal', mode: 'receive' };
                                nextConfigs[activeIdx] = { ...current, attribute: String(val) };
                                updateFieldForDay(dayNum, 'taskMetadataConfigs', nextConfigs);
                              }}
                              options={getMetadataFields().map(f => ({
                                value: f.key,
                                label: `${f.label} (${f.placeholderSample})`
                              }))}
                              placeholder="Select Metadata Attribute..."
                              className="w-full text-xs"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider">
                              Action Mode
                            </label>
                            <CustomSelect
                              value={dayContent.taskMetadataConfigs?.[activeIdx]?.mode || 'receive'}
                              onChange={(val) => {
                                setSelectedDay(dayNum);
                                const nextConfigs = [...(dayContent.taskMetadataConfigs || [])];
                                while (nextConfigs.length <= activeIdx) nextConfigs.push(null);
                                const current = nextConfigs[activeIdx] || { attribute: 'primary_goal', mode: 'receive' };
                                nextConfigs[activeIdx] = { ...current, mode: String(val) as 'receive' | 'send' };
                                updateFieldForDay(dayNum, 'taskMetadataConfigs', nextConfigs);
                              }}
                              options={[
                                { value: 'receive', label: '📥 Receive (Display in poll options / step)' },
                                { value: 'send', label: '📤 Send / Save (Store participant response)' }
                              ]}
                              placeholder="Select Mode..."
                              className="w-full text-xs"
                            />
                          </div>
                        </div>

                        {(dayContent.taskMetadataConfigs?.[activeIdx]?.mode || 'receive') === 'receive' && (
                          <div className="p-2.5 bg-white/80 rounded-xl border border-purple-100 flex flex-col gap-1 text-[11px] text-purple-900">
                            <p className="font-semibold flex items-center gap-1.5">
                              <span>✨</span>
                              {activeInputType === 'poll' 
                                ? "Poll Option Receive: Displays participant's saved attribute value as one of the poll choices. If nothing to display, only default configured options show."
                                : "Receive Mode: Pulls participant's saved metadata value for this attribute."}
                            </p>
                            {(() => {
                              const attrKey = dayContent.taskMetadataConfigs?.[activeIdx]?.attribute || 'primary_goal';
                              const sourceStepConfig = findMetadataSourceStepAcrossSprints(
                                attrKey,
                                [sprint, ...catalogList].filter(Boolean)
                              );
                              const isPrerequisiteOn = !!dayContent.taskPrerequisiteEnabled?.[activeIdx];

                              return (
                                <div className="w-full pt-2 mt-1 border-t border-purple-100 flex flex-col gap-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[10px] font-black uppercase tracking-wider text-purple-800 flex items-center gap-1">
                                      <span>📍</span> Original Source Step:
                                    </span>
                                    {sourceStepConfig && !sourceStepConfig.isFallback ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedDay(dayNum);
                                          const nextEnabled = [...(dayContent.taskPrerequisiteEnabled || [])];
                                          while (nextEnabled.length <= activeIdx) nextEnabled.push(false);
                                          nextEnabled[activeIdx] = !nextEnabled[activeIdx];
                                          updateFieldForDay(dayNum, 'taskPrerequisiteEnabled', nextEnabled);

                                          const nextConfigs = [...(dayContent.taskPrerequisiteConfigs || [])];
                                          while (nextConfigs.length <= activeIdx) nextConfigs.push(null);
                                          nextConfigs[activeIdx] = nextEnabled[activeIdx] ? sourceStepConfig : null;
                                          updateFieldForDay(dayNum, 'taskPrerequisiteConfigs', nextConfigs);
                                        }}
                                        className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 border shadow-xs ${
                                          isPrerequisiteOn
                                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-sm'
                                            : 'bg-white hover:bg-purple-100 text-purple-950 border-purple-300'
                                        }`}
                                        title="Click to toggle ON/OFF: When active, participants who haven't completed this step in the original sprint will see and finish it before proceeding."
                                      >
                                        <span className={`w-2 h-2 rounded-full ${isPrerequisiteOn ? 'bg-white animate-pulse' : 'bg-purple-500'}`} />
                                        <span className="font-extrabold tracking-tight">
                                          {sourceStepConfig.sourceSprintTitle} • M{sourceStepConfig.sourceDay || 1} Step {(sourceStepConfig.sourceStepIndex ?? 0) + 1}
                                        </span>
                                        <span className={`text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded font-black ${
                                          isPrerequisiteOn ? 'bg-emerald-800 text-white' : 'bg-purple-100 text-purple-800'
                                        }`}>
                                          {isPrerequisiteOn ? 'ACTIVE (ON)' : 'SET ON'}
                                        </span>
                                      </button>
                                    ) : (
                                      <span className="text-[11px] text-gray-500 italic bg-white/70 px-2.5 py-0.5 rounded-lg border border-gray-200">
                                        {`Metadata [${attrKey}] save step not found in other sprints yet`}
                                      </span>
                                    )}
                                  </div>
                                  {sourceStepConfig && !sourceStepConfig.isFallback && (
                                    <span className="text-[10px] text-gray-600 font-medium italic">
                                      {isPrerequisiteOn 
                                        ? '✓ Exact step will show in Sprint View for participants who missed original sprint'
                                        : 'Click to require this step before proceeding in Sprint View'}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        )}

                        {(dayContent.taskMetadataConfigs?.[activeIdx]?.mode === 'send') && (
                          <div className="p-2.5 bg-white/80 rounded-xl border border-purple-100 text-[11px] text-purple-900 font-medium">
                            <span>📤 When participant answers or completes this step, their response will be automatically stored to their profile as: </span>
                            <span className="font-bold underline">{dayContent.taskMetadataConfigs?.[activeIdx]?.attribute || 'primary_goal'}</span>.
                          </div>
                        )}
                      </div>
                    )}

                    {/* Task Hint edit input */}
                    {dayContent.taskHints?.[activeIdx] !== undefined && dayContent.taskHints?.[activeIdx] !== null && (
                      <div className={`mt-2 animate-fade-in border border-amber-100 rounded-2xl p-3 bg-amber-50/5 ${isLastAssignedHint ? 'ring-2 ring-amber-500 ring-offset-2' : ''}`}>
                        <div className="flex justify-between items-center mb-1.5 flex-wrap gap-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <label className="text-[9px] font-black text-amber-500 uppercase tracking-widest px-1">Task Hint</label>
                            
                            {(() => {
                              const tabKey = `${dayNum}-${activeIdx}`;
                              const currentHintRaw = dayContent.taskHints[activeIdx] || '';
                              const versions = parseHintVersions(currentHintRaw);
                              const activeTab = Math.min(activeHintTabMap[tabKey] || 0, Math.max(0, versions.length - 1));

                              return (
                                <div className="flex items-center gap-1">
                                  {versions.map((_, vIdx) => (
                                    <button
                                      key={vIdx}
                                      type="button"
                                      onClick={() => {
                                        setSelectedDay(dayNum);
                                        setActiveHintTabMap(prev => ({ ...prev, [tabKey]: vIdx }));
                                      }}
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-black transition-all cursor-pointer border ${
                                        activeTab === vIdx
                                          ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                                          : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                                      }`}
                                      title={vIdx === 0 ? 'Hint 1 (Default / Option 1)' : `Hint ${vIdx + 1} (For Option ${vIdx + 1})`}
                                    >
                                      {vIdx + 1}
                                    </button>
                                  ))}

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedDay(dayNum);
                                      const newVersions = [...versions, ''];
                                      const newActiveIdx = newVersions.length - 1;
                                      setActiveHintTabMap(prev => ({ ...prev, [tabKey]: newActiveIdx }));
                                      handleTaskHintChange(dayNum, activeIdx, serializeHintVersions(newVersions));
                                    }}
                                    className="px-2 py-0.5 bg-amber-100 hover:bg-amber-200 active:scale-95 text-amber-900 rounded-md text-[10px] font-black flex items-center gap-0.5 transition-all cursor-pointer border border-amber-300/60"
                                    title="Add another Hint version for Option 2, 3..."
                                  >
                                    <Plus size={11} strokeWidth={3} />
                                  </button>

                                  {versions.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedDay(dayNum);
                                        const newVersions = versions.filter((_, idx) => idx !== activeTab);
                                        const newActiveIdx = Math.max(0, activeTab - 1);
                                        setActiveHintTabMap(prev => ({ ...prev, [tabKey]: newActiveIdx }));
                                        handleTaskHintChange(dayNum, activeIdx, serializeHintVersions(newVersions));
                                      }}
                                      className="p-1 text-gray-400 hover:text-red-500 transition-colors ml-0.5"
                                      title="Remove this hint version"
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  )}
                                </div>
                              );
                            })()}
                          </div>

                          <div className="flex items-center gap-1.5 ml-auto">
                            {selectedText && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDay(dayNum);
                                  const tabKey = `${dayNum}-${activeIdx}`;
                                  const versions = parseHintVersions(dayContent.taskHints?.[activeIdx] || '');
                                  const activeTab = Math.min(activeHintTabMap[tabKey] || 0, Math.max(0, versions.length - 1));
                                  const updatedVersions = [...versions];
                                  updatedVersions[activeTab] = selectedText;
                                  handleTaskHintChange(dayNum, activeIdx, serializeHintVersions(updatedVersions));
                                  setLastAssignedField(`hint-${activeIdx}`);
                                  setTimeout(() => setLastAssignedField(null), 1500);
                                  setSelectedText('');
                                }}
                                className="px-1.5 py-0.5 bg-amber-50 hover:bg-amber-100 text-amber-700 text-[8px] font-bold rounded border border-amber-200 flex items-center gap-0.5"
                              >
                                Assign Selected
                              </button>
                            )}
                            <button 
                              type="button" 
                              onClick={() => {
                                setSelectedDay(dayNum);
                                handleTaskHintChange(dayNum, activeIdx, null as any);
                              }}
                              className="text-gray-300 hover:text-red-500 transition-colors ml-1"
                              title="Remove Task Hint completely"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        </div>

                        {(() => {
                          const tabKey = `${dayNum}-${activeIdx}`;
                          const versions = parseHintVersions(dayContent.taskHints[activeIdx] || '');
                          const activeTab = Math.min(activeHintTabMap[tabKey] || 0, Math.max(0, versions.length - 1));
                          const activeHintText = versions[activeTab] || '';

                          return (
                            <textarea 
                              value={activeHintText} 
                              onChange={e => {
                                setSelectedDay(dayNum);
                                const updatedVersions = [...versions];
                                updatedVersions[activeTab] = e.target.value;
                                handleTaskHintChange(dayNum, activeIdx, serializeHintVersions(updatedVersions));
                              }} 
                              rows={2} 
                              className={smallEditorInputClasses + " p-3 !py-2.5 w-full border-amber-100 bg-amber-50/20 text-gray-750 font-medium text-sm"} 
                              placeholder={
                                versions.length > 1 
                                  ? `Add hint for option ${activeTab + 1}...` 
                                  : "Add a hint to help the participant..."
                              } 
                            />
                          );
                        })()}
                      </div>
                    )}

                    {/* Multi Text label configuration */}
                    {(!activeInputType || activeInputType === 'text') && (() => {
                      const stepLabels = Array.isArray(dayContent.taskMultiTextLabels?.[activeIdx])
                        ? dayContent.taskMultiTextLabels[activeIdx]
                        : (typeof dayContent.taskMultiTextLabels?.[activeIdx] === 'string'
                            ? (() => { try { const p = JSON.parse(dayContent.taskMultiTextLabels[activeIdx]); return Array.isArray(p) ? p : []; } catch { return []; } })()
                            : []);
                      if (stepLabels.length === 0) return null;

                      return (
                        <div className="mt-2 pl-2 border-l-2 border-purple-200/50 space-y-2 animate-fade-in text-[11px]">
                          <div className="flex items-center justify-between">
                            <p className="font-semibold text-purple-600">Multi-Text Fields & Label Links:</p>
                          </div>
                          <div className="space-y-2">
                            {stepLabels.map((lbl, lblIndex) => {
                              const rawSigs = (dayContent.taskMultiTextSignals as any)?.[activeIdx]?.[lblIndex];
                              let sigs: string[] = [];
                              if (Array.isArray(rawSigs)) {
                                sigs = rawSigs.filter((s: any) => s && String(s).trim().length > 0).map(String);
                              } else if (typeof rawSigs === 'string') {
                                try {
                                  const p = JSON.parse(rawSigs);
                                  sigs = Array.isArray(p) ? p.filter((s: any) => s && String(s).trim().length > 0).map(String) : (String(rawSigs).trim() ? [String(rawSigs).trim()] : []);
                                } catch {
                                  sigs = String(rawSigs).trim() ? [String(rawSigs).trim()] : [];
                                }
                              }
                              const linkedTarget = dayContent.taskMultiTextLinks?.[activeIdx]?.[lblIndex];
                              const isSignalEditorOpen = activeSignalEditor?.dayNum === dayNum && activeSignalEditor?.stepIdx === activeIdx && activeSignalEditor?.lblIndex === lblIndex;
                              const isLinkSelectorOpen = activeLabelLinkSelector?.dayNum === dayNum && activeLabelLinkSelector?.stepIdx === activeIdx && activeLabelLinkSelector?.lblIndex === lblIndex;
                              const linkOptions = getAvailableMultiTextLinkOptions(dayNum, activeIdx);

                              return (
                                <div key={lblIndex} className="bg-white/80 border border-gray-200 rounded-lg p-2 space-y-1.5 shadow-xs">
                                  <div className="flex gap-1.5 items-center">
                                    <span className="text-gray-450 text-[10px] font-bold w-4 shrink-0">{lblIndex + 1}</span>
                                    
                                    {linkedTarget ? (
                                      <div className="flex-1 flex items-center justify-between px-2.5 py-1 bg-emerald-50/70 border border-emerald-200 rounded-lg text-xs font-bold text-emerald-800">
                                        <span className="truncate">🔗 Linked to: {formatMultiTextLinkName(linkedTarget)}</span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedDay(dayNum);
                                            handleTaskMultiTextLinksChange(dayNum, activeIdx, lblIndex, null);
                                          }}
                                          className="text-[10px] text-emerald-600 hover:text-red-500 font-black ml-2 px-1 hover:bg-red-50 rounded transition-all cursor-pointer"
                                          title="Disconnect Link"
                                        >
                                          ✕ Unlink
                                        </button>
                                      </div>
                                    ) : (
                                      <input 
                                        type="text"
                                        value={lbl}
                                        onChange={(e) => {
                                          setSelectedDay(dayNum);
                                          const updatedLabels = [...stepLabels];
                                          updatedLabels[lblIndex] = e.target.value;
                                          handleTaskMultiTextLabelsChange(dayNum, activeIdx, updatedLabels);
                                        }}
                                        className="flex-1 px-2.5 py-1 bg-white border border-gray-205 rounded-lg text-xs font-semibold outline-none transition-all focus:ring-2 focus:ring-purple-100 focus:border-purple-300"
                                        placeholder="Field label (or click L to connect)..."
                                      />
                                    )}

                                    <div className="flex items-center gap-1 shrink-0">
                                      {/* S: Signal configuration */}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedDay(dayNum);
                                          if (isSignalEditorOpen) {
                                            setActiveSignalEditor(null);
                                          } else {
                                            setActiveSignalEditor({ dayNum, stepIdx: activeIdx, lblIndex });
                                            setSignalInputDraft('');
                                          }
                                        }}
                                        className={`px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider transition-all cursor-pointer ${sigs.length > 0 ? 'bg-purple-600 text-white shadow-xs' : 'bg-gray-100 hover:bg-purple-100 text-gray-600'} ${isSignalEditorOpen ? 'ring-2 ring-purple-400' : ''}`}
                                        title="Configure Signal Tags (S)"
                                      >
                                        S{sigs.length > 0 ? ` (${sigs.length})` : ''}
                                      </button>

                                      {/* L: Label Link configuration */}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedDay(dayNum);
                                          if (isLinkSelectorOpen) {
                                            setActiveLabelLinkSelector(null);
                                          } else {
                                            setActiveLabelLinkSelector({ dayNum, stepIdx: activeIdx, lblIndex });
                                          }
                                        }}
                                        className={`px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider transition-all cursor-pointer ${linkedTarget ? 'bg-emerald-600 text-white shadow-xs' : 'bg-gray-100 hover:bg-emerald-100 text-gray-600'} ${isLinkSelectorOpen ? 'ring-2 ring-emerald-400' : ''}`}
                                        title="Connect Label (L) to Tag or Poll inputs"
                                      >
                                        L{linkedTarget ? ' ✓' : ''}
                                      </button>
                                    </div>

                                    <button 
                                      type="button"
                                      onClick={() => {
                                        setSelectedDay(dayNum);
                                        const updatedLabels = stepLabels.filter((_, lIdx) => lIdx !== lblIndex);
                                        handleTaskMultiTextLabelsChange(dayNum, activeIdx, updatedLabels.length === 0 ? null as any : updatedLabels);
                                        if (isSignalEditorOpen) setActiveSignalEditor(null);
                                        if (isLinkSelectorOpen) setActiveLabelLinkSelector(null);
                                      }}
                                      className="text-gray-400 hover:text-red-500 shrink-0 p-0.5"
                                      title="Delete Field"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>

                                {/* L Link Target Selector Popover */}
                                {isLinkSelectorOpen && (
                                  <div className="bg-emerald-50/90 border border-emerald-200 rounded-lg p-2.5 animate-fade-in space-y-2 text-[10px]">
                                    <div className="flex items-center justify-between text-emerald-800 font-bold">
                                      <span>Connect Label to Tag or Poll:</span>
                                      <button 
                                        type="button" 
                                        onClick={() => setActiveLabelLinkSelector(null)}
                                        className="text-emerald-700 hover:text-emerald-900 font-black"
                                      >
                                        ✕
                                      </button>
                                    </div>
                                    {linkOptions.length === 0 ? (
                                      <p className="text-gray-500 italic">No preceding tag or poll steps available to link yet.</p>
                                    ) : (
                                      <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                                        {linkOptions.map((opt) => {
                                          const isSelected = linkedTarget === opt.id;
                                          return (
                                            <button
                                              key={opt.id}
                                              type="button"
                                              onClick={() => {
                                                setSelectedDay(dayNum);
                                                handleTaskMultiTextLinksChange(dayNum, activeIdx, lblIndex, opt.id);
                                                setActiveLabelLinkSelector(null);
                                              }}
                                              className={`px-2 py-1 rounded-md text-[10px] font-bold transition-all text-left cursor-pointer ${isSelected ? 'bg-emerald-600 text-white shadow-xs' : 'bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200'}`}
                                            >
                                              {opt.label}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                )}

                                {/* S Signal Options Inline Editor with + button */}
                                {isSignalEditorOpen && (
                                  <div className="bg-purple-50/80 border border-purple-200 rounded-lg p-2.5 animate-fade-in space-y-2 text-[10px]">
                                    <div className="flex items-center justify-between text-purple-900 font-bold">
                                      <span>Signal Tags for this Field:</span>
                                      <button 
                                        type="button" 
                                        onClick={() => setActiveSignalEditor(null)}
                                        className="text-purple-600 hover:text-purple-900 font-black"
                                      >
                                        ✕
                                      </button>
                                    </div>

                                    {/* Existing signal chips */}
                                    {sigs.length > 0 ? (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {sigs.map((sig, sIdx) => (
                                          <span 
                                            key={sIdx}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-purple-100 text-purple-800 rounded-md font-bold text-[10px] border border-purple-200"
                                          >
                                            <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
                                            {sig}
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setSelectedDay(dayNum);
                                                const updatedSigs = sigs.filter((_, idx) => idx !== sIdx);
                                                handleTaskMultiTextSignalsChange(dayNum, activeIdx, lblIndex, updatedSigs);
                                              }}
                                              className="hover:text-red-500 ml-0.5 cursor-pointer"
                                              title="Remove signal"
                                            >
                                              ✕
                                            </button>
                                          </span>
                                        ))}
                                      </div>
                                    ) : (
                                      <p className="text-gray-500 italic text-[10px]">No signals added yet. Add signals below to display as small tags.</p>
                                    )}

                                    {/* Add signal input with + button */}
                                    <div className="flex gap-1.5 items-center pt-1">
                                      <input
                                        type="text"
                                        value={signalInputDraft}
                                        onChange={(e) => setSignalInputDraft(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            if (signalInputDraft.trim()) {
                                              setSelectedDay(dayNum);
                                              const newSigs = signalInputDraft.split(',').map(s => s.trim()).filter(Boolean);
                                              handleTaskMultiTextSignalsChange(dayNum, activeIdx, lblIndex, [...sigs, ...newSigs]);
                                              setSignalInputDraft('');
                                            }
                                          }
                                        }}
                                        placeholder="Add signal option..."
                                        className="flex-1 px-2 py-1 bg-white border border-purple-200 rounded-md text-[10px] font-medium outline-none focus:ring-1 focus:ring-purple-400"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (signalInputDraft.trim()) {
                                            setSelectedDay(dayNum);
                                            const newSigs = signalInputDraft.split(',').map(s => s.trim()).filter(Boolean);
                                            handleTaskMultiTextSignalsChange(dayNum, activeIdx, lblIndex, [...sigs, ...newSigs]);
                                            setSignalInputDraft('');
                                          }
                                        }}
                                        className="flex items-center gap-1 px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-md font-bold text-[10px] transition-all cursor-pointer"
                                        title="Add Signal"
                                      >
                                        <Plus size={11} strokeWidth={3} />
                                        <span>Add</span>
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          <button 
                            type="button"
                            onClick={() => {
                              setSelectedDay(dayNum);
                              const updatedLabels = [...(dayContent.taskMultiTextLabels?.[activeIdx] || [])];
                              updatedLabels.push(`Field ${updatedLabels.length + 1}`);
                              handleTaskMultiTextLabelsChange(dayNum, activeIdx, updatedLabels);
                            }}
                            className="flex items-center gap-1 px-2.5 py-1 text-[9px] font-black text-purple-600 bg-purple-50 hover:bg-purple-100 rounded-lg transition-all cursor-pointer"
                          >
                            <Plus size={10} /> Add Field
                          </button>
                        </div>
                      </div>
                    );
                    })()}

                    {/* Poll option configuration */}
                    {activeInputType === 'poll' && (
                      <div className={`mt-2 pl-2 border-l-2 border-purple-200/50 space-y-2 text-[11px] transition-all ${isLastAssignedPoll ? 'ring-2 ring-purple-500 ring-offset-2 p-2 rounded-xl bg-purple-50/20' : ''}`}>
                        {selectedText && (
                          <div className="flex items-center justify-between p-2 bg-purple-50/80 rounded-xl border border-purple-200">
                            <span className="text-[10px] font-bold text-purple-800">
                              Selected text has {selectedText.split(/\r?\n/).filter(l => l.trim()).length} line(s)
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDay(dayNum);
                                handleAssignSelectedToPoll(dayNum, activeIdx, selectedText);
                              }}
                              className="px-2 py-1 bg-purple-600 hover:bg-purple-700 text-white text-[9px] font-bold rounded-lg shadow-xs flex items-center gap-1 cursor-pointer transition-all active:scale-95"
                            >
                              <ListFilter size={10} />
                              <span>Assign Selected to Poll</span>
                            </button>
                          </div>
                        )}

                        <div className="flex items-center gap-4 mb-2 bg-white p-2.5 rounded-xl border border-gray-100 shadow-[0_1px_2px_rgba(0,0,0,0.02)] flex-wrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDay(dayNum);
                                handleTogglePollMultiSelect(dayNum, activeIdx);
                              }}
                              className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out ${dayContent.taskPollMultiSelect?.[activeIdx] ? 'bg-primary justify-end' : 'bg-gray-200 justify-start'}`}
                              title="Multi-Select: Toggle whether the participant can choose multiple options instead of a single choice."
                            >
                              <span className={`w-4 h-4 rounded-full bg-white shadow-sm transform duration-200 ease-in-out ${dayContent.taskPollMultiSelect?.[activeIdx] ? 'translate-x-4' : 'translate-x-0'}`} />
                            </button>
                            <span className="text-xs font-black text-gray-700 select-none cursor-help whitespace-nowrap">Multi-Select</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDay(dayNum);
                                handleTogglePollArrange(dayNum, activeIdx);
                              }}
                              className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out ${dayContent.taskPollArrange?.[activeIdx] ? 'bg-indigo-600 justify-end' : 'bg-gray-200 justify-start'}`}
                              title="Arrange: In Sprint View, participants drag options up/down to reposition and rank them."
                            >
                              <span className={`w-4 h-4 rounded-full bg-white shadow-sm transform duration-200 ease-in-out ${dayContent.taskPollArrange?.[activeIdx] ? 'translate-x-4' : 'translate-x-0'}`} />
                            </button>
                            <span className="text-xs font-black text-gray-700 select-none cursor-help whitespace-nowrap">Arrange</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDay(dayNum);
                                handleTogglePollEditable(dayNum, activeIdx);
                              }}
                              className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out ${dayContent.taskPollEditable?.[activeIdx] ? 'bg-amber-500 justify-end' : 'bg-gray-200 justify-start'}`}
                              title="Edit: Turn this poll into an edit-only list (options cannot be selected; participants only edit options)."
                            >
                              <span className={`w-4 h-4 rounded-full bg-white shadow-sm transform duration-200 ease-in-out ${dayContent.taskPollEditable?.[activeIdx] ? 'translate-x-4' : 'translate-x-0'}`} />
                            </button>
                            <span className="text-xs font-black text-gray-700 select-none cursor-help whitespace-nowrap">Edit</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDay(dayNum);
                                handleTogglePollAddTag(dayNum, activeIdx);
                              }}
                              className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out ${dayContent.taskPollAddTag?.[activeIdx] ? 'bg-teal-600 justify-end' : 'bg-gray-200 justify-start'}`}
                              title="Add Tag: Selecting the last poll option opens an Add Tag session; the last option is treated as null and void while entered tags become active alongside any other selected options."
                            >
                              <span className={`w-4 h-4 rounded-full bg-white shadow-sm transform duration-200 ease-in-out ${dayContent.taskPollAddTag?.[activeIdx] ? 'translate-x-4' : 'translate-x-0'}`} />
                            </button>
                            <span className="text-xs font-black text-gray-700 select-none cursor-help whitespace-nowrap">Add Tag</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDay(dayNum);
                                handleTogglePollLabel(dayNum, activeIdx);
                              }}
                              className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out ${dayContent.taskPollLabelEnabled?.[activeIdx] ? 'bg-emerald-600 justify-end' : 'bg-gray-200 justify-start'}`}
                              title="Label: Configure 4 classification labels displayed horizontally below each poll option for participants to classify each choice."
                            >
                              <span className={`w-4 h-4 rounded-full bg-white shadow-sm transform duration-200 ease-in-out ${dayContent.taskPollLabelEnabled?.[activeIdx] ? 'translate-x-4' : 'translate-x-0'}`} />
                            </button>
                            <span className="text-xs font-black text-gray-700 select-none cursor-help whitespace-nowrap">Label</span>
                          </div>
                        </div>

                        {dayContent.taskPollLabelEnabled?.[activeIdx] && (
                          <div className="bg-emerald-50/50 border border-emerald-200/70 rounded-xl p-2.5 space-y-2 animate-fade-in mb-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-emerald-900 block">
                                Classification Labels (shown horizontally below each poll option)
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDay(dayNum);
                                  handleAddPollLabelOption(dayNum, activeIdx);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black transition-all shadow-xs cursor-pointer whitespace-nowrap shrink-0"
                                title="Add more label"
                                aria-label="Add more label"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Add Label</span>
                              </button>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                              {getStepPollLabelOptions(dayContent, activeIdx, false).map((lblVal, lblIdx, allLbls) => (
                                <div key={lblIdx} className="relative flex items-center">
                                  <input
                                    type="text"
                                    value={lblVal}
                                    onChange={(e) => {
                                      setSelectedDay(dayNum);
                                      handleTaskPollLabelOptionChange(dayNum, activeIdx, lblIdx, e.target.value);
                                    }}
                                    placeholder={`Label ${lblIdx + 1}`}
                                    className={`w-full px-2.5 py-1.5 bg-white border border-emerald-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 rounded-lg text-xs font-semibold text-gray-800 outline-none transition-all ${allLbls.length > 4 && lblIdx >= 4 ? 'pr-6' : ''}`}
                                  />
                                  {allLbls.length > 4 && lblIdx >= 4 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedDay(dayNum);
                                        handleRemovePollLabelOption(dayNum, activeIdx, lblIdx);
                                      }}
                                      className="absolute right-1 p-0.5 text-gray-400 hover:text-red-500 rounded transition-colors cursor-pointer"
                                      title="Remove label"
                                      aria-label={`Remove Label ${lblIdx + 1}`}
                                    >
                                      <X size={12} />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {(dayContent.taskMetadataEnabled?.[activeIdx] && (dayContent.taskMetadataConfigs?.[activeIdx]?.mode === 'receive' || !dayContent.taskMetadataConfigs?.[activeIdx]?.mode)) && (
                          <div className="bg-amber-50/75 text-amber-900 border border-amber-200/80 rounded-xl p-2.5 text-xs font-semibold animate-fade-in flex flex-col gap-1 text-left">
                            <div className="flex items-center gap-1.5 text-amber-800">
                              <span>📥</span>
                              <span className="font-extrabold uppercase tracking-wide text-[10px]">Metadata Option Linked</span>
                            </div>
                            <p className="font-medium text-amber-800/90 text-[11px] leading-relaxed">
                              This poll receives the participant's saved <span className="font-bold underline">{dayContent.taskMetadataConfigs?.[activeIdx]?.attribute || 'primary_goal'}</span> as a choice. If the participant has no saved value, only your default options below will show.
                            </p>
                          </div>
                        )}

                        <div className="space-y-1.5">
                          {(() => {
                            let opts: string[] = [];
                            const activeVerOptsStr = getStepVersionValue(dayContent.taskPollOptions?.[activeIdx], activeVerIdx, '[]');
                            if (activeVerOptsStr) {
                              try { opts = JSON.parse(activeVerOptsStr); } catch(e) {}
                            }
                            const isDynamicPoll = isLinkedFromPrevious && !dayContent.taskTagNoteActive?.[activeIdx];
                            if (isDynamicPoll) {
                              opts = opts.filter(o => o !== null && o !== undefined && o.trim() !== '');
                              if (addingCustomOption[activeIdx]) {
                                opts.push('');
                              }
                            } else {
                              while (opts.length < 4) {
                                opts.push('');
                              }
                            }
                            return opts.map((opt, optIndex) => (
                              <div key={optIndex} className="flex gap-1.5 items-center">
                                <span className="text-gray-400 font-bold shrink-0">●</span>
                                <input 
                                  type="text"
                                  value={opt}
                                  onChange={(e) => {
                                    setSelectedDay(dayNum);
                                    if (isDynamicPoll) {
                                      setAddingCustomOption(prev => ({ ...prev, [activeIdx]: e.target.value.trim() === '' }));
                                    }
                                    handleTaskPollOptionChange(dayNum, activeIdx, optIndex, e.target.value);
                                  }}
                                  className="flex-1 px-2.5 py-1.5 bg-white border border-gray-205 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-purple-100 focus:border-purple-300"
                                  placeholder="Custom Option..."
                                />
                                <button 
                                  type="button"
                                  onClick={() => {
                                    setSelectedDay(dayNum);
                                    if (isDynamicPoll) {
                                      setAddingCustomOption(prev => ({ ...prev, [activeIdx]: false }));
                                    }
                                    removeTaskPollOption(dayNum, activeIdx, optIndex);
                                  }}
                                  className="text-gray-400 hover:text-red-500 shrink-0"
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            ));
                          })()}

                          <button 
                            type="button"
                            onClick={() => {
                              setSelectedDay(dayNum);
                              const isDynamicPoll = isLinkedFromPrevious && !dayContent.taskTagNoteActive?.[activeIdx];
                              if (isDynamicPoll) {
                                setAddingCustomOption(prev => ({ ...prev, [activeIdx]: true }));
                                let curOpts: string[] = [];
                                try { curOpts = JSON.parse(dayContent.taskPollOptions?.[activeIdx] || '[]'); } catch(e) {}
                                curOpts = curOpts.filter(o => o && o.trim() !== '');
                                const newLen = curOpts.length;
                                handleTaskPollOptionChange(dayNum, activeIdx, newLen, '');
                              } else {
                                let currentLength = 0;
                                try {
                                  const curOpts = JSON.parse(dayContent.taskPollOptions?.[activeIdx] || '[]');
                                  currentLength = Array.isArray(curOpts) ? curOpts.length : 0;
                                } catch(e) {}
                                handleTaskPollOptionChange(dayNum, activeIdx, currentLength, '');
                              }
                            }}
                            className="flex items-center gap-1 px-2.5 py-1 text-[9px] font-black text-purple-650 bg-purple-50 hover:bg-purple-100 rounded-lg transition-all"
                          >
                            <Plus size={10} /> Add Option
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

                  {/* Progress Note Section - Shown as full-bleed last slide after clicking Done in action step */}
                  {(() => {
                    const progressValidation = validateStepPlaceholders(
                      dayContent.progressNote || '',
                      999,
                      dayContent.taskInputTypes || [],
                      dayContent.taskPollOptions,
                      dayNum,
                      sprint?.dailyContent,
                      true
                    );
                    const previewProgressText = formatInterpolatedText(
                      dayContent.progressNote || '',
                      dayContent,
                      null,
                      sprint?.dailyContent
                    );
                    const textareaId = `smart-progress-note-textarea-${dayNum}`;

                    return (
                      <div className="mt-6 pt-6 border-t border-gray-150 space-y-3">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="flex items-center gap-2">
                            <div className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                            <span className="text-xs font-black text-gray-800 uppercase tracking-wider flex items-center gap-1">
                              Progress Note (Last Slide Before Bridge)
                            </span>
                          </div>
                          {progressValidation.hasPlaceholders && (
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${progressValidation.isValid ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                              {progressValidation.isValid ? 'Valid dynamic placeholders' : 'Invalid placeholder'}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-gray-500 font-medium leading-relaxed">
                          Shown full-bleed after clicking Done on Move {dayNum}'s action step. Clicking Continue takes them to the Bridge Card or Move Success page.
                        </p>

                        <textarea
                          id={textareaId}
                          value={dayContent.progressNote || ''}
                          onChange={(e) => {
                            setSelectedDay(dayNum);
                            updateFieldForDay(dayNum, 'progressNote', e.target.value);
                          }}
                          rows={3}
                          className="w-full px-4 py-3 bg-emerald-50/15 border border-emerald-100 rounded-2xl text-xs font-medium focus:ring-4 focus:ring-emerald-100/50 focus:border-emerald-300 outline-none transition-all resize-none"
                          placeholder="Write a progress reflection (e.g. Great work on {M1 Step 1} for {Metadata Primary Goal receive})..."
                        />

                        {/* Validation warning if invalid */}
                        {!progressValidation.isValid && progressValidation.invalidReason && (
                          <p className="text-[10px] text-rose-600 font-bold bg-rose-50 p-2 rounded-xl border border-rose-100">
                            {progressValidation.invalidReason}
                          </p>
                        )}

                        {/* Live Interpolated Preview */}
                        {dayContent.progressNote && dayContent.progressNote.trim() && (
                          <div className="bg-emerald-50/40 border border-emerald-100/60 rounded-xl p-3 text-left">
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <span className="text-[9px] font-black uppercase tracking-wider text-emerald-700">
                                Participant Slide Preview:
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const moveEntries = compileProgressReportMoveEntries({
                                    upToDay: dayNum,
                                    allDaysContent: sprint?.dailyContent,
                                    currentDayContent: dayContent,
                                  });
                                  const cumulativeNote = moveEntries.map((e) => e.noteText).join('\n\n') || previewProgressText || dayContent.progressNote || '';
                                  setFullBleedProgressPreview({
                                    day: dayNum,
                                    noteText: cumulativeNote,
                                    moveNotes: moveEntries.length > 0 ? moveEntries : undefined,
                                  });
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-bold transition-all active:scale-95 cursor-pointer shadow-2xs"
                                title="Open full-bleed progress report preview"
                                aria-label="Open full-bleed progress report preview"
                              >
                                <Maximize2 className="w-3 h-3" />
                                <span>Full Bleed</span>
                              </button>
                            </div>
                            <div className="bg-white rounded-lg p-3 border border-gray-100">
                              <ProgressNoteRichContent
                                noteText={previewProgressText || dayContent.progressNote}
                                compact={true}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Bridge Note Section - Only for days before the last day of the sprint */}
                  {dayNum < (sprint?.duration || 7) && (() => {
                    const bridgeTokens = getHintTokensForBridgeNote(dayNum, sprint?.dailyContent, dayContent);
                    const bridgeValidation = validateStepPlaceholders(
                      dayContent.bridgeNote || '',
                      999,
                      dayContent.taskInputTypes || [],
                      dayContent.taskPollOptions,
                      dayNum,
                      sprint?.dailyContent,
                      true
                    );
                    const previewBridgeText = formatInterpolatedText(
                      dayContent.bridgeNote || '',
                      dayContent,
                      null,
                      sprint?.dailyContent
                    );

                    return (
                      <div className="mt-6 pt-6 border-t border-gray-150 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div className="w-2 h-2 rounded-full bg-purple-600 animate-pulse" />
                            <span className="text-xs font-black text-gray-800 uppercase tracking-wider flex items-center gap-1">
                              Bridge Note (Shown after Day {dayNum} is done)
                            </span>
                          </div>
                          {bridgeValidation.hasPlaceholders && (
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${bridgeValidation.isValid ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                              {bridgeValidation.isValid ? 'Valid dynamic placeholders' : 'Invalid placeholder'}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-gray-500 font-medium leading-relaxed">
                          This note bridges Day {dayNum} and Day {dayNum + 1}. It will be shown in the full bleed screen after completing all steps for Day {dayNum}.
                        </p>

                        <textarea
                          value={dayContent.bridgeNote || ''}
                          onChange={(e) => {
                            setSelectedDay(dayNum);
                            updateFieldForDay(dayNum, 'bridgeNote', e.target.value);
                          }}
                          rows={3}
                          className="w-full px-4 py-3 bg-purple-50/10 border border-purple-100 rounded-2xl text-xs font-medium focus:ring-4 focus:ring-purple-100/50 focus:border-purple-300 outline-none transition-all resize-none"
                          placeholder="Write a message to bridge today and tomorrow..."
                        />

                        {/* Validation warning if invalid */}
                        {!bridgeValidation.isValid && bridgeValidation.invalidReason && (
                          <p className="text-[10px] text-rose-600 font-bold bg-rose-50 p-2 rounded-xl border border-rose-100">
                            {bridgeValidation.invalidReason}
                          </p>
                        )}


                      </div>
                    );
                  })()}
                </div>
              );
            })()}
          </div>
        </div>
      </div>



      {/* General Content Hub bottom sheet */}
      {showHelpSheet && (
        <>
          <div 
            className="fixed inset-0 bg-black/60 z-[300] backdrop-blur-sm transition-opacity duration-300 animate-fade-in-quick cursor-pointer"
            onClick={() => setShowHelpSheet(false)}
          />
          <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-white rounded-t-[2.5rem] shadow-[0_-15px_40px_rgba(0,0,0,0.15)] border-t border-gray-100 z-[301] p-6 sm:p-8 pb-10 flex flex-col animate-slide-up-quick text-left">
            {/* Drag Handle indicator */}
            <div className="w-12 h-1 bg-gray-200 rounded-full mx-auto mb-6"></div>
            
            {/* Protocol Tag */}
            <div className="flex items-center gap-2 mb-4 justify-center">
              <LocalLogo type="favicon" className="h-5 w-5 animate-pulse" />
              <div className="h-[1px] w-8 bg-gray-150"></div>
              <span className="text-[9px] font-black uppercase tracking-[0.2em] text-[#0E7850]">The Protocol</span>
            </div>

            {/* Heading */}
            <h3 className="text-xl font-black tracking-tight leading-tight text-center text-gray-900 mb-1 uppercase">
              General Content Hub
            </h3>
            <p className="text-[9px] font-black uppercase tracking-widest text-emerald-600 text-center mb-6">How to use this setup</p>

            {/* Content list */}
            <div className="space-y-4 max-w-xs sm:max-w-sm mx-auto">
              <div className="flex items-start gap-3">
                <span className="text-emerald-600 text-sm font-black mt-0.5">•</span>
                <p className="text-xs font-bold leading-relaxed text-gray-700">
                  <span className="font-extrabold text-gray-900">Import Document & Sync:</span> Upload a formatted .docx, .doc, or .txt Move file using the upload icon to automatically populate Insight, Action Steps, Footnotes, Input Types, Poll Options, and sync the text here.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="text-emerald-600 text-sm font-black mt-0.5">•</span>
                <p className="text-xs font-bold leading-relaxed text-gray-700">
                  <span className="font-extrabold text-gray-900">Paste or Write Content:</span> Type or paste raw curriculum outlines, source notes, or general text directly into this text area.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="text-emerald-600 text-sm font-black mt-0.5">•</span>
                <p className="text-xs font-bold leading-relaxed text-gray-700">
                  <span className="font-extrabold text-gray-900">Highlight & Assign:</span> Select or highlight any text block inside this text area to activate instant assignment to active steps on the right.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="text-emerald-600 text-sm font-black mt-0.5">•</span>
                <p className="text-xs font-bold leading-relaxed text-gray-700">
                  <span className="font-extrabold text-gray-900">Fast Assembly:</span> Use assignments to quickly map guidelines into steps, hints, footnotes, or notes without copy-paste hassle.
                </p>
              </div>
            </div>

            <button 
              type="button"
              onClick={() => setShowHelpSheet(false)}
              className="mt-8 w-full py-3.5 bg-gray-900 hover:bg-gray-800 text-white rounded-xl text-xs font-black tracking-widest uppercase transition-all shadow-md active:scale-95 cursor-pointer text-center"
            >
              Understand
            </button>
          </div>
        </>
      )}

      <FullBleedProgressNoteSlide
        isOpen={fullBleedProgressPreview !== null}
        day={fullBleedProgressPreview?.day || selectedDay}
        totalDays={sprint?.duration}
        sprintId={sprint?.id}
        sprintTitle={sprint?.title}
        noteText={fullBleedProgressPreview?.noteText || ''}
        moveNotes={fullBleedProgressPreview?.moveNotes}
        isCoachPreview={true}
        sprint={sprint}
        onContinue={() => setFullBleedProgressPreview(null)}
        onExitPreview={() => setFullBleedProgressPreview(null)}
      />
    </div>
  );
}
