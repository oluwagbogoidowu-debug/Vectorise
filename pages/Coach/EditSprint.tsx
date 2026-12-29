
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Sprint, DailyContent, SprintDifficulty, UserRole, Coach, DynamicSection, ActionPreviewCardConfig, SprintVersionSnapshot, SprintVersionSummary } from '../../types';
import { sprintService, normalizeMultiTextDailyContent } from '../../services/sprintService';
import { sanitizeData, safeClone } from '../../services/userService';
import Button from '../../components/Button';
import { isRegistryIncomplete, isSprintIncomplete, getSprintPaymentMode } from '../../utils/sprintUtils';
import { countDayActionSteps, mergeSprintWithVersionSnapshot } from '../../src/utils/sprintVersionUtils';
import { useAuth } from '../../contexts/AuthContext';
import { ALL_CATEGORIES } from '../../services/mockData';
import { OUTCOME_TAGS } from '../../constants/sprintConstants';
import { List, Plus, Trash2, Tag, Type as TypeIcon, Clock, Save, Settings, Eye, EyeOff, CheckCircle2, AlertCircle, X, ChevronRight, ChevronLeft, BookOpen, ArrowLeft, ArrowRight, ArrowLeftRight, Layers, Sparkles, HelpCircle, Flame, Coins, Code, Youtube, Video, MoreVertical, Menu, Minimize2, Maximize2, StickyNote, RotateCcw, Download, Upload, FileText, Trophy, Search, Copy, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import SprintCard from '../../components/SprintCard';
import LandingPreview from '../../components/LandingPreview';
import FormattedText from '../../components/FormattedText';
import CustomSelect from '../../components/CustomSelect';
import DynamicSectionRenderer from '../../components/DynamicSectionRenderer';
import FormattingToolbar from '../../components/FormattingToolbar';
import DailyActionWorkspace from './DailyActionWorkspace';
import ActionStepConfirmModal from '../../components/ActionStepConfirmModal';
import SprintSpotlightTour from '../../components/SprintSpotlightTour';
import CoachGuideModal from '../../components/CoachGuideModal';
import FullBleedProgressNoteSlide, { ProgressNoteRichContent } from '../../components/FullBleedProgressNoteSlide';
import SprintCompletionModal from '../../components/SprintCompletionModal';
import { SwitchModeModal, hasMultipleModes } from '../../components/SwitchModeModal';
import TagInput from '../../components/TagInput';
import { GoingLiveSetupFields, defaultLaunchIsoDate, validateLaunchConfig } from '../../components/LaunchConfigModal';
import { PollStepInput } from '../../src/components/PollStepInput';
import ActionPreviewCardsConfigurator from '../../components/ActionPreviewCardsConfigurator';
import WhatComingNextPreviewSlide, { resolveValidPreviewCards } from '../../components/WhatComingNextPreviewSlide';
import { PreviewPaymentBottomModal } from '../../components/PreviewPaymentBottomModal';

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
import { ChangesMadeCarousel } from '../../components/ChangesMadeCarousel';
import LocalLogo from '../../components/LocalLogo';
import { generateMovePDF, generateMoveDOC, generateSprintCurriculumPDF, generateSprintCurriculumDOC } from '../../utils/pdfGenerator';
import { extractTextFromDocumentFile, parseSprintCurriculumText, mergeParsedCurriculumIntoSprint } from '../../utils/curriculumDocImporter';
import { resolveSprintPricingTiers } from '../../utils/pricingTiers';
import { validateStepPlaceholders, hasAnyInvalidPlaceholdersInContent, formatInterpolatedText, compileCumulativeProgressReportNote, compileProgressReportMoveEntries, ProgressReportMoveEntry, togglePlaceholderMode, getHintTokensForContent, getHintTokensForBridgeNote, handlePlusHintClick, insertHintToken, parseHintVersions, serializeHintVersions, resolveTaskHintForUser, resolveStepVersionIndex, parseStepVersions, serializeStepVersions, getStepVersionValue, updateStepVersionValue, isStepOrSubStepPoll, getAllStepPollOptions, getStepPollLabelOptions, METADATA_FIELDS, getMetadataFields, updateMetadataTokenInPrompt, findMetadataSourceStepAcrossSprints,  } from '../../src/utils/stepPlaceholderUtils';

const SUPPORTED_CURRENCIES = ["NGN", "USD", "GHS", "KES"];
const customPrompt = (window as any).prompt;

/**
 * Visual Diff Tool
 * Highlights new/modified words in bright red.
 */
const DiffHighlight: React.FC<{ original: any; updated: any; label: string }> = ({ original, updated, label }) => {
    const formatValue = (val: any) => {
        if (Array.isArray(val)) {
            return val.map(item => {
                if (typeof item === 'object' && item !== null) {
                    if ('verb' in item && 'description' in item) return `${item.verb}: ${item.description}`;
                    if ('title' in item && 'body' in item) return `[${item.title}]\n${item.body}`;
                    if ('day' in item && 'stepIndex' in item && !('lessonText' in item)) return `Preview Screen -> Move ${item.day}, Step ${Number(item.stepIndex) + 1}`;
                    if ('day' in item) return `Move ${item.day}: ${(item.lessonText || '').substring(0, 30)}...`;
                    try {
                        return JSON.stringify(sanitizeData(item));
                    } catch (e) {
                        return `[Complex Object]`;
                    }
                }
                return String(item);
            }).join('\n---\n');
        }
        return String(val || '').trim();
    };

    const origStr = formatValue(original);
    const upStr = formatValue(updated);
    const hasChanged = origStr !== upStr;

    const origWords = useMemo(() => {
        try {
            return origStr.split(/\s+/);
        } catch (e) {
            return [];
        }
    }, [origStr]);
    const origWordsSet = useMemo(() => new Set(origWords), [origWords]);
    const upWords = useMemo(() => {
        try {
            return upStr.split(/\s+/);
        } catch (e) {
            return [];
        }
    }, [upStr]);

    if (!hasChanged) return (
        <div className="space-y-1">
            <p className="text-[8px] font-black text-gray-300 uppercase tracking-widest">{label}</p>
            <p className="text-xs text-gray-500 font-medium whitespace-pre-wrap">{origStr || '—'}</p>
        </div>
    );

    return (
        <div className="space-y-2 p-4 bg-red-50/30 border border-red-100 rounded-2xl animate-fade-in">
            <p className="text-[8px] font-black text-red-400 uppercase tracking-widest flex items-center gap-2">
                <span className="w-1 h-1 bg-red-400 rounded-full"></span>
                {label} (Modified)
            </p>
            <div className="flex flex-col gap-3">
                <div>
                    <p className="text-[7px] font-black text-gray-300 uppercase mb-1">Live Original:</p>
                    <p className="text-xs text-gray-400 line-through decoration-gray-300 whitespace-pre-wrap">{origStr}</p>
                </div>
                <div>
                    <p className="text-[7px] font-black text-red-400 uppercase mb-1">Proposed Update:</p>
                    <div className="text-sm font-bold text-gray-900 leading-relaxed whitespace-pre-wrap">
                        {upWords.map((word, i) => {
                            const isNew = !origWordsSet.has(word);
                            return (
                                <span 
                                    key={i} 
                                    className={isNew ? "bg-red-500 text-white px-1 rounded-sm mx-0.5" : ""}
                                >
                                    {word}{' '}
                                </span>
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>
    );
};

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("EditSprint Error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
          <div className="bg-white p-8 rounded-[2rem] shadow-xl max-w-md w-full text-center space-y-6">
            <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto">
              <AlertCircle size={32} />
            </div>
            <h2 className="text-2xl font-black text-gray-900">Something went wrong</h2>
            <p className="text-gray-500">We encountered an error while loading the editor. This might be due to a data mismatch.</p>
            <button 
              onClick={() => window.location.reload()} 
              className="w-full py-4 bg-primary text-white font-black uppercase tracking-widest rounded-2xl shadow-lg hover:shadow-primary/20 transition-all"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const getPendingChanges = (original: Sprint, updated: Sprint): Partial<Sprint> => {
    const changes: Partial<Sprint> = {};
    
    const isDifferent = (a: any, b: any) => {
        if (a === b) return false;
        if (!a || !b) return true;
        try {
            return JSON.stringify(sanitizeData(a)) !== JSON.stringify(sanitizeData(b));
        } catch (e) {
            console.warn("Circular structure detected in comparison, defaulting to true", e);
            return true;
        }
    };

    // Top level fields
    const fields: (keyof Sprint)[] = [
        'title', 'subtitle', 'actionTrigger', 'coverImageUrl', 'transformation', 'description', 
        'category', 'difficulty', 'audience', 'overrideOrchestrator', 'price', 'standardPrice', 'completePrice', 'currency', 'pointCost', 
        'pricingType', 'duration', 'protocol', 'outcomeTag', 'checkInReminder', 'checkInReminderDays', 'referralText',
        'isComingSoon', 'launchDate', 'preRegistrationEnabled', 'hasLimitedSlots', 'slotLimit',
        'blogBody', 'blogImage', 'igniteBody', 'igniteBgColor', 'igniteDate', 'curriculumSource'
    ];

    fields.forEach(f => {
        if (isDifferent(original[f], updated[f])) {
            (changes as any)[f] = updated[f];
        }
    });

    // Array fields
    const arrayFields: (keyof Sprint)[] = ['forWho', 'notForWho', 'outcomes', 'methodSnapshot', 'dynamicSections', 'dailyContent', 'actionPreviewCards'];
    
    arrayFields.forEach(f => {
        if (isDifferent(original[f], updated[f])) {
            (changes as any)[f] = updated[f];
        }
    });

    return changes;
};


const SectionHeading: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color = "primary" }) => (
    <h2 className={`text-[8px] font-black text-${color} uppercase tracking-[0.4em] mb-4`}>
        {children}
    </h2>
);

const IGNITE_COLORS = [
  { hex: '#111827', name: 'Charcoal' },
  { hex: '#6D28D9', name: 'Magic Purple' },
  { hex: '#0F766E', name: 'Deep Teal' },
  { hex: '#047857', name: 'Emerald' },
  { hex: '#B45309', name: 'Warm Amber' },
  { hex: '#BE123C', name: 'Crimson' },
];

interface IgniteLivePreviewProps {
  activeSlides: string[];
  bgColor: string;
}

const IgniteLivePreview: React.FC<IgniteLivePreviewProps> = ({ activeSlides, bgColor }) => {
  const [activeSlide, setActiveSlide] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    setProgress(0);
  }, [activeSlide, activeSlides.length]);

  useEffect(() => {
    const slideDuration = 4500;
    const intervalTime = 50;
    const step = (intervalTime / slideDuration) * 100;

    const timer = setInterval(() => {
      setProgress(prev => {
        if (prev >= 100) {
          setActiveSlide(curr => (curr + 1) % activeSlides.length);
          return 0;
        }
        return prev + step;
      });
    }, intervalTime);

    return () => clearInterval(timer);
  }, [activeSlides.length, activeSlide]);

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveSlide(curr => (curr + 1) % activeSlides.length);
  };

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveSlide(curr => (curr - 1 + activeSlides.length) % activeSlides.length);
  };

  return (
    <div className="absolute inset-0 flex flex-col justify-between p-6 select-none text-white font-sans rounded-2xl overflow-hidden">
      {/* Bars at the top */}
      <div className="absolute top-4 left-6 right-6 flex gap-1 z-10">
        {activeSlides.map((_, idx) => (
          <div key={idx} className="h-1 flex-1 bg-white/20 rounded-full overflow-hidden">
            <div 
              className="h-full bg-white rounded-full"
              style={{
                width: idx < activeSlide ? '100%' : idx === activeSlide ? `${progress}%` : '0%',
                transition: idx === activeSlide ? 'none' : 'width 0.05s linear'
              }}
            />
          </div>
        ))}
      </div>

      {/* Slide Navigation Area */}
      <div className="relative flex-1 flex items-center justify-center px-4 my-8">
        <div className="absolute left-0 top-0 bottom-0 w-1/4 cursor-w-resize z-20" onClick={handlePrev} />
        
        <p className="text-xl md:text-2xl font-extrabold text-center leading-relaxed tracking-wide text-white drop-shadow-md whitespace-pre-wrap max-w-lg pointer-events-none px-4 select-none animate-slide-up">
          {activeSlides[activeSlide]}
        </p>

        <div className="absolute right-0 top-0 bottom-0 w-3/4 cursor-e-resize z-20" onClick={handleNext} />
      </div>

      {/* Slide Indicator Dots */}
      <div className="flex justify-center gap-1.5 z-10">
        {activeSlides.map((_, idx) => (
          <button 
            key={idx} 
            type="button"
            onClick={() => setActiveSlide(idx)}
            className={`w-1.5 h-1.5 rounded-full transition-all ${idx === activeSlide ? 'bg-white scale-125' : 'bg-white/40'}`} 
          />
        ))}
      </div>
    </div>
  );
};

const EditSprint: React.FC = () => {
  const { sprintId } = useParams();
  const navigate = useNavigate();
  const { user, activeRole, switchRole } = useAuth();
  const [isSwitchModeModalOpen, setIsSwitchModeModalOpen] = useState(false);
  
  const [originalSprint, setOriginalSprint] = useState<Sprint | null>(null);
  const [sprint, setSprint] = useState<Sprint | null>(null);
   const [selectedDay, setSelectedDay] = useState(1);
  const [showDailyPreview, setShowDailyPreview] = useState(true);
  const [setupView, setSetupView] = useState<'action' | 'mirror'>('action');
  const [previewTaskIndex, setPreviewTaskIndex] = useState(0);
  const [confirmDeleteIndex, setConfirmDeleteIndex] = useState<number | null>(null);
  const [activeLinkSelectorIndex, setActiveLinkSelectorIndex] = useState<number | null>(null);
  const [activeLinkSelectorType, setActiveLinkSelectorType] = useState<'tag' | 'text' | 'poll' | null>(null);
  const [selectedPollTarget, setSelectedPollTarget] = useState<Record<number, number>>({});
  const [revealedHints, setRevealedHints] = useState<Record<number, boolean>>({});
  const [copiedPreviewResearchIdx, setCopiedPreviewResearchIdx] = useState<number | null>(null);
  const copyResearchTimerRef = useRef<number | null>(null);
  const handleCopyPreviewResearch = async (stepIndex: number, promptText: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(promptText);
      } else {
        throw new Error('Clipboard API unavailable');
      }
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = promptText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(textarea);
      }
    }
    setCopiedPreviewResearchIdx(stepIndex);
    toast.success('Research prompt copied!');
    if (copyResearchTimerRef.current) window.clearTimeout(copyResearchTimerRef.current);
    copyResearchTimerRef.current = window.setTimeout(() => setCopiedPreviewResearchIdx(null), 2000);
  };
  const [addingCustomOption, setAddingCustomOption] = useState<Record<number, boolean>>({});
  const [expandedStepEarlierDays, setExpandedStepEarlierDays] = useState<Record<number, boolean>>({});
  const [previewInputs, setPreviewInputs] = useState<Record<number, string>>({});
  const [previewActiveTagMap, setPreviewActiveTagMap] = useState<Record<number, number>>({});
  const [confirmMarkStepIndex, setConfirmMarkStepIndex] = useState<number | null>(null);

  const [collapsedBranchingPaths, setCollapsedBranchingPaths] = useState<Record<number, boolean>>({});
  const [activeHintTabMap, setActiveHintTabMap] = useState<Record<number, number>>({});
  const [activeStepVersionMap, setActiveStepVersionMap] = useState<Record<number, number>>({});
  const [allCatalogSprints, setAllCatalogSprints] = useState<Sprint[]>([]);

  useEffect(() => {
    let isMounted = true;
    sprintService.getAdminSprints().then((sprints) => {
      if (isMounted && Array.isArray(sprints)) {
        setAllCatalogSprints(sprints);
      }
    }).catch(err => {
      console.warn("Failed to load catalog sprints for metadata lookup:", err);
    });
    return () => { isMounted = false; };
  }, []);

  useEffect(() => {
    if (sprintId) {
      try {
        sessionStorage.removeItem(`vectorise_preview_enrollment_${sprintId}`);
      } catch (e) {}
    }
  }, [sprintId]);

  useEffect(() => {
    setPreviewTaskIndex(0);
    setConfirmDeleteIndex(null);
    setSetupView('action');
    setRevealedHints({});
    setAddingCustomOption({});
    setExpandedStepEarlierDays({});
    setPreviewInputs({});
    setCollapsedBranchingPaths({});
    setSprintViewGuidedStage('insight');
  }, [selectedDay]);

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const isSavingRef = useRef(false);
  const sprintRef = useRef<Sprint | null>(sprint);
  sprintRef.current = sprint;
  const [settingsSaveStatus, setSettingsSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [approvalStatus, setApprovalStatus] = useState<'idle' | 'processing'>('idle');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showMirrorPreview, setShowMirrorPreview] = useState(false);
  const [showDaySuccessPreview, setShowDaySuccessPreview] = useState(false);
  const [showClearActionConfirm, setShowClearActionConfirm] = useState(false);
  const [showAdvancedActionModal, setShowAdvancedActionModal] = useState(false);
  const [showInsightHelpSheet, setShowInsightHelpSheet] = useState(false);
  const [showActionHelpSheet, setShowActionHelpSheet] = useState(false);
  const [advancedGeneralInput, setAdvancedGeneralInput] = useState('');
  const [selectedText, setSelectedText] = useState('');
  const [tooltipPosition, setTooltipPosition] = useState<{ x: number, y: number } | null>(null);
  const [lastAssignedField, setLastAssignedField] = useState<string | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [activeStepIndices, setActiveStepIndices] = useState<Record<number, number>>({});
  const [showAddVersionFullBleed, setShowAddVersionFullBleed] = useState(false);
  const [showOfferFullBleed, setShowOfferFullBleed] = useState(false);
  const [offerTitleDraft, setOfferTitleDraft] = useState('');
  const [offerDescriptionDraft, setOfferDescriptionDraft] = useState('');
  const [offerPriceDraft, setOfferPriceDraft] = useState<number | ''>('');
  const [offerCtaTextDraft, setOfferCtaTextDraft] = useState('');
  const [offerCtaUrlDraft, setOfferCtaUrlDraft] = useState('');
  const [isSavingOffer, setIsSavingOffer] = useState(false);

  useEffect(() => {
    if (showOfferFullBleed && sprint) {
      setOfferTitleDraft(sprint.offerTitle || '');
      setOfferDescriptionDraft(sprint.offerDescription || '');
      setOfferPriceDraft(sprint.offerPrice ?? '');
      setOfferCtaTextDraft(sprint.offerCtaText || '');
      setOfferCtaUrlDraft(sprint.offerCtaUrl || '');
    }
  }, [showOfferFullBleed, sprint]);
  const [isCreatingVersion, setIsCreatingVersion] = useState(false);
  const [showCreatedPopup, setShowCreatedPopup] = useState(false);
  const [newlyCreatedSprintId, setNewlyCreatedSprintId] = useState('');
  const [allVersions, setAllVersions] = useState<Sprint[]>([]);
  const [archivedVersions, setArchivedVersions] = useState<SprintVersionSnapshot[]>([]);
  const [isSprintHistoryOpen, setIsSprintHistoryOpen] = useState(false);
  const [liveSprintBackup, setLiveSprintBackup] = useState<Sprint | null>(null);
  const [viewingArchivedVersion, setViewingArchivedVersion] = useState<number | null>(null);
  const viewingArchivedVersionRef = useRef<number | null>(null);
  viewingArchivedVersionRef.current = viewingArchivedVersion;
  const [versionSettings, setVersionSettings] = useState({
      duration: 7,
      category: '',
      audience: [] as string[],
      difficulty: 'Beginner' as SprintDifficulty,
      pricingType: 'cash' as 'cash' | 'credits' | 'free',
      previewMode: 'vectorise' as 'vectorise' | 'flow',
      price: 500,
      standardPrice: 500,
      completePrice: 1000,
      pointCost: 0,
      outcomeTag: '',
      checkInReminder: false,
      checkInReminderDays: 7,
      sprintType: 'Core' as 'Fundamentals' | 'Core' | 'Expert' | 'Foundational' | 'Execution' | 'Skill',
      description: '',
      overrideOrchestrator: false,
      versionNumber: 2,
      versionTag: ''
  });
  const [previewType, setPreviewType] = useState<'card' | 'landing' | 'daily'>('daily');
  const [editorTab, setEditorTab] = useState<'editor' | 'sprint_view'>('editor');
  const [sprintViewGuidedStage, setSprintViewGuidedStage] = useState<'insight' | 'action'>('insight');
  const [sprintViewMode, setSprintViewMode] = useState<'guided' | 'scroll'>('guided');
  const [sprintViewKebabOpen, setSprintViewKebabOpen] = useState(false);
  const [sprintViewMoveMenuOpen, setSprintViewMoveMenuOpen] = useState(false);
  const [pendingSprintViewProgressNote, setPendingSprintViewProgressNote] = useState<{ noteText: string; moveNotes?: ProgressReportMoveEntry[] } | null>(null);
  const [fullBleedProgressNotePreview, setFullBleedProgressNotePreview] = useState<{ day: number; noteText: string; moveNotes?: ProgressReportMoveEntry[] } | null>(null);
  const [showCompletionPreview, setShowCompletionPreview] = useState(false);
  const [editSettings, setEditSettings] = useState<Partial<Sprint>>({});
  const [isActionPreviewModalOpen, setIsActionPreviewModalOpen] = useState(false);
  const [isActionPreviewPaymentOpen, setIsActionPreviewPaymentOpen] = useState(false);
  const [isAudienceDropdownOpen, setIsAudienceDropdownOpen] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<Record<string, string>>({});
  const [scrolledDown, setScrolledDown] = useState(false);
  const [isKebabMenuOpen, setIsKebabMenuOpen] = useState(false);
  const [isSpotlightTourOpen, setIsSpotlightTourOpen] = useState(false);
  const [isCoachGuideOpen, setIsCoachGuideOpen] = useState(false);
  const [activeEditSprintSignalEditor, setActiveEditSprintSignalEditor] = useState<{ stepIdx: number; lblIndex: number } | null>(null);
  const [editSprintSignalDraft, setEditSprintSignalDraft] = useState('');
  const [activeEditSprintLinkSelector, setActiveEditSprintLinkSelector] = useState<{ stepIdx: number; lblIndex: number } | null>(null);
  const kebabMenuRef = useRef<HTMLDivElement>(null);
  const [curriculumDownloadMenuOpen, setCurriculumDownloadMenuOpen] = useState(false);
  const curriculumDownloadMenuRef = useRef<HTMLDivElement>(null);
  const curriculumImportInputRef = useRef<HTMLInputElement>(null);
  const [isImportingCurriculum, setIsImportingCurriculum] = useState(false);

  const handleImportCurriculumFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !sprint) return;

    setIsImportingCurriculum(true);
    try {
      const extractedText = await extractTextFromDocumentFile(file);
      const parsed = parseSprintCurriculumText(extractedText, selectedDay || 1);

      if (parsed.moves.length === 0) {
        toast.error('No Move or Action Step structure found in this document.');
        return;
      }

      setSprint((prev) =>
        prev ? mergeParsedCurriculumIntoSprint(prev, parsed, { syncText: true }) : null
      );
      localStorage.setItem(`curriculum_source_${sprint.id || 'temp'}`, parsed.normalizedText);

      setSelectedDay(parsed.moves[0].day);
      setActiveStepVersionMap({});
      setSaveStatus('idle');

      const moveLabel =
        parsed.moves.length === 1
          ? `Move ${parsed.moves[0].day}`
          : `${parsed.moves.length} Moves`;
      const stepCount = parsed.moves.reduce((sum, m) => sum + m.steps.length, 0);
      toast.success(
        `Imported ${moveLabel}${stepCount > 0 ? ` (${stepCount} action steps)` : ''} and synced text.`
      );
    } catch (err: any) {
      console.error('Curriculum import failed:', err);
      toast.error(err?.message || 'Could not import this document.');
    } finally {
      setIsImportingCurriculum(false);
    }
  };
  
  useEffect(() => {
    const hasSeenSpotlight = localStorage.getItem('vectorise_sprint_spotlight_tour_seen');
    if (!hasSeenSpotlight) {
      setIsSpotlightTourOpen(true);
    }
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (kebabMenuRef.current && !kebabMenuRef.current.contains(event.target as Node)) {
        setIsKebabMenuOpen(false);
      }
      if (curriculumDownloadMenuRef.current && !curriculumDownloadMenuRef.current.contains(event.target as Node)) {
        setCurriculumDownloadMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const renderKebabMenuContent = () => (
    <div className="py-1">
      <button 
        type="button"
        onClick={() => {
          setIsKebabMenuOpen(false);
          setIsSpotlightTourOpen(true);
        }}
        className="w-full text-left px-4 py-3 text-sm font-bold text-gray-700 hover:bg-emerald-50/60 hover:text-[#0E7850] rounded-2xl flex items-center justify-between cursor-pointer transition-colors"
      >
        <span>Spotlight Tour</span>
        <Sparkles className="w-4 h-4 text-[#0E7850]" />
      </button>
      <button 
        type="button"
        onClick={() => {
          setIsKebabMenuOpen(false);
          setIsCoachGuideOpen(true);
        }}
        className="w-full text-left px-4 py-3 text-sm font-bold text-gray-700 hover:bg-gray-50 rounded-2xl flex items-center justify-between cursor-pointer transition-colors"
      >
        <span>Coach Guide</span>
        <BookOpen className="w-4 h-4 text-gray-400" />
      </button>
      <button 
        type="button"
        onClick={() => {
          setIsKebabMenuOpen(false);
          if (!sprint?.parentSprintId) {
            handleInitiateAddVersion();
          } else {
            setShowAddVersionFullBleed(true);
          }
        }}
        className="w-full text-left px-4 py-3 text-sm font-bold text-gray-700 hover:bg-gray-50 rounded-2xl flex items-center justify-between cursor-pointer transition-colors"
      >
        <span>Sprint Versioning</span>
        <Layers className="w-4 h-4 text-gray-400" />
      </button>
      <button 
        type="button"
        onClick={() => {
          setIsKebabMenuOpen(false);
          setIsSprintHistoryOpen(true);
        }}
        className="w-full text-left px-4 py-3 text-sm font-bold text-gray-700 hover:bg-emerald-50/60 hover:text-[#0E7850] rounded-2xl flex items-center justify-between cursor-pointer transition-colors"
      >
        <span className="flex items-center gap-2">
          <span>Sprint History</span>
          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
        </span>
        <Clock className="w-4 h-4 text-[#0E7850]" />
      </button>
      <button 
        type="button"
        onClick={() => {
          setIsKebabMenuOpen(false);
          setShowSettings(true);
        }}
        className="w-full text-left px-4 py-3 text-sm font-bold text-gray-700 hover:bg-gray-50 rounded-2xl flex items-center justify-between cursor-pointer transition-colors"
      >
        <span>Sprint Settings</span>
        <Settings className="w-4 h-4 text-gray-400" />
      </button>
    </div>
  );

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 120) {
        setScrolledDown(true);
      } else {
        setScrolledDown(false);
      }
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Input Refs for toolbars
  const lessonTextRef = useRef<HTMLTextAreaElement>(null);
  const taskPromptRef = useRef<HTMLTextAreaElement>(null);

  const isAdmin = activeRole === UserRole.ADMIN;
  
  const isFoundational = useMemo(() => {
    const cat = editSettings.category || sprint?.category;
    return cat === 'Core Platform Sprint' || cat === 'Growth Fundamentals';
  }, [editSettings.category, sprint?.category]);

  const canEditDirectly = !isAdmin || isAdmin; // Admins should always be able to edit directly if they choose

  const mergeUserEditsWithLatestDb = (
    original: Sprint,
    userUpdated: Sprint,
    latestDb: Sprint
  ): Sprint => {
    const finalSprint = { ...latestDb };

    const topFields: (keyof Sprint)[] = [
      'title', 'subtitle', 'coverImageUrl', 'transformation', 'description', 
      'category', 'difficulty', 'overrideOrchestrator', 'price', 'standardPrice', 'completePrice', 'currency', 'pointCost', 
      'pricingType', 'duration', 'protocol', 'outcomeTag', 'checkInReminder', 'checkInReminderDays', 'referralText',
      'isComingSoon', 'launchDate', 'preRegistrationEnabled', 'hasLimitedSlots', 'slotLimit',
      'approvalStatus', 'published', 'blogBody', 'blogImage', 'igniteBody', 'igniteBgColor', 'igniteDate', 'curriculumSource'
    ];

    topFields.forEach(f => {
      const origVal = original[f];
      const userVal = userUpdated[f];
      const isMutated = JSON.stringify(sanitizeData(origVal)) !== JSON.stringify(sanitizeData(userVal));
      if (isMutated) {
        (finalSprint as any)[f] = userVal;
      }
    });

    const listFields: (keyof Sprint)[] = ['forWho', 'notForWho', 'outcomes'];
    listFields.forEach(f => {
      const origVal = original[f];
      const userVal = userUpdated[f];
      const isMutated = JSON.stringify(sanitizeData(origVal)) !== JSON.stringify(sanitizeData(userVal));
      if (isMutated) {
        (finalSprint as any)[f] = userVal;
      }
    });

    if (JSON.stringify(sanitizeData(original.methodSnapshot)) !== JSON.stringify(sanitizeData(userUpdated.methodSnapshot))) {
      finalSprint.methodSnapshot = userUpdated.methodSnapshot;
    }

    if (JSON.stringify(sanitizeData(original.dynamicSections)) !== JSON.stringify(sanitizeData(userUpdated.dynamicSections))) {
      finalSprint.dynamicSections = userUpdated.dynamicSections;
    }

    if (JSON.stringify(sanitizeData(original.actionPreviewCards)) !== JSON.stringify(sanitizeData(userUpdated.actionPreviewCards))) {
      finalSprint.actionPreviewCards = userUpdated.actionPreviewCards;
    }

    const originalDaily = Array.isArray(original.dailyContent) ? original.dailyContent : [];
    const userDaily = Array.isArray(userUpdated.dailyContent) ? userUpdated.dailyContent : [];
    const dbDaily = Array.isArray(latestDb.dailyContent) ? latestDb.dailyContent : [];

    const finalDaily = [...dbDaily];

    userDaily.forEach(userDay => {
      const dayNum = userDay.day;
      const origDay = originalDaily.find(d => d.day === dayNum);
      const dbDayIdx = finalDaily.findIndex(d => d.day === dayNum);

      const isModified = !origDay || JSON.stringify(sanitizeData(origDay)) !== JSON.stringify(sanitizeData(userDay));

      if (isModified) {
        if (dbDayIdx >= 0) {
          finalDaily[dbDayIdx] = { ...userDay };
        } else {
          finalDaily.push({ ...userDay });
        }
      }
    });

    if (finalSprint.duration && finalDaily.length > finalSprint.duration) {
      finalSprint.dailyContent = finalDaily.slice(0, finalSprint.duration);
    } else {
      finalSprint.dailyContent = finalDaily;
    }

    return finalSprint;
  };

  const getPreviousDayConfiguredTags = () => {
    if (selectedDay <= 1 || !sprint) return [];
    const prevDay = selectedDay - 1;
    const prevContent = Array.isArray(sprint.dailyContent)
        ? sprint.dailyContent.find((c) => c.day === prevDay)
        : undefined;
    if (!prevContent) return [];
    
    const tags: { prompt: string; options: string[] }[] = [];
    prevContent.taskInputTypes?.forEach((type, idx) => {
        if (type === 'tags' || type === 'poll') {
            const prompt = prevContent.taskPrompts?.[idx] || prevContent.taskPrompt || `Step ${idx + 1}`;
            let options: string[] = [];
            const pollOptsRaw = prevContent.taskPollOptions?.[idx];
            if (pollOptsRaw) {
                try {
                    options = JSON.parse(pollOptsRaw);
                } catch (e) {
                    options = [pollOptsRaw.trim()].filter(Boolean);
                }
            }
            tags.push({ prompt, options: options.filter(Boolean) });
        }
    });
    return tags;
  };

  const getPrecedingDaysTagSteps = () => {
    if (!sprint || selectedDay <= 1) return [];
    const result: { day: number; stepIdx: number; type: string; label: string; prompt: string; subStepsCount?: number }[] = [];
    
    const sortedContent = [...(sprint.dailyContent || [])].sort((a, b) => b.day - a.day);
    
    sortedContent.forEach(dc => {
        if (dc.day < selectedDay) {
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

  const getSingleTagNoteValue = (tagNotesStr: string | undefined): string => {
    if (!tagNotesStr) return '';
    try {
        if (tagNotesStr.trim().startsWith('{')) {
            const parsed = JSON.parse(tagNotesStr);
            return Object.values(parsed).filter(Boolean)[0] as string || '';
        }
    } catch (e) {}
    return tagNotesStr;
  };

  const getAvailableConnectedTags = (stepIndex: number): string[] => {
    if (!currentContent) return [];
    
    const linkedSources = currentContent.taskLinkedSources?.[stepIndex] || [];
    const allTags: string[] = [];

    let legacyLinkedIndex = -1;
    for (let prevIndex = stepIndex - 1; prevIndex >= 0; prevIndex--) {
      if (currentContent.taskLinkedToNext?.[prevIndex]) {
        legacyLinkedIndex = prevIndex;
        break;
      }
    }
    
    const activeSources = linkedSources.length > 0 
      ? linkedSources 
      : (legacyLinkedIndex >= 0 ? [legacyLinkedIndex] : []);

    activeSources.forEach(srcIndex => {
      if (srcIndex < 0) {
        // Cross-day link!
        const absVal = Math.abs(srcIndex);
        const targetDay = Math.floor(absVal / 100);
        const targetStepIndex = absVal % 100;
        const targetDayContent = Array.isArray(sprint?.dailyContent)
          ? sprint.dailyContent.find((dc) => dc.day === targetDay)
          : undefined;
        if (targetDayContent) {
          const type = String(targetDayContent.taskInputTypes?.[targetStepIndex] || '').trim().toLowerCase();
          if (isStepOrSubStepPoll(type) || type === 'tags') {
            const rawOpts = getAllStepPollOptions(targetDayContent, targetStepIndex);
            const opts =
              targetDayContent.taskPollAddTag?.[targetStepIndex] && rawOpts.length > 1
                ? rawOpts.slice(0, -1)
                : rawOpts;
            if (opts.length > 0) {
              allTags.push(...opts);
            } else if (type === 'tags') {
              allTags.push("Mindset Shift", "Process Scale", "Goal Alignment");
            }
          }
        }
      } else {
        // Same-day link!
        const type = String(currentContent.taskInputTypes?.[srcIndex] || '').trim().toLowerCase();
        if (isStepOrSubStepPoll(type) || type === 'tags') {
          const rawOpts = getAllStepPollOptions(currentContent, srcIndex);
          const opts =
            currentContent.taskPollAddTag?.[srcIndex] && rawOpts.length > 1
              ? rawOpts.slice(0, -1)
              : rawOpts;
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

  const handleSetPollOptionLink = (index: number, linkValue: string | null) => {
    if (!currentContent) return;
    const links = [...(currentContent.taskPollOptionLinks || [])];
    while (links.length <= index) links.push(undefined);
    links[index] = linkValue || undefined;
    handleContentChange('taskPollOptionLinks', links);
  };

  const registryIncomplete = useMemo(() => sprint ? isRegistryIncomplete(sprint) : true, [sprint]);
  const curriculumIncomplete = useMemo(() => sprint ? isSprintIncomplete(sprint) : true, [sprint]);

  const hasChanges = useMemo(() => {
    if (!originalSprint || !sprint) return false;
    const changes = getPendingChanges(originalSprint, sprint);
    return Object.keys(changes).length > 0;
  }, [originalSprint, sprint]);

  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!sprintId || !user) return;
    
    setIsLoading(true);
    let timeoutId: any;

    const loadSprint = async () => {
      try {
        const found = await sprintService.getSprintById(sprintId, true);
        if (found) {
          if (timeoutId) clearTimeout(timeoutId);
          
          // originalSprint should represent the base sprint without pending changes
          // so that hasChanges correctly detects if there are any pending changes to submit.
          const baseSprint = { 
              ...found,
              dailyContent: Array.isArray(found.dailyContent) ? found.dailyContent : [],
              outcomes: Array.isArray(found.outcomes) ? found.outcomes : [],
              forWho: Array.isArray(found.forWho) ? found.forWho : [],
              notForWho: Array.isArray(found.notForWho) ? found.notForWho : [],
              methodSnapshot: Array.isArray(found.methodSnapshot) ? found.methodSnapshot : [],
              dynamicSections: Array.isArray(found.dynamicSections) ? found.dynamicSections : []
          };
          delete baseSprint.pendingChanges;
          setOriginalSprint(baseSprint);

          const merged: Sprint = {
              ...found,
              ...(found.pendingChanges || {}),
              dailyContent: (Array.isArray(found.pendingChanges?.dailyContent) 
                  ? found.pendingChanges.dailyContent 
                  : (Array.isArray(found.dailyContent) ? found.dailyContent : [])).map((c: any) => ({
                      ...c,
                      taskPrompts: (c as any).taskPrompts || [c.taskPrompt || '']
                  })),
              duration: found.pendingChanges?.duration || found.duration || 0,
              outcomes: Array.isArray(found.pendingChanges?.outcomes)
                  ? found.pendingChanges.outcomes
                  : (Array.isArray(found.outcomes) ? found.outcomes : []),
              forWho: Array.isArray(found.pendingChanges?.forWho)
                  ? found.pendingChanges.forWho
                  : (Array.isArray(found.forWho) ? found.forWho : []),
              notForWho: Array.isArray(found.pendingChanges?.notForWho)
                  ? found.pendingChanges.notForWho
                  : (Array.isArray(found.notForWho) ? found.notForWho : []),
              methodSnapshot: Array.isArray(found.pendingChanges?.methodSnapshot)
                  ? found.pendingChanges.methodSnapshot
                  : (Array.isArray(found.methodSnapshot) ? found.methodSnapshot : []),
              dynamicSections: Array.isArray(found.pendingChanges?.dynamicSections)
                  ? found.pendingChanges.dynamicSections
                  : (Array.isArray(found.dynamicSections) ? found.dynamicSections : [])
          };
          
          setSprint(merged);
          setLiveSprintBackup(null);
          setViewingArchivedVersion(null);
          setReviewFeedback(found.reviewFeedback || {});

          // Ensure system sections exist in dynamicSections in exact 01->02->03->04 order
          const systemSections = [
            { id: 'identity', title: 'Sprint Identity', body: '', type: 'identity' as any },
            { id: 'overview', title: 'Sprint Overview', body: merged.description || merged.transformation || '', type: 'text' as any },
            { id: 'metadata', title: 'Metadata', body: '', type: 'metadata' as any },
            { id: 'pricing', title: 'Pricing & Economy', body: '', type: 'pricing' as any }
          ];
          
          const initialDynamicSections = Array.isArray(merged.dynamicSections) ? [...merged.dynamicSections] : [];
          
          // Filter out removed/old sections
          const filteredSections = initialDynamicSections.filter(s => 
            systemSections.find(sys => sys.id === s.id)
          );

          systemSections.forEach(sys => {
              if (!filteredSections.find(s => s.id === sys.id)) {
                  filteredSections.push(sys);
              }
          });

          const sectionOrder = ['identity', 'overview', 'metadata', 'pricing'];
          filteredSections.sort((a, b) => {
              const idxA = sectionOrder.indexOf(a.id);
              const idxB = sectionOrder.indexOf(b.id);
              return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
          });

          const isFreeMerged = merged.pricingType === 'free';
          const resolvedStandardPrice = isFreeMerged
            ? 0
            : typeof merged.standardPrice === 'number'
              ? merged.standardPrice
              : (typeof merged.price === 'number' && merged.price > 0 ? merged.price : 500);
          const resolvedCompletePrice = isFreeMerged
            ? 0
            : typeof merged.completePrice === 'number' ? merged.completePrice : 1000;

          setEditSettings({
            ...merged,
            standardPrice: resolvedStandardPrice,
            completePrice: resolvedCompletePrice,
            price: resolvedStandardPrice,
            pointCost: isFreeMerged ? 0 : (merged.pointCost ?? 0),
            audience: merged.audience || [],
            overrideOrchestrator: merged.overrideOrchestrator || false,
            dynamicSections: filteredSections
          });
          setIsLoading(false);
        } else {
          // If not found, wait a bit before giving up (handles race conditions on creation)
          if (!timeoutId) {
            timeoutId = setTimeout(async () => {
              const retryFound = await sprintService.getSprintById(sprintId, true);
              if (retryFound) {
                loadSprint();
              } else {
                console.error("Sprint not found after timeout");
                navigate('/dashboard');
              }
            }, 3000);
          }
        }
      } catch (err) {
        console.error("Error loading sprint:", err);
        navigate('/dashboard');
      }
    };

    loadSprint();

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [sprintId, navigate, user?.id]);

  useEffect(() => {
    if (!user || !sprint || viewingArchivedVersion !== null) return;
    const loadVersions = async () => {
      try {
        const originalId = sprint.parentSprintId || sprint.id;
        const coachSprints = await sprintService.getCoachSprints(user.id);
        const versions = coachSprints.filter(s => s.id === originalId || s.parentSprintId === originalId);
        
        // Sort them by versionNumber. Original has versionNumber 1 (or undefined/null, which we default to 1)
        const sorted = [...versions].sort((a, b) => {
          const vA = a.id === originalId ? 1 : (a.versionNumber || 1);
          const vB = b.id === originalId ? 1 : (b.versionNumber || 1);
          return vA - vB;
        });
        setAllVersions(sorted);
        const snapshots = await sprintService.getSprintVersions(sprint.id);
        setArchivedVersions(snapshots);
      } catch (err) {
        console.error("Error loading versions:", err);
      }
    };
    loadVersions();
  }, [user?.id, sprint?.id, sprint?.parentSprintId, sprint?.versionNumber, sprint?.archivedVersionsCount]);



  const currentContent = useMemo((): DailyContent => {
    if (!sprint) return {
      day: selectedDay, lessonText: '', taskPrompt: '', taskPrompts: ['', '', ''], taskHints: []
    };
    const rawContent = (Array.isArray(sprint.dailyContent) ? sprint.dailyContent.find(c => c.day === selectedDay) : undefined) || {
      day: selectedDay, lessonText: '', taskPrompt: '', taskPrompts: ['', '', ''], taskHints: []
    };
    const content = normalizeMultiTextDailyContent(rawContent);
    
    // Return a safe copy with initialized taskPrompts if needed
    const safePrompts = Array.isArray((content as any).taskPrompts) && (content as any).taskPrompts.length > 0
      ? (content as any).taskPrompts
      : [content.taskPrompt || '', '', ''];
      
    // Ensure at least 3 elements for the default display if needed
    const paddedPrompts = [...safePrompts];
    while (paddedPrompts.length < 3) paddedPrompts.push('');

    const safeHints = Array.isArray((content as any).taskHints)
      ? (content as any).taskHints
      : [];

    const safeNotes = Array.isArray((content as any).taskNotes)
      ? (content as any).taskNotes
      : [];

    const safeTagNotes = Array.isArray((content as any).taskTagNotes)
      ? (content as any).taskTagNotes
      : [];

    const safeFootnotes = Array.isArray((content as any).taskFootnotes)
      ? (content as any).taskFootnotes
      : [];

    const safeAskAis = Array.isArray((content as any).taskAskAis)
      ? (content as any).taskAskAis
      : Array.isArray((content as any).taskAskAi)
      ? (content as any).taskAskAi
      : [];

    const safeFills = Array.isArray((content as any).taskFills)
      ? (content as any).taskFills
      : [];

    const safeResearchPrompts = Array.isArray((content as any).taskResearchPrompts)
      ? (content as any).taskResearchPrompts
      : [];

    const safeVideos = Array.isArray((content as any).taskVideos)
      ? (content as any).taskVideos
      : [];

    const safePollMultiSelect = Array.isArray((content as any).taskPollMultiSelect)
      ? (content as any).taskPollMultiSelect
      : [];

    const safePollArrange = Array.isArray((content as any).taskPollArrange)
      ? (content as any).taskPollArrange
      : [];

    const safePollAdd = Array.isArray((content as any).taskPollAdd)
      ? (content as any).taskPollAdd
      : [];

    const safePollEditable = Array.isArray((content as any).taskPollEditable)
      ? (content as any).taskPollEditable
      : [];

    const safePollAddTag = Array.isArray((content as any).taskPollAddTag)
      ? (content as any).taskPollAddTag
      : [];

    const safePollLabelEnabled = Array.isArray((content as any).taskPollLabelEnabled)
      ? (content as any).taskPollLabelEnabled
      : [];

    const safePollLabelOptions = Array.isArray((content as any).taskPollLabelOptions)
      ? (content as any).taskPollLabelOptions
      : [];

    const safeSpread = Array.isArray((content as any).taskSpread)
      ? (content as any).taskSpread
      : [];

    const safeMultiTextLabels = Array.isArray((content as any).taskMultiTextLabels)
      ? (content as any).taskMultiTextLabels
      : [];

    const safeMultiTextSignals = Array.isArray((content as any).taskMultiTextSignals)
      ? (content as any).taskMultiTextSignals
      : [];

    const safeMultiTextTags = Array.isArray((content as any).taskMultiTextTags)
      ? (content as any).taskMultiTextTags
      : [];

    const safeMultiTextLinks = Array.isArray((content as any).taskMultiTextLinks)
      ? (content as any).taskMultiTextLinks
      : [];

    const safeInputTypes = Array.isArray((content as any).taskInputTypes)
      ? (content as any).taskInputTypes
      : paddedPrompts.map(() => 'text');

    const safePollOptions = Array.isArray((content as any).taskPollOptions)
      ? (content as any).taskPollOptions
      : [];

    const safeLinkedSources = Array.isArray((content as any).taskLinkedSources)
      ? (content as any).taskLinkedSources
      : [];

    const safeLinkedToNext = Array.isArray((content as any).taskLinkedToNext)
      ? (content as any).taskLinkedToNext
      : [];

    const safePollOptionLinks = Array.isArray((content as any).taskPollOptionLinks)
      ? (content as any).taskPollOptionLinks
      : [];

    const safeTagNoteActive = Array.isArray((content as any).taskTagNoteActive)
      ? (content as any).taskTagNoteActive
      : [];

    const safePrerequisiteEnabled = Array.isArray((content as any).taskPrerequisiteEnabled)
      ? (content as any).taskPrerequisiteEnabled
      : [];

    const safePrerequisiteConfigs = Array.isArray((content as any).taskPrerequisiteConfigs)
      ? (content as any).taskPrerequisiteConfigs
      : [];

    return {
        ...content,
        taskPrompts: paddedPrompts,
        taskInputTypes: safeInputTypes,
        taskPollOptions: safePollOptions,
        taskLinkedSources: safeLinkedSources,
        taskLinkedToNext: safeLinkedToNext,
        taskPollOptionLinks: safePollOptionLinks,
        taskTagNoteActive: safeTagNoteActive,
        taskHints: safeHints,
        taskNotes: safeNotes,
        taskTagNotes: safeTagNotes,
        taskFootnotes: safeFootnotes,
        taskAskAis: safeAskAis,
        taskFills: safeFills,
        taskResearchPrompts: safeResearchPrompts,
        taskVideos: safeVideos,
        taskPollMultiSelect: safePollMultiSelect,
        taskPollArrange: safePollArrange,
        taskPollAdd: safePollAdd,
        taskPollEditable: safePollEditable,
        taskPollAddTag: safePollAddTag,
        taskPollLabelEnabled: safePollLabelEnabled,
        taskPollLabelOptions: safePollLabelOptions,
        taskSpread: safeSpread,
        taskPrerequisiteEnabled: safePrerequisiteEnabled,
        taskPrerequisiteConfigs: safePrerequisiteConfigs,
        taskMultiTextLabels: safeMultiTextLabels,
        taskMultiTextSignals: safeMultiTextSignals,
        taskMultiTextTags: safeMultiTextTags,
        taskMultiTextLinks: safeMultiTextLinks
    };
  }, [sprint, selectedDay]);

  const handleContentChange = (field: keyof DailyContent, value: any) => {
    if (!sprint || !canEditDirectly) return;
    setSprint(prev => {
      if (!prev) return null;
      const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
      let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
      if (existingContentIndex >= 0) {
        updatedDailyContent[existingContentIndex] = { ...updatedDailyContent[existingContentIndex], [field]: value };
      } else {
        updatedDailyContent.push({ 
          day: selectedDay, 
          lessonText: '', 
          taskPrompt: '', 
          taskPrompts: ['', '', ''],
          [field]: value 
        });
      }
      return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskPromptChange = (index: number, value: string) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        
        const currentPrompts = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskPrompts || [updatedDailyContent[existingContentIndex].taskPrompt || '', '', ''])]
            : ['', '', ''];
        
        while (currentPrompts.length <= index) currentPrompts.push('');
        currentPrompts[index] = value;
        
        const filtered = currentPrompts.filter(p => p.trim());
        const legacyValue = filtered.join('\n\n');
        
        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = { 
              ...updatedDailyContent[existingContentIndex], 
              taskPrompts: currentPrompts,
              taskPrompt: legacyValue
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: legacyValue,
            taskPrompts: currentPrompts,
            taskInputTypes: currentPrompts.map(() => 'text')
          });
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskHintChange = (index: number, value: string) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        
        const currentHints = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskHints || [])]
            : [];
        
        while (currentHints.length <= index) {
            currentHints.push(null as any);
        }
        currentHints[index] = value;
        
        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = { 
              ...updatedDailyContent[existingContentIndex], 
              taskHints: currentHints,
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: '',
            taskPrompts: ['', '', ''],
            taskHints: currentHints,
          });
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskNoteChange = (index: number, value: string) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        
        const currentNotes = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskNotes || [])]
            : [];
        
        while (currentNotes.length <= index) {
            currentNotes.push(null as any);
        }
        currentNotes[index] = value;
        
        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = { 
              ...updatedDailyContent[existingContentIndex], 
              taskNotes: currentNotes,
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: '',
            taskPrompts: ['', '', ''],
            taskNotes: currentNotes,
          });
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskFootnoteChange = (index: number, value: string) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        
        const currentFootnotes = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskFootnotes || [])]
            : [];
        
        while (currentFootnotes.length <= index) {
            currentFootnotes.push(null as any);
        }
        currentFootnotes[index] = value;
        
        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = { 
              ...updatedDailyContent[existingContentIndex], 
              taskFootnotes: currentFootnotes,
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: '',
            taskPrompts: ['', '', ''],
            taskFootnotes: currentFootnotes,
          });
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskAskAiChange = (index: number, value: string) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        
        const currentAskAis = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskAskAis || [])]
            : [];
        
        while (currentAskAis.length <= index) {
            currentAskAis.push(null as any);
        }
        currentAskAis[index] = value;
        
        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = { 
              ...updatedDailyContent[existingContentIndex], 
              taskAskAis: currentAskAis,
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: '',
            taskPrompts: ['', '', ''],
            taskAskAis: currentAskAis,
          });
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskFillChange = (index: number, value: string) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        
        const currentFills = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskFills || [])]
            : [];
        
        while (currentFills.length <= index) {
            currentFills.push(null as any);
        }
        currentFills[index] = value;
        
        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = { 
              ...updatedDailyContent[existingContentIndex], 
              taskFills: currentFills,
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: '',
            taskPrompts: ['', '', ''],
            taskFills: currentFills,
          });
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskResearchPromptChange = (index: number, value: string | null) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];

        const currentResearchPrompts = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskResearchPrompts || [])]
            : [];

        while (currentResearchPrompts.length <= index) {
            currentResearchPrompts.push(null as any);
        }
        currentResearchPrompts[index] = value;

        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = {
              ...updatedDailyContent[existingContentIndex],
              taskResearchPrompts: currentResearchPrompts,
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: '',
            taskPrompts: ['', '', ''],
            taskResearchPrompts: currentResearchPrompts,
          });
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskVideoChange = (index: number, value: { url: string; start?: string | number; end?: string | number } | null) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        
        const currentVideos = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskVideos || [])]
            : [];
        
        while (currentVideos.length <= index) {
            currentVideos.push(null as any);
        }
        currentVideos[index] = value as any;
        
        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = { 
              ...updatedDailyContent[existingContentIndex], 
              taskVideos: currentVideos,
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: '',
            taskPrompts: ['', '', ''],
            taskVideos: currentVideos,
          });
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const assignSelectedText = (field: 'prompt' | 'hint' | 'footnote' | 'fill' | 'poll', index: number) => {
    if (!selectedText) return;
    
    if (field === 'prompt') {
      handleTaskPromptChange(index, selectedText);
    } else if (field === 'hint') {
      handleTaskHintChange(index, selectedText);
    } else if (field === 'footnote') {
      handleTaskFootnoteChange(index, selectedText);
    } else if (field === 'fill') {
      handleTaskFillChange(index, selectedText);
    } else if (field === 'poll') {
      const lines = selectedText
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(l => l.length > 0);
      const pollOptions = lines.length > 0 ? lines : [selectedText.trim()];
      
      handleContentChange('taskInputTypes', (prev: any) => {
        const arr = [...(prev || [])];
        while (arr.length <= index) arr.push('text');
        arr[index] = 'poll';
        return arr;
      });

      handleContentChange('taskPollOptions', (prev: any) => {
        const arr = [...(prev || [])];
        while (arr.length <= index) arr.push('[]');
        arr[index] = JSON.stringify(pollOptions);
        return arr;
      });
    }
    
    setLastAssignedField(`${field}-${index}`);
    setTimeout(() => {
      setLastAssignedField(null);
    }, 1500);

    setSelectedText('');
    setTooltipPosition(null);
  };

  const handleTextareaSelect = (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    const target = e.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    if (start !== end) {
      const text = target.value.substring(start, end).trim();
      if (text) {
        setSelectedText(text);
      }
    } else {
      setSelectedText('');
    }
  };

  const handleTextareaMouseUp = (e: React.MouseEvent<HTMLTextAreaElement>) => {
    const target = e.currentTarget;
    if (target.selectionStart === target.selectionEnd) {
      setSelectedText('');
      setTooltipPosition(null);
      return;
    }
    
    setTooltipPosition({
      x: e.clientX,
      y: e.clientY - 45
    });
  };

  const handleTaskMultiTextLabelsChange = (index: number, values: string[]) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        
        const currentLabels = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskMultiTextLabels || [])]
            : [];
        
        while (currentLabels.length <= index) {
            currentLabels.push(null as any);
        }
        currentLabels[index] = values;
        
        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = { 
              ...updatedDailyContent[existingContentIndex], 
              taskMultiTextLabels: currentLabels,
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: '',
            taskPrompts: ['', '', ''],
            taskMultiTextLabels: currentLabels,
          });
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskMultiTextSignalsChange = (stepIndex: number, lblIndex: number, signals: string[]) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        const dc = existingContentIndex >= 0 ? { ...updatedDailyContent[existingContentIndex] } : { day: selectedDay, lessonText: '', taskPrompt: '', taskPrompts: ['', '', ''] };
        
        let allSignals = Array.isArray(dc.taskMultiTextSignals) ? [...dc.taskMultiTextSignals] : [];
        while (allSignals.length <= stepIndex) allSignals.push([]);
        let stepSignals = Array.isArray(allSignals[stepIndex]) ? [...allSignals[stepIndex]] : [];
        while (stepSignals.length <= lblIndex) stepSignals.push([]);
        stepSignals[lblIndex] = signals;
        allSignals[stepIndex] = stepSignals;
        dc.taskMultiTextSignals = allSignals;

        if (existingContentIndex >= 0) {
            updatedDailyContent[existingContentIndex] = dc;
        } else {
            updatedDailyContent.push(dc);
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskMultiTextTagsChange = (stepIndex: number, lblIndex: number, tags: string[]) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        const dc = existingContentIndex >= 0 ? { ...updatedDailyContent[existingContentIndex] } : { day: selectedDay, lessonText: '', taskPrompt: '', taskPrompts: ['', '', ''] };
        
        let allTags = Array.isArray(dc.taskMultiTextTags) ? [...dc.taskMultiTextTags] : [];
        while (allTags.length <= stepIndex) allTags.push([]);
        let stepTags = Array.isArray(allTags[stepIndex]) ? [...allTags[stepIndex]] : [];
        while (stepTags.length <= lblIndex) stepTags.push([]);
        stepTags[lblIndex] = tags;
        allTags[stepIndex] = stepTags;
        dc.taskMultiTextTags = allTags;

        if (existingContentIndex >= 0) {
            updatedDailyContent[existingContentIndex] = dc;
        } else {
            updatedDailyContent.push(dc);
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskMultiTextLinksChange = (stepIndex: number, lblIndex: number, link: string | null) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        const dc = existingContentIndex >= 0 ? { ...updatedDailyContent[existingContentIndex] } : { day: selectedDay, lessonText: '', taskPrompt: '', taskPrompts: ['', '', ''] };
        
        let allLinks = Array.isArray(dc.taskMultiTextLinks) ? [...dc.taskMultiTextLinks] : [];
        while (allLinks.length <= stepIndex) allLinks.push([]);
        let stepLinks = Array.isArray(allLinks[stepIndex]) ? [...allLinks[stepIndex]] : [];
        while (stepLinks.length <= lblIndex) stepLinks.push(null);
        stepLinks[lblIndex] = link;
        allLinks[stepIndex] = stepLinks;
        dc.taskMultiTextLinks = allLinks;

        if (existingContentIndex >= 0) {
            updatedDailyContent[existingContentIndex] = dc;
        } else {
            updatedDailyContent.push(dc);
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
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

  const getAvailableMultiTextLinkOptions = (stepIdx: number) => {
    const options: { id: string; label: string }[] = [];
    
    // 1. Preceding steps on today's move
    (currentContent.taskPrompts || []).forEach((_, sIdx) => {
      if (sIdx >= stepIdx) return;
      const type = currentContent.taskInputTypes?.[sIdx] || 'text';
      if (type === 'tags') {
        options.push({ id: `step${sIdx}`, label: `Step ${sIdx + 1} (Tags)` });
      } else if (type === 'poll') {
        options.push({ id: `step${sIdx}`, label: `Step ${sIdx + 1} (Poll Choice)` });
        const pollOpts = getAllStepPollOptions(currentContent, sIdx).filter(Boolean);
        pollOpts.forEach((opt, oIdx) => {
          options.push({ id: `step${sIdx}:poll ${oIdx + 1}`, label: `Step ${sIdx + 1}: Option ${oIdx + 1} ("${opt}")` });
        });
      } else {
        options.push({ id: `step${sIdx}`, label: `Step ${sIdx + 1}` });
      }
    });

    // 2. Preceding days
    if (selectedDay > 1 && Array.isArray(sprint?.dailyContent)) {
      for (let d = 1; d < selectedDay; d++) {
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

  const handleToggleTaskTagNoteActive = (index: number, active: boolean) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        
        const currentActive = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskTagNoteActive || [])]
            : [];
        
        while (currentActive.length <= index) {
            currentActive.push(false);
        }
        currentActive[index] = active;
        
        let currentOptions = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskPollOptions || [])]
            : [];
        const currentTypes = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskInputTypes || [])]
            : [];

        if (currentTypes[index] === 'poll') {
            let optsArr: string[] = [];
            if (currentOptions[index]) {
                try { optsArr = JSON.parse(currentOptions[index]); } catch (e) {}
            }
            if (!Array.isArray(optsArr)) optsArr = [];
            if (active) {
                while (optsArr.length < 4) {
                    optsArr.push('');
                }
            } else {
                optsArr = optsArr.filter(opt => opt && opt.trim() !== '');
            }
            while (currentOptions.length <= index) currentOptions.push('[]');
            currentOptions[index] = JSON.stringify(optsArr);
        }
        
        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = { 
              ...updatedDailyContent[existingContentIndex], 
              taskTagNoteActive: currentActive,
              taskPollOptions: currentOptions,
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: '',
            taskPrompts: ['', '', ''],
            taskTagNoteActive: currentActive,
            taskPollOptions: currentOptions,
          } as any);
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskSingleTagNoteChange = (index: number, noteText: string) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        
        const currentTagNotes = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskTagNotes || [])]
            : [];
        
        while (currentTagNotes.length <= index) {
            currentTagNotes.push('');
        }
        
        currentTagNotes[index] = noteText;
        
        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = { 
              ...updatedDailyContent[existingContentIndex], 
              taskTagNotes: currentTagNotes,
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: '',
            taskPrompts: ['', '', ''],
            taskTagNotes: currentTagNotes,
          } as any);
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const updateCurrentContentField = (fieldName: keyof DailyContent, value: any) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        if (existingContentIndex >= 0) {
            updatedDailyContent[existingContentIndex] = {
                ...updatedDailyContent[existingContentIndex],
                [fieldName]: value
            };
        } else {
            updatedDailyContent.push({
                day: selectedDay,
                lessonText: '',
                taskPrompt: '',
                taskPrompts: ['', '', ''],
                [fieldName]: value
            } as any);
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskPromptTypeChange = (index: number, type: 'text' | 'tags' | 'poll' | 'note' | 'mark' | 'none') => {
    if ((type === 'none' || type === 'mark') && activeLinkSelectorIndex === index) {
        setActiveLinkSelectorIndex(null);
    }
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        
        const currentTypes = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskInputTypes || Array((updatedDailyContent[existingContentIndex].taskPrompts?.length || 3)).fill('text'))]
            : ['text', 'text', 'text'];
        
        while (currentTypes.length <= index) currentTypes.push('text');
        
        const activeVerIdx = activeStepVersionMap[index] || 0;
        const rawType = currentTypes[index] || 'text';
        currentTypes[index] = updateStepVersionValue(rawType, activeVerIdx, type) as any;
        
        let currentOptions = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskPollOptions || [])] 
            : [];
            
        if (type === 'poll') {
            const currentOptsStr = getStepVersionValue(currentOptions[index], activeVerIdx, '[]');
            let currentOptsArr: string[] = [];
            if (currentOptsStr) {
                try { currentOptsArr = JSON.parse(currentOptsStr); } catch (e) {}
            }
            if (!Array.isArray(currentOptsArr)) currentOptsArr = [];
            
            // If linked from previous (follow-up poll), default to 0 options, otherwise at least 4
            const isFollowUpPoll = (index > 0 && updatedDailyContent[existingContentIndex]?.taskLinkedToNext?.[index - 1]) ||
                (Array.isArray(updatedDailyContent[existingContentIndex]?.taskLinkedSources?.[index]) && updatedDailyContent[existingContentIndex]!.taskLinkedSources![index].length > 0);
            
            if (isFollowUpPoll) {
                currentOptsArr = currentOptsArr.filter(opt => opt && opt.trim() !== '');
            } else {
                while (currentOptsArr.length < 4) {
                    currentOptsArr.push('');
                }
            }
            while (currentOptions.length <= index) currentOptions.push('[]');
            const rawOpts = currentOptions[index] || '[]';
            currentOptions[index] = updateStepVersionValue(rawOpts, activeVerIdx, JSON.stringify(currentOptsArr));
        }

        let currentLinked = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskLinkedToNext || [])]
            : [];
        let currentSources = existingContentIndex >= 0 && Array.isArray(updatedDailyContent[existingContentIndex].taskLinkedSources)
            ? updatedDailyContent[existingContentIndex].taskLinkedSources.map(sources => Array.isArray(sources) ? [...sources] : [])
            : [];
        let currentSpread = existingContentIndex >= 0 && Array.isArray(updatedDailyContent[existingContentIndex].taskSpread)
            ? [...(updatedDailyContent[existingContentIndex].taskSpread || [])]
            : [];
        let currentPollLinks = existingContentIndex >= 0 && Array.isArray(updatedDailyContent[existingContentIndex].taskPollOptionLinks)
            ? [...(updatedDailyContent[existingContentIndex].taskPollOptionLinks || [])]
            : [];

        const padSpreadPreservingTags = (arr: (boolean | null | undefined)[], targetIdx: number) => {
            while (arr.length <= targetIdx) {
                const padIdx = arr.length;
                const padRawType = currentTypes[padIdx] || 'text';
                const padType = getStepVersionValue(padRawType, activeStepVersionMap[padIdx] || 0, 'text');
                const padHasIncoming =
                    (padIdx > 0 && Boolean(currentLinked[padIdx - 1])) ||
                    (Array.isArray(currentSources[padIdx]) && currentSources[padIdx].length > 0);
                arr.push(padType === 'tags' && padHasIncoming ? true : false);
            }
        };

        // Outgoing link-to-next is only available for tags steps (check all versions)
        const updatedStepVersions = parseStepVersions(currentTypes[index]).map(v => v.trim().toLowerCase());
        const updatedHasTagsVersion = updatedStepVersions.includes('tags');
        if (!updatedHasTagsVersion && currentLinked.length > index) {
            currentLinked[index] = false;
        }

        // None and Mark Complete steps cannot receive tag, poll, or text linking
        if (type === 'none' || type === 'mark' || type === 'note') {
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
        } else if (type === 'tags') {
            const hasIncoming = (index > 0 && Boolean(currentLinked[index - 1])) || (Array.isArray(currentSources[index]) && currentSources[index].length > 0);
            padSpreadPreservingTags(currentSpread, index);
            if (hasIncoming) {
                currentSpread[index] = true;
            } else {
                currentSpread[index] = false;
            }
        } else if (type === 'text') {
            // Switching away from tags/poll to text must never inherit tags spread automatically
            if (currentSpread.length > index && currentSpread[index] === true) {
                const prevRawType = existingContentIndex >= 0 ? updatedDailyContent[existingContentIndex].taskInputTypes?.[index] : undefined;
                const prevEffType = getStepVersionValue(prevRawType || 'text', activeVerIdx, 'text').trim().toLowerCase();
                if (prevEffType !== 'text' && prevEffType !== '') {
                    currentSpread[index] = false;
                }
            }
        }

        for (let i = 0; i < currentTypes.length; i++) {
            const versionsForI = parseStepVersions(currentTypes[i] || 'text').map(v => (v || 'text').trim().toLowerCase());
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
        
        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = { 
              ...updatedDailyContent[existingContentIndex], 
              taskInputTypes: currentTypes,
              taskPollOptions: currentOptions,
              taskLinkedToNext: currentLinked,
              taskLinkedSources: currentSources,
              taskSpread: currentSpread,
              taskPollOptionLinks: currentPollLinks
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: '',
            taskPrompts: ['', '', ''],
            taskInputTypes: currentTypes,
            taskPollOptions: currentOptions,
            taskLinkedToNext: currentLinked,
            taskLinkedSources: currentSources,
            taskSpread: currentSpread,
            taskPollOptionLinks: currentPollLinks
          });
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskPollOptionChange = (promptIndex: number, optionIndex: number, value: string) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;
        
        let updatedDailyContent = [...prev.dailyContent];
        let currentOptions = [...(updatedDailyContent[existingContentIndex].taskPollOptions || [])];
        
        while (currentOptions.length <= promptIndex) currentOptions.push('[]');
        const activeVerIdx = activeStepVersionMap[promptIndex] || 0;
        const rawOpts = currentOptions[promptIndex] || '[]';
        const activeVerOptsStr = getStepVersionValue(rawOpts, activeVerIdx, '[]');

        let optionsForPrompt: string[] = [];
        try { optionsForPrompt = JSON.parse(activeVerOptsStr || '[]'); } catch (e) {}
        while (optionsForPrompt.length <= optionIndex) optionsForPrompt.push('');
        
        optionsForPrompt[optionIndex] = value;
        currentOptions[promptIndex] = updateStepVersionValue(rawOpts, activeVerIdx, JSON.stringify(optionsForPrompt));
        
        updatedDailyContent[existingContentIndex] = {
            ...updatedDailyContent[existingContentIndex],
            taskPollOptions: currentOptions
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const removeTaskPollOption = (promptIndex: number, optionIndex: number) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;
        
        let updatedDailyContent = [...prev.dailyContent];
        let currentOptions = [...(updatedDailyContent[existingContentIndex].taskPollOptions || [])];
        if (!currentOptions[promptIndex]) return prev;
        
        const activeVerIdx = activeStepVersionMap[promptIndex] || 0;
        const rawOpts = currentOptions[promptIndex] || '[]';
        const activeVerOptsStr = getStepVersionValue(rawOpts, activeVerIdx, '[]');

        let optionsForPrompt: string[] = [];
        try { optionsForPrompt = JSON.parse(activeVerOptsStr); } catch (e) {}
        
        optionsForPrompt.splice(optionIndex, 1);
        currentOptions[promptIndex] = updateStepVersionValue(rawOpts, activeVerIdx, JSON.stringify(optionsForPrompt));
        
        updatedDailyContent[existingContentIndex] = {
            ...updatedDailyContent[existingContentIndex],
            taskPollOptions: currentOptions
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleToggleLinkToNext = (index: number) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;
        
        let updatedDailyContent = [...prev.dailyContent];
        let currentLinked = [...(updatedDailyContent[existingContentIndex].taskLinkedToNext || [])];
        let currentPrompts = [...(updatedDailyContent[existingContentIndex].taskPrompts || [])];
        let currentTypes = [...(updatedDailyContent[existingContentIndex].taskInputTypes || [])];
        let currentOptions = [...(updatedDailyContent[existingContentIndex].taskPollOptions || [])];
        let currentSpread = Array.isArray(updatedDailyContent[existingContentIndex].taskSpread)
            ? [...(updatedDailyContent[existingContentIndex].taskSpread || [])]
            : [];

        while (currentLinked.length <= index) currentLinked.push(false);
        const newState = !currentLinked[index];

        const nextStepExists = currentPrompts.length > index + 1;
        const nextVerIdx = activeStepVersionMap[index + 1] || 0;
        const nextType = nextStepExists ? getStepVersionValue(currentTypes[index + 1] || 'text', nextVerIdx, 'text').trim().toLowerCase() : null;
        if (newState && (nextType === 'none' || nextType === 'mark' || nextType === 'note')) {
            return prev;
        }

        currentLinked[index] = newState;
        const currentSourcesRef = Array.isArray(updatedDailyContent[existingContentIndex].taskLinkedSources)
            ? updatedDailyContent[existingContentIndex].taskLinkedSources
            : [];
        const padSpreadForLink = (targetIdx: number) => {
            while (currentSpread.length <= targetIdx) {
                const padIdx = currentSpread.length;
                const padType = getStepVersionValue(currentTypes[padIdx] || 'text', activeStepVersionMap[padIdx] || 0, 'text').trim().toLowerCase();
                const padHasIncoming =
                    (padIdx > 0 && Boolean(currentLinked[padIdx - 1])) ||
                    (Array.isArray(currentSourcesRef[padIdx]) && currentSourcesRef[padIdx].length > 0);
                currentSpread.push(padType === 'tags' && padHasIncoming ? true : false);
            }
        };
        
        if (newState) {
            if (!nextStepExists) {
                currentPrompts.push('');
                currentTypes.push('poll');
                currentOptions.push(JSON.stringify(['']));
            } else if (nextType === 'tags') {
                padSpreadForLink(index + 1);
                currentSpread[index + 1] = true;
            } else if (nextType === 'poll') {
                while (currentOptions.length <= index + 1) currentOptions.push('[]');
                let optsArr: string[] = [];
                try { optsArr = JSON.parse(currentOptions[index + 1] || '[]'); } catch (e) {}
                if (!Array.isArray(optsArr) || optsArr.length === 0) {
                    currentOptions[index + 1] = JSON.stringify(['']);
                }
            }
        }
        
        updatedDailyContent[existingContentIndex] = {
            ...updatedDailyContent[existingContentIndex],
            taskLinkedToNext: currentLinked,
            taskPrompts: currentPrompts,
            taskInputTypes: currentTypes,
            taskPollOptions: currentOptions,
            taskSpread: currentSpread
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleToggleSourceLink = (stepIndex: number, sourceIndex: number) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;
        
        let updatedDailyContent = [...prev.dailyContent];
        let currentTypes = [...(updatedDailyContent[existingContentIndex].taskInputTypes || [])];
        while (currentTypes.length <= stepIndex) {
            currentTypes.push('text');
        }
        const activeVerIdx = activeStepVersionMap[stepIndex] || 0;
        const targetType = getStepVersionValue(currentTypes[stepIndex] || 'text', activeVerIdx, 'text');
        if (targetType === 'none' || targetType === 'mark' || targetType === 'note') {
            return prev;
        }

        let currentSources = Array.isArray(updatedDailyContent[existingContentIndex].taskLinkedSources)
            ? [...(updatedDailyContent[existingContentIndex].taskLinkedSources || [])]
            : [];
        
        while (currentSources.length <= stepIndex) {
            currentSources.push([]);
        }
        
        let sourcesForStep = Array.isArray(currentSources[stepIndex]) ? [...currentSources[stepIndex]] : [];
        if (sourcesForStep.includes(sourceIndex)) {
            sourcesForStep = sourcesForStep.filter(s => s !== sourceIndex);
        } else {
            sourcesForStep.push(sourceIndex);
        }
        currentSources[stepIndex] = sourcesForStep;

        let currentSpread = Array.isArray(updatedDailyContent[existingContentIndex].taskSpread)
            ? [...(updatedDailyContent[existingContentIndex].taskSpread || [])]
            : [];
        if (targetType.trim().toLowerCase() === 'tags') {
            while (currentSpread.length <= stepIndex) {
                const padIdx = currentSpread.length;
                const padType = getStepVersionValue(currentTypes[padIdx] || 'text', activeStepVersionMap[padIdx] || 0, 'text').trim().toLowerCase();
                const padHasIncoming =
                    (padIdx > 0 && Boolean(updatedDailyContent[existingContentIndex].taskLinkedToNext?.[padIdx - 1])) ||
                    (Array.isArray(currentSources[padIdx]) && currentSources[padIdx].length > 0);
                currentSpread.push(padType === 'tags' && padHasIncoming ? true : false);
            }
            const hasPrevLink = stepIndex > 0 && Boolean(updatedDailyContent[existingContentIndex].taskLinkedToNext?.[stepIndex - 1]);
            currentSpread[stepIndex] = sourcesForStep.length > 0 || hasPrevLink;
        }
        
        let currentOptions = [...(updatedDailyContent[existingContentIndex].taskPollOptions || [])];
        if (targetType === 'poll') {
            while (currentOptions.length <= stepIndex) currentOptions.push('[]');
            let optsArr: string[] = [];
            try { optsArr = JSON.parse(currentOptions[stepIndex] || '[]'); } catch (e) {}
            if (!Array.isArray(optsArr) || optsArr.length === 0) {
                optsArr = [''];
            }
            currentOptions[stepIndex] = JSON.stringify(optsArr);
        }

        updatedDailyContent[existingContentIndex] = {
            ...updatedDailyContent[existingContentIndex],
            taskLinkedSources: currentSources,
            taskInputTypes: currentTypes,
            taskPollOptions: currentOptions,
            taskSpread: currentSpread
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleClearSourceLinks = (stepIndex: number) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;
        
        let updatedDailyContent = [...prev.dailyContent];
        let currentSources = Array.isArray(updatedDailyContent[existingContentIndex].taskLinkedSources)
            ? [...(updatedDailyContent[existingContentIndex].taskLinkedSources || [])]
            : [];
        
        while (currentSources.length <= stepIndex) {
            currentSources.push([]);
        }
        
        currentSources[stepIndex] = [];

        let currentSpread = Array.isArray(updatedDailyContent[existingContentIndex].taskSpread)
            ? [...(updatedDailyContent[existingContentIndex].taskSpread || [])]
            : [];
        const hasPrevLink = stepIndex > 0 && Boolean(updatedDailyContent[existingContentIndex].taskLinkedToNext?.[stepIndex - 1]);
        if (!hasPrevLink) {
            while (currentSpread.length <= stepIndex) {
                const padIdx = currentSpread.length;
                const padType = getStepVersionValue(updatedDailyContent[existingContentIndex].taskInputTypes?.[padIdx] || 'text', activeStepVersionMap[padIdx] || 0, 'text').trim().toLowerCase();
                const padHasIncoming =
                    (padIdx > 0 && Boolean(updatedDailyContent[existingContentIndex].taskLinkedToNext?.[padIdx - 1])) ||
                    (Array.isArray(currentSources[padIdx]) && currentSources[padIdx].length > 0);
                currentSpread.push(padType === 'tags' && padHasIncoming ? true : false);
            }
            currentSpread[stepIndex] = false;
        }

        updatedDailyContent[existingContentIndex] = {
            ...updatedDailyContent[existingContentIndex],
            taskLinkedSources: currentSources,
            taskSpread: currentSpread
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTogglePollMultiSelect = (index: number) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;
        
        let updatedDailyContent = [...prev.dailyContent];
        let currentMultiSelect = Array.isArray(updatedDailyContent[existingContentIndex].taskPollMultiSelect)
            ? [...(updatedDailyContent[existingContentIndex].taskPollMultiSelect || [])]
            : [];
        
        while (currentMultiSelect.length <= index) {
            currentMultiSelect.push(false);
        }
        currentMultiSelect[index] = !currentMultiSelect[index];
        
        updatedDailyContent[existingContentIndex] = {
            ...updatedDailyContent[existingContentIndex],
            taskPollMultiSelect: currentMultiSelect
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTogglePollArrange = (index: number) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;
        
        let updatedDailyContent = [...prev.dailyContent];
        let currentArrange = Array.isArray(updatedDailyContent[existingContentIndex].taskPollArrange)
            ? [...(updatedDailyContent[existingContentIndex].taskPollArrange || [])]
            : [];
        
        while (currentArrange.length <= index) {
            currentArrange.push(false);
        }
        currentArrange[index] = !currentArrange[index];
        
        updatedDailyContent[existingContentIndex] = {
            ...updatedDailyContent[existingContentIndex],
            taskPollArrange: currentArrange
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTogglePollEditable = (index: number) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;

        const updatedDailyContent = [...prev.dailyContent];
        const currentEditable = Array.isArray(updatedDailyContent[existingContentIndex].taskPollEditable)
            ? [...(updatedDailyContent[existingContentIndex].taskPollEditable || [])]
            : [];

        while (currentEditable.length <= index) {
            currentEditable.push(false);
        }
        currentEditable[index] = !currentEditable[index];

        updatedDailyContent[existingContentIndex] = {
            ...updatedDailyContent[existingContentIndex],
            taskPollEditable: currentEditable
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTogglePollAddTag = (index: number) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;

        const updatedDailyContent = [...prev.dailyContent];
        const currentAddTag = Array.isArray(updatedDailyContent[existingContentIndex].taskPollAddTag)
            ? [...(updatedDailyContent[existingContentIndex].taskPollAddTag || [])]
            : [];

        while (currentAddTag.length <= index) {
            currentAddTag.push(false);
        }
        currentAddTag[index] = !currentAddTag[index];

        updatedDailyContent[existingContentIndex] = {
            ...updatedDailyContent[existingContentIndex],
            taskPollAddTag: currentAddTag
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTogglePollLabel = (index: number) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;

        const updatedDailyContent = [...prev.dailyContent];
        const currentLabelEnabled = Array.isArray(updatedDailyContent[existingContentIndex].taskPollLabelEnabled)
            ? [...(updatedDailyContent[existingContentIndex].taskPollLabelEnabled || [])]
            : [];

        while (currentLabelEnabled.length <= index) {
            currentLabelEnabled.push(false);
        }
        currentLabelEnabled[index] = !currentLabelEnabled[index];

        updatedDailyContent[existingContentIndex] = {
            ...updatedDailyContent[existingContentIndex],
            taskPollLabelEnabled: currentLabelEnabled
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleTaskPollLabelOptionChange = (promptIndex: number, labelIndex: number, value: string) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;

        const updatedDailyContent = [...prev.dailyContent];
        const existingArr = Array.isArray(updatedDailyContent[existingContentIndex].taskPollLabelOptions)
            ? [...(updatedDailyContent[existingContentIndex].taskPollLabelOptions || [])]
            : [];
        while (existingArr.length <= promptIndex) {
            existingArr.push(JSON.stringify(['', '', '', '']));
        }
        const currentLabels = getStepPollLabelOptions(updatedDailyContent[existingContentIndex], promptIndex, false);
        currentLabels[labelIndex] = value;
        existingArr[promptIndex] = JSON.stringify(currentLabels);

        updatedDailyContent[existingContentIndex] = {
            ...updatedDailyContent[existingContentIndex],
            taskPollLabelOptions: existingArr
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleAddPollLabelOption = (promptIndex: number) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;

        const updatedDailyContent = [...prev.dailyContent];
        const existingArr = Array.isArray(updatedDailyContent[existingContentIndex].taskPollLabelOptions)
            ? [...(updatedDailyContent[existingContentIndex].taskPollLabelOptions || [])]
            : [];
        while (existingArr.length <= promptIndex) {
            existingArr.push(JSON.stringify(['', '', '', '']));
        }
        const currentLabels = getStepPollLabelOptions(updatedDailyContent[existingContentIndex], promptIndex, false);
        currentLabels.push('');
        existingArr[promptIndex] = JSON.stringify(currentLabels);

        updatedDailyContent[existingContentIndex] = {
            ...updatedDailyContent[existingContentIndex],
            taskPollLabelOptions: existingArr
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleRemovePollLabelOption = (promptIndex: number, labelIndex: number) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;

        const updatedDailyContent = [...prev.dailyContent];
        const existingArr = Array.isArray(updatedDailyContent[existingContentIndex].taskPollLabelOptions)
            ? [...(updatedDailyContent[existingContentIndex].taskPollLabelOptions || [])]
            : [];
        const currentLabels = getStepPollLabelOptions(updatedDailyContent[existingContentIndex], promptIndex, false);
        if (currentLabels.length <= 4) return prev;
        currentLabels.splice(labelIndex, 1);
        while (existingArr.length <= promptIndex) {
            existingArr.push(JSON.stringify(['', '', '', '']));
        }
        existingArr[promptIndex] = JSON.stringify(currentLabels);

        updatedDailyContent[existingContentIndex] = {
            ...updatedDailyContent[existingContentIndex],
            taskPollLabelOptions: existingArr
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleToggleSpread = (index: number) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        if (existingContentIndex < 0) return prev;
        
        let updatedDailyContent = [...prev.dailyContent];
        const dc = updatedDailyContent[existingContentIndex];
        let currentSpread: any[] = Array.isArray(dc.taskSpread)
            ? [...dc.taskSpread]
            : [];
        
        while (currentSpread.length <= index) {
            const padIdx = currentSpread.length;
            const padType = getStepVersionValue(dc.taskInputTypes?.[padIdx] || 'text', activeStepVersionMap[padIdx] || 0, 'text').trim().toLowerCase();
            const padHasIncoming =
                (padIdx > 0 && Boolean(dc.taskLinkedToNext?.[padIdx - 1])) ||
                (Array.isArray(dc.taskLinkedSources?.[padIdx]) && dc.taskLinkedSources[padIdx].length > 0);
            currentSpread.push(padType === 'tags' && padHasIncoming ? true : false);
        }
        const targetType = getStepVersionValue(dc.taskInputTypes?.[index] || 'text', activeStepVersionMap[index] || 0, 'text').trim().toLowerCase();
        const currentIsOn = targetType === 'tags'
            ? currentSpread[index] !== false
            : currentSpread[index] === true;
        currentSpread[index] = !currentIsOn;
        
        updatedDailyContent[existingContentIndex] = {
            ...dc,
            taskSpread: currentSpread
        };
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const addTaskPrompt = () => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        
        const currentPrompts = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskPrompts || [updatedDailyContent[existingContentIndex].taskPrompt || '', '', ''])]
            : ['', '', ''];
            
        const currentTypes = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskInputTypes || Array(currentPrompts.length).fill('text'))]
            : ['text', 'text', 'text'];

        let currentOptions = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskPollOptions || [])]
            : [];

        let currentNotes = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskNotes || [])]
            : [];

        let currentTagNotes = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskTagNotes || [])]
            : [];

        let currentFootnotes = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskFootnotes || [])]
            : [];

        let currentFills = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskFills || [])]
            : [];

        let currentResearchPrompts = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskResearchPrompts || [])]
            : [];

        let currentVideos = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskVideos || [])]
            : [];

        let currentMultiTextLabels = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskMultiTextLabels || [])]
            : [];

        let currentMultiTextSignals = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskMultiTextSignals || [])]
            : [];

        let currentMultiTextTags = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskMultiTextTags || [])]
            : [];

        let currentMultiTextLinks = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskMultiTextLinks || [])]
            : [];
            
        let currentSpread = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskSpread || [])]
            : [];

        let currentPollLinks = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskPollOptionLinks || [])]
            : [];
            
        currentPrompts.push('');
        currentTypes.push('text');
        currentOptions.push('[]');
        currentNotes.push(null as any);
        currentTagNotes.push('{}');
        currentFootnotes.push(null as any);
        currentFills.push(null as any);
        currentResearchPrompts.push(null as any);
        currentVideos.push(null as any);
        currentMultiTextLabels.push(null as any);
        currentMultiTextSignals.push([]);
        currentMultiTextTags.push([]);
        currentMultiTextLinks.push([]);
        currentSpread.push(false);
        currentPollLinks.push(null as any);
        
        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = { 
              ...updatedDailyContent[existingContentIndex], 
              taskPrompts: currentPrompts,
              taskInputTypes: currentTypes,
              taskPollOptions: currentOptions,
              taskNotes: currentNotes,
              taskTagNotes: currentTagNotes,
              taskFootnotes: currentFootnotes,
              taskFills: currentFills,
              taskResearchPrompts: currentResearchPrompts,
              taskVideos: currentVideos,
              taskMultiTextLabels: currentMultiTextLabels,
              taskMultiTextSignals: currentMultiTextSignals,
              taskMultiTextTags: currentMultiTextTags,
              taskMultiTextLinks: currentMultiTextLinks,
              taskSpread: currentSpread,
              taskPollOptionLinks: currentPollLinks
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: '',
            taskPrompts: currentPrompts,
            taskInputTypes: currentTypes,
            taskPollOptions: currentOptions,
            taskNotes: currentNotes,
            taskTagNotes: currentTagNotes,
            taskFootnotes: currentFootnotes,
            taskFills: currentFills,
            taskResearchPrompts: currentResearchPrompts,
            taskVideos: currentVideos,
            taskMultiTextLabels: currentMultiTextLabels,
            taskMultiTextSignals: currentMultiTextSignals,
            taskMultiTextTags: currentMultiTextTags,
            taskMultiTextLinks: currentMultiTextLinks,
            taskSpread: currentSpread,
            taskPollOptionLinks: currentPollLinks
          });
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const removeTaskPrompt = (index: number) => {
    setSprint(prev => {
        if (!prev) return null;
        const existingContentIndex = Array.isArray(prev.dailyContent) ? prev.dailyContent.findIndex(c => c.day === selectedDay) : -1;
        let updatedDailyContent = Array.isArray(prev.dailyContent) ? [...prev.dailyContent] : [];
        
        const currentPrompts = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskPrompts || [updatedDailyContent[existingContentIndex].taskPrompt || '', '', ''])]
            : ['', '', ''];
            
        if (currentPrompts.length <= 1) return prev;
            
        const currentTypes = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskInputTypes || Array(currentPrompts.length).fill('text'))]
            : ['text', 'text', 'text'];

        let currentOptions = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskPollOptions || [])]
            : [];
            
        let currentLinked = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskLinkedToNext || [])]
            : [];

        let currentHints = existingContentIndex >= 0 
            ? [...(updatedDailyContent[existingContentIndex].taskHints || [])]
            : [];

        let currentNotes = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskNotes || [])]
            : [];

        let currentTagNotes = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskTagNotes || [])]
            : [];

        let currentFootnotes = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskFootnotes || [])]
            : [];

        let currentFills = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskFills || [])]
            : [];

        let currentResearchPrompts = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskResearchPrompts || [])]
            : [];

        let currentVideos = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskVideos || [])]
            : [];

        let currentMultiTextLabels = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskMultiTextLabels || [])]
            : [];

        let currentMultiTextSignals = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskMultiTextSignals || [])]
            : [];

        let currentMultiTextTags = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskMultiTextTags || [])]
            : [];

        let currentMultiTextLinks = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskMultiTextLinks || [])]
            : [];

        let currentSpread = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskSpread || [])]
            : [];

        let currentPollLinks = existingContentIndex >= 0
            ? [...(updatedDailyContent[existingContentIndex].taskPollOptionLinks || [])]
            : [];
            
        let deleteCount = 1;
        if (currentLinked[index]) {
            deleteCount = 2; // Also delete the branch poll to complement for default 3
        }
            
        const maxNeeded = Math.max(currentPrompts.length, index + deleteCount);
        while (currentTypes.length < maxNeeded) currentTypes.push('text');
        while (currentOptions.length < maxNeeded) currentOptions.push('[]');
        while (currentLinked.length < maxNeeded) currentLinked.push(false);
        while (currentHints.length < maxNeeded) currentHints.push(undefined as any);
        while (currentNotes.length < maxNeeded) currentNotes.push(null as any);
        while (currentTagNotes.length < maxNeeded) currentTagNotes.push('{}');
        while (currentFootnotes.length < maxNeeded) currentFootnotes.push(null as any);
        while (currentFills.length < maxNeeded) currentFills.push(null as any);
        while (currentResearchPrompts.length < maxNeeded) currentResearchPrompts.push(null as any);
        while (currentVideos.length < maxNeeded) currentVideos.push(null as any);
        while (currentMultiTextLabels.length < maxNeeded) currentMultiTextLabels.push(null as any);
        while (currentMultiTextSignals.length < maxNeeded) currentMultiTextSignals.push([]);
        while (currentMultiTextTags.length < maxNeeded) currentMultiTextTags.push([]);
        while (currentMultiTextLinks.length < maxNeeded) currentMultiTextLinks.push([]);
        while (currentSpread.length < maxNeeded) currentSpread.push(false);
        while (currentPollLinks.length < maxNeeded) currentPollLinks.push(null as any);

        let currentLinkedSources = existingContentIndex >= 0 && Array.isArray(updatedDailyContent[existingContentIndex].taskLinkedSources)
            ? updatedDailyContent[existingContentIndex].taskLinkedSources.map(sources => Array.isArray(sources) ? [...sources] : [])
            : [];
        while (currentLinkedSources.length < maxNeeded) currentLinkedSources.push([]);

        // Adjust source index links (filter out deleted indices, shift down higher ones)
        currentLinkedSources = currentLinkedSources.map(sources => {
            if (!Array.isArray(sources)) return [];
            return sources
                .filter(srcIdx => srcIdx < index || srcIdx >= index + deleteCount)
                .map(srcIdx => srcIdx >= index + deleteCount ? srcIdx - deleteCount : srcIdx);
        });

        currentPrompts.splice(index, deleteCount);
        currentTypes.splice(index, deleteCount);
        currentOptions.splice(index, deleteCount);
        currentHints.splice(index, deleteCount);
        currentNotes.splice(index, deleteCount);
        currentTagNotes.splice(index, deleteCount);
        currentFootnotes.splice(index, deleteCount);
        currentFills.splice(index, deleteCount);
        currentResearchPrompts.splice(index, deleteCount);
        currentVideos.splice(index, deleteCount);
        currentMultiTextLabels.splice(index, deleteCount);
        currentMultiTextSignals.splice(index, deleteCount);
        currentMultiTextTags.splice(index, deleteCount);
        currentMultiTextLinks.splice(index, deleteCount);
        currentSpread.splice(index, deleteCount);
        currentPollLinks.splice(index, deleteCount);

        const spliceOptArr = <T,>(arr: T[] | undefined): T[] | undefined => {
            if (!Array.isArray(arr)) return arr;
            const copy = [...arr];
            if (copy.length > index) copy.splice(index, deleteCount);
            return copy;
        };
        const currentPollMulti = spliceOptArr(updatedDailyContent[existingContentIndex].taskPollMultiSelect);
        const currentPollArrange = spliceOptArr(updatedDailyContent[existingContentIndex].taskPollArrange);
        const currentPollAdd = spliceOptArr(updatedDailyContent[existingContentIndex].taskPollAdd);
        const currentPollEditable = spliceOptArr(updatedDailyContent[existingContentIndex].taskPollEditable);
        const currentPollAddTag = spliceOptArr(updatedDailyContent[existingContentIndex].taskPollAddTag);
        const currentPollLabelEnabled = spliceOptArr(updatedDailyContent[existingContentIndex].taskPollLabelEnabled);
        const currentPollLabelOptions = spliceOptArr(updatedDailyContent[existingContentIndex].taskPollLabelOptions);
        
        if (index > 0 && currentLinked.length >= index && currentLinked[index - 1]) {
            currentLinked[index - 1] = false;
        }
        currentLinked.splice(index, deleteCount);
        currentLinkedSources.splice(index, deleteCount);
        
        while (currentPrompts.length < 3) {
            currentPrompts.push('');
            currentTypes.push('text');
            currentOptions.push('[]');
            currentLinked.push(false);
            currentHints.push(undefined as any);
            currentNotes.push(null as any);
            currentTagNotes.push('{}');
            currentFootnotes.push(null as any);
            currentFills.push(null as any);
            currentResearchPrompts.push(null as any);
            currentVideos.push(null as any);
            currentMultiTextLabels.push(null as any);
            currentMultiTextSignals.push([]);
            currentMultiTextTags.push([]);
            currentMultiTextLinks.push([]);
            currentSpread.push(false);
            currentLinkedSources.push([]);
            currentPollLinks.push(null as any);
        }
        
        const filtered = currentPrompts.filter(p => p.trim());
        const legacyValue = filtered.join('\n\n');
        
        if (existingContentIndex >= 0) {
          updatedDailyContent[existingContentIndex] = { 
              ...updatedDailyContent[existingContentIndex], 
              taskPrompts: currentPrompts,
              taskPrompt: legacyValue,
              taskInputTypes: currentTypes,
              taskPollOptions: currentOptions,
              taskLinkedToNext: currentLinked,
              taskHints: currentHints,
              taskNotes: currentNotes,
              taskTagNotes: currentTagNotes,
              taskFootnotes: currentFootnotes,
              taskFills: currentFills,
              taskResearchPrompts: currentResearchPrompts,
              taskVideos: currentVideos,
              taskMultiTextLabels: currentMultiTextLabels,
              taskMultiTextSignals: currentMultiTextSignals,
              taskMultiTextTags: currentMultiTextTags,
              taskMultiTextLinks: currentMultiTextLinks,
              taskSpread: currentSpread,
              taskLinkedSources: currentLinkedSources,
              taskPollOptionLinks: currentPollLinks,
              taskPollMultiSelect: currentPollMulti,
              taskPollArrange: currentPollArrange,
              taskPollAdd: currentPollAdd,
              taskPollEditable: currentPollEditable,
              taskPollAddTag: currentPollAddTag,
              taskPollLabelEnabled: currentPollLabelEnabled,
              taskPollLabelOptions: currentPollLabelOptions
          };
        } else {
          updatedDailyContent.push({
            day: selectedDay,
            lessonText: '',
            taskPrompt: legacyValue,
            taskPrompts: currentPrompts,
            taskInputTypes: currentTypes,
            taskPollOptions: currentOptions,
            taskLinkedToNext: currentLinked,
            taskHints: currentHints,
            taskNotes: currentNotes,
            taskTagNotes: currentTagNotes,
            taskFootnotes: currentFootnotes,
            taskFills: currentFills,
            taskResearchPrompts: currentResearchPrompts,
            taskVideos: currentVideos,
            taskMultiTextLabels: currentMultiTextLabels,
            taskMultiTextSignals: currentMultiTextSignals,
            taskMultiTextTags: currentMultiTextTags,
            taskMultiTextLinks: currentMultiTextLinks,
            taskSpread: currentSpread,
            taskLinkedSources: currentLinkedSources,
            taskPollOptionLinks: currentPollLinks
          });
        }
        return { ...prev, dailyContent: updatedDailyContent };
    });
    setSaveStatus('idle');
  };

  const handleSaveDraft = async () => {
    const currentSprint = sprintRef.current;
    if (!currentSprint || isSavingRef.current) return;
    if (viewingArchivedVersionRef.current !== null || currentSprint.isArchivedVersionView) {
      toast.info('Viewing an archived version. Switch back to the active version to save changes.');
      return;
    }

    isSavingRef.current = true;
    setSaveStatus('saving');
    try {
      const newStatus = (isAdmin && isFoundational) 
        ? 'approved' 
        : (isAdmin ? currentSprint.approvalStatus : (currentSprint.approvalStatus === 'approved' ? 'approved' : 'draft'));
      const isPublished = (isAdmin && isFoundational) 
        ? true 
        : (isAdmin ? currentSprint.published : (currentSprint.approvalStatus === 'approved' ? currentSprint.published : false));

      const updatedSprintData: Sprint = {
        ...currentSprint,
        approvalStatus: newStatus,
        published: isPublished,
        updatedAt: new Date().toISOString()
      };
      
      delete (updatedSprintData as any).pendingChanges;

      const prevVersionNum = Math.max(1, Number(currentSprint.versionNumber || 1));
      const savedSprint = await sprintService.updateSprint(currentSprint.id, updatedSprintData, isAdmin);
      const mergedAfterSave: Sprint = { ...updatedSprintData, ...(savedSprint || {}) };
      const newVersionNum = Math.max(1, Number(mergedAfterSave.versionNumber || prevVersionNum));
      
      setSprint(mergedAfterSave);
      setOriginalSprint(safeClone(mergedAfterSave));
      setEditSettings(prev => ({
        ...prev,
        versionNumber: newVersionNum,
        archivedVersionsCount: mergedAfterSave.archivedVersionsCount,
        versionTimeline: mergedAfterSave.versionTimeline,
      }));

      if (newVersionNum > prevVersionNum) {
        const refreshedVersions = await sprintService.getSprintVersions(currentSprint.id, true).catch(() => []);
        setArchivedVersions(refreshedVersions);
        toast.success(`Version v${prevVersionNum} archived & v${newVersionNum} recorded automatically for new participants.`);
      } else if (Array.isArray(mergedAfterSave.versionTimeline) && mergedAfterSave.versionTimeline.length > 0) {
        sprintService.getSprintVersions(currentSprint.id, true).then(setArchivedVersions).catch(() => {});
      }

      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 2500);
    } catch (err: any) { 
        console.error("Save failed:", err);
        setSaveStatus('idle'); 
        alert(`Save failed: ${err.message || String(err)}`); 
    } finally {
      isSavingRef.current = false;
    }
  };

  const handleSelectDay = (day: number) => {
    setSelectedDay(day);
  };

  // Warn before unload if there are unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasChanges]);

  const handleSubmitForReview = async () => {
      if (!sprint || isSubmittingReview) return;
      if (viewingArchivedVersionRef.current !== null || sprint.isArchivedVersionView) {
          toast.info('Viewing an archived version. Switch back to the active version to submit changes.');
          return;
      }

      if (sprint.approvalStatus === 'approved') {
          const confirmAgain = window.confirm("Are you sure you want to submit a new draft for approval?");
          if (!confirmAgain) return;
      }

      setIsSubmittingReview(true);
      try {
          const prevVersionNum = Math.max(1, Number(sprint.versionNumber || 1));
          const updatedSprintData: Sprint = {
              ...sprint,
              approvalStatus: 'pending_approval',
              published: false,
              updatedAt: new Date().toISOString()
          };
          delete (updatedSprintData as any).pendingChanges;

          const savedSprint = await sprintService.updateSprint(sprint.id, updatedSprintData, isAdmin);
          const mergedAfterSave: Sprint = { ...updatedSprintData, ...(savedSprint || {}) };
          const newVersionNum = Math.max(1, Number(mergedAfterSave.versionNumber || prevVersionNum));
          setSprint(mergedAfterSave);
          setOriginalSprint(safeClone(mergedAfterSave));
          if (newVersionNum > prevVersionNum) {
              const refreshedVersions = await sprintService.getSprintVersions(sprint.id, true).catch(() => []);
              setArchivedVersions(refreshedVersions);
              toast.success(`Version v${prevVersionNum} archived & v${newVersionNum} recorded automatically.`);
          }
          alert("Sprint submitted for admin approval.");
      } catch (err) {
          alert("Submission failed. Please check your connection.");
      } finally {
          setIsSubmittingReview(false);
      }
  };

  const handleAdminApprove = async () => {
      if (!sprintId || !sprint || approvalStatus === 'processing') return;
      if (viewingArchivedVersionRef.current !== null || sprint.isArchivedVersionView) {
          toast.info('Viewing an archived version. Switch back to the active version to approve changes.');
          return;
      }
      setApprovalStatus('processing');
      try {
          const prevVersionNum = Math.max(1, Number(sprint.versionNumber || 1));
          const approvedSprint: Sprint = {
              ...sprint,
              approvalStatus: 'approved',
              published: true,
              updatedAt: new Date().toISOString()
          };
          delete (approvedSprint as any).pendingChanges;

          const savedSprint = await sprintService.approveSprint(sprintId, approvedSprint);
          const mergedAfterSave: Sprint = { ...approvedSprint, ...(savedSprint || {}) };
          const newVersionNum = Math.max(1, Number(mergedAfterSave.versionNumber || prevVersionNum));
          setSprint(mergedAfterSave);
          setOriginalSprint(safeClone(mergedAfterSave));
          if (newVersionNum > prevVersionNum) {
              toast.success(`Version v${prevVersionNum} archived & v${newVersionNum} is now live.`);
          }
          alert("Sprint approved and live!");
          navigate('/dashboard');
      } catch (err: any) {
          alert(err.message || "Approval failed.");
          setApprovalStatus('idle');
      }
  };

  const handleAdminAmend = async () => {
      if (!sprintId || !sprint || approvalStatus === 'processing') return;
      setApprovalStatus('processing');
      try {
          const updated: Sprint = {
              ...sprint, 
              approvalStatus: 'rejected',
              published: false,
              reviewFeedback,
              updatedAt: new Date().toISOString()
          };
          delete (updated as any).pendingChanges;

          await sprintService.updateSprint(sprintId, updated);
          setSprint(updated);
          setOriginalSprint(safeClone(updated));
          alert("Amendments sent to coach.");
          navigate('/dashboard');
      } catch (err) { setApprovalStatus('idle'); }
  };

  const handleApplySettings = async () => {
    if (!sprint || !originalSprint) return;

    const launchValidationErr = validateLaunchConfig({
      isComingSoon: Boolean(editSettings.isComingSoon),
      launchDate: editSettings.launchDate || defaultLaunchIsoDate(),
      preRegistrationEnabled: Boolean(editSettings.preRegistrationEnabled),
      hasLimitedSlots: Boolean(editSettings.hasLimitedSlots),
      slotLimit: editSettings.slotLimit ?? null,
    });
    if (launchValidationErr) {
      toast.error(launchValidationErr);
      return;
    }

    const parsedDuration = Math.floor(Number(editSettings.duration));
    if (!Number.isFinite(parsedDuration) || parsedDuration < 1) {
      toast.error('Please enter a valid number of Moves (at least 1).');
      return;
    }

    setSettingsSaveStatus('saving');

    const normalizedComingSoon = Boolean(editSettings.isComingSoon);
    const normalizedPreReg = normalizedComingSoon ? Boolean(editSettings.preRegistrationEnabled) : false;
    const normalizedLimitedSlots = normalizedComingSoon && normalizedPreReg ? Boolean(editSettings.hasLimitedSlots) : false;

    const isFreePricing = editSettings.pricingType === 'free';
    const newDuration = parsedDuration;

    // 2. Prepare updated data
    let updatedSprintData: Partial<Sprint> = {
      title: editSettings.title,
      subtitle: editSettings.subtitle,
      actionTrigger: editSettings.actionTrigger,
      coverImageUrl: editSettings.coverImageUrl,
      dynamicSections: editSettings.dynamicSections,
      category: editSettings.category,
      difficulty: editSettings.difficulty,
      audience: editSettings.audience || [],
      overrideOrchestrator: editSettings.overrideOrchestrator || false,
      price: isFreePricing ? 0 : (editSettings.standardPrice ?? editSettings.price ?? 500),
      standardPrice: isFreePricing ? 0 : (editSettings.standardPrice ?? editSettings.price ?? 500),
      completePrice: isFreePricing ? 0 : (editSettings.completePrice ?? 1000),
      currency: editSettings.currency,
      pointCost: isFreePricing ? 0 : (editSettings.pointCost ?? 0),
      pricingType: editSettings.pricingType || 'cash',
      previewMode: editSettings.previewMode || 'vectorise',
      duration: newDuration,
      outcomeTag: editSettings.outcomeTag,
      checkInReminder: editSettings.checkInReminder || false,
      checkInReminderDays: editSettings.checkInReminderDays || 7,
      referralText: editSettings.referralText || '',
      isComingSoon: normalizedComingSoon,
      launchDate: normalizedComingSoon ? (editSettings.launchDate || defaultLaunchIsoDate()) : (editSettings.launchDate || ''),
      preRegistrationEnabled: normalizedPreReg,
      hasLimitedSlots: normalizedLimitedSlots,
      slotLimit: normalizedLimitedSlots ? (editSettings.slotLimit ?? 50) : null,
      versionNumber: editSettings.versionNumber ?? 1,
      versionTag: editSettings.versionTag || '',
      actionPreviewCards: resolveValidPreviewCards(sprint, editSettings.actionPreviewCards),
    };

    // Handle duration change by adjusting dailyContent array
    if (newDuration !== sprint.duration) {
      const currentDailyContent = Array.isArray(sprint.dailyContent) ? [...sprint.dailyContent] : [];
      if (newDuration > currentDailyContent.length) {
        // Pad with empty days
        const padding = Array.from({ length: newDuration - currentDailyContent.length }, (_, i) => ({
          day: currentDailyContent.length + i + 1,
          lessonText: '',
          taskPrompt: '',
          taskPrompts: ['', '', '']
        }));
        updatedSprintData.dailyContent = [...currentDailyContent, ...padding];
      } else if (newDuration < currentDailyContent.length) {
        // Truncate
        updatedSprintData.dailyContent = currentDailyContent.slice(0, newDuration);
      }
    }

    // Parse dynamic sections back into sprint properties
    editSettings.dynamicSections?.forEach(section => {
      switch (section.id) {
        case 'overview':
          updatedSprintData.transformation = section.body;
          updatedSprintData.description = section.body;
          break;
        case 'forWho':
          updatedSprintData.forWho = section.body.split('\n').map(s => s.trim()).filter(s => s);
          break;
        case 'notForWho':
          updatedSprintData.notForWho = section.body.split('\n').map(s => s.trim()).filter(s => s);
          break;
        case 'methodSnapshot':
          updatedSprintData.methodSnapshot = section.body.split('\n').map(line => {
            const [verb, description] = line.split(':').map(s => s.trim());
            return { verb: verb || '', description: description || '' };
          }).filter(m => m.verb || m.description);
          break;
        case 'outcomes':
          updatedSprintData.outcomes = section.body.split('\n').map(s => s.trim()).filter(s => s);
          break;
      }
    });

    try {
        const newStatus = (isAdmin && isFoundational) ? 'approved' : (isAdmin ? sprint.approvalStatus : 'draft');
        const isPublished = (isAdmin && isFoundational) ? true : (isAdmin ? sprint.published : false);

        const updatedLocalSprint: Sprint = { 
            ...sprint, 
            ...updatedSprintData as any,
            approvalStatus: newStatus,
            published: isPublished,
            updatedAt: new Date().toISOString()
        };
        delete (updatedLocalSprint as any).pendingChanges;
        
        const prevVersionNum = Math.max(1, Number(sprint.versionNumber || 1));
        const savedSprint = await sprintService.updateSprint(sprint.id, updatedLocalSprint, isAdmin);
        const mergedAfterSave: Sprint = { ...updatedLocalSprint, ...(savedSprint || {}) };
        const newVersionNum = Math.max(1, Number(mergedAfterSave.versionNumber || prevVersionNum));

        setSprint(mergedAfterSave);
        setOriginalSprint(safeClone(mergedAfterSave));
        setEditSettings({
            ...mergedAfterSave,
            audience: mergedAfterSave.audience || [],
            overrideOrchestrator: mergedAfterSave.overrideOrchestrator || false,
            dynamicSections: editSettings.dynamicSections
        });

        if (newVersionNum > prevVersionNum) {
            const refreshedVersions = await sprintService.getSprintVersions(sprint.id, true).catch(() => []);
            setArchivedVersions(refreshedVersions);
            toast.success(`Version v${prevVersionNum} archived & v${newVersionNum} recorded automatically.`);
        }

        setSettingsSaveStatus('saved');
        setTimeout(() => {
            setSettingsSaveStatus('idle');
            setShowSettings(false);
        }, 800);
    } catch (err: any) {
        console.error("Settings update failed:", err);
        setSettingsSaveStatus('idle');
        alert(`Failed to save settings: ${err.message || String(err)}`);
    }
  };

  const handleDynamicSectionChange = (index: number, field: 'title' | 'body', value: any) => {
    const newSections = [...(editSettings.dynamicSections || [])];
    newSections[index] = { ...newSections[index], [field]: value };
    setEditSettings({ ...editSettings, dynamicSections: newSections });
  };

  const handleInitiateAddVersion = async () => {
    if (!user || !sprint) return;
    if (sprint.parentSprintId) {
      alert("You can only create a version of a sprint from its true source.");
      return;
    }

    // Determine next version number based on sibling versions
    let nextVersion = 2;
    try {
      const allCoachSprints = await sprintService.getCoachSprints(user.id);
      const parentId = sprint.id; // Since we can only create a version from the true source
      const siblingVersions = allCoachSprints.filter(s => s.parentSprintId === parentId || s.id === parentId);
      const maxVersion = siblingVersions.reduce((max, s) => Math.max(max, s.versionNumber || 1), 1);
      nextVersion = maxVersion + 1;
    } catch (e) {
      console.error("Error calculating next version:", e);
    }
    
    const isFreeParent = sprint.pricingType === 'free';
    setVersionSettings({
      duration: sprint.duration || 7,
      category: sprint.category || '',
      audience: sprint.audience || [],
      difficulty: sprint.difficulty || 'Beginner',
      pricingType: (sprint.pricingType || 'cash') as 'cash' | 'credits' | 'free',
      previewMode: sprint.previewMode || 'vectorise',
      price: isFreeParent ? 0 : (sprint.standardPrice ?? (sprint.price && sprint.price > 0 ? sprint.price : 500)),
      standardPrice: isFreeParent ? 0 : (sprint.standardPrice ?? (sprint.price && sprint.price > 0 ? sprint.price : 500)),
      completePrice: isFreeParent ? 0 : (sprint.completePrice ?? 1000),
      pointCost: isFreeParent ? 0 : (sprint.pointCost || 0),
      outcomeTag: sprint.outcomeTag || '',
      checkInReminder: sprint.checkInReminder || false,
      checkInReminderDays: sprint.checkInReminderDays || 7,
      sprintType: sprint.sprintType || 'Core',
      description: sprint.description || sprint.transformation || '',
      overrideOrchestrator: sprint.overrideOrchestrator || false,
      versionNumber: nextVersion,
      versionTag: ''
    });
    setShowAddVersionFullBleed(true);
  };

  const handleSaveOffer = async () => {
    if (!sprint || !user) return;
    setIsSavingOffer(true);
    try {
      const updatedData = {
        offerTitle: offerTitleDraft,
        offerDescription: offerDescriptionDraft,
        offerPrice: offerPriceDraft === '' ? 0 : Number(offerPriceDraft),
        offerCtaText: offerCtaTextDraft,
        offerCtaUrl: offerCtaUrlDraft
      };
      
      const isAdmin = activeRole === UserRole.ADMIN;
      
      const updatedLocalSprint = {
        ...sprint,
        ...updatedData
      };
      
      await sprintService.updateSprint(sprint.id, updatedData, isAdmin);
      setSprint(updatedLocalSprint);
      
      if (originalSprint) {
        setOriginalSprint({
          ...originalSprint,
          ...updatedData
        });
      }

      alert("Offer and Landing Page setup saved successfully!");
      setShowOfferFullBleed(false);
    } catch (err: any) {
      console.error("Failed to save offer settings:", err);
      alert(`Failed to save offer settings: ${err.message || String(err)}`);
    } finally {
      setIsSavingOffer(false);
    }
  };

  const handleCreateNewVersion = async () => {
    if (!user || !sprint) return;
    setIsCreatingVersion(true);
    try {
      const newId = `sprint_${Date.now()}`;
      
      const newSprintObj: Sprint = {
        ...sprint,
        id: newId,
        parentSprintId: sprint.id,
        isVersion: true,
        versionNumber: versionSettings.versionNumber,
        versionTag: versionSettings.versionTag || '',
        title: sprint.title,
        subtitle: sprint.subtitle,
        coverImageUrl: sprint.coverImageUrl,
        
        duration: versionSettings.duration,
        category: versionSettings.category,
        difficulty: versionSettings.difficulty,
        audience: versionSettings.audience,
        pricingType: versionSettings.pricingType,
        previewMode: versionSettings.previewMode || 'vectorise',
        price: versionSettings.pricingType === 'free' ? 0 : (versionSettings.standardPrice ?? versionSettings.price),
        standardPrice: versionSettings.pricingType === 'free' ? 0 : (versionSettings.standardPrice ?? versionSettings.price),
        completePrice: versionSettings.pricingType === 'free' ? 0 : (versionSettings.completePrice ?? 1000),
        pointCost: versionSettings.pricingType === 'free' ? 0 : versionSettings.pointCost,
        outcomeTag: versionSettings.outcomeTag,
        checkInReminder: versionSettings.checkInReminder,
        checkInReminderDays: versionSettings.checkInReminderDays,
        sprintType: versionSettings.sprintType as any,
        transformation: versionSettings.description, // also keep transformation in sync if needed
        description: versionSettings.description,
        forWho: [],
        notForWho: [],
        methodSnapshot: [],
        outcomes: [],
        overrideOrchestrator: versionSettings.overrideOrchestrator,
        
        published: false,
        approvalStatus: 'draft',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      let newDailyContent = [...(sprint.dailyContent || [])];
      if (newDailyContent.length > versionSettings.duration) {
         newDailyContent = newDailyContent.slice(0, versionSettings.duration);
      } else {
         while (newDailyContent.length < versionSettings.duration) {
           newDailyContent.push({
             day: newDailyContent.length + 1,
             lessonText: '',
             taskPrompt: '',
             taskPrompts: ['', '', ''],
           });
         }
      }
      
      newDailyContent = newDailyContent.map((item, idx) => ({
         ...item,
         day: idx + 1
      }));
      
      newSprintObj.dailyContent = newDailyContent;

      await sprintService.createSprint(newSprintObj);
      
      setNewlyCreatedSprintId(newId);
      setShowAddVersionFullBleed(false);
      setShowCreatedPopup(true);
    } catch (err) {
      console.error(err);
      alert("Failed to create new version of the sprint.");
    } finally {
      setIsCreatingVersion(false);
    }
  };

  if (isLoading || !sprint) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
          <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Loading Sprint Editor...</p>
        </div>
      </div>
    );
  }

  const baseInputClasses = "w-full rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-sm font-medium transition-all placeholder-gray-400 resize-none disabled:bg-gray-50 disabled:text-gray-500 disabled:italic";
  const editorInputClasses = `${baseInputClasses} p-6 bg-white border border-gray-100 text-black`;
  const promptInputClasses = `${baseInputClasses} p-4 bg-white border border-gray-100 text-black`;
  const coachNoteInputClasses = `${baseInputClasses} p-4 py-3 border border-gray-200 bg-white text-black`;
  const footnoteInputClasses = `${baseInputClasses} p-4 py-3 border border-gray-200 bg-white text-black`;
  const hintInputClasses = `${baseInputClasses} p-4 py-3 border border-gray-200 bg-white text-black`;
  const smallEditorInputClasses = "w-full p-3 bg-white border border-gray-100 rounded-xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-xs font-semibold text-black transition-all placeholder-gray-400 resize-none disabled:bg-gray-50 disabled:text-gray-500 disabled:italic";
  const registryInputClasses = "w-full px-5 py-3 bg-white border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-sm font-bold text-black transition-all disabled:bg-gray-50 disabled:text-gray-500 disabled:italic";
  const labelClasses = "text-[11px] font-black text-gray-400 uppercase tracking-widest";

  if (sprint.contentType === 'blog') {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-gray-50 px-4 py-8 pb-32">
          <div className="w-full">
            <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
              <div className="w-full">
                <div className="flex justify-between items-center mb-4">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(-1)}
                      className="p-2.5 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer"
                      title="Go Back"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <span className="px-3 py-2.5 bg-gray-100 text-gray-700 border border-gray-200 rounded-xl text-[9px] font-black uppercase tracking-widest">
                      RiseBlog
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {user && hasMultipleModes(user) && (
                      <button
                        type="button"
                        onClick={() => setIsSwitchModeModalOpen(true)}
                        className="group flex items-center gap-1.5 px-3 py-2.5 bg-primary/10 text-primary hover:bg-primary hover:text-white rounded-xl text-[9px] font-black uppercase tracking-widest cursor-pointer transition-all"
                        title={`Switch Mode (${isAdmin ? 'Admin Mode' : 'Coach Mode'})`}
                        aria-label="Switch Mode"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{isAdmin ? 'Admin Mode' : 'Switch Mode'}</span>
                      </button>
                    )}
                    <div className="relative" ref={kebabMenuRef}>
                      <button
                          type="button"
                          onClick={() => setIsKebabMenuOpen((prev) => !prev)}
                          className={`p-2.5 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer flex items-center justify-center ${isKebabMenuOpen ? 'ring-2 ring-[#0E7850]/20' : ''}`}
                          title="Sprint options"
                      >
                          <MoreVertical className="w-5 h-5" />
                      </button>
                    <AnimatePresence>
                        {isKebabMenuOpen && (
                        <motion.div
                            initial={{ opacity: 0, scale: 0.92, y: -4 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.92, y: -4 }}
                            transition={{ duration: 0.16, ease: "easeOut" }}
                            className="absolute right-0 mt-2 w-64 bg-white rounded-3xl shadow-2xl border border-gray-100/90 py-2 px-2 z-[100] origin-top-right overflow-hidden select-none"
                        >
                            {renderKebabMenuContent()}
                        </motion.div>
                        )}
                    </AnimatePresence>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <h1 className="text-3xl font-black text-gray-900 tracking-tight">{sprint.title || 'Untitled Blog Post'}</h1>
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                {!(isAdmin && !isFoundational) && (
                  <button 
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleSaveDraft();
                    }} 
                    disabled={saveStatus === 'saving'}
                    title={saveStatus === 'saving' ? 'Saving draft...' : saveStatus === 'saved' ? 'Draft Saved Successfully!' : hasChanges ? 'Save Draft (Unsaved changes)' : 'Save Draft'}
                    className={`h-10 px-3 sm:px-3.5 flex items-center gap-2 rounded-xl border transition-all shadow-sm cursor-pointer shrink-0 font-bold text-xs ${
                      saveStatus === 'saved'
                        ? 'bg-green-50 border-green-200 text-green-700 hover:bg-green-100'
                        : hasChanges
                          ? 'bg-primary text-white border-primary shadow-sm hover:bg-primary/95'
                          : 'bg-white text-gray-700 border-gray-150 hover:text-primary hover:border-primary/30'
                    }`}
                  >
                    {saveStatus === 'saving' ? (
                      <>
                        <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                        <span className="hidden xs:inline sm:inline">Saving...</span>
                      </>
                    ) : saveStatus === 'saved' ? (
                      <>
                        <CheckCircle2 size={16} className="text-green-600 animate-bounce" />
                        <span className="hidden xs:inline sm:inline">Saved!</span>
                      </>
                    ) : (
                      <>
                        <Save size={16} className={hasChanges ? "text-white" : "text-gray-500"} />
                        <span className="hidden xs:inline sm:inline">{hasChanges ? 'Save Draft*' : 'Save Draft'}</span>
                      </>
                    )}
                  </button>
                )}

                {isAdmin && !isFoundational ? (
                  <>
                    <button onClick={handleAdminApprove} disabled={approvalStatus === 'processing'} className="bg-green-600 text-white font-black uppercase tracking-widest text-[10px] rounded-xl px-6 py-3 shadow-lg hover:bg-green-700 transition-all active:scale-95 disabled:opacity-50 cursor-pointer">Approve & Push Updates</button>
                    <button onClick={handleAdminAmend} disabled={approvalStatus === 'processing'} className="bg-orange-50 text-white font-black uppercase tracking-widest text-[10px] rounded-xl px-6 py-3 shadow-lg hover:bg-orange-600 transition-all active:scale-95 disabled:opacity-50 cursor-pointer">Request Fixes</button>
                  </>
                ) : (
                  <>
                    {!isAdmin && (
                      <Button 
                        onClick={handleSubmitForReview} 
                        isLoading={isSubmittingReview}
                        disabled={isSubmittingReview} 
                        className="font-black uppercase tracking-widest text-[10px] rounded-xl px-6 py-3.5 animate-fade-in"
                        title="Submit the blog post to the Admin workspace for review and approval."
                      >
                        {isSubmittingReview ? 'Submitting...' : 'Submit Review'}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </header>

            {/* Main content grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 animate-fade-in">
              {/* Left Column: Blog Editor */}
              <div className="space-y-8">
                <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-sm space-y-6">
                  <h3 className="text-sm font-black text-primary uppercase tracking-[0.25em]">RiseBlog Editor</h3>
                  
                  <div>
                    <label className={labelClasses}>Blog Post Title</label>
                    <input 
                      type="text" 
                      value={sprint.title || ''} 
                      onChange={e => {
                        const updated = { ...sprint, title: e.target.value, blogTitle: e.target.value };
                        setSprint(updated);
                      }} 
                      className="w-full px-5 py-3.5 bg-white border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-sm font-bold mt-2 text-gray-950 transition-all" 
                      required 
                    />
                  </div>

                  <div>
                    <label className={labelClasses}>Cover Image URL</label>
                    <input 
                      type="url" 
                      value={sprint.coverImageUrl || sprint.blogImage || ''} 
                      onChange={e => {
                        const updated = { ...sprint, coverImageUrl: e.target.value, blogImage: e.target.value };
                        setSprint(updated);
                      }} 
                      className="w-full px-5 py-3.5 bg-white border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-sm font-bold mt-2 text-gray-950 transition-all" 
                    />
                  </div>

                  <div>
                    <div className="flex justify-between items-end">
                      <label className={labelClasses}>Blog Post Body</label>
                      <FormattingToolbar 
                        onFormat={(prefix, suffix) => {
                          const textarea = lessonTextRef.current;
                          if (!textarea) return;
                          const start = textarea.selectionStart;
                          const end = textarea.selectionEnd;
                          const text = textarea.value;
                          const before = text.substring(0, start);
                          const selection = text.substring(start, end);
                          const after = text.substring(end);
                          const newValue = before + prefix + selection + suffix + after;
                          const updated = { ...sprint, blogBody: newValue, description: newValue };
                          setSprint(updated);
                          setTimeout(() => textarea.focus(), 50);
                        }}
                      />
                    </div>
                    <textarea 
                      ref={lessonTextRef}
                      value={sprint.blogBody || sprint.description || ''} 
                      onChange={e => {
                        const updated = { ...sprint, blogBody: e.target.value, description: e.target.value };
                        setSprint(updated);
                      }} 
                      rows={16} 
                      className="w-full px-5 py-4 bg-white border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-sm font-medium font-sans text-gray-950 resize-none mt-2 leading-relaxed h-96 animate-fade-in" 
                      placeholder="Write your inspiring article post content here..."
                      required 
                    />
                  </div>
                </div>
              </div>

              {/* Right Column: Live Blog Preview */}
              <div className="space-y-6">
                <div className="bg-white rounded-3xl border border-gray-100 overflow-hidden shadow-sm h-full flex flex-col min-h-[600px]">
                  <div className="bg-gray-50 border-b border-gray-100 px-6 py-4 flex justify-between items-center">
                    <span className="text-[10px] font-black text-gray-450 uppercase tracking-widest">Live Interactive Preview</span>
                    <span className="text-[8px] font-black text-emerald-500 bg-emerald-50 px-2 py-1 rounded uppercase tracking-wider">Device Sync Active</span>
                  </div>
                  
                  <div className="flex-1 overflow-y-auto flex flex-col text-gray-900 bg-white">
                    {/* Cover Image Banner (Full Bleed) */}
                    <div className="relative w-full h-56 bg-gray-100 flex-shrink-0">
                      <img 
                        src={sprint.coverImageUrl || sprint.blogImage || 'https://images.unsplash.com/photo-1517048676732-d65bc937f952?auto=format&fit=crop&w=1350&q=80'} 
                        className="w-full h-full object-cover" 
                        alt="Cover Image" 
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-gray-900/95 via-gray-900/50 to-black/20" />
                      
                      {/* Overlaid Title and Info */}
                      <div className="absolute bottom-0 inset-x-0 p-6 text-white flex flex-col justify-end h-full w-full">
                        <span className="text-[9px] font-black text-amber-400 uppercase tracking-[0.25em] mb-1.5">RiseBlog</span>
                        <h4 className="text-xl font-black leading-tight tracking-tight italic drop-shadow-sm mb-3">
                          {sprint.title || 'Untitled Rising Post'}
                        </h4>
                        
                        <div className="flex items-center gap-2 pt-1 text-[8px] font-black text-white/80 uppercase tracking-widest border-t border-white/20">
                          <span className="px-1.5 py-0.5 bg-white/15 rounded text-white">Author</span>
                          <span className="text-white font-black">{user?.name || 'Coach'}</span>
                          <div className="w-1 h-1 bg-white/30 rounded-full"></div>
                          <span className="text-white/70">
                            {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Article content below */}
                    <div className="p-6 md:p-8 space-y-4">
                      <div className="leading-relaxed text-gray-800 text-sm font-sans">
                        <FormattedText text={sprint.blogBody || sprint.description || 'Write something inspiring to rise...'} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </div>
        <SprintSpotlightTour 
          isOpen={isSpotlightTourOpen} 
          onClose={() => setIsSpotlightTourOpen(false)} 
          onOpenCoachGuide={() => setIsCoachGuideOpen(true)}
        />
        <CoachGuideModal 
          isOpen={isCoachGuideOpen} 
          onClose={() => setIsCoachGuideOpen(false)} 
          onStartSpotlightTour={() => setIsSpotlightTourOpen(true)}
        />
        <SwitchModeModal
          isOpen={isSwitchModeModalOpen}
          onClose={() => setIsSwitchModeModalOpen(false)}
          user={user}
          activeRole={activeRole}
          onSelectMode={(role, route) => {
            switchRole(role);
            if (role === UserRole.COACH || role === UserRole.ADMIN) {
              toast.success(`Switched to ${role === UserRole.COACH ? 'Coach' : 'Admin'} Mode`);
            } else {
              navigate(route);
            }
          }}
        />
      </ErrorBoundary>
    );
  }

  if (sprint.contentType === 'ignite') {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-gray-50 px-4 py-8 pb-32">
          <div className="w-full">
            <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
              <div className="w-full">
                <div className="flex justify-between items-center mb-4">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(-1)}
                      className="p-2.5 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer"
                      title="Go Back"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <span className="px-3 py-2.5 bg-gray-100 text-gray-700 border border-gray-200 rounded-xl text-[9px] font-black uppercase tracking-widest">
                      Ignite
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {user && hasMultipleModes(user) && (
                      <button
                        type="button"
                        onClick={() => setIsSwitchModeModalOpen(true)}
                        className="group flex items-center gap-1.5 px-3 py-2.5 bg-primary/10 text-primary hover:bg-primary hover:text-white rounded-xl text-[9px] font-black uppercase tracking-widest cursor-pointer transition-all"
                        title={`Switch Mode (${isAdmin ? 'Admin Mode' : 'Coach Mode'})`}
                        aria-label="Switch Mode"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{isAdmin ? 'Admin Mode' : 'Switch Mode'}</span>
                      </button>
                    )}
                    <div className="relative" ref={kebabMenuRef}>
                      <button
                          type="button"
                          onClick={() => setIsKebabMenuOpen((prev) => !prev)}
                          className={`p-2.5 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer flex items-center justify-center ${isKebabMenuOpen ? 'ring-2 ring-[#0E7850]/20' : ''}`}
                          title="Sprint options"
                      >
                          <MoreVertical className="w-5 h-5" />
                      </button>
                    <AnimatePresence>
                        {isKebabMenuOpen && (
                        <motion.div
                            initial={{ opacity: 0, scale: 0.92, y: -4 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.92, y: -4 }}
                            transition={{ duration: 0.16, ease: "easeOut" }}
                            className="absolute right-0 mt-2 w-64 bg-white rounded-3xl shadow-2xl border border-gray-100/90 py-2 px-2 z-[100] origin-top-right overflow-hidden select-none"
                        >
                            {renderKebabMenuContent()}
                        </motion.div>
                        )}
                    </AnimatePresence>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <h1 className="text-3xl font-black text-gray-900 tracking-tight">{sprint.title || 'Untitled Ignite'}</h1>
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                {!(isAdmin && !isFoundational) && (
                  <button 
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleSaveDraft();
                    }} 
                    disabled={saveStatus === 'saving'}
                    title={saveStatus === 'saving' ? 'Saving draft...' : saveStatus === 'saved' ? 'Draft Saved Successfully!' : hasChanges ? 'Save Draft (Unsaved changes)' : 'Save Draft'}
                    className={`h-10 px-3 sm:px-3.5 flex items-center gap-2 rounded-xl border transition-all shadow-sm cursor-pointer shrink-0 font-bold text-xs ${
                      saveStatus === 'saved'
                        ? 'bg-green-50 border-green-200 text-green-700 hover:bg-green-100'
                        : hasChanges
                          ? 'bg-primary text-white border-primary shadow-sm hover:bg-primary/95'
                          : 'bg-white text-gray-700 border-gray-150 hover:text-primary hover:border-primary/30'
                    }`}
                  >
                    {saveStatus === 'saving' ? (
                      <>
                        <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                        <span className="hidden xs:inline sm:inline">Saving...</span>
                      </>
                    ) : saveStatus === 'saved' ? (
                      <>
                        <CheckCircle2 size={16} className="text-green-600 animate-bounce" />
                        <span className="hidden xs:inline sm:inline">Saved!</span>
                      </>
                    ) : (
                      <>
                        <Save size={16} className={hasChanges ? "text-white" : "text-gray-500"} />
                        <span className="hidden xs:inline sm:inline">{hasChanges ? 'Save Draft*' : 'Save Draft'}</span>
                      </>
                    )}
                  </button>
                )}

                {isAdmin && !isFoundational ? (
                  <>
                    <button onClick={handleAdminApprove} disabled={approvalStatus === 'processing'} className="bg-green-600 text-white font-black uppercase tracking-widest text-[10px] rounded-xl px-6 py-3 shadow-lg hover:bg-green-700 transition-all active:scale-95 disabled:opacity-50 cursor-pointer">Approve & Push Updates</button>
                    <button onClick={handleAdminAmend} disabled={approvalStatus === 'processing'} className="bg-orange-50 text-white font-black uppercase tracking-widest text-[10px] rounded-xl px-6 py-3 shadow-lg hover:bg-orange-600 transition-all active:scale-95 disabled:opacity-50 cursor-pointer">Request Fixes</button>
                  </>
                ) : (
                  <>
                    {!isAdmin && (
                      <Button 
                        onClick={handleSubmitForReview} 
                        isLoading={isSubmittingReview}
                        disabled={isSubmittingReview} 
                        className="font-black uppercase tracking-widest text-[10px] rounded-xl px-6 py-3.5 animate-fade-in"
                        title="Submit the ignite to the Admin workspace for review and approval."
                      >
                        {isSubmittingReview ? 'Submitting...' : 'Submit Review'}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </header>

            {/* Main content grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 animate-fade-in">
              {/* Left Column: Ignite Editor */}
              <div className="space-y-8">
                <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-sm space-y-6">
                  <h3 className="text-sm font-black text-primary uppercase tracking-[0.25em]">Ignite Studio</h3>

                  <div>
                    <label className={labelClasses}>Inspire someone today (Double break splits slides)</label>
                    <textarea 
                      value={sprint.igniteBody || sprint.description || ''} 
                      onChange={e => {
                        const body = e.target.value;
                        const cleanSnippet = body.substring(0, 30) + (body.length > 30 ? '...' : '');
                        const updated = { 
                          ...sprint, 
                          igniteBody: body, 
                          description: body,
                          title: cleanSnippet
                        };
                        setSprint(updated);
                      }} 
                      rows={10} 
                      className="w-full px-5 py-4 border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none mt-2 font-medium resize-none text-center text-base leading-relaxed h-[220px] italic pt-12 animate-fade-in" 
                      placeholder="Type your inspiring thought here... Double enter to split into multiple slide pages"
                      required 
                    />
                  </div>

                  <div>
                    <label className={labelClasses}>Set Color Theme</label>
                    <div className="flex flex-wrap gap-3 mt-3">
                      {IGNITE_COLORS.map(color => (
                        <button
                          key={color.hex}
                          type="button"
                          onClick={() => {
                            const updated = { ...sprint, igniteBgColor: color.hex };
                            setSprint(updated);
                          }}
                          className={`w-10 h-10 rounded-full border-2 transition-all relative flex items-center justify-center hover:scale-105 active:scale-95 cursor-pointer`}
                          style={{ 
                            backgroundColor: color.hex,
                            borderColor: sprint.igniteBgColor === color.hex ? '#3B82F6' : 'transparent' 
                          }}
                          title={color.name}
                        >
                          {sprint.igniteBgColor === color.hex && (
                            <span className="text-white text-xs font-black">✓</span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className={labelClasses}>Live Date (Optional)</label>
                    <input 
                      type="date" 
                      value={sprint.igniteDate || ''} 
                      onChange={e => {
                        const updated = { ...sprint, igniteDate: e.target.value };
                        setSprint(updated);
                      }} 
                      className="w-full px-5 py-3 bg-white border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-sm font-bold transition-all mt-2" 
                    />
                    <p className="text-[9px] text-gray-450 font-bold mt-1.5 uppercase tracking-wider leading-relaxed">Schedule this Ignite to go live on a specific day. If left blank, it comes live immediately.</p>
                  </div>
                </div>
              </div>

              {/* Right Column: Live Ignite Preview Player */}
              <div className="space-y-6">
                <div className="bg-white rounded-3xl border border-gray-100 overflow-hidden shadow-sm flex flex-col min-h-[500px]">
                  <div className="bg-gray-50 border-b border-gray-100 px-6 py-4 flex justify-between items-center">
                    <span className="text-[10px] font-black text-gray-450 uppercase tracking-widest">Live Interactive Preview</span>
                    <span className="text-[8px] font-black text-purple-500 bg-purple-50 px-2 py-1 rounded uppercase tracking-wider">Ignite Player Active</span>
                  </div>

                  <div className="flex-1 flex flex-col justify-between p-6 select-none text-white relative min-h-[400px]" style={{ backgroundColor: sprint.igniteBgColor || '#6D28D9' }}>
                    {(() => {
                      const slidesText = sprint.igniteBody || sprint.description || '';
                      const slides = slidesText.split(/\r?\n\s*\r?\n/).map(s => s.trim()).filter(Boolean);
                      const activeSlides = slides.length > 0 ? slides : ["Type some inspiration to preview!"];
                      
                      return <IgniteLivePreview activeSlides={activeSlides} bgColor={sprint.igniteBgColor || '#6D28D9'} />;
                    })()}
                  </div>
                </div>
              </div>
            </div>

          </div>
        </div>
        <SprintSpotlightTour 
          isOpen={isSpotlightTourOpen} 
          onClose={() => setIsSpotlightTourOpen(false)} 
          onOpenCoachGuide={() => setIsCoachGuideOpen(true)}
        />
        <CoachGuideModal 
          isOpen={isCoachGuideOpen} 
          onClose={() => setIsCoachGuideOpen(false)} 
          onStartSpotlightTour={() => setIsSpotlightTourOpen(true)}
        />
        <SwitchModeModal
          isOpen={isSwitchModeModalOpen}
          onClose={() => setIsSwitchModeModalOpen(false)}
          user={user}
          activeRole={activeRole}
          onSelectMode={(role, route) => {
            switchRole(role);
            if (role === UserRole.COACH || role === UserRole.ADMIN) {
              toast.success(`Switched to ${role === UserRole.COACH ? 'Coach' : 'Admin'} Mode`);
            } else {
              navigate(route);
            }
          }}
        />
      </ErrorBoundary>
    );
  }

  if (isLoading || !sprint) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
          <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Loading Sprint Editor...</p>
        </div>
      </div>
    );
  }

  const isDayComplete = (day: number) => {
    if (!sprint) return false;
    const content = Array.isArray(sprint.dailyContent) ? sprint.dailyContent.find(c => c.day === day) : undefined;
    return !!(content && content.lessonText?.trim() && content.taskPrompt?.trim());
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-gray-50 px-4 py-8 pb-32">

      
      <div className="w-full">
        <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
          <div className="w-full">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(-1)}
                  className="p-2.5 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer"
                  title="Go Back"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <span className={`px-3 py-2.5 rounded-xl text-[9px] font-black uppercase tracking-widest border shrink-0 ${
                  sprint.approvalStatus === 'approved' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                  sprint.approvalStatus === 'pending_approval' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                  sprint.approvalStatus === 'rejected' ? 'bg-orange-50 text-orange-700 border-orange-200' :
                  'bg-blue-50 text-blue-700 border-blue-200'
                }`}>
                  {sprint.approvalStatus === 'approved' ? 'Approved (Live)' :
                   sprint.approvalStatus === 'pending_approval' ? 'Pending Approval' :
                   sprint.approvalStatus === 'rejected' ? 'Amendments Required' :
                   'Draft'}
                </span>
                {sprint.versionTag && (
                  <span className="px-3 py-2.5 bg-gray-100 text-gray-700 border border-gray-200 rounded-xl text-[9px] font-black uppercase tracking-widest">
                    {sprint.versionTag}
                  </span>
                )}
                {sprint.parentSprintId && (
                  <span className="px-3.5 py-2.5 bg-primary/10 text-primary border border-primary/20 rounded-xl text-[10px] font-black uppercase tracking-widest shrink-0">
                    Version {sprint.versionNumber || 2}
                  </span>
                )}
              </div>
              
              <div className="flex items-center gap-2">
                {sprint.previewMode === 'flow' && (
                  <button 
                    onClick={() => setShowOfferFullBleed(true)}
                    className="group flex items-center gap-1 px-3 py-2.5 bg-amber-50 text-amber-700 hover:bg-amber-600 hover:text-white rounded-xl text-[9px] font-black uppercase tracking-widest cursor-pointer transition-all border border-amber-200"
                  >
                    <Tag className="h-3.5 w-3.5 text-amber-600 group-hover:text-white" />
                    <span>Setup Offer</span>
                  </button>
                )}

                {user && hasMultipleModes(user) && (
                  <button
                    type="button"
                    onClick={() => setIsSwitchModeModalOpen(true)}
                    className="group flex items-center gap-1.5 px-3 py-2.5 bg-primary/10 text-primary hover:bg-primary hover:text-white rounded-xl text-[9px] font-black uppercase tracking-widest cursor-pointer transition-all"
                    title={`Switch Mode (${isAdmin ? 'Admin Mode' : 'Coach Mode'})`}
                    aria-label="Switch Mode"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{isAdmin ? 'Admin Mode' : 'Switch Mode'}</span>
                  </button>
                )}

                <div className="relative" ref={kebabMenuRef} id="tour-step-kebab-menu">
                  <button
                    type="button"
                    onClick={() => setIsKebabMenuOpen((prev) => !prev)}
                    className={`p-2.5 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer flex items-center justify-center ${isKebabMenuOpen ? 'ring-2 ring-[#0E7850]/20' : ''}`}
                    title="Sprint options"
                  >
                    <MoreVertical className="w-5 h-5" />
                  </button>
                  <AnimatePresence>
                    {isKebabMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.92, y: -4 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.92, y: -4 }}
                        transition={{ duration: 0.16, ease: "easeOut" }}
                        className="absolute right-0 mt-2 w-64 bg-white rounded-3xl shadow-2xl border border-gray-100/90 py-2 px-2 z-[100] origin-top-right overflow-hidden select-none"
                      >
                        {renderKebabMenuContent()}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-black text-gray-900 tracking-tight">{sprint.title}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3" id="tour-step-save-submit">
            {!(isAdmin && !isFoundational) && (
              <button 
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleSaveDraft();
                }} 
                disabled={saveStatus === 'saving'}
                title={saveStatus === 'saving' ? 'Saving draft...' : saveStatus === 'saved' ? 'Draft Saved Successfully!' : hasChanges ? 'Save Draft (Unsaved changes)' : 'Save Draft'}
                className={`h-10 px-3 sm:px-3.5 flex items-center gap-2 rounded-xl border transition-all shadow-sm cursor-pointer shrink-0 font-bold text-xs ${
                  saveStatus === 'saved'
                    ? 'bg-green-50 border-green-200 text-green-700 hover:bg-green-100'
                    : hasChanges
                      ? 'bg-primary text-white border-primary shadow-sm hover:bg-primary/95'
                      : 'bg-white text-gray-700 border-gray-150 hover:text-primary hover:border-primary/30'
                }`}
              >
                {saveStatus === 'saving' ? (
                  <>
                    <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    <span className="hidden xs:inline sm:inline">Saving...</span>
                  </>
                ) : saveStatus === 'saved' ? (
                  <>
                    <CheckCircle2 size={16} className="text-green-600 animate-bounce" />
                    <span className="hidden xs:inline sm:inline">Saved!</span>
                  </>
                ) : (
                  <>
                    <Save size={16} className={hasChanges ? "text-white" : "text-gray-500"} />
                    <span className="hidden xs:inline sm:inline">{hasChanges ? 'Save Draft*' : 'Save Draft'}</span>
                  </>
                )}
              </button>
            )}
            <button 
              id="tour-step-preview"
              onClick={() => navigate(`/coach/sprint/preview/${sprintId}`, { state: { sprint: sprint, resetPreview: true, targetDay: selectedDay } })} 
              title="Sprint Stimulation"
              className="w-10 h-10 flex items-center justify-center bg-white text-gray-400 rounded-xl border border-gray-100 hover:text-primary transition-all shadow-sm cursor-pointer shrink-0"
            >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
            </button>
            <button 
              onClick={() => setShowSettings(true)} 
              title={(isAdmin && !isFoundational) ? 'Audit Registry' : 'Registry Settings'}
              className="w-10 h-10 flex items-center justify-center bg-white text-primary rounded-xl border border-primary/10 hover:bg-primary hover:text-white transition-all shadow-sm cursor-pointer shrink-0"
            >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
            </button>

            {isAdmin && !isFoundational ? (
                <>
                    <button onClick={handleAdminApprove} disabled={approvalStatus === 'processing'} className="bg-green-600 text-white font-black uppercase tracking-widest text-[10px] rounded-xl px-6 py-3 shadow-lg hover:bg-green-700 transition-all active:scale-95 disabled:opacity-50">Approve & Push Updates</button>
                    <button onClick={handleAdminAmend} disabled={approvalStatus === 'processing'} className="bg-orange-50 text-white font-black uppercase tracking-widest text-[10px] rounded-xl px-6 py-3 shadow-lg hover:bg-orange-600 transition-all active:scale-95 disabled:opacity-50">Request Fixes</button>
                </>
            ) : (
                <>
                    {!isAdmin && (
                        <Button 
                            onClick={handleSubmitForReview} 
                            isLoading={isSubmittingReview}
                            disabled={isSubmittingReview} 
                            className="font-black uppercase tracking-widest text-[10px] rounded-xl px-6 py-3.5 animate-fade-in"
                            title={`Submit Review: Submit the sprint curriculum to the Admin workspace for review and approval.`}
                        >
                        {isSubmittingReview ? 'Submitting...' : 'Submit for Review'}
                        </Button>
                    )}
                </>
            )}
          </div>
        </header>

        <div className="flex flex-col gap-8">
          {/* Slim Banner Shown Only While Viewing an Archived Version Snapshot */}
          {viewingArchivedVersion !== null && liveSprintBackup && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 bg-amber-50/90 border border-amber-200 rounded-2xl shadow-xs animate-fade-in">
              <div className="flex items-center gap-2.5 text-sm font-bold text-amber-900">
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Viewing Version {viewingArchivedVersion} (Archived)</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSprint(liveSprintBackup);
                  setLiveSprintBackup(null);
                  setViewingArchivedVersion(null);
                  setSelectedDay(1);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-emerald-200 text-xs font-black text-gray-900 hover:bg-emerald-50 hover:border-emerald-300 transition-colors cursor-pointer shrink-0 shadow-xs"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                <span>Back to Active Version (V{Math.max(1, Number(liveSprintBackup.versionNumber || 1))})</span>
              </button>
            </div>
          )}

          {/* Changes Made Diff Carousel for Previous Versions / Auditing */}
          <ChangesMadeCarousel
            originalSprint={originalSprint}
            currentSprint={sprint}
            selectedDay={selectedDay}
            onSelectDay={(day) => handleSelectDay(day)}
            className="mb-6"
          />

          {/* Workspace Tab Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-white border border-gray-200/80 rounded-2xl shadow-xs">
              <button
                type="button"
                onClick={() => setEditorTab('editor')}
                className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  editorTab === 'editor'
                    ? 'bg-[#0E7850] text-white shadow-sm'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                Edit Sprint
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditorTab('sprint_view');
                  setSprintViewGuidedStage('insight');
                }}
                className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  editorTab === 'sprint_view'
                    ? 'bg-[#0E7850] text-white shadow-sm'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Sprint View</span>
              </button>
            </div>

            {editorTab === 'sprint_view' && (
              <div className="inline-flex items-center gap-1 p-1 bg-white border border-gray-200/80 rounded-xl shadow-xs">
                <button
                  type="button"
                  onClick={() => setSprintViewMode('guided')}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    sprintViewMode === 'guided' ? 'bg-[#0E7850]/10 text-[#0E7850]' : 'text-gray-500 hover:text-gray-900'
                  }`}
                >
                  Guided
                </button>
                <button
                  type="button"
                  onClick={() => setSprintViewMode('scroll')}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    sprintViewMode === 'scroll' ? 'bg-[#0E7850]/10 text-[#0E7850]' : 'text-gray-500 hover:text-gray-900'
                  }`}
                >
                  Scroll
                </button>
              </div>
            )}
          </div>

          {editorTab === 'sprint_view' ? (
            <div className="max-w-4xl w-full mx-auto animate-fade-in">
              {(() => {
                const activePrompts = currentContent.taskPrompts?.filter(p => p && p.trim()) || (currentContent.taskPrompt ? [currentContent.taskPrompt] : []);
                const validIndex = Math.min(previewTaskIndex, Math.max(0, activePrompts.length - 1));
                const rawPrompt = activePrompts[validIndex] || '';
                const promptVersions = parseStepVersions(rawPrompt);
                const effectivePrompt = promptVersions[0] || rawPrompt;
                const rawFootnote = currentContent.taskFootnotes?.[validIndex];
                const footnoteVersions = parseStepVersions(rawFootnote || '');
                const effectiveFootnote = footnoteVersions[0] || rawFootnote || '';
                const stepDotActive = true;

                const triggerCompleteMove = () => {
                  const totalMoves = sprint?.duration || (Array.isArray(sprint?.dailyContent) ? sprint.dailyContent.length : 0) || 1;
                  const isLastMoveSelected = selectedDay >= totalMoves;
                  const moveEntries = compileProgressReportMoveEntries({
                    upToDay: selectedDay,
                    allDaysContent: sprint?.dailyContent,
                    currentDayContent: currentContent,
                    currentInputs: previewInputs as any,
                  });
                  const formattedProgress = moveEntries.map((e) => e.noteText).join('\n\n');
                  if (formattedProgress.trim()) {
                    setPendingSprintViewProgressNote({ noteText: formattedProgress, moveNotes: moveEntries });
                  } else if (isLastMoveSelected) {
                    setShowCompletionPreview(true);
                  } else {
                    setShowDaySuccessPreview(true);
                  }
                };

                const isStepLinked = (stepIndex: number): boolean => {
                  if (Array.isArray(currentContent.taskLinkedSources?.[stepIndex]) && currentContent.taskLinkedSources[stepIndex].length > 0) {
                    return true;
                  }
                  for (let prevIndex = stepIndex - 1; prevIndex >= 0; prevIndex--) {
                    if (currentContent.taskLinkedToNext?.[prevIndex]) {
                      return true;
                    }
                  }
                  return false;
                };

                const getPreviewTagsForStep = (stepIndex: number): string[] => {
                  const tags = getAvailableConnectedTags(stepIndex);
                  if (tags.length > 0) return tags;
                  if (isStepLinked(stepIndex)) {
                    return ["Mindset Shift", "Goal Alignment"];
                  }
                  return [];
                };

                const renderStepInput = (i: number) => {
                  const type = currentContent.taskInputTypes?.[i] || 'text';
                  const isLinked = isStepLinked(i);

                  if (type === 'poll') {
                    let parsedOpts: string[] = [];
                    try {
                      parsedOpts = JSON.parse(currentContent.taskPollOptions?.[i] || '[]');
                    } catch (e) {}
                    const optionsList = parsedOpts.filter(o => o.trim());
                    const linkedTags = getPreviewTagsForStep(i);
                    const allOptions = isLinked
                      ? Array.from(new Set([...linkedTags, ...optionsList])).filter(Boolean)
                      : optionsList.filter(Boolean);

                    return (
                      <PollStepInput
                        pollOptions={allOptions}
                        value={previewInputs[i] || ''}
                        onChange={(newVal) => setPreviewInputs(prev => ({ ...prev, [i]: newVal }))}
                        isMultiSelect={!!currentContent.taskPollMultiSelect?.[i]}
                        isArrange={!!currentContent.taskPollArrange?.[i]}
                        isEditable={!!currentContent.taskPollEditable?.[i]}
                        isAddTagEnabled={!!currentContent.taskPollAddTag?.[i]}
                        isLabelEnabled={!!currentContent.taskPollLabelEnabled?.[i]}
                        labelOptions={getStepPollLabelOptions(currentContent, i, true)}
                        isFullBleed={true}
                      />
                    );
                  }

                  if (type === 'tags') {
                    const linkedTags = getPreviewTagsForStep(i);
                    if (linkedTags.length >= 2) {
                      const rawIdx = previewActiveTagMap[i] || 0;
                      const activeTagIdx = rawIdx < linkedTags.length ? rawIdx : 0;
                      const activeTag = linkedTags[activeTagIdx] || linkedTags[0];
                      let currentAnswers: Record<string, string> = {};
                      const rawVal = (previewInputs[i] || '').trim();
                      if (rawVal.startsWith('{')) {
                        try {
                          const parsed = JSON.parse(rawVal);
                          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                            currentAnswers = parsed;
                          }
                        } catch (e) {}
                      }
                      const tagVal = currentAnswers[activeTag] || '';
                      return (
                        <div className="space-y-4 animate-fade-in text-left">
                          <div className="flex flex-wrap gap-2 items-center">
                            {linkedTags.map((tag, tIdx) => {
                              const isSel = activeTagIdx === tIdx;
                              return (
                                <button
                                  key={tIdx}
                                  type="button"
                                  onClick={() => setPreviewActiveTagMap(prev => ({ ...prev, [i]: tIdx }))}
                                  className={`px-3.5 py-2 text-xs sm:text-sm font-black rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                                    isSel
                                      ? 'bg-primary text-white border-primary shadow-sm ring-2 ring-primary/25'
                                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                                  }`}
                                >
                                  <span>{tag}</span>
                                </button>
                              );
                            })}
                          </div>
                          <div className="space-y-2 pt-2 border-t border-gray-100">
                            <div className="text-xs font-black text-gray-500 uppercase tracking-wider">
                              Answer for <span className="text-primary font-black">&quot;{activeTag}&quot;</span>:
                            </div>
                            <TagInput
                              value={tagVal}
                              onChange={(newVal) => {
                                const next = { ...currentAnswers, [activeTag]: newVal };
                                setPreviewInputs(prev => ({ ...prev, [i]: JSON.stringify(next) }));
                              }}
                              placeholder="One answer at a time, press Enter."
                            />
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-3">
                        <TagInput
                          value={previewInputs[i] || ''}
                          onChange={(newVal) => setPreviewInputs(prev => ({ ...prev, [i]: newVal }))}
                          placeholder="One answer at a time, press Enter."
                        />
                      </div>
                    );
                  }

                  if (type === 'note') {
                    return (
                      <div className="p-4 rounded-2xl gap-3 bg-emerald-500/10 border border-emerald-500/15 flex items-center text-left">
                        <div className="w-10 h-10 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                        </div>
                        <div>
                          <p className="text-xs font-black text-emerald-800 uppercase tracking-widest">Informational Step Completed</p>
                          <p className="text-xs text-emerald-700 font-semibold">Review the notes above and click Next to continue.</p>
                        </div>
                      </div>
                    );
                  }

                  if (type === 'mark') {
                    const isChecked = previewInputs[i] === 'Completed';
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          if (isChecked) {
                            setPreviewInputs(prev => ({ ...prev, [i]: '' }));
                          } else {
                            setConfirmMarkStepIndex(i);
                          }
                        }}
                        className={`w-full p-5 rounded-2xl border flex items-center justify-between transition-all shadow-sm cursor-pointer ${
                          isChecked ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-950' : 'bg-white border-primary/10 hover:border-primary/20 text-gray-700 hover:bg-gray-50/50'
                        }`}
                      >
                        <div className="flex items-center gap-3.5">
                          <div className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all ${
                            isChecked ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-gray-300 bg-white'
                          }`}>
                            {isChecked && (
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </div>
                          <span className="text-base font-bold tracking-wide">
                            {isChecked ? 'Completed & Verified!' : 'Mark as Completed'}
                          </span>
                        </div>
                        {isChecked && (
                          <span className="text-[10px] px-3 py-1 font-black text-emerald-600 bg-emerald-100 rounded-full uppercase tracking-widest shrink-0">
                            DONE
                          </span>
                        )}
                      </button>
                    );
                  }

                  if (type === 'none') {
                    return null;
                  }

                  if ((!type || type === 'text') && Array.isArray(currentContent.taskMultiTextLabels?.[i]) && currentContent.taskMultiTextLabels[i].filter((l: any) => l && String(l).trim()).length > 0) {
                    const validLabels = currentContent.taskMultiTextLabels[i].filter((l: any) => l && String(l).trim());
                    let currentAnswers: Record<string, string> = {};
                    const val = previewInputs[i] || '';
                    if (val) {
                      try {
                        currentAnswers = val.startsWith('{') ? JSON.parse(val) : { [validLabels[0] || 'default']: val };
                      } catch (e) {
                        currentAnswers = {};
                      }
                    }
                    return (
                      <div className="space-y-4 text-left">
                        {validLabels.map((rawLbl: string, lblIndex: number) => {
                          const linkedTarget = currentContent.taskMultiTextLinks?.[i]?.[lblIndex];
                          const lbl = linkedTarget ? formatMultiTextLinkName(linkedTarget) : rawLbl;
                          const labelVal = currentAnswers[lbl] || currentAnswers[rawLbl] || '';
                          return (
                            <div key={lblIndex} className="space-y-2 p-3.5 bg-primary/[0.02] border border-primary/15 rounded-2xl">
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-black uppercase tracking-wider bg-primary/10 text-primary rounded-xl">
                                {linkedTarget ? '🔗' : '📝'} {lbl}
                              </span>
                              <textarea
                                value={labelVal}
                                onChange={e => {
                                  const next = { ...currentAnswers, [lbl]: e.target.value };
                                  setPreviewInputs(prev => ({ ...prev, [i]: JSON.stringify(next) }));
                                }}
                                className="w-full px-4 py-3 bg-white border border-primary/10 focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none rounded-xl text-base font-medium text-gray-900 placeholder-gray-400 min-h-[90px] resize-none"
                                placeholder={`Your answer for ${lbl}...`}
                              />
                            </div>
                          );
                        })}
                      </div>
                    );
                  }

                  const rawFill = currentContent.taskFills?.[i];
                  const placeholderFill = rawFill ? formatInterpolatedText(rawFill, currentContent, previewInputs as any, sprint?.dailyContent) : "What's on your mind...";
                  return (
                    <textarea
                      value={previewInputs[i] ?? ''}
                      onChange={e => setPreviewInputs(prev => ({ ...prev, [i]: e.target.value }))}
                      placeholder={placeholderFill}
                      className="w-full px-5 py-4 text-base rounded-2xl bg-white border border-primary/15 font-medium text-gray-950 placeholder-gray-400 focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all min-h-[120px] resize-none"
                    />
                  );
                };

                return (
                  <div className="bg-white rounded-[2.25rem] border border-gray-200/80 shadow-xl overflow-hidden flex flex-col relative min-h-[620px]">
                    {/* Top SprintView Header */}
                    <header className="px-6 sm:px-10 pt-6 pb-4 bg-white/95 border-b border-gray-100/80 relative z-20">
                      <div className="flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setSprintViewMoveMenuOpen(prev => !prev)}
                          className="p-2.5 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer"
                          title="Switch Move"
                        >
                          <Menu className="w-5 h-5" />
                        </button>

                        <div className="flex items-center justify-center min-w-0">
                          {sprintViewMode === 'guided' ? (
                            <span className="px-3.5 py-1.5 bg-[#0E7850]/10 text-[#0E7850] rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 border border-[#0E7850]/20 whitespace-nowrap shrink-0">
                              <Sparkles className="w-3.5 h-3.5" />
                              Guided Mode
                            </span>
                          ) : (
                            <h2 className="text-base sm:text-lg font-black text-gray-900 truncate">
                              {sprint.title}
                            </h2>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="h-10 px-3.5 rounded-2xl bg-[#0E7850] text-white flex items-center justify-center shadow-md shrink-0 select-none whitespace-nowrap">
                            <span className="text-xs font-black tracking-tight leading-none tabular-nums">Move {selectedDay}</span>
                          </div>

                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setSprintViewKebabOpen(prev => !prev)}
                              className={`p-2.5 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer flex items-center justify-center ${sprintViewKebabOpen ? 'ring-2 ring-[#0E7850]/20' : ''}`}
                              title="Sprint View options"
                            >
                              <MoreVertical className="w-5 h-5" />
                            </button>
                            {sprintViewKebabOpen && (
                              <div className="absolute right-0 mt-2 w-60 bg-white rounded-3xl shadow-2xl border border-gray-100 py-2 px-2 z-50 text-left">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSprintViewKebabOpen(false);
                                    setSprintViewMode(m => (m === 'guided' ? 'scroll' : 'guided'));
                                  }}
                                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-2xl text-xs font-bold text-gray-800 hover:bg-gray-50 cursor-pointer"
                                >
                                  <span>Switch to {sprintViewMode === 'guided' ? 'Scroll Mode' : 'Guided Mode'}</span>
                                  <Sparkles className="w-4 h-4 text-[#0E7850]" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSprintViewKebabOpen(false);
                                    setPreviewInputs({});
                                    setPreviewTaskIndex(0);
                                    setSprintViewGuidedStage('insight');
                                  }}
                                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-2xl text-xs font-bold text-gray-800 hover:bg-gray-50 cursor-pointer"
                                >
                                  <span>Reset Preview Inputs</span>
                                  <RotateCcw className="w-4 h-4 text-gray-500" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSprintViewKebabOpen(false);
                                    setShowCompletionPreview(true);
                                  }}
                                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-2xl text-xs font-bold text-gray-800 hover:bg-gray-50 cursor-pointer"
                                >
                                  <span>Preview Completion Modal</span>
                                  <Trophy className="w-4 h-4 text-[#0E7850]" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSprintViewKebabOpen(false);
                                    navigate(`/coach/sprint/preview/${sprintId}`, { state: { sprint, resetPreview: true, targetDay: selectedDay } });
                                  }}
                                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-2xl text-xs font-bold text-[#0E7850] hover:bg-emerald-50 cursor-pointer"
                                >
                                  <span>Open Full Simulation</span>
                                  <ArrowRight className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {sprintViewMoveMenuOpen && (
                        <div className="mt-4 pt-3 border-t border-gray-100 flex items-center gap-2 overflow-x-auto hide-scrollbar">
                          {Array.from({ length: sprint.duration }, (_, i) => i + 1).map((day) => (
                            <button
                              key={day}
                              type="button"
                              onClick={() => {
                                handleSelectDay(day);
                                setSprintViewMoveMenuOpen(false);
                              }}
                              className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider shrink-0 transition-all cursor-pointer ${
                                selectedDay === day
                                  ? 'bg-[#0E7850] text-white shadow-sm'
                                  : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
                              }`}
                            >
                              Move {day}
                            </button>
                          ))}
                        </div>
                      )}
                    </header>

                    {/* Body Content */}
                    <div className="flex-1 flex flex-col px-6 sm:px-12 md:px-16 py-8 max-w-3xl mx-auto w-full">
                      {sprintViewMode === 'guided' && sprintViewGuidedStage === 'insight' ? (
                        <>
                          <div className="pb-6 border-b border-gray-100 mb-8 text-center">
                            <h1 className="text-xl sm:text-2xl font-black text-gray-950 tracking-tight leading-tight max-w-xl mx-auto">
                              {sprint.title}
                            </h1>
                          </div>

                          <div className="space-y-3 text-left mt-2 mb-0">
                            <SectionHeading>Move's Insight</SectionHeading>
                            <div className="text-gray-800 font-normal text-lg sm:text-xl leading-[1.8] tracking-normal max-w-3xl">
                              <FormattedText text={currentContent.lessonText || "Lesson insight will appear here..."} />
                            </div>
                          </div>

                          <div className="mt-5 mb-2 flex justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                setSprintViewGuidedStage('action');
                                setPreviewTaskIndex(0);
                              }}
                              className="w-full sm:w-auto px-8 py-4 bg-[#0E7850] hover:bg-[#0b5d3e] text-white rounded-2xl text-xs font-black uppercase tracking-[0.2em] shadow-lg shadow-[#0E7850]/20 active:scale-95 transition-all flex items-center justify-center gap-2.5 cursor-pointer"
                            >
                              <span>Start First Step</span>
                              <ArrowRight className="w-4 h-4" />
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className="flex-1 flex flex-col text-left">
                          {sprintViewMode === 'guided' && (
                            <div className="flex items-center justify-between mb-6">
                              <span className="text-[10px] font-black uppercase tracking-widest text-gray-400 tabular-nums">
                                Step {activePrompts.length > 0 ? validIndex + 1 : 0} of {activePrompts.length}
                              </span>
                              <button
                                type="button"
                                onClick={() => setSprintViewGuidedStage('insight')}
                                className="p-2 rounded-xl bg-white hover:bg-gray-50 text-gray-500 hover:text-primary border border-gray-200 shadow-xs transition-all cursor-pointer flex items-center justify-center"
                                title="Back to Move's Insight"
                              >
                                <Minimize2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          {sprintViewMode === 'scroll' && (
                            <div className="space-y-2 text-left mb-8 pb-8 border-b border-gray-100">
                              <SectionHeading>Move's Insight</SectionHeading>
                              <div className="text-gray-700 font-medium text-lg leading-[1.6] max-w-[60ch]">
                                <FormattedText text={currentContent.lessonText || "Lesson text will appear here..."} />
                              </div>
                            </div>
                          )}

                          {activePrompts.length === 0 ? (
                            <div className="p-8 border border-dashed border-gray-200 text-gray-400 rounded-2xl text-center font-medium text-sm my-auto">
                              No action steps defined yet for Move {selectedDay}. Switch to the Edit Sprint tab to add steps.
                            </div>
                          ) : (
                            <div className="flex-1 flex flex-col">
                              <h2 className="font-black text-primary uppercase tracking-[0.4em] mb-4 flex items-center gap-2 text-xs">
                                {stepDotActive && (
                                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                                )}
                                <span>Action Step {validIndex + 1}</span>
                              </h2>

                              <div className={`text-gray-950 text-xl sm:text-2xl leading-tight ${effectiveFootnote ? 'mb-3' : 'mb-6'}`}>
                                <FormattedText boldQuestions text={formatInterpolatedText(effectivePrompt || 'Submit your progress for this step.', currentContent, previewInputs as any, sprint?.dailyContent)} />
                              </div>

                              {effectiveFootnote && (
                                <div className="mb-6 text-left text-emerald-600 font-bold text-xs leading-relaxed">
                                  <FormattedText className="text-xs font-bold text-emerald-600" text={formatInterpolatedText(effectiveFootnote, currentContent, previewInputs as any, sprint?.dailyContent)} />
                                </div>
                              )}

                              {(() => {
                                const resolvedHint = resolveTaskHintForUser(currentContent.taskHints?.[validIndex], validIndex, currentContent, previewInputs, sprint?.dailyContent);
                                const rawResearch = currentContent.taskResearchPrompts?.[validIndex];
                                const isResearchEnabled = rawResearch !== undefined && rawResearch !== null;
                                const versionedResearch = isResearchEnabled
                                  ? getStepVersionValue(String(rawResearch), resolveStepVersionIndex(validIndex, currentContent, previewInputs, sprint?.dailyContent), '')
                                  : '';
                                const resolvedResearchPrompt = versionedResearch
                                  ? formatInterpolatedText(versionedResearch, currentContent, previewInputs as any, sprint?.dailyContent)
                                  : '';
                                const hasCopyableResearch = isResearchEnabled && resolvedResearchPrompt.trim().length > 0;
                                if (!resolvedHint && !hasCopyableResearch) return null;
                                return (
                                  <div className="mb-5">
                                    <div className="flex items-center justify-between gap-3 w-full">
                                      {resolvedHint ? (
                                        <button
                                          type="button"
                                          onClick={() => setRevealedHints(prev => ({ ...prev, [validIndex]: !prev[validIndex] }))}
                                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-widest transition-all cursor-pointer ${revealedHints[validIndex] ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-400 hover:text-primary hover:bg-primary/5'}`}
                                        >
                                          <span>Hint</span>
                                        </button>
                                      ) : (
                                        <div />
                                      )}
                                      {hasCopyableResearch && (
                                        <button
                                          type="button"
                                          onClick={() => handleCopyPreviewResearch(validIndex, resolvedResearchPrompt)}
                                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer active:scale-95 ml-auto border shadow-xs ${
                                            copiedPreviewResearchIdx === validIndex
                                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                              : 'bg-white text-sky-700 hover:bg-sky-50 border-sky-200'
                                          }`}
                                        >
                                          {copiedPreviewResearchIdx === validIndex ? (
                                            <>
                                              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                              <span>Copied</span>
                                            </>
                                          ) : (
                                            <>
                                              <Copy className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                              <span>Copy Research Prompt</span>
                                            </>
                                          )}
                                        </button>
                                      )}
                                    </div>
                                    {resolvedHint && revealedHints[validIndex] && (
                                      <div className="mt-3 p-4 bg-amber-50/50 border border-amber-100/70 rounded-xl text-xs font-medium text-amber-900/90 leading-relaxed italic">
                                        <FormattedText className="text-xs font-medium italic text-amber-900/90" text={resolvedHint} />
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              <div className="mb-6">
                                {renderStepInput(validIndex)}
                              </div>

                              <div className="mt-auto pt-4 flex flex-col gap-4">
                                <div className="flex justify-between items-center gap-4">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (validIndex > 0) {
                                        setPreviewTaskIndex(validIndex - 1);
                                      } else if (sprintViewMode === 'guided') {
                                        setSprintViewGuidedStage('insight');
                                      }
                                    }}
                                    disabled={validIndex === 0 && sprintViewMode === 'scroll'}
                                    className={`px-8 py-3.5 rounded-2xl text-sm font-black transition-all bg-white border border-gray-200 text-gray-500 hover:text-primary hover:border-primary/30 active:scale-95 cursor-pointer ${validIndex === 0 && sprintViewMode === 'scroll' ? 'opacity-40 cursor-not-allowed' : ''}`}
                                  >
                                    Back
                                  </button>

                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setShowMirrorPreview(true)}
                                      className="p-3.5 rounded-2xl transition-all bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 cursor-pointer active:scale-95 shadow-xs flex items-center justify-center shrink-0"
                                      title="Rise Report / Note Preview"
                                    >
                                      <StickyNote className="w-5 h-5" />
                                    </button>

                                    {validIndex < activePrompts.length - 1 ? (
                                      <button
                                        type="button"
                                        onClick={() => setPreviewTaskIndex(validIndex + 1)}
                                        className="px-8 py-3.5 rounded-2xl text-sm font-black transition-all bg-primary text-white hover:shadow-lg hover:shadow-primary/20 cursor-pointer active:scale-95"
                                      >
                                        Next
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={triggerCompleteMove}
                                        className="px-8 py-3.5 rounded-2xl text-sm font-black transition-all bg-[#159E5B] text-white hover:shadow-lg hover:shadow-emerald-500/20 cursor-pointer active:scale-95"
                                      >
                                        Submit Task
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {activePrompts.length > 1 && (
                                  <div className="flex justify-center items-center gap-2 pt-1">
                                    {activePrompts.map((_, idx) => (
                                      <button
                                        type="button"
                                        key={idx}
                                        onClick={() => setPreviewTaskIndex(idx)}
                                        className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                                          idx === validIndex ? 'w-8 bg-primary' : idx < validIndex ? 'w-2 bg-primary/40 hover:bg-primary/60' : 'w-2 bg-gray-200'
                                        }`}
                                      />
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Persistent Move Progress Bar matching SprintView */}
                    <div className="h-1.5 bg-gray-100 w-full select-none mt-auto">
                      <div
                        className="h-full bg-[#0E7850] transition-all duration-300 ease-out"
                        style={{
                          width: `${
                            sprintViewMode === 'scroll'
                              ? 100
                              : sprintViewGuidedStage === 'insight'
                                ? 15
                                : 15 + ((validIndex + 1) / (activePrompts.length || 1)) * 85
                          }%`
                        }}
                      />
                    </div>
                  </div>
                );
              })()}
            </div>
          ) : (
            <>
          <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 relative">
            <div className="flex items-center justify-between mb-6 px-1">
              <h2 className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em]">Curriculum Timeline</h2>
              <div className="flex items-center gap-1.5">
                {canEditDirectly && (
                  <>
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
                      className={`p-1.5 rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 ${
                        isImportingCurriculum
                          ? 'bg-[#0E7850]/10 text-[#0E7850] cursor-wait'
                          : 'text-gray-400 hover:text-primary hover:bg-gray-50'
                      }`}
                      title="Import Move Document (.docx, .doc, .txt, .md, .rtf, .html)"
                      aria-label="Import Move Document"
                    >
                      <Upload className={`w-4 h-4 ${isImportingCurriculum ? 'animate-pulse' : ''}`} />
                    </button>
                  </>
                )}
              <div className="relative" ref={curriculumDownloadMenuRef}>
                <button
                  type="button"
                  onClick={() => setCurriculumDownloadMenuOpen(prev => !prev)}
                  className={`p-1.5 rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 ${
                    curriculumDownloadMenuOpen
                      ? 'bg-[#0E7850]/10 text-[#0E7850]'
                      : 'text-gray-400 hover:text-primary hover:bg-gray-50'
                  }`}
                  title={`Download Move ${selectedDay}/${sprint.duration} Curriculum`}
                  aria-label={`Download Move ${selectedDay} of ${sprint.duration} curriculum`}
                >
                  <Download className="w-4 h-4" />
                </button>

                {curriculumDownloadMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-60 bg-white rounded-2xl border border-gray-100 shadow-xl py-1.5 z-50">
                    <div className="px-3 py-1.5 border-b border-gray-100">
                      <p className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                        Export Curriculum
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        generateMovePDF(sprint, currentContent);
                        setCurriculumDownloadMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-bold text-gray-800 hover:bg-emerald-50/70 hover:text-[#0E7850] flex items-center justify-between transition-colors cursor-pointer"
                    >
                      <span>Move {selectedDay}</span>
                      <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#0E7850]/10 text-[#0E7850]">
                        PDF
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        generateMoveDOC(sprint, currentContent);
                        setCurriculumDownloadMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-bold text-gray-800 hover:bg-blue-50/70 hover:text-blue-700 flex items-center justify-between transition-colors cursor-pointer"
                    >
                      <span>Move {selectedDay}</span>
                      <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-blue-50 text-blue-600">
                        DOC
                      </span>
                    </button>
                    <div className="my-1 border-t border-gray-100" />
                    {(() => {
                      const buildOrderedMoves = () => {
                        const total = sprint.duration || 7;
                        const contentMap = new Map<number, DailyContent>();
                        (sprint.dailyContent || []).forEach((dc) => {
                          if (dc && dc.day) {
                            contentMap.set(Number(dc.day), normalizeMultiTextDailyContent(dc));
                          }
                        });
                        contentMap.set(Number(selectedDay), currentContent);
                        return Array.from({ length: total }, (_, idx) => {
                          const moveNum = idx + 1;
                          return (
                            contentMap.get(moveNum) || {
                              day: moveNum,
                              lessonText: '',
                              taskPrompt: '',
                              taskPrompts: ['', '', ''],
                            }
                          );
                        });
                      };

                      return (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              generateSprintCurriculumPDF(sprint, buildOrderedMoves());
                              setCurriculumDownloadMenuOpen(false);
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-gray-700 hover:bg-emerald-50/70 hover:text-[#0E7850] flex items-center justify-between transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-gray-400" />
                              All {sprint.duration} Moves
                            </span>
                            <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#0E7850]/10 text-[#0E7850]">
                              PDF
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              generateSprintCurriculumDOC(sprint, buildOrderedMoves());
                              setCurriculumDownloadMenuOpen(false);
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-gray-700 hover:bg-blue-50/70 hover:text-blue-700 flex items-center justify-between transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-gray-400" />
                              All {sprint.duration} Moves
                            </span>
                            <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-blue-50 text-blue-600">
                              DOC
                            </span>
                          </button>
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
              </div>
            </div>
            <div className="flex overflow-x-auto gap-3 hide-scrollbar">
              {Array.from({ length: sprint.duration }, (_, i) => i + 1).map((day) => (
                <button
                  key={day}
                  onClick={() => handleSelectDay(day)}
                  title={`Move ${day}: Switch active editor workspace to curate lessons and action steps for Move ${day}.`}
                  className={`flex-shrink-0 flex flex-col items-center justify-center w-20 h-20 rounded-2xl border transition-all duration-300 relative ${selectedDay === day ? 'bg-primary border-primary text-white shadow-xl shadow-primary/20 scale-105' : 'bg-gray-50 border-gray-100 text-gray-400 hover:border-primary/30 hover:text-primary hover:bg-white'}`}
                >
                  {isDayComplete(day) && <div className={`absolute top-2 right-2 w-2 h-2 rounded-full ${selectedDay === day ? 'bg-white' : 'bg-primary'}`}></div>}
                  <span className="text-[10px] font-black uppercase tracking-tight">Move</span>
                  <span className="font-black text-2xl leading-none">{day}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 animate-fade-in" key={selectedDay}>
            {/* EDITOR COLUMN */}
            <div className="space-y-8">
                {/* Move's Insight Section */}
                <div className="space-y-2" id="tour-step-insight">
                    <div className="flex justify-between items-end gap-4">
                        <div className="flex flex-col gap-2">
                            <div className="flex items-center gap-3">
                                <label className={labelClasses}>Move's Insight</label>
                                <button
                                    type="button"
                                    onClick={() => setShowInsightHelpSheet(true)}
                                    className="text-gray-400 hover:text-[#0E7850] transition-colors p-0.5 rounded flex items-center justify-center cursor-pointer"
                                    title="How to use Move's Insight"
                                >
                                    <HelpCircle size={14} />
                                </button>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (window.confirm("Are you sure you want to delete Move's Insight content?")) {
                                            handleContentChange('lessonText', '');
                                        }
                                    }}
                                    className="p-1 px-2 bg-red-50 hover:bg-red-100 text-red-500 hover:text-red-700 rounded-lg border border-red-100 transition-all flex items-center gap-1 cursor-pointer text-[9px] font-black uppercase tracking-widest"
                                    title="Delete Move's Insight Lesson"
                                >
                                    <Trash2 size={11} />
                                    <span>Delete</span>
                                </button>
                            </div>
                        </div>
                        {canEditDirectly && (
                            <FormattingToolbar 
                                onFormat={(prefix, suffix) => {
                                    const textarea = lessonTextRef.current;
                                    if (!textarea) return;
                                    const start = textarea.selectionStart;
                                    const end = textarea.selectionEnd;
                                    const text = textarea.value;
                                    const before = text.substring(0, start);
                                    const selection = text.substring(start, end);
                                    const after = text.substring(end);
                                    const newValue = before + prefix + selection + suffix + after;
                                    handleContentChange('lessonText', newValue);
                                    setTimeout(() => {
                                        textarea.focus();
                                        textarea.setSelectionRange(start + prefix.length, end + prefix.length);
                                    }, 0);
                                }}
                            />
                        )}
                    </div>
                    {isAdmin && !isFoundational && originalSprint && (
                        <DiffHighlight 
                            label="Move's Insight" 
                            original={Array.isArray(originalSprint.dailyContent) ? originalSprint.dailyContent.find(c => c.day === selectedDay)?.lessonText : undefined} 
                            updated={currentContent.lessonText} 
                        />
                    )}
                    <textarea 
                        ref={lessonTextRef}
                        value={currentContent.lessonText || ''} 
                        onChange={e => handleContentChange('lessonText', e.target.value)} 
                        rows={8} 
                        className={editorInputClasses} 
                        placeholder="Coach curriculum goes here..." 
                    />
                </div>

                {/* Today's Action Steps Section */}
                <div className="space-y-4">
                    {setupView === 'mirror' ? (
                        <div className="space-y-6 bg-white border border-gray-100 rounded-[2rem] p-6 shadow-sm animate-fade-in">
                            {/* Mirror Report Header with Left Arrow and On/Off Toggle */}
                            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 pb-4 border-b border-gray-100">
                                <div className="flex items-center gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setSetupView('action')}
                                        className="p-2 bg-gray-50 text-gray-500 hover:bg-primary/10 hover:text-primary rounded-xl border border-gray-100 transition-all flex items-center justify-center shrink-0 cursor-pointer"
                                        title="Back to Today's Action"
                                    >
                                        <ArrowLeft size={16} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setShowMirrorPreview(true)}
                                        className="p-2 bg-amber-50 text-amber-600 hover:bg-amber-100/85 hover:text-amber-700 rounded-xl border border-amber-200 transition-all flex items-center justify-center shrink-0 cursor-pointer"
                                        title="Preview Participant Mirror Report Pop-up"
                                    >
                                        <Eye size={16} />
                                    </button>
                                    <div>
                                        <h3 className="text-sm font-black text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
                                            <BookOpen className="text-primary" size={16} />
                                            Rise Report Setup
                                        </h3>
                                        <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Configure Reflection Cards</p>
                                    </div>
                                </div>
                                
                                {/* On/Off Switch */}
                                <div className="flex items-center gap-3 bg-gray-50 px-4 py-2 rounded-2xl border border-gray-100">
                                    <span className={`text-[10px] font-black uppercase tracking-widest ${currentContent.mirrorActive ? 'text-emerald-500' : 'text-gray-400'}`}>
                                        {currentContent.mirrorActive ? 'ACTIVE' : 'INACTIVE'}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => handleContentChange('mirrorActive', !currentContent.mirrorActive)}
                                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                            currentContent.mirrorActive ? 'bg-emerald-500' : 'bg-gray-200'
                                        }`}
                                    >
                                        <span
                                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                                                currentContent.mirrorActive ? 'translate-x-5' : 'translate-x-0'
                                            }`}
                                        />
                                    </button>
                                </div>
                            </div>

                            {/* Blur container block when Not Active */}
                            <div className={`space-y-6 transition-all duration-300 ${!currentContent.mirrorActive ? 'blur-[1.5px] opacity-50 pointer-events-none select-none' : ''}`}>
                                {/* Intro note config */}
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest pl-1">
                                        Introduction Note
                                    </label>
                                    <textarea
                                        value={currentContent.mirrorIntro || ''}
                                        onChange={e => handleContentChange('mirrorIntro', e.target.value)}
                                        rows={3}
                                        className={editorInputClasses}
                                        placeholder="Enter intro text... e.g., 'Here is a mirror reflection of your insights today:'"
                                    />
                                </div>

                                {/* List questions for Framing and Paraphrase inputs */}
                                <div className="space-y-4">
                                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest pl-1 block mb-1">
                                        Frame Actions & Paraphrases
                                    </span>
                                    
                                    {(currentContent.taskPrompts || ['', '', '']).map((prompt, index) => {
                                        if (!prompt || !prompt.trim()) return null;
                                        const isStepDisabled = !!currentContent.mirrorDisabledSteps?.[index];
                                        return (
                                            <div key={index} className={`bg-gray-50/50 rounded-[2rem] p-5 border border-gray-100 space-y-4 transition-all duration-350 ${isStepDisabled ? 'opacity-70 bg-gray-100/50' : ''}`}>
                                                <div className="flex justify-between items-center">
                                                    <span className="text-[10px] font-black text-emerald-800 uppercase tracking-widest bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-500/10">
                                                        Step {index + 1} Question
                                                    </span>

                                                    {/* Individual step Mirror ON/OFF Switch */}
                                                    <div className="flex items-center gap-2">
                                                        <span className={`text-[9px] font-black uppercase tracking-widest ${!isStepDisabled ? 'text-emerald-500' : 'text-gray-400'}`}>
                                                            {!isStepDisabled ? 'Mirror ON' : 'Mirror OFF'}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const updatedDisabled = [...(currentContent.mirrorDisabledSteps || [])];
                                                                while (updatedDisabled.length <= index) updatedDisabled.push(false);
                                                                updatedDisabled[index] = !updatedDisabled[index];
                                                                handleContentChange('mirrorDisabledSteps', updatedDisabled);
                                                            }}
                                                            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                                                !isStepDisabled ? 'bg-emerald-500' : 'bg-gray-200'
                                                            }`}
                                                        >
                                                            <span
                                                                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                                                                    !isStepDisabled ? 'translate-x-4' : 'translate-x-0'
                                                                }`}
                                                            />
                                                        </button>
                                                    </div>
                                                </div>

                                                <div className="text-gray-700 bg-white border border-gray-100 p-4 rounded-2xl text-xs font-semibold leading-relaxed shadow-sm">
                                                    {prompt}
                                                </div>

                                                {/* Framing Input */}
                                                <div className={`space-y-1.5 transition-all duration-300 ${isStepDisabled ? 'opacity-40 pointer-events-none select-none' : ''}`}>
                                                    <label className="text-[9px] font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5 pl-1">
                                                        <span>Framing Statement</span>
                                                        <span className="text-gray-300 font-medium normal-case">(coins how the report is framed)</span>
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={currentContent.mirrorFraming?.[index] || ''}
                                                        onChange={e => {
                                                            const updatedFraming = [...(currentContent.mirrorFraming || [])];
                                                            while (updatedFraming.length <= index) updatedFraming.push('');
                                                            updatedFraming[index] = e.target.value;
                                                            handleContentChange('mirrorFraming', updatedFraming);
                                                        }}
                                                        className="w-full px-4 py-2.5 bg-white border border-gray-200 rounded-xl text-sm font-semibold focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none transition-all"
                                                        placeholder="e.g., You noted that..."
                                                        disabled={isStepDisabled}
                                                    />
                                                </div>
                                                {isStepDisabled && (
                                                    <p className="text-[9px] text-gray-400 font-bold uppercase tracking-wider pl-1.5 italic">
                                                        * This question will not be included in the participant's Rise Report.
                                                    </p>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Arrow back to action */}
                            <div className="pt-4 border-t border-gray-100 flex items-center">
                                <button
                                    type="button"
                                    onClick={() => setSetupView('action')}
                                    className="flex items-center gap-2 text-xs font-bold text-gray-400 hover:text-primary transition-colors duration-200 cursor-pointer pl-1"
                                >
                                    <ArrowLeft size={14} />
                                    <span>Back to Today's Action Steps</span>
                                </button>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="flex justify-between items-center sm:items-end gap-4">
                                <div className="flex flex-col gap-2">
                                    <div className="flex items-center gap-2">
                                        <label className={labelClasses}>Today's Action Steps</label>
                                        <button
                                            type="button"
                                            onClick={() => setShowActionHelpSheet(true)}
                                            className="text-gray-400 hover:text-[#0E7850] transition-colors p-0.5 rounded flex items-center justify-center cursor-pointer"
                                            title="How to use Today's Action Steps"
                                        >
                                            <HelpCircle size={14} />
                                        </button>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setShowClearActionConfirm(true)}
                                            className="p-1.5 rounded-xl bg-red-50 text-red-500 hover:bg-red-105 border border-red-150 shadow-xs hover:text-red-650 transition-all cursor-pointer flex items-center justify-center shrink-0"
                                            title="Clear Today's Action Steps content"
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setShowAdvancedActionModal(true)}
                                            className="h-8 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-650 hover:text-purple-750 border border-purple-150 px-2.5 transition-all flex items-center gap-1 shadow-xs shrink-0 cursor-pointer text-[10px] font-black uppercase tracking-wider"
                                            title="Smart setup: Paste bulk text and select strings to assign"
                                        >
                                            <Sparkles size={11} className="text-purple-500" />
                                            <span>Smart setup</span>
                                        </button>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 self-end mb-1">
                                    <span className="text-[9px] font-bold text-gray-300 uppercase tracking-widest">Min. 3 Steps</span>
                                </div>
                            </div>
                            
                            {isAdmin && !isFoundational && originalSprint && (
                        <DiffHighlight 
                            label="Today's Action Steps" 
                            original={Array.isArray(originalSprint.dailyContent) ? (originalSprint.dailyContent.find(c => c.day === selectedDay)?.taskPrompts || [originalSprint.dailyContent.find(c => c.day === selectedDay)?.taskPrompt]) : undefined} 
                            updated={currentContent.taskPrompts} 
                        />
                    )}
                    
                    <div className="space-y-4 relative">
                        {(currentContent.taskPrompts || ['', '', '']).map((_promptItem, index) => {
                            const rawPrompt = currentContent.taskPrompts?.[index] || '';
                            const rawInputType = currentContent.taskInputTypes?.[index] || 'text';
                            const rawPollOptions = currentContent.taskPollOptions?.[index] || '';
                            const stepVersions = parseStepVersions(rawPrompt);
                            const activeVerIdx = activeStepVersionMap[index] || 0;
                            const prompt = getStepVersionValue(rawPrompt, activeVerIdx);
                            const baseInputType = getStepVersionValue(rawInputType, 0, (rawInputType || 'text'));
                            const activeInputType = getStepVersionValue(rawInputType, activeVerIdx, baseInputType);
                            const isReceivingInputAllowed = activeInputType !== 'none' && activeInputType !== 'mark' && activeInputType !== 'note';
                            const isLinkedFromPrevious = isReceivingInputAllowed && (
                                (index > 0 && currentContent.taskLinkedToNext?.[index - 1]) ||
                                (Array.isArray(currentContent.taskLinkedSources?.[index]) && currentContent.taskLinkedSources[index].length > 0)
                            );

                            const placeholderVal = validateStepPlaceholders(prompt, index, currentContent.taskInputTypes || [], currentContent.taskPollOptions, Number(currentContent.day || selectedDay || 1), sprint?.dailyContent);
                            return (
                                <div key={index} className="group relative" id={index === 0 ? "tour-step-action-steps" : undefined}>
                                    <div className="absolute -left-10 top-6 w-8 h-8 rounded-full bg-gray-50 border border-gray-100 flex items-center justify-center text-[10px] font-black text-gray-300 group-focus-within:bg-primary/10 group-focus-within:text-primary transition-all z-10">
                                        {index + 1}
                                        {placeholderVal.hasPlaceholders && (
                                            <span className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full ring-2 ring-white ${placeholderVal.isValid ? 'bg-red-500 animate-pulse' : 'bg-red-600 animate-ping'}`} />
                                        )}
                                    </div>
                                    <div className="flex gap-2 items-start relative z-20">
                                        <div className="flex-1 space-y-2">
                                            {/* Prominent numbering inline badge with + 1 2 sub-context step versioning */}
                                            <div className="flex items-center gap-2 mb-2 flex-wrap">
                                                <span className="text-xs font-black bg-primary/10 text-primary px-3 py-1.5 rounded-lg flex items-center gap-1">
                                                    Action Step {index + 1}
                                                </span>

                                                {/* Sub-context version tabs: + 1 2 3 */}
                                                <div className="flex items-center gap-1 bg-gray-100 p-0.5 rounded-lg border border-gray-200">
                                                    {stepVersions.map((_, vIdx) => (
                                                        <button
                                                            key={vIdx}
                                                            type="button"
                                                            onClick={() => setActiveStepVersionMap(prev => ({ ...prev, [index]: vIdx }))}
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
                                                            const newVersions = [...stepVersions, ''];
                                                            const newVerIdx = newVersions.length - 1;
                                                            setActiveStepVersionMap(prev => ({ ...prev, [index]: newVerIdx }));
                                                            handleTaskPromptChange(index, serializeStepVersions(newVersions));

                                                            // Also initialize/sync taskInputTypes for new version index
                                                            const types = [...(currentContent.taskInputTypes || [])];
                                                            while (types.length <= index) types.push('text');
                                                            const rawType = types[index] || 'text';
                                                            const baseType = getStepVersionValue(rawType, 0, 'text');
                                                            types[index] = updateStepVersionValue(rawType, newVerIdx, baseType) as any;
                                                            updateCurrentContentField('taskInputTypes', types);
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
                                                                    const pollIdx = findNearestPrecedingPoll(currentContent, index);
                                                                    if (pollIdx === -1) {
                                                                        alert("No preceding poll step found to auto-populate options from.");
                                                                        return;
                                                                    }
                                                                    const pollOpts = getAllStepPollOptions(currentContent, pollIdx);
                                                                    if (!pollOpts || pollOpts.length === 0) {
                                                                        alert("Preceding step has no poll options configured.");
                                                                        return;
                                                                    }
                                                                    const allRawPrompt = currentContent.taskPrompts?.[index] || '';
                                                                    const hasH = /\{[^}]+\s+h\}/i.test(allRawPrompt);

                                                                    const generatedVersions = pollOpts.map((_, oIdx) => {
                                                                        return `{Step ${pollIdx + 1} Op ${oIdx + 1}${hasH ? ' h' : ''}}`;
                                                                    });
                                                                    const newVersions = [...stepVersions, ...generatedVersions];
                                                                    const newTargetIdx = stepVersions.length;
                                                                    setActiveStepVersionMap(prev => ({ ...prev, [index]: newTargetIdx }));
                                                                    handleTaskPromptChange(index, serializeStepVersions(newVersions));

                                                                    const types = [...(currentContent.taskInputTypes || [])];
                                                                    while (types.length <= index) types.push('text');
                                                                    const rawType = types[index] || 'text';
                                                                    const baseType = getStepVersionValue(rawType, 0, 'text');
                                                                    const newTypesArr = pollOpts.map(() => baseType);
                                                                    types[index] = serializeStepVersions(newTypesArr) as any;
                                                                    updateCurrentContentField('taskInputTypes', types);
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
                                                                    const removeVerFromRaw = (rawStr?: string | null) => {
                                                                        const vers = parseStepVersions(rawStr);
                                                                        if (vers.length <= 1) return vers[0] || '';
                                                                        const filtered = vers.filter((_, vIdx) => vIdx !== activeVerIdx);
                                                                        return serializeStepVersions(filtered);
                                                                    };

                                                                    const newVersions = stepVersions.filter((_, vIdx) => vIdx !== activeVerIdx);
                                                                    const newVerIdx = Math.max(0, activeVerIdx - 1);
                                                                    setActiveStepVersionMap(prev => ({ ...prev, [index]: newVerIdx }));
                                                                    handleTaskPromptChange(index, serializeStepVersions(newVersions));

                                                                    const types = [...(currentContent.taskInputTypes || [])];
                                                                    if (types[index] !== undefined) {
                                                                        types[index] = removeVerFromRaw(types[index]) as any;
                                                                        updateCurrentContentField('taskInputTypes', types);
                                                                    }

                                                                    const opts = [...(currentContent.taskPollOptions || [])];
                                                                    if (opts[index] !== undefined) {
                                                                        opts[index] = removeVerFromRaw(opts[index]);
                                                                        updateCurrentContentField('taskPollOptions', opts);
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

                                                {placeholderVal.hasPlaceholders && placeholderVal.isValid && (
                                                    <span className="text-[10px] font-black text-red-600 bg-red-50 border border-red-200 px-2.5 py-1 rounded-md flex items-center gap-1.5 shadow-xs" title={`Dynamic text logic linked to Step ${placeholderVal.validStepLabels?.join(', ') || placeholderVal.validStepRefs.join(', ')}`}>
                                                        <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0"></span>
                                                        <span>Dynamic Logic (Step {placeholderVal.validStepLabels?.join(', ') || placeholderVal.validStepRefs.join(', ')})</span>
                                                    </span>
                                                )}
                                                {placeholderVal.hasPlaceholders && !placeholderVal.isValid && (
                                                    <span className="text-[10px] font-black text-red-700 bg-red-100 border border-red-300 px-2.5 py-1 rounded-md flex items-center gap-1.5 shadow-xs" title={placeholderVal.errorMsg}>
                                                        <span className="w-2.5 h-2.5 rounded-full bg-red-600 ring-2 ring-red-300 animate-ping shrink-0"></span>
                                                        <span>🔴 Error: Invalid Logic Placeholder</span>
                                                    </span>
                                                )}
                                            </div>

                                            <textarea 
                                                value={prompt} 
                                                onChange={e => handleTaskPromptChange(index, updateStepVersionValue(rawPrompt, activeVerIdx, e.target.value))} 
                                                rows={2} 
                                                className={promptInputClasses} 
                                                placeholder={`Action Step ${index + 1}...`} 
                                            />

                                            {/* Poll to Tag Sub-Step Assignment (1.1, 1.2, 1.3...) */}
                                            {(() => {
                                                const pollIdx = findNearestPrecedingPoll(currentContent, index);
                                                if (pollIdx === -1) return null;
                                                const pollOpts = getAllStepPollOptions(currentContent, pollIdx);
                                                if (!pollOpts || pollOpts.length === 0) return null;

                                                return (
                                                    <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-xl space-y-2 text-left animate-fade-in mt-2">
                                                        <div className="text-[10px] font-black text-purple-900 uppercase tracking-widest flex items-center gap-1.5">
                                                            <span>🏷️ Received Poll Option Tags & Sub-Step Assignments (Step {index + 1}.1, .{index + 1}.2, .{index + 1}.3...):</span>
                                                        </div>
                                                        <p className="text-[11px] text-gray-600 font-medium">
                                                            Click any tag below to assign it to sub-step version {index + 1}.{activeVerIdx + 1} (or switch version).
                                                        </p>
                                                        <div className="flex flex-wrap gap-2 pt-1">
                                                            {pollOpts.map((opt, optIdx) => {
                                                                const isAssigned = activeVerIdx === optIdx;
                                                                return (
                                                                    <button
                                                                        key={optIdx}
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setActiveStepVersionMap(prev => ({ ...prev, [index]: optIdx }));
                                                                            const vers = parseStepVersions(rawPrompt);
                                                                            while (vers.length <= optIdx) vers.push('');
                                                                            handleTaskPromptChange(index, serializeStepVersions(vers));
                                                                        }}
                                                                        className={`px-3 py-1.5 text-xs font-black rounded-lg border transition-all cursor-pointer flex items-center gap-2 ${
                                                                            isAssigned 
                                                                                ? 'bg-purple-700 text-white border-purple-700 shadow-sm ring-2 ring-purple-300' 
                                                                                : 'bg-white text-gray-700 border-purple-200 hover:bg-purple-100/60'
                                                                        }`}
                                                                    >
                                                                        <span>🏷️ {opt}</span>
                                                                        <span className={`text-[9px] px-1.5 py-0.5 rounded ${isAssigned ? 'bg-purple-900 text-purple-100' : 'bg-gray-100 text-gray-600'}`}>
                                                                            Sub-step {index + 1}.{optIdx + 1} {isAssigned ? '(Active)' : ''}
                                                                        </span>
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                );
                                            })()}

                                            {placeholderVal.hasPlaceholders && placeholderVal.isValid && (
                                                <div className="p-3 bg-red-50/80 border border-red-200/80 rounded-xl text-xs text-red-800 font-semibold flex flex-col gap-2 mt-2 animate-fade-in shadow-2xs">
                                                    <div className="flex items-center gap-2">
                                                        <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0"></span>
                                                        <span>
                                                            <strong>Dynamic Logic Active:</strong> Placeholder <code className="bg-white px-1.5 py-0.5 rounded border border-red-200 text-red-700 font-mono text-[11px]">{(placeholderVal.validStepLabels || placeholderVal.validStepRefs.map(n => `Step ${n}`)).map(s => `{${s}}`).join(', ')}</code> will expand into choice(s) collected from Step {placeholderVal.validStepLabels?.map(l => l.replace(/^(?:D\d+\s+)?Step\s*/i, '')).join(', ') || placeholderVal.validStepRefs.join(', ')}.
                                                        </span>
                                                    </div>

                                                    {placeholderVal.placeholderDetails && placeholderVal.placeholderDetails.length > 0 && (
                                                        <div className="flex flex-col gap-2 pt-2 border-t border-red-200/60">
                                                            {placeholderVal.placeholderDetails.map((detail, dIdx) => (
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
                                                                                const newPrompt = togglePlaceholderMode(prompt, detail.stepNum, 'normal');
                                                                                handleTaskPromptChange(index, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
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
                                                                                const newPrompt = togglePlaceholderMode(prompt, detail.stepNum, 'sentence');
                                                                                handleTaskPromptChange(index, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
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
                                                                                const newPrompt = togglePlaceholderMode(prompt, detail.stepNum, 'list');
                                                                                handleTaskPromptChange(index, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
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
                                                                                const newPrompt = togglePlaceholderMode(prompt, detail.stepNum, 'main');
                                                                                handleTaskPromptChange(index, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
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
                                                                                const newPrompt = togglePlaceholderMode(prompt, detail.stepNum, 'hide');
                                                                                handleTaskPromptChange(index, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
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
                                                                                        const selectedKey = String(val);
                                                                                        const allFields = getMetadataFields();
                                                                                        const fieldDef = allFields.find(f => f.key === selectedKey);
                                                                                        const newPrompt = updateMetadataTokenInPrompt(prompt, detail.token, {
                                                                                            fieldKey: selectedKey,
                                                                                            fieldLabel: fieldDef?.label || (selectedKey ? selectedKey : ''),
                                                                                            mode: detail.metadataMode || 'receive',
                                                                                            formatMode: detail.mode
                                                                                        });
                                                                                        handleTaskPromptChange(index, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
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
                                                                                        const selectedMode = String(val) as 'save' | 'receive';
                                                                                        const newPrompt = updateMetadataTokenInPrompt(prompt, detail.token, {
                                                                                            fieldKey: detail.metadataFieldKey,
                                                                                            fieldLabel: detail.metadataFieldLabel,
                                                                                            mode: selectedMode,
                                                                                            formatMode: detail.mode
                                                                                        });
                                                                                        handleTaskPromptChange(index, updateStepVersionValue(rawPrompt, activeVerIdx, newPrompt));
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
                                                                                    [sprint, ...allCatalogSprints].filter(Boolean)
                                                                                );
                                                                                const isPrerequisiteOn = !!currentContent.taskPrerequisiteEnabled?.[index];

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
                                                                                                            const nextEnabled = [...(currentContent.taskPrerequisiteEnabled || [])];
                                                                                                            while (nextEnabled.length <= index) nextEnabled.push(false);
                                                                                                            nextEnabled[index] = !nextEnabled[index];
                                                                                                            updateCurrentContentField('taskPrerequisiteEnabled', nextEnabled);

                                                                                                            const nextConfigs = [...(currentContent.taskPrerequisiteConfigs || [])];
                                                                                                            while (nextConfigs.length <= index) nextConfigs.push(null);
                                                                                                            nextConfigs[index] = nextEnabled[index] ? sourceStepConfig : null;
                                                                                                            updateCurrentContentField('taskPrerequisiteConfigs', nextConfigs);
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
                                            {placeholderVal.hasPlaceholders && !placeholderVal.isValid && (
                                                <div className="p-3 bg-red-100/90 border border-red-300 rounded-xl text-xs text-red-900 font-bold flex items-center gap-2 mt-2 animate-shake shadow-xs">
                                                    <span className="text-base leading-none">🔴</span>
                                                    <span>{placeholderVal.errorMsg}</span>
                                                </div>
                                            )}
                                            <div className="flex flex-col gap-2 mt-2.5 pt-2 border-t border-gray-100" id={index === 0 ? "tour-step-input-type" : undefined}>
                                                {/* Top Row: Input Type + Specific Input Type buttons */}
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <label className="text-[8px] font-bold text-gray-400 uppercase tracking-wider shrink-0 leading-tight">Input<br />Type</label>
                                                        <div className="flex items-center gap-1">
                                                            <div className="flex p-0.5 bg-gray-100 rounded-lg">
                                                                <button 
                                                                    type="button"
                                                                    onClick={() => handleTaskPromptTypeChange(index, 'text')}
                                                                    className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${(!activeInputType || activeInputType === 'text') ? 'bg-white text-primary shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                                                    title="Text Input: Instructs the participant to enter a freeform text response or reflection."
                                                                >
                                                                    Text
                                                                </button>
                                                                <button 
                                                                    type="button"
                                                                    onClick={() => handleTaskPromptTypeChange(index, 'tags')}
                                                                    className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${activeInputType === 'tags' ? 'bg-white text-primary shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                                                    title="Tags Input: Participants select multi-choice labels/tags to categorize their state or choices."
                                                                >
                                                                    Tags
                                                                </button>
                                                                <button 
                                                                    type="button"
                                                                    onClick={() => handleTaskPromptTypeChange(index, 'poll')}
                                                                    className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${activeInputType === 'poll' ? 'bg-white text-primary shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                                                    title="Poll Input: A multiple-choice poll. Standard polls use static choices; linked follow-ups use dynamic tags chosen earlier."
                                                                >
                                                                    Poll
                                                                </button>
                                                                <button 
                                                                    type="button"
                                                                    onClick={() => handleTaskPromptTypeChange(index, 'mark')}
                                                                    className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${activeInputType === 'mark' ? 'bg-white text-primary shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                                                    title="Mark Complete Input: A simple checklist item that participants can mark as finished once they execute the action step."
                                                                >
                                                                    Mark
                                                                </button>
                                                                <button 
                                                                    type="button"
                                                                    onClick={() => handleTaskPromptTypeChange(index, 'none')}
                                                                    className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${activeInputType === 'none' ? 'bg-white text-primary shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                                                    title="None: Action step with no input field — participants simply read and press next."
                                                                >
                                                                    None
                                                                </button>
                                                            </div>
                                                            {(() => {
                                                                const precedingTagSteps = (currentContent.taskInputTypes || [])
                                                                    .map((type, idx) => {
                                                                        const rawType = String(type || '');
                                                                        const isPoll = isStepOrSubStepPoll(rawType);
                                                                        const isTags = rawType.includes('tags');
                                                                        let resolvedType = 'text';
                                                                        if (isPoll) resolvedType = 'poll';
                                                                        else if (isTags) resolvedType = 'tags';
                                                                        return { type: resolvedType, rawType, idx };
                                                                    })
                                                                    .filter(item => item.idx < index);
                                                                
                                                                const precedingDaysSteps = getPrecedingDaysTagSteps();
                                                                const nextStepRawType = index + 1 < (currentContent.taskPrompts?.length || 0) ? (currentContent.taskInputTypes?.[index + 1] || 'text') : null;
                                                                const nextStepEffType = nextStepRawType ? getStepVersionValue(nextStepRawType, 0, 'text') : null;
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
																const showPollBranchLink = (currentContent.taskInputTypes || []).map((type, idx) => ({ type, idx })).filter(item => item.idx < index && (isStepOrSubStepPoll(item.type) || (item.idx === 0 && (!currentContent.taskInputTypes || currentContent.taskInputTypes.length === 0)))).length > 0;
																const currentPollLink = currentContent.taskPollOptionLinks?.[index];
                                                                
                                                                const hasSelectedSources = (currentContent.taskLinkedSources?.[index]?.length || 0) > 0;

                                                                return (
                                                                    <div className="flex items-center gap-1.5 ml-2" id={index === 0 ? "tour-step-dynamic-logic" : undefined}>
                                                                        {showSingleLink && (
                                                                            <button 
                                                                                type="button"
                                                                                onClick={() => handleToggleLinkToNext(index)}
                                                                                title={currentContent.taskLinkedToNext?.[index] ? "Link Active: This step is linked to dynamically populate choices or follow-ups for the exact next step. Click to disconnect." : "Link Step: Link this step to feed its selected tags/options as active choices or follow-ups for the exact next question."}
                                                                                className={`p-1.5 rounded-md transition-all flex items-center justify-center ${currentContent.taskLinkedToNext?.[index] ? 'bg-primary text-white shadow-sm' : 'bg-gray-100 text-gray-400 hover:text-gray-600'}`}
                                                                            >
                                                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" /></svg>
                                                                            </button>
                                                                        )}
                                                                        {showTagLink && (
                                                                            <button 
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    if (activeLinkSelectorIndex === index && activeLinkSelectorType === 'tag') {
                                                                                        setActiveLinkSelectorIndex(null);
                                                                                    } else {
                                                                                        setActiveLinkSelectorIndex(index);
                                                                                        setActiveLinkSelectorType('tag');
                                                                                    }
                                                                                }}
                                                                                title={
                                                                                    activeInputType === 'poll'
                                                                                        ? (hasSelectedSources ? `Connected to ${currentContent.taskLinkedSources?.[index]?.length} preceding poll step(s). Click to configure or link more dynamic poll source questions.` : "Link Poll Sources: Pull selected options from previous poll steps to populate this question dynamically.")
                                                                                        : (hasSelectedSources ? `Connected to ${currentContent.taskLinkedSources?.[index]?.length} preceding tag step(s). Click to configure or link more dynamic tag source questions.` : "Link Tag Sources: Pull selected tags from previous tag steps to populate this question dynamically.")
                                                                                }
                                                                                className={`p-1.5 rounded-md transition-all flex items-center justify-center ${activeLinkSelectorIndex === index && activeLinkSelectorType === 'tag' ? 'bg-primary text-white shadow-sm ring-2 ring-primary/20' : hasSelectedSources ? 'bg-primary/20 text-primary border border-primary/30 font-bold' : 'bg-gray-100 text-gray-400 hover:text-gray-600'}`}
                                                                            >
                                                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M6 20h.01M21 12.1a1 1 0 01-.29.7l-7 7a1 1 0 01-1.4 0l-7-7A1 1 0 015 12.1V5a2 2 0 012-2h7.1a1 1 0 01.7.3l7 7a1 1 0 01.29.7z" />
                                                                                </svg>
                                                                                {hasSelectedSources && (
                                                                                    <span className="ml-1 text-[10px] font-black bg-primary text-white rounded-full px-1 min-w-[14px]">
                                                                                        {currentContent.taskLinkedSources?.[index]?.length}
                                                                                    </span>
                                                                                )}
                                                                            </button>
                                                                        )}
                                                                        {showTextLink && (
                                                                            <button 
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    if (activeLinkSelectorIndex === index && activeLinkSelectorType === 'text') {
                                                                                        setActiveLinkSelectorIndex(null);
                                                                                    } else {
                                                                                        setActiveLinkSelectorIndex(index);
                                                                                        setActiveLinkSelectorType('text');
                                                                                    }
                                                                                }}
                                                                                title={hasSelectedSources ? `Connected to ${currentContent.taskLinkedSources?.[index]?.length} preceding step(s). Click to configure or link more text source questions.` : "Text to Text Link: Pull responses from previous text steps to auto-spread/fill this question."}
                                                                                className={`p-1.5 rounded-md transition-all flex items-center justify-center ${activeLinkSelectorIndex === index && activeLinkSelectorType === 'text' ? 'bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-500/20' : hasSelectedSources ? 'bg-emerald-50 text-emerald-600 border border-emerald-200 font-bold' : 'bg-emerald-50/50 text-emerald-500 border border-emerald-100 hover:bg-emerald-100/80 hover:text-emerald-600'}`}
                                                                            >
                                                                                <TypeIcon className="w-4 h-4" />
                                                                                {hasSelectedSources && (
                                                                                    <span className="ml-1 text-[10px] font-black bg-emerald-600 text-white rounded-full px-1 min-w-[14px]">
                                                                                        {currentContent.taskLinkedSources?.[index]?.length}
                                                                                    </span>
                                                                                )}
                                                                            </button>
                                                                        )}
                                                                        
                                                                        {(activeInputType === 'poll' || isStepOrSubStepPoll(activeInputType)) && (
                                                                            <button 
                                                                                type="button"
                                                                                onClick={() => handleTogglePollArrange(index)}
                                                                                title={currentContent.taskPollArrange?.[index] ? "Arrange Poll Active: In Sprint View, participants drag options up/down to reposition and rank them. Click to disable." : "Arrange Poll: In Sprint View, participants drag options up/down to reposition and rank them."}
                                                                                className={`p-1.5 rounded-md transition-all flex items-center justify-center ${currentContent.taskPollArrange?.[index] ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-200' : 'bg-gray-100 text-gray-400 hover:text-gray-600'}`}
                                                                            >
                                                                                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                                                    <polyline points="7 15 12 20 17 15" />
                                                                                    <polyline points="7 9 12 4 17 9" />
                                                                                    <line x1="12" y1="4" x2="12" y2="20" />
                                                                                </svg>
                                                                                {currentContent.taskPollArrange?.[index] && (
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
                                                                    const currentLabels = currentContent.taskMultiTextLabels?.[index];
                                                                    if (!currentLabels || currentLabels.length === 0) {
                                                                        const connectedTags = getAvailableConnectedTags(index);
                                                                        const labelsToUse = connectedTags.length > 0 ? connectedTags : ['Label 1'];
                                                                        handleTaskMultiTextLabelsChange(index, labelsToUse);
                                                                    } else {
                                                                        handleTaskMultiTextLabelsChange(index, null as any);
                                                                    }
                                                                }}
                                                                className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(currentContent.taskMultiTextLabels?.[index] && currentContent.taskMultiTextLabels[index].length > 0) ? 'bg-primary/10 text-primary border border-primary/20 shadow-sm' : 'text-gray-400 hover:text-primary hover:bg-primary/5'}`}
                                                                title="Multi Text Option: Add multiple labeled text inputs for participants to answer contextually."
                                                            >
                                                                {(currentContent.taskMultiTextLabels?.[index] && currentContent.taskMultiTextLabels[index].length > 0) ? (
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
                                                        {(!activeInputType || activeInputType === 'text') && (!currentContent.taskMultiTextLabels?.[index] || currentContent.taskMultiTextLabels[index].filter((l: any) => l && String(l).trim()).length === 0) && (
                                                            <button 
                                                                type="button"
                                                                onClick={() => {
                                                                    const currentFill = currentContent.taskFills?.[index];
                                                                    if (currentFill === undefined || currentFill === null) {
                                                                        handleTaskFillChange(index, '');
                                                                    } else {
                                                                        const newFills = [...(currentContent.taskFills || [])];
                                                                        newFills[index] = null as any;
                                                                        handleContentChange('taskFills', newFills);
                                                                    }
                                                                }}
                                                                className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(currentContent.taskFills?.[index] !== undefined && currentContent.taskFills?.[index] !== null) ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-xs' : 'text-gray-400 hover:text-primary hover:bg-primary/5'}`}
                                                                title="Fill Option: Pre-fill the participant's text input with pre-written text or prior responses (e.g. m1 step 3 op 1) so they can edit and continue."
                                                            >
                                                                {(currentContent.taskFills?.[index] !== undefined && currentContent.taskFills?.[index] !== null) ? (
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
                                                                ? currentContent.taskSpread?.[index] !== false
                                                                : currentContent.taskSpread?.[index] === true;
                                                            const spreadLabel = isTagSpreadMode ? 'Tag Spread' : 'Text Spread';
                                                            const spreadTitle = isTagSpreadMode
                                                                ? 'Tag Spread: Brings items from the previous linked step into a tag input to edit, remove, or add tags.'
                                                                : 'Text Spread: Brings text from the previous linked step into a text input to edit or expand.';
                                                            return (
                                                                <button 
                                                                    type="button" 
                                                                    onClick={() => handleToggleSpread(index)}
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

                                                {/* Bottom Row (Horizontal Line Below): Hint, Footnote, Video + Delete action */}
                                                <div className="flex items-center justify-between pt-1.5 border-t border-gray-100">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <button 
                                                            type="button" 
                                                            onClick={() => {
                                                                const currentHint = currentContent.taskHints?.[index];
                                                                if (currentHint === undefined || currentHint === null) {
                                                                    handleTaskHintChange(index, '');
                                                                } else {
                                                                    // Toggle - if it exists we can just show/hide the input
                                                                    // but here it's always visible if it's not undefined
                                                                }
                                                            }}
                                                            className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(currentContent.taskHints?.[index] !== undefined && currentContent.taskHints?.[index] !== null) ? 'bg-amber-50 text-amber-600 border border-amber-100' : 'text-gray-400 hover:text-primary hover:bg-primary/5'}`}
                                                            title="Hint Option: Toggle an optional expandable hint or helper prompt to guide the participant if they get stuck."
                                                        >
                                                            {(currentContent.taskHints?.[index] !== undefined && currentContent.taskHints?.[index] !== null) ? (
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
                                                                const currentFootnote = currentContent.taskFootnotes?.[index];
                                                                if (currentFootnote === undefined || currentFootnote === null) {
                                                                    handleTaskFootnoteChange(index, '');
                                                                } else {
                                                                    // Toggle
                                                                }
                                                            }}
                                                            className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(currentContent.taskFootnotes?.[index] !== undefined && currentContent.taskFootnotes?.[index] !== null) ? 'bg-indigo-50 text-indigo-600 border border-indigo-100' : 'text-gray-400 hover:text-primary hover:bg-primary/5'}`}
                                                            title="Footnote Option: Add normal text that appears just below the question step."
                                                        >
                                                            {(currentContent.taskFootnotes?.[index] !== undefined && currentContent.taskFootnotes?.[index] !== null) ? (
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
                                                                const currentAskAi = currentContent.taskAskAis?.[index];
                                                                if (currentAskAi === undefined || currentAskAi === null) {
                                                                    handleTaskAskAiChange(index, '');
                                                                }
                                                            }}
                                                            className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(currentContent.taskAskAis?.[index] !== undefined && currentContent.taskAskAis?.[index] !== null) ? 'bg-purple-50 text-purple-600 border border-purple-200' : 'text-gray-400 hover:text-purple-600 hover:bg-purple-50/50'}`}
                                                            title="Ask AI Option: Enable Ask AI assistance for participants on this action step with optional custom context."
                                                        >
                                                            {(currentContent.taskAskAis?.[index] !== undefined && currentContent.taskAskAis?.[index] !== null) ? (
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
                                                                const currentResearch = currentContent.taskResearchPrompts?.[index];
                                                                if (currentResearch === undefined || currentResearch === null) {
                                                                    handleTaskResearchPromptChange(index, '');
                                                                } else {
                                                                    handleTaskResearchPromptChange(index, null);
                                                                }
                                                            }}
                                                            className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(currentContent.taskResearchPrompts?.[index] !== undefined && currentContent.taskResearchPrompts?.[index] !== null) ? 'bg-sky-50 text-sky-700 border border-sky-200 shadow-xs' : 'text-gray-400 hover:text-sky-600 hover:bg-sky-50/50'}`}
                                                            title="Research Option: Toggle a Copy Research Prompt button for participants right before their input."
                                                        >
                                                            {(currentContent.taskResearchPrompts?.[index] !== undefined && currentContent.taskResearchPrompts?.[index] !== null) ? (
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
                                                                const currentVideo = currentContent.taskVideos?.[index];
                                                                if (currentVideo === undefined || currentVideo === null) {
                                                                    handleTaskVideoChange(index, { url: '', start: '', end: '' });
                                                                }
                                                            }}
                                                            className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(currentContent.taskVideos?.[index] !== undefined && currentContent.taskVideos?.[index] !== null) ? 'bg-red-50 text-red-600 border border-red-100' : 'text-gray-400 hover:text-red-600 hover:bg-red-50/50'}`}
                                                            title="YouTube Video: Attach a YouTube video to this action step with custom start and end points."
                                                        >
                                                            {(currentContent.taskVideos?.[index] !== undefined && currentContent.taskVideos?.[index] !== null) ? (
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
                                                                const isCurrentlyEnabled = !!currentContent.taskMetadataEnabled?.[index];
                                                                const nextEnabled = [...(currentContent.taskMetadataEnabled || [])];
                                                                while (nextEnabled.length <= index) nextEnabled.push(false);
                                                                nextEnabled[index] = !isCurrentlyEnabled;
                                                                updateCurrentContentField('taskMetadataEnabled', nextEnabled);

                                                                const nextConfigs = [...(currentContent.taskMetadataConfigs || [])];
                                                                while (nextConfigs.length <= index) nextConfigs.push(null);
                                                                if (!isCurrentlyEnabled && !nextConfigs[index]) {
                                                                    nextConfigs[index] = { attribute: 'primary_goal', mode: 'receive' };
                                                                }
                                                                updateCurrentContentField('taskMetadataConfigs', nextConfigs);
                                                            }}
                                                            className={`flex items-center gap-1.5 pl-3 pr-2 py-1 text-xs font-bold rounded-lg transition-all ${(currentContent.taskMetadataEnabled?.[index]) ? 'bg-purple-50 text-purple-700 border border-purple-200 shadow-xs' : 'text-gray-400 hover:text-purple-600 hover:bg-purple-50/50'}`}
                                                            title="Metadata Option: Configure dynamic metadata attribute receive or send (save) on this action step. When receive is on for a poll, displays as a poll option."
                                                        >
                                                            {(currentContent.taskMetadataEnabled?.[index]) ? (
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

                                                    {(currentContent.taskPrompts?.length || 3) > 1 && (
                                                        <button 
                                                            type="button"
                                                            onClick={() => {
                                                                if (prompt && prompt.trim() !== "") {
                                                                    setConfirmDeleteIndex(index);
                                                                } else {
                                                                    removeTaskPrompt(index);
                                                                }
                                                            }}
                                                            className="p-1 px-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50/50 rounded-lg transition-colors flex items-center justify-center ml-1"
                                                            title="Remove Step: Permanently delete this action step from today's active curriculum list."
                                                        >
                                                            <Trash2 size={13} strokeWidth={2} />
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                            {/* Multi-Link selector interface */}
                                            {(() => {
                                                const rawPrecedingSteps = (currentContent.taskInputTypes || [])
                                                    .map((type, idx) => {
                                                        const rawType = String(type || '');
                                                        const isPoll = isStepOrSubStepPoll(rawType);
                                                        const isTags = rawType.includes('tags');
                                                        const isMarkOrNone = rawType === 'mark' || rawType === 'none' || rawType === 'note';
                                                        let resolvedType = 'text';
                                                        if (isPoll) resolvedType = 'poll';
                                                        else if (isTags) resolvedType = 'tags';
                                                        else if (isMarkOrNone) resolvedType = rawType;
                                                        const rawPrompt = currentContent.taskPrompts?.[idx] || (idx === 0 ? currentContent.taskPrompt : '') || `Step ${idx + 1}`;
                                                        const pVersions = parseStepVersions(rawPrompt);
                                                        return {
                                                            type: resolvedType,
                                                            rawType,
                                                            idx,
                                                            subStepsCount: pVersions.length,
                                                            prompt: pVersions[0] || rawPrompt
                                                        };
                                                    })
                                                    .filter(item => item.idx < index);
                                                
                                                const rawPrecedingDaysSteps = getPrecedingDaysTagSteps();

                                                const isTargetPoll = activeInputType === 'poll' || activeLinkSelectorType === 'poll';
                                                const isTargetTag = activeInputType === 'tags' && activeLinkSelectorType === 'tag';

                                                const precedingTagSteps = rawPrecedingSteps.filter(item => {
                                                    if (isTargetPoll) {
                                                        return item.type === 'poll' || isStepOrSubStepPoll(item.rawType) || item.type === 'tags';
                                                    } else if (isTargetTag) {
                                                        return item.type === 'tags' || item.type === 'poll' || isStepOrSubStepPoll(item.rawType);
                                                    } else {
                                                        return item.type === 'text' || item.type === 'tags' || item.type === 'poll' || isStepOrSubStepPoll(item.rawType);
                                                    }
                                                });

                                                const precedingDaysSteps = rawPrecedingDaysSteps.filter(item => {
                                                    if (isTargetPoll) {
                                                        return item.type === 'poll' || item.type === 'tags';
                                                    } else if (isTargetTag) {
                                                        return item.type === 'tags' || item.type === 'poll';
                                                    } else {
                                                        return item.type === 'text' || item.type === 'tags' || item.type === 'poll';
                                                    }
                                                });

                                                const showSelector = isReceivingInputAllowed && activeLinkSelectorIndex === index && (precedingTagSteps.length > 0 || precedingDaysSteps.length > 0);
                                                
                                                if (showSelector) {
                                                    const yesterdayNum = selectedDay - 1;
                                                    const yesterdaySteps = precedingDaysSteps.filter(s => s.day === yesterdayNum);
                                                    const earlierSteps = precedingDaysSteps.filter(s => s.day < yesterdayNum);
                                                    const hasEarlier = earlierSteps.length > 0;
                                                    const isEarlierExpanded = !expandedStepEarlierDays || !expandedStepEarlierDays[index] ? false : expandedStepEarlierDays[index];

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
                                                                {((currentContent.taskLinkedSources?.[index]?.length || 0) > 0) && (
                                                                    <button 
                                                                        type="button" 
                                                                        onClick={() => handleClearSourceLinks(index)}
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

                                                            {/* Same day steps */}
                                                            {precedingTagSteps.length > 0 && (
                                                                <div className="space-y-1.5">
                                                                    <div className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Today's Preceding Steps:</div>
                                                                    <div className="flex flex-wrap gap-2">
                                                                        {precedingTagSteps.map(step => {
                                                                            const isLinked = currentContent.taskLinkedSources?.[index]?.includes(step.idx);
                                                                            return (
                                                                                <button
                                                                                    key={step.idx}
                                                                                    type="button"
                                                                                    onClick={() => handleToggleSourceLink(index, step.idx)}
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
                                                                            const isLinked = currentContent.taskLinkedSources?.[index]?.includes(encodedVal);
                                                                            return (
                                                                                <button
                                                                                    key={`prev-${step.day}-${step.stepIdx}`}
                                                                                    type="button"
                                                                                    onClick={() => handleToggleSourceLink(index, encodedVal)}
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

                                                            {/* Earlier steps */}
                                                            {hasEarlier && (
                                                                <div className="pt-1.5 border-t border-gray-200/50">
                                                                    {!isEarlierExpanded ? (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setExpandedStepEarlierDays(prev => ({ ...prev, [index]: true }))}
                                                                            className="text-[10px] font-bold text-primary hover:underline flex items-center gap-1"
                                                                        >
                                                                            ... show more previous moves
                                                                        </button>
                                                                    ) : (
                                                                        <div className="space-y-3">
                                                                            {Array.from(new Set(earlierSteps.map(s => s.day))).sort((a, b) => b - a).map(dayNum => {
                                                                                const daySteps = earlierSteps.filter(s => s.day === dayNum);
                                                                                return (
                                                                                    <div key={dayNum} className="space-y-1.5">
                                                                                        <div className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Move {dayNum}:</div>
                                                                                        <div className="flex flex-wrap gap-2">
                                                                                            {daySteps.map(step => {
                                                                                                const encodedVal = -(step.day * 100 + step.stepIdx);
                                                                                                const isLinked = currentContent.taskLinkedSources?.[index]?.includes(encodedVal);
                                                                                                return (
                                                                                                    <button
                                                                                                        key={`prev-${step.day}-${step.stepIdx}`}
                                                                                                        type="button"
                                                                                                        onClick={() => handleToggleSourceLink(index, encodedVal)}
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
                                            {(currentContent.taskFills?.[index] !== undefined && currentContent.taskFills?.[index] !== null) && (
                                                <div className="mt-2 animate-fade-in bg-emerald-50/20 border border-emerald-200/80 rounded-2xl p-3 text-left">
                                                    <div className="flex justify-between items-center mb-1.5">
                                                        <label className="text-[9px] font-black text-emerald-700 uppercase tracking-widest px-0.5 flex items-center gap-1.5">
                                                            <span className="text-[11px]">✍️</span> Pre-filled Text (Fill)
                                                        </label>
                                                        <button 
                                                            type="button" 
                                                            onClick={() => {
                                                                const newFills = [...(currentContent.taskFills || [])];
                                                                newFills[index] = null as any;
                                                                handleContentChange('taskFills', newFills);
                                                            }}
                                                            className="text-gray-400 hover:text-red-500 transition-colors p-0.5 rounded cursor-pointer"
                                                            title="Remove Fill"
                                                        >
                                                            <X size={13} />
                                                        </button>
                                                    </div>
                                                    <textarea 
                                                        value={currentContent.taskFills[index] || ''} 
                                                        onChange={e => handleTaskFillChange(index, e.target.value)} 
                                                        rows={2} 
                                                        className="w-full px-3 py-2 text-xs bg-white border border-emerald-200/90 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none text-gray-900 font-medium placeholder:text-gray-400 resize-y transition-all" 
                                                        placeholder="e.g. I will {m1 step 3 op 1} to produce something for {m1 step 2}..." 
                                                    />
                                                    <div className="flex items-center justify-between mt-1 px-1">
                                                        <p className="text-[10px] text-gray-500">
                                                            Pre-fills the participant's text field with initial text/interpolated tokens so they can edit and continue.
                                                        </p>
                                                    </div>
                                                </div>
                                            )}
                                            {(currentContent.taskFootnotes?.[index] !== undefined && currentContent.taskFootnotes?.[index] !== null) && (
                                                <div className="mt-2 animate-fade-in">
                                                    <div className="flex justify-between items-center mb-1">
                                                        <label className="text-[9px] font-black text-indigo-500 uppercase tracking-widest px-1">Task Footnote</label>
                                                        <button 
                                                            type="button" 
                                                            onClick={() => {
                                                                const newFootnotes = [...(currentContent.taskFootnotes || [])];
                                                                newFootnotes[index] = null as any;
                                                                handleContentChange('taskFootnotes', newFootnotes);
                                                            }}
                                                            className="text-gray-300 hover:text-red-500 transition-colors"
                                                        >
                                                            <X size={12} />
                                                        </button>
                                                    </div>
                                                    <textarea 
                                                        value={currentContent.taskFootnotes[index] || ''} 
                                                        onChange={e => handleTaskFootnoteChange(index, e.target.value)} 
                                                        rows={2} 
                                                        className={footnoteInputClasses} 
                                                        placeholder="Add a footnote to show just below the question..." 
                                                    />
                                                </div>
                                            )}
                                            {(currentContent.taskAskAis?.[index] !== undefined && currentContent.taskAskAis?.[index] !== null) && (
                                                <div className="mt-2 animate-fade-in">
                                                    <div className="flex justify-between items-center mb-1">
                                                        <label className="text-[9px] font-black text-purple-600 uppercase tracking-widest px-1 flex items-center gap-1.5">
                                                            <Sparkles size={12} className="text-purple-600" /> Ask AI (Optional Context / Guidance)
                                                        </label>
                                                        <button 
                                                            type="button" 
                                                            onClick={() => {
                                                                const newAskAis = [...(currentContent.taskAskAis || [])];
                                                                newAskAis[index] = null as any;
                                                                handleContentChange('taskAskAis', newAskAis);
                                                            }}
                                                            className="text-gray-300 hover:text-red-500 transition-colors"
                                                            title="Remove Ask AI from this step"
                                                        >
                                                            <X size={12} />
                                                        </button>
                                                    </div>
                                                    <textarea 
                                                        value={typeof currentContent.taskAskAis[index] === 'string' ? currentContent.taskAskAis[index] : ''} 
                                                        onChange={e => handleTaskAskAiChange(index, e.target.value)} 
                                                        rows={2} 
                                                        className={`${baseInputClasses} p-4 py-3 border border-purple-200/80 bg-purple-50/20 text-black`} 
                                                        placeholder="Add custom context/instructions for Ask AI on this step, or leave blank for default guidance..." 
                                                    />
                                                </div>
                                            )}
                                            {(currentContent.taskResearchPrompts?.[index] !== undefined && currentContent.taskResearchPrompts?.[index] !== null) && (
                                                <div className="mt-2 animate-fade-in bg-sky-50/30 border border-sky-200/80 rounded-2xl p-3 text-left">
                                                    <div className="flex justify-between items-center mb-1.5">
                                                        <label className="text-[9px] font-black text-sky-700 uppercase tracking-widest px-0.5 flex items-center gap-1.5">
                                                            <Search size={12} className="text-sky-600" /> Research Prompt
                                                        </label>
                                                        <button 
                                                            type="button" 
                                                            onClick={() => handleTaskResearchPromptChange(index, null)}
                                                            className="text-gray-400 hover:text-red-500 transition-colors p-0.5 rounded cursor-pointer"
                                                            title="Turn off Research for this step"
                                                        >
                                                            <X size={13} />
                                                        </button>
                                                    </div>
                                                    <textarea 
                                                        value={typeof currentContent.taskResearchPrompts[index] === 'string' ? currentContent.taskResearchPrompts[index] : ''} 
                                                        onChange={e => handleTaskResearchPromptChange(index, e.target.value)} 
                                                        rows={3} 
                                                        className="w-full px-3 py-2 text-xs bg-white border border-sky-200/90 rounded-xl focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none text-gray-900 font-medium placeholder:text-gray-400 resize-y transition-all" 
                                                        placeholder="Enter research prompt for participants to copy (supports tokens like {Step 1}, {m1 step 2})..." 
                                                    />
                                                </div>
                                            )}
                                            {(currentContent.taskVideos?.[index] !== undefined && currentContent.taskVideos?.[index] !== null) && (
                                                <div className="mt-2.5 p-3.5 bg-red-50/30 border border-red-200/70 rounded-2xl animate-fade-in text-left space-y-3">
                                                    <div className="flex justify-between items-center pb-1 border-b border-red-100">
                                                        <label className="text-[9px] font-black text-red-600 uppercase tracking-widest px-0.5 flex items-center gap-1.5">
                                                            <Youtube size={14} className="text-red-600" /> Attached YouTube Resource
                                                        </label>
                                                        <button 
                                                            type="button" 
                                                            onClick={() => {
                                                                const newVideos = [...(currentContent.taskVideos || [])];
                                                                newVideos[index] = null as any;
                                                                handleContentChange('taskVideos', newVideos);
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
                                                            value={currentContent.taskVideos[index]?.url || ''}
                                                            onChange={e => {
                                                                const curr = currentContent.taskVideos?.[index] || { url: '', start: '', end: '' };
                                                                handleTaskVideoChange(index, { ...curr, url: e.target.value });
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
                                                                value={currentContent.taskVideos[index]?.start ?? ''}
                                                                onChange={e => {
                                                                    const curr = currentContent.taskVideos?.[index] || { url: '', start: '', end: '' };
                                                                    handleTaskVideoChange(index, { ...curr, start: e.target.value });
                                                                }}
                                                                className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-red-100 focus:border-red-400 outline-none text-gray-800"
                                                                placeholder="e.g. 0:30 or 30"
                                                            />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider">End Time (sec or mm:ss)</label>
                                                            <input 
                                                                type="text"
                                                                value={currentContent.taskVideos[index]?.end ?? ''}
                                                                onChange={e => {
                                                                    const curr = currentContent.taskVideos?.[index] || { url: '', start: '', end: '' };
                                                                    handleTaskVideoChange(index, { ...curr, end: e.target.value });
                                                                }}
                                                                className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-red-100 focus:border-red-400 outline-none text-gray-800"
                                                                placeholder="e.g. 2:15 or 135"
                                                            />
                                                        </div>
                                                    </div>

                                                    {/* Video Preview if valid URL/ID */}
                                                    {(() => {
                                                        const vidUrl = currentContent.taskVideos[index]?.url;
                                                        const videoId = vidUrl ? extractYouTubeId(vidUrl) : null;
                                                        if (!videoId) return null;
                                                        const startSec = parseTimeToSeconds(currentContent.taskVideos[index]?.start);
                                                        const endSec = parseTimeToSeconds(currentContent.taskVideos[index]?.end);
                                                        const embedUrl = `https://www.youtube.com/embed/${videoId}?start=${startSec}${endSec ? `&end=${endSec}` : ''}&rel=0`;
                                                        return (
                                                            <div className="pt-1.5">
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
                                            {(currentContent.taskMetadataEnabled?.[index]) && (
                                                <div className="mt-2.5 p-3.5 bg-purple-50/40 border border-purple-200/80 rounded-2xl animate-fade-in text-left space-y-3">
                                                    <div className="flex justify-between items-center pb-1 border-b border-purple-100">
                                                        <label className="text-[9px] font-black text-purple-700 uppercase tracking-widest px-0.5 flex items-center gap-1.5">
                                                            <Tag size={13} className="text-purple-700" /> Metadata Step Configuration
                                                        </label>
                                                        <button 
                                                            type="button" 
                                                            onClick={() => {
                                                                const nextEnabled = [...(currentContent.taskMetadataEnabled || [])];
                                                                nextEnabled[index] = false;
                                                                updateCurrentContentField('taskMetadataEnabled', nextEnabled);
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
                                                                value={currentContent.taskMetadataConfigs?.[index]?.attribute || 'primary_goal'}
                                                                onChange={(val) => {
                                                                    const nextConfigs = [...(currentContent.taskMetadataConfigs || [])];
                                                                    while (nextConfigs.length <= index) nextConfigs.push(null);
                                                                    const current = nextConfigs[index] || { attribute: 'primary_goal', mode: 'receive' };
                                                                    nextConfigs[index] = { ...current, attribute: String(val) };
                                                                    updateCurrentContentField('taskMetadataConfigs', nextConfigs);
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
                                                                value={currentContent.taskMetadataConfigs?.[index]?.mode || 'receive'}
                                                                onChange={(val) => {
                                                                    const nextConfigs = [...(currentContent.taskMetadataConfigs || [])];
                                                                    while (nextConfigs.length <= index) nextConfigs.push(null);
                                                                    const current = nextConfigs[index] || { attribute: 'primary_goal', mode: 'receive' };
                                                                    nextConfigs[index] = { ...current, mode: String(val) as 'receive' | 'send' };
                                                                    updateCurrentContentField('taskMetadataConfigs', nextConfigs);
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

                                                    {(currentContent.taskMetadataConfigs?.[index]?.mode || 'receive') === 'receive' && (
                                                        <div className="p-2.5 bg-white/80 rounded-xl border border-purple-100 flex flex-col gap-1 text-[11px] text-purple-900">
                                                            <p className="font-semibold flex items-center gap-1.5">
                                                                <span>✨</span>
                                                                {activeInputType === 'poll' 
                                                                    ? "Poll Option Receive: Displays participant's saved attribute value as one of the poll choices. If nothing to display, only default configured options show."
                                                                    : "Receive Mode: Pulls participant's saved metadata value for this attribute."}
                                                            </p>
                                                            {(() => {
                                                                const attrKey = currentContent.taskMetadataConfigs?.[index]?.attribute || 'primary_goal';
                                                                const sourceStepConfig = findMetadataSourceStepAcrossSprints(
                                                                    attrKey,
                                                                    [sprint, ...allCatalogSprints].filter(Boolean)
                                                                );
                                                                const isPrerequisiteOn = !!currentContent.taskPrerequisiteEnabled?.[index];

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
                                                                                        const nextEnabled = [...(currentContent.taskPrerequisiteEnabled || [])];
                                                                                        while (nextEnabled.length <= index) nextEnabled.push(false);
                                                                                        nextEnabled[index] = !nextEnabled[index];
                                                                                        updateCurrentContentField('taskPrerequisiteEnabled', nextEnabled);

                                                                                        const nextConfigs = [...(currentContent.taskPrerequisiteConfigs || [])];
                                                                                        while (nextConfigs.length <= index) nextConfigs.push(null);
                                                                                        nextConfigs[index] = nextEnabled[index] ? sourceStepConfig : null;
                                                                                        updateCurrentContentField('taskPrerequisiteConfigs', nextConfigs);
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

                                                    {(currentContent.taskMetadataConfigs?.[index]?.mode === 'send') && (
                                                        <div className="p-2.5 bg-white/80 rounded-xl border border-purple-100 text-[11px] text-purple-900 font-medium">
                                                            <span>📤 When participant answers or completes this step, their response will be automatically stored to their profile as: </span>
                                                            <span className="font-bold underline">{currentContent.taskMetadataConfigs?.[index]?.attribute || 'primary_goal'}</span>.
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                            {(currentContent.taskHints?.[index] !== undefined && currentContent.taskHints?.[index] !== null) && (
                                                <div className="mt-2 animate-fade-in">
                                                    <div className="flex justify-between items-center mb-1.5 flex-wrap gap-1">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <label className="text-[9px] font-black text-amber-500 uppercase tracking-widest px-1">Task Hint</label>
                                                            {(() => {
                                                                const currentHintRaw = currentContent.taskHints[index] || '';
                                                                const versions = parseHintVersions(currentHintRaw);
                                                                const activeTab = Math.min(activeHintTabMap[index] || 0, Math.max(0, versions.length - 1));

                                                                return (
                                                                    <div className="flex items-center gap-1">
                                                                        {versions.map((_, vIdx) => (
                                                                            <button
                                                                                key={vIdx}
                                                                                type="button"
                                                                                onClick={() => setActiveHintTabMap(prev => ({ ...prev, [index]: vIdx }))}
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
                                                                                const newVersions = [...versions, ''];
                                                                                const newActiveIdx = newVersions.length - 1;
                                                                                setActiveHintTabMap(prev => ({ ...prev, [index]: newActiveIdx }));
                                                                                handleTaskHintChange(index, serializeHintVersions(newVersions));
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
                                                                                    const newVersions = versions.filter((_, idx) => idx !== activeTab);
                                                                                    const newActiveIdx = Math.max(0, activeTab - 1);
                                                                                    setActiveHintTabMap(prev => ({ ...prev, [index]: newActiveIdx }));
                                                                                    handleTaskHintChange(index, serializeHintVersions(newVersions));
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
                                                        <button 
                                                            type="button" 
                                                            onClick={() => {
                                                                const newHints = [...(currentContent.taskHints || [])];
                                                                newHints[index] = null as any;
                                                                handleContentChange('taskHints', newHints);
                                                            }}
                                                            className="text-gray-300 hover:text-red-500 transition-colors ml-auto"
                                                        >
                                                            <X size={12} />
                                                        </button>
                                                    </div>
                                                    {(() => {
                                                        const versions = parseHintVersions(currentContent.taskHints[index] || '');
                                                        const activeTab = Math.min(activeHintTabMap[index] || 0, Math.max(0, versions.length - 1));
                                                        const activeHintText = versions[activeTab] || '';

                                                        return (
                                                            <textarea 
                                                                value={activeHintText} 
                                                                onChange={e => {
                                                                    const updatedVersions = [...versions];
                                                                    updatedVersions[activeTab] = e.target.value;
                                                                    handleTaskHintChange(index, serializeHintVersions(updatedVersions));
                                                                }} 
                                                                rows={2} 
                                                                className={hintInputClasses} 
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
                                            {(!activeInputType || activeInputType === 'text') && currentContent.taskMultiTextLabels?.[index] && currentContent.taskMultiTextLabels[index].length > 0 && (
                                                <div className="mt-3 pl-2 border-l-2 border-primary/20 space-y-2 animate-fade-in text-left">
                                                    <div className="bg-primary/5 rounded-xl p-3 border border-primary/10 mb-2">
                                                        <p className="text-xs font-semibold text-primary flex items-center gap-1.5">
                                                            <Layers size={14} />
                                                            <span>Multi-Text Fields & Label Links: Connect labels directly to tags or polls (L), or type custom text.</span>
                                                        </p>
                                                    </div>
                                                    <div className="space-y-2">
                                                        {currentContent.taskMultiTextLabels[index].map((lbl, lblIndex) => {
                                                            const sigs = currentContent.taskMultiTextSignals?.[index]?.[lblIndex] || [];
                                                            const linkedTarget = currentContent.taskMultiTextLinks?.[index]?.[lblIndex];
                                                            const isSignalEditorOpen = activeEditSprintSignalEditor?.stepIdx === index && activeEditSprintSignalEditor?.lblIndex === lblIndex;
                                                            const isLinkSelectorOpen = activeEditSprintLinkSelector?.stepIdx === index && activeEditSprintLinkSelector?.lblIndex === lblIndex;
                                                            const linkOptions = getAvailableMultiTextLinkOptions(index);

                                                            return (
                                                                <div key={lblIndex} className="bg-white border border-gray-200 rounded-xl p-2.5 space-y-2 shadow-xs">
                                                                    <div className="flex gap-2 items-center group/lbl">
                                                                        <div className="w-5 h-5 rounded flex items-center justify-center bg-gray-100 text-gray-400 text-[10px] font-bold shrink-0">
                                                                            {lblIndex + 1}
                                                                        </div>
                                                                        {linkedTarget ? (
                                                                            <div className="flex-1 flex items-center justify-between px-3 py-1.5 bg-emerald-50/80 border border-emerald-200 rounded-lg text-xs font-bold text-emerald-800">
                                                                                <span className="truncate">🔗 Linked to: {formatMultiTextLinkName(linkedTarget)}</span>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => handleTaskMultiTextLinksChange(index, lblIndex, null)}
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
                                                                                    const updatedLabels = [...(currentContent.taskMultiTextLabels?.[index] || [])];
                                                                                    updatedLabels[lblIndex] = e.target.value;
                                                                                    handleTaskMultiTextLabelsChange(index, updatedLabels);
                                                                                }}
                                                                                className="flex-1 px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none transition-all"
                                                                                placeholder={`Label for Field ${lblIndex + 1} (or click L to connect)...`}
                                                                            />
                                                                        )}

                                                                        <div className="flex items-center gap-1 shrink-0">
                                                                            {/* S: Signal configuration */}
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    if (isSignalEditorOpen) {
                                                                                        setActiveEditSprintSignalEditor(null);
                                                                                    } else {
                                                                                        setActiveEditSprintSignalEditor({ stepIdx: index, lblIndex });
                                                                                        setEditSprintSignalDraft('');
                                                                                    }
                                                                                }}
                                                                                className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${sigs.length > 0 ? 'bg-primary text-white shadow-sm' : 'bg-gray-100 hover:bg-primary/10 text-gray-600'} ${isSignalEditorOpen ? 'ring-2 ring-primary/40' : ''}`}
                                                                                title="Configure Signal Tags (S)"
                                                                            >
                                                                                S {sigs.length > 0 ? `(${sigs.length})` : ''}
                                                                            </button>

                                                                            {/* L: Label Link configuration */}
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    if (isLinkSelectorOpen) {
                                                                                        setActiveEditSprintLinkSelector(null);
                                                                                    } else {
                                                                                        setActiveEditSprintLinkSelector({ stepIdx: index, lblIndex });
                                                                                    }
                                                                                }}
                                                                                className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${linkedTarget ? 'bg-emerald-600 text-white shadow-sm' : 'bg-gray-100 hover:bg-emerald-50 text-gray-600'} ${isLinkSelectorOpen ? 'ring-2 ring-emerald-400' : ''}`}
                                                                                title="Connect Label (L) to Tag or Poll inputs"
                                                                            >
                                                                                L {linkedTarget ? '✓' : ''}
                                                                            </button>
                                                                        </div>

                                                                        <button 
                                                                            type="button"
                                                                            onClick={() => {
                                                                                const updatedLabels = (currentContent.taskMultiTextLabels?.[index] || []).filter((_, lIdx) => lIdx !== lblIndex);
                                                                                handleTaskMultiTextLabelsChange(index, updatedLabels.length === 0 ? null as any : updatedLabels);
                                                                                if (isSignalEditorOpen) setActiveEditSprintSignalEditor(null);
                                                                                if (isLinkSelectorOpen) setActiveEditSprintLinkSelector(null);
                                                                            }}
                                                                            className="p-1 px-1.5 text-gray-400 hover:text-red-500 rounded-lg transition-all cursor-pointer"
                                                                            title="Remove field"
                                                                        >
                                                                            <Trash2 size={13} strokeWidth={2} />
                                                                        </button>
                                                                    </div>

                                                                    {/* L Link Target Selector Popover */}
                                                                    {isLinkSelectorOpen && (
                                                                        <div className="bg-emerald-50/90 border border-emerald-200 rounded-xl p-3 animate-fade-in space-y-2 text-xs">
                                                                            <div className="flex items-center justify-between text-emerald-800 font-bold">
                                                                                <span>Connect Label to Tag or Poll:</span>
                                                                                <button 
                                                                                    type="button" 
                                                                                    onClick={() => setActiveEditSprintLinkSelector(null)}
                                                                                    className="text-emerald-700 hover:text-emerald-900 font-black cursor-pointer"
                                                                                >
                                                                                    ✕
                                                                                </button>
                                                                            </div>
                                                                            {linkOptions.length === 0 ? (
                                                                                <p className="text-gray-500 italic">No preceding tag or poll steps available to link yet.</p>
                                                                            ) : (
                                                                                <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                                                                                    {linkOptions.map((opt) => {
                                                                                        const isSelected = linkedTarget === opt.id;
                                                                                        return (
                                                                                            <button
                                                                                                key={opt.id}
                                                                                                type="button"
                                                                                                onClick={() => {
                                                                                                    handleTaskMultiTextLinksChange(index, lblIndex, opt.id);
                                                                                                    setActiveEditSprintLinkSelector(null);
                                                                                                }}
                                                                                                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all text-left cursor-pointer ${isSelected ? 'bg-emerald-600 text-white shadow-sm' : 'bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200'}`}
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
                                                                        <div className="bg-purple-50/80 border border-purple-200 rounded-xl p-3 animate-fade-in space-y-2 text-xs">
                                                                            <div className="flex items-center justify-between text-purple-900 font-bold">
                                                                                <span>Signal Tags for this Field:</span>
                                                                                <button 
                                                                                    type="button" 
                                                                                    onClick={() => setActiveEditSprintSignalEditor(null)}
                                                                                    className="text-purple-600 hover:text-purple-900 font-black cursor-pointer"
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
                                                                                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-purple-100 text-purple-800 rounded-lg font-bold text-xs border border-purple-200"
                                                                                        >
                                                                                            <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
                                                                                            {sig}
                                                                                            <button
                                                                                                type="button"
                                                                                                onClick={() => {
                                                                                                    const updatedSigs = sigs.filter((_, idx) => idx !== sIdx);
                                                                                                    handleTaskMultiTextSignalsChange(index, lblIndex, updatedSigs);
                                                                                                }}
                                                                                                className="hover:text-red-500 ml-1 cursor-pointer"
                                                                                                title="Remove signal"
                                                                                            >
                                                                                                ✕
                                                                                            </button>
                                                                                        </span>
                                                                                    ))}
                                                                                </div>
                                                                            ) : (
                                                                                <p className="text-gray-500 italic text-xs">No signals added yet. Add signals below to display as small tags.</p>
                                                                            )}

                                                                            {/* Add signal input with + button */}
                                                                            <div className="flex gap-2 items-center pt-1">
                                                                                <input
                                                                                    type="text"
                                                                                    value={editSprintSignalDraft}
                                                                                    onChange={(e) => setEditSprintSignalDraft(e.target.value)}
                                                                                    onKeyDown={(e) => {
                                                                                        if (e.key === 'Enter') {
                                                                                            e.preventDefault();
                                                                                            if (editSprintSignalDraft.trim()) {
                                                                                                const newSigs = editSprintSignalDraft.split(',').map(s => s.trim()).filter(Boolean);
                                                                                                handleTaskMultiTextSignalsChange(index, lblIndex, [...sigs, ...newSigs]);
                                                                                                setEditSprintSignalDraft('');
                                                                                            }
                                                                                        }
                                                                                    }}
                                                                                    placeholder="Add signal option..."
                                                                                    className="flex-1 px-3 py-1.5 bg-white border border-purple-200 rounded-lg text-xs font-medium outline-none focus:ring-2 focus:ring-purple-300"
                                                                                />
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => {
                                                                                        if (editSprintSignalDraft.trim()) {
                                                                                            const newSigs = editSprintSignalDraft.split(',').map(s => s.trim()).filter(Boolean);
                                                                                            handleTaskMultiTextSignalsChange(index, lblIndex, [...sigs, ...newSigs]);
                                                                                            setEditSprintSignalDraft('');
                                                                                        }
                                                                                    }}
                                                                                    className="flex items-center gap-1 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-bold text-xs transition-all cursor-pointer"
                                                                                    title="Add Signal"
                                                                                >
                                                                                    <Plus size={12} strokeWidth={3} />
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
                                                                const updatedLabels = [...(currentContent.taskMultiTextLabels?.[index] || [])];
                                                                updatedLabels.push(`Field ${updatedLabels.length + 1}`);
                                                                handleTaskMultiTextLabelsChange(index, updatedLabels);
                                                            }}
                                                            className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-primary bg-primary/5 hover:bg-primary/10 border border-primary/10 hover:border-primary/20 rounded-lg transition-all cursor-pointer mt-1"
                                                        >
                                                            <Plus size={12} strokeWidth={2} />
                                                            <span>Add Field</span>
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                            {activeInputType === 'poll' && (
                                                <div className="mt-3 pl-2 border-l-2 border-primary/20 space-y-2">
                                                    <div className="flex items-center gap-5 mb-3 bg-white p-2.5 rounded-xl border border-gray-100 shadow-[0_1px_2px_rgba(0,0,0,0.02)] flex-wrap">
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleTogglePollMultiSelect(index)}
                                                                className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out ${currentContent.taskPollMultiSelect?.[index] ? 'bg-primary justify-end' : 'bg-gray-200 justify-start'}`}
                                                                title="Multi-Select: Toggle whether the participant can choose multiple options instead of a single choice."
                                                            >
                                                                <span className={`w-4 h-4 rounded-full bg-white shadow-sm transform duration-200 ease-in-out ${currentContent.taskPollMultiSelect?.[index] ? 'translate-x-4' : 'translate-x-0'}`} />
                                                            </button>
                                                            <span className="text-xs font-black text-gray-700 select-none cursor-help whitespace-nowrap">Multi-Select</span>
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleTogglePollArrange(index)}
                                                                className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out ${currentContent.taskPollArrange?.[index] ? 'bg-indigo-600 justify-end' : 'bg-gray-200 justify-start'}`}
                                                                title="Arrange: In Sprint View, participants drag options up/down to reposition and rank them."
                                                            >
                                                                <span className={`w-4 h-4 rounded-full bg-white shadow-sm transform duration-200 ease-in-out ${currentContent.taskPollArrange?.[index] ? 'translate-x-4' : 'translate-x-0'}`} />
                                                            </button>
                                                            <span className="text-xs font-black text-gray-700 select-none cursor-help whitespace-nowrap">Arrange</span>
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleTogglePollEditable(index)}
                                                                className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out ${currentContent.taskPollEditable?.[index] ? 'bg-amber-500 justify-end' : 'bg-gray-200 justify-start'}`}
                                                                title="Edit: Turn this poll into an edit-only list (options cannot be selected; participants only edit options)."
                                                            >
                                                                <span className={`w-4 h-4 rounded-full bg-white shadow-sm transform duration-200 ease-in-out ${currentContent.taskPollEditable?.[index] ? 'translate-x-4' : 'translate-x-0'}`} />
                                                            </button>
                                                            <span className="text-xs font-black text-gray-700 select-none cursor-help whitespace-nowrap">Edit</span>
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleTogglePollAddTag(index)}
                                                                className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out ${currentContent.taskPollAddTag?.[index] ? 'bg-teal-600 justify-end' : 'bg-gray-200 justify-start'}`}
                                                                title="Add Tag: Selecting the last poll option opens an Add Tag session; the last option is treated as null and void while entered tags become active alongside any other selected options."
                                                            >
                                                                <span className={`w-4 h-4 rounded-full bg-white shadow-sm transform duration-200 ease-in-out ${currentContent.taskPollAddTag?.[index] ? 'translate-x-4' : 'translate-x-0'}`} />
                                                            </button>
                                                            <span className="text-xs font-black text-gray-700 select-none cursor-help whitespace-nowrap">Add Tag</span>
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleTogglePollLabel(index)}
                                                                className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out ${currentContent.taskPollLabelEnabled?.[index] ? 'bg-emerald-600 justify-end' : 'bg-gray-200 justify-start'}`}
                                                                title="Label: Configure 4 classification labels displayed horizontally below each poll option for participants to classify each choice."
                                                            >
                                                                <span className={`w-4 h-4 rounded-full bg-white shadow-sm transform duration-200 ease-in-out ${currentContent.taskPollLabelEnabled?.[index] ? 'translate-x-4' : 'translate-x-0'}`} />
                                                            </button>
                                                            <span className="text-xs font-black text-gray-700 select-none cursor-help whitespace-nowrap">Label</span>
                                                        </div>
                                                    </div>

                                                    {currentContent.taskPollLabelEnabled?.[index] && (
                                                        <div className="bg-emerald-50/50 border border-emerald-200/70 rounded-xl p-3 space-y-2 animate-fade-in">
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className="text-[11px] font-bold text-emerald-900">
                                                                    Classification Labels (shown horizontally below each poll option)
                                                                </span>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleAddPollLabelOption(index)}
                                                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black transition-all shadow-xs cursor-pointer whitespace-nowrap shrink-0"
                                                                    title="Add more label"
                                                                    aria-label="Add more label"
                                                                >
                                                                    <Plus className="w-3 h-3" />
                                                                    <span>Add Label</span>
                                                                </button>
                                                            </div>
                                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                                                {getStepPollLabelOptions(currentContent, index, false).map((lblVal, lblIdx, allLbls) => (
                                                                    <div key={lblIdx} className="relative flex items-center">
                                                                        <input
                                                                            type="text"
                                                                            value={lblVal}
                                                                            onChange={(e) => handleTaskPollLabelOptionChange(index, lblIdx, e.target.value)}
                                                                            placeholder={`Label ${lblIdx + 1}`}
                                                                            className={`w-full px-2.5 py-1.5 bg-white border border-emerald-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 rounded-lg text-xs font-semibold text-gray-800 outline-none transition-all ${allLbls.length > 4 && lblIdx >= 4 ? 'pr-7' : ''}`}
                                                                        />
                                                                        {allLbls.length > 4 && lblIdx >= 4 && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleRemovePollLabelOption(index, lblIdx)}
                                                                                className="absolute right-1.5 p-0.5 text-gray-400 hover:text-red-500 rounded transition-colors cursor-pointer"
                                                                                title="Remove label"
                                                                                aria-label={`Remove Label ${lblIdx + 1}`}
                                                                            >
                                                                                <X className="w-3.5 h-3.5" />
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                    <div className="space-y-4">
                                                        {isLinkedFromPrevious ? (
                                                            <div className="bg-indigo-50/75 text-indigo-900 border border-indigo-150 rounded-xl p-3 text-xs font-semibold animate-fade-in flex flex-col gap-1 text-left">
                                                                <div className="flex items-center gap-1.5 text-indigo-800">
                                                                    <svg className="w-4 h-4 text-indigo-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                                                                    </svg>
                                                                    <span className="font-extrabold uppercase tracking-wide text-[10px]">Dynamic Poll Connected to Tags</span>
                                                                </div>
                                                                <p className="font-medium text-indigo-700/90 text-[11px] leading-relaxed">
                                                                    This poll receives dynamic tags from previous steps. Participants will see their active tags as choices, plus any optional custom options defined below.
                                                                </p>
                                                            </div>
                                                        ) : (
                                                            <div className="bg-emerald-500/5 rounded-xl p-3 border border-emerald-500/10">
                                                                <p className="text-xs font-medium text-primary italic flex items-center gap-1.5">
                                                                    <svg className="w-3.5 h-3.5 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" /></svg>
                                                                    <span>All standard poll options can be added here. When active, participants will see these options.</span>
                                                                </p>
                                                            </div>
                                                        )}
                                                        <div className="space-y-2">
                                                            {(() => {
                                                                let opts: string[] = [];
                                                                if (currentContent.taskPollOptions?.[index]) {
                                                                    const verOptsStr = getStepVersionValue(currentContent.taskPollOptions[index], activeVerIdx, '[]');
                                                                    try { opts = JSON.parse(verOptsStr); } catch(e) {}
                                                                }
                                                                const isDynamicPoll = isLinkedFromPrevious;
                                                                if (isDynamicPoll) {
                                                                    // For Dynamic Poll Connected to Tags, show only custom options if they exist
                                                                    opts = opts.filter(o => o !== null && o !== undefined && o.trim() !== '');
                                                                    if (addingCustomOption[index]) {
                                                                        opts.push('');
                                                                    }
                                                                } else {
                                                                    // Normal poll: fill up to 4 inputs for editing ease
                                                                    while (opts.length < 4) {
                                                                        opts.push('');
                                                                    }
                                                                }
                                                                return opts.map((opt, optIndex) => {
                                                                    return (
                                                                        <div key={optIndex} className="flex gap-2 items-center group/opt">
                                                                            <div className="w-5 h-5 rounded flex items-center justify-center bg-gray-50 text-gray-400 text-xs font-bold shrink-0 transition-all">
                                                                                <span>●</span>
                                                                            </div>
                                                                            <input 
                                                                                type="text"
                                                                                value={opt}
                                                                                onChange={(e) => {
                                                                                    if (isDynamicPoll) {
                                                                                        setAddingCustomOption(prev => ({ ...prev, [index]: e.target.value.trim() === '' }));
                                                                                    }
                                                                                    handleTaskPollOptionChange(index, optIndex, e.target.value);
                                                                                }}
                                                                                className="flex-1 px-3 py-2 bg-white border border-gray-200 focus:border-primary focus:ring-primary/10 rounded-lg text-sm font-medium focus:ring-2 outline-none transition-all"
                                                                                placeholder="Additional custom option..."
                                                                            />
                                                                            <button 
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    if (isDynamicPoll) {
                                                                                        setAddingCustomOption(prev => ({ ...prev, [index]: false }));
                                                                                    }
                                                                                    removeTaskPollOption(index, optIndex);
                                                                                }}
                                                                                className="p-2 text-red-400 hover:text-red-500 rounded-lg transition-all"
                                                                            >
                                                                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                                                                            </button>
                                                                        </div>
                                                                    );
                                                                });
                                                            })()}
                                                            <button 
                                                                type="button"
                                                                onClick={() => {
                                                                    const isDynamicPoll = isLinkedFromPrevious;
                                                                    if (isDynamicPoll) {
                                                                        setAddingCustomOption(prev => ({ ...prev, [index]: true }));
                                                                        let curOpts: string[] = [];
                                                                        try { curOpts = JSON.parse(currentContent.taskPollOptions?.[index] || '[]'); } catch(e) {}
                                                                        curOpts = curOpts.filter(o => o && o.trim() !== '');
                                                                        const newLen = curOpts.length;
                                                                        handleTaskPollOptionChange(index, newLen, '');
                                                                    } else {
                                                                        let currentLength = 0;
                                                                        try { 
                                                                            const parsed = JSON.parse(currentContent.taskPollOptions?.[index] || '[]');
                                                                            currentLength = parsed.length;
                                                                        } catch(e) {}
                                                                        handleTaskPollOptionChange(index, currentLength, '');
                                                                    }
                                                                }}
                                                                className="text-xs font-bold text-primary hover:text-primary/70 transition-colors flex items-center gap-1.5 mt-1"
                                                            >
                                                                <Plus size={12} strokeWidth={2.5} /> Custom Option
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}


                                        </div>

                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    
                    <button 
                        type="button"
                        onClick={addTaskPrompt}
                        className="w-full py-3 bg-white border border-gray-200 border-dashed rounded-xl text-sm font-bold text-gray-400 hover:text-primary hover:border-primary/30 hover:bg-primary/5 transition-all flex items-center justify-center gap-2"
                        title="Add Step: Append an additional task, prompt, or feedback point to today's action-step structure."
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" /></svg>
                        Add Another Step
                    </button>
                        </>
                    )}

                    {/* Progress Note Section - Shown as full-bleed last slide after clicking Done in action step */}
                    {(() => {
                        const progressValidation = validateStepPlaceholders(
                            currentContent.progressNote || '',
                            999,
                            currentContent.taskInputTypes || [],
                            currentContent.taskPollOptions,
                            selectedDay,
                            sprint.dailyContent,
                            true
                        );
                        const previewProgressText = formatInterpolatedText(
                            currentContent.progressNote || '',
                            currentContent,
                            null,
                            sprint.dailyContent
                        );

                        return (
                            <div className="bg-white border border-gray-100 rounded-[2rem] p-6 shadow-sm space-y-3 mt-6" id="tour-step-progress-note">
                                <div className="flex items-center justify-between flex-wrap gap-2">
                                    <div className="flex items-center gap-2">
                                        <div className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse" />
                                        <span className="text-xs font-black text-gray-800 uppercase tracking-wider">
                                            Progress Note (Last Action Step Slide Before Bridge)
                                        </span>
                                    </div>
                                    {progressValidation.hasPlaceholders && (
                                        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${progressValidation.isValid ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                                            {progressValidation.isValid ? 'Valid dynamic placeholders' : 'Invalid placeholder'}
                                        </span>
                                    )}
                                </div>
                                <p className="text-[10px] text-gray-500 font-medium leading-relaxed">
                                    Shown as a full-bleed slide right after participants click Done in Move {selectedDay}'s action step. Clicking Continue takes them to the Bridge Card or Move Success page.
                                </p>

                                {isAdmin && !isFoundational && originalSprint && (
                                    <DiffHighlight 
                                        label="Progress Note" 
                                        original={Array.isArray(originalSprint.dailyContent) ? originalSprint.dailyContent.find(c => c.day === selectedDay)?.progressNote : undefined} 
                                        updated={currentContent.progressNote} 
                                    />
                                )}
                                <textarea
                                    id="edit-sprint-progress-note-textarea"
                                    value={currentContent.progressNote || ''}
                                    onChange={(e) => handleContentChange('progressNote', e.target.value)}
                                    rows={3}
                                    className={editorInputClasses}
                                    placeholder="Write a progress reflection summarizing their action step (e.g. You chose {M1 Step 1} for {Metadata Primary Goal receive})..."
                                />

                                {/* Validation warning if invalid */}
                                {!progressValidation.isValid && progressValidation.invalidReason && (
                                    <p className="text-[10px] text-rose-600 font-bold bg-rose-50 p-2.5 rounded-xl border border-rose-100">
                                        {progressValidation.invalidReason}
                                    </p>
                                )}

                                {/* Live Interpolated Preview */}
                                {currentContent.progressNote && currentContent.progressNote.trim() && (
                                    <div className="bg-emerald-50/40 border border-emerald-100/60 rounded-xl p-3 text-left">
                                        <div className="flex items-center justify-between gap-2 mb-1.5">
                                            <span className="text-[9px] font-black uppercase tracking-wider text-emerald-700">
                                                Participant Slide Preview:
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const moveEntries = compileProgressReportMoveEntries({
                                                        upToDay: selectedDay,
                                                        allDaysContent: sprint?.dailyContent,
                                                        currentDayContent: currentContent,
                                                    });
                                                    const cumulativeNote = moveEntries.map((e) => e.noteText).join('\n\n') || previewProgressText || currentContent.progressNote || '';
                                                    setFullBleedProgressNotePreview({
                                                        day: selectedDay,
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
                                                noteText={previewProgressText || currentContent.progressNote}
                                                compact={true}
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })()}

                    {/* Bridge Note Section - Only for moves before the last move of the sprint */}
                    {selectedDay < (sprint.duration || 7) && (() => {
                        const bridgeTokens = getHintTokensForBridgeNote(selectedDay, sprint.dailyContent, currentContent);
                        const bridgeValidation = validateStepPlaceholders(
                            currentContent.bridgeNote || '',
                            999,
                            currentContent.taskInputTypes || [],
                            currentContent.taskPollOptions,
                            selectedDay,
                            sprint.dailyContent,
                            true
                        );
                        const previewBridgeText = formatInterpolatedText(
                            currentContent.bridgeNote || '',
                            currentContent,
                            null,
                            sprint.dailyContent
                        );

                        return (
                            <div className="bg-white border border-gray-100 rounded-[2rem] p-6 shadow-sm space-y-3 mt-6" id="tour-step-bridge-note">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <div className="w-2.5 h-2.5 rounded-full bg-purple-600 animate-pulse" />
                                        <span className="text-xs font-black text-gray-800 uppercase tracking-wider">
                                            Bridge Note (Shown after Move {selectedDay} Completion)
                                        </span>
                                    </div>
                                    {bridgeValidation.hasPlaceholders && (
                                        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${bridgeValidation.isValid ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                                            {bridgeValidation.isValid ? 'Valid dynamic placeholders' : 'Invalid placeholder'}
                                        </span>
                                    )}
                                </div>
                                <p className="text-[10px] text-gray-500 font-medium leading-relaxed">
                                    This note bridges Move {selectedDay} and Move {selectedDay + 1}. It is shown on the full-screen celebration after completing Move {selectedDay}.
                                </p>

                                {isAdmin && !isFoundational && originalSprint && (
                                    <DiffHighlight 
                                        label="Bridge Note" 
                                        original={Array.isArray(originalSprint.dailyContent) ? originalSprint.dailyContent.find(c => c.day === selectedDay)?.bridgeNote : undefined} 
                                        updated={currentContent.bridgeNote} 
                                    />
                                )}
                                <textarea
                                    value={currentContent.bridgeNote || ''}
                                    onChange={(e) => handleContentChange('bridgeNote', e.target.value)}
                                    rows={3}
                                    className={editorInputClasses}
                                    placeholder="Write a note to bridge current move and next move..."
                                />

                                {/* Validation warning if invalid */}
                                {!bridgeValidation.isValid && bridgeValidation.invalidReason && (
                                    <p className="text-[10px] text-rose-600 font-bold bg-rose-50 p-2.5 rounded-xl border border-rose-100">
                                        {bridgeValidation.invalidReason}
                                    </p>
                                )}

                                {/* Live Interpolated Preview */}
                                {currentContent.bridgeNote && currentContent.bridgeNote.trim() && (
                                    <div className="bg-purple-50/40 border border-purple-100/60 rounded-xl p-3 text-left">
                                        <span className="text-[9px] font-black uppercase tracking-wider text-purple-700 block mb-1">
                                            Participant Preview:
                                        </span>
                                        <p className="text-xs text-gray-800 italic font-medium">
                                            "{previewBridgeText || currentContent.bridgeNote}"
                                        </p>
                                    </div>
                                )}
                            </div>
                        );
                    })()}

                    {/* Completion Note Section - Only for Flow sprints on the last day */}
                    {sprint.previewMode === 'flow' && selectedDay === (sprint.duration || 7) && (() => {
                        const completionValidation = validateStepPlaceholders(
                            currentContent.completionNote || '',
                            999,
                            currentContent.taskInputTypes || [],
                            currentContent.taskPollOptions,
                            selectedDay,
                            sprint.dailyContent,
                            true
                        );
                        const previewCompletionText = formatInterpolatedText(
                            currentContent.completionNote || '',
                            currentContent,
                            null,
                            sprint.dailyContent
                        );

                        return (
                            <div className="bg-white border border-gray-100 rounded-[2rem] p-6 shadow-sm space-y-3 mt-6" id="tour-step-completion-note">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <div className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse" />
                                        <span className="text-xs font-black text-gray-800 uppercase tracking-wider">
                                            Completion Note (Shown on Offer Page)
                                        </span>
                                    </div>
                                    {completionValidation.hasPlaceholders && (
                                        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${completionValidation.isValid ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                                            {completionValidation.isValid ? 'Valid dynamic placeholders' : 'Invalid placeholder'}
                                        </span>
                                    )}
                                </div>
                                <p className="text-[10px] text-gray-500 font-medium leading-relaxed">
                                    This note is shown on the final Offer/Monetization Landing Page after completing the last move of this Flow-sprint. It can incorporate dynamic placeholders from any move (e.g. &#123;M2 Step 1&#125;).
                                </p>

                                {isAdmin && !isFoundational && originalSprint && (
                                    <DiffHighlight 
                                        label="Completion Note" 
                                        original={Array.isArray(originalSprint.dailyContent) ? originalSprint.dailyContent.find(c => c.day === selectedDay)?.completionNote : undefined} 
                                        updated={currentContent.completionNote} 
                                    />
                                )}
                                <textarea
                                    value={currentContent.completionNote || ''}
                                    onChange={(e) => handleContentChange('completionNote', e.target.value)}
                                    rows={3}
                                    className={editorInputClasses}
                                    placeholder="Write a completion note to celebrate and summarize..."
                                />

                                {/* Validation warning if invalid */}
                                {!completionValidation.isValid && completionValidation.invalidReason && (
                                    <p className="text-[10px] text-rose-600 font-bold bg-rose-50 p-2.5 rounded-xl border border-rose-100">
                                        {completionValidation.invalidReason}
                                    </p>
                                )}

                                {/* Live Interpolated Preview */}
                                {currentContent.completionNote && currentContent.completionNote.trim() && (
                                    <div className="bg-emerald-50/40 border border-emerald-100/60 rounded-xl p-3 text-left">
                                        <span className="text-[9px] font-black uppercase tracking-wider text-emerald-700 block mb-1">
                                            Participant Preview:
                                        </span>
                                        <p className="text-xs text-gray-800 italic font-medium">
                                            "{previewCompletionText || currentContent.completionNote}"
                                        </p>
                                    </div>
                                )}
                            </div>
                        );
                    })()}
                </div>

              {/* COMPLETION PROTOCOL CURATION */}
              </div>

            {/* PREVIEW COLUMN */}
            <div className="lg:sticky lg:top-8 space-y-4 self-start">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="inline-flex items-center gap-1 p-1 bg-white border border-gray-200/80 rounded-xl shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setPreviewType('daily')}
                    className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      previewType === 'daily' ? 'bg-[#0E7850] text-white shadow-xs' : 'text-gray-500 hover:text-gray-900'
                    }`}
                  >
                    Sprint View
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewType('landing')}
                    className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      previewType === 'landing' ? 'bg-[#0E7850] text-white shadow-xs' : 'text-gray-500 hover:text-gray-900'
                    }`}
                  >
                    Landing
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewType('card')}
                    className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      previewType === 'card' ? 'bg-[#0E7850] text-white shadow-xs' : 'text-gray-500 hover:text-gray-900'
                    }`}
                  >
                    Card
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowCompletionPreview(true)}
                    className="p-1.5 hover:bg-emerald-50 rounded-lg text-gray-400 hover:text-[#0E7850] transition-colors flex items-center justify-center cursor-pointer"
                    title="Preview Sprint Completion Modal"
                    aria-label="Preview Sprint Completion Modal"
                  >
                    <Trophy size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowDailyPreview(!showDailyPreview)}
                    className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-[#0E7850] transition-colors flex items-center justify-center cursor-pointer"
                    title={showDailyPreview ? "Hide Preview" : "Reveal Preview"}
                  >
                    {showDailyPreview ? <Eye size={15} /> : <EyeOff size={15} />}
                  </button>
                </div>
              </div>

              {showDailyPreview && previewType === 'landing' ? (
                <div className="space-y-3">
                  <LandingPreview sprint={sprint} coach={(user as any) || {}} />
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/sprint/${sprint.id}`, {
                        state: {
                          sprint,
                          fromEditPreview: true,
                        },
                      })
                    }
                    className="w-full py-3.5 px-4 bg-white hover:bg-emerald-50/70 text-[#0E7850] border border-[#0E7850]/25 rounded-2xl text-[11px] font-black uppercase tracking-widest flex items-center justify-center gap-2 shadow-xs transition-all active:scale-[0.99] cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    <span>Open Full Sprint Description</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : showDailyPreview && previewType === 'card' ? (
                <div className="max-w-sm mx-auto py-4">
                  <SprintCard sprint={sprint} coach={(user as any) || {}} isStatic={true} />
                </div>
              ) : showDailyPreview ? (
                <div className="bg-white rounded-[2rem] border border-gray-200/80 shadow-xl overflow-hidden flex flex-col">
                  {/* SprintView Guided Mode Header Replica */}
                  <div className="px-5 pt-4 pb-3 border-b border-gray-100/80 flex items-center justify-between bg-white">
                    <span className="px-3 py-1 bg-[#0E7850]/10 text-[#0E7850] rounded-full text-[9px] font-black uppercase tracking-widest flex items-center gap-1.5 border border-[#0E7850]/20">
                      <Sparkles className="w-3 h-3" />
                      Guided Mode
                    </span>
                    <div className="flex items-center gap-2">
                      <div className="inline-flex items-center p-0.5 bg-gray-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setSprintViewGuidedStage('insight')}
                          className={`px-2 py-1 rounded-md text-[9px] font-black uppercase tracking-wider cursor-pointer transition-all ${sprintViewGuidedStage === 'insight' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500'}`}
                        >
                          Insight
                        </button>
                        <button
                          type="button"
                          onClick={() => setSprintViewGuidedStage('action')}
                          className={`px-2 py-1 rounded-md text-[9px] font-black uppercase tracking-wider cursor-pointer transition-all ${sprintViewGuidedStage === 'action' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500'}`}
                        >
                          Steps
                        </button>
                      </div>
                      <div className="h-9 px-3 rounded-xl bg-[#0E7850] text-white flex items-center justify-center shadow-sm shrink-0 select-none whitespace-nowrap">
                        <span className="text-[11px] font-black tracking-tight leading-none tabular-nums">Move {selectedDay}</span>
                      </div>
                    </div>
                  </div>

                  <div className="p-6 space-y-5 text-left">
                    {sprintViewGuidedStage === 'insight' ? (
                      <>
                        <div className="pb-4 border-b border-gray-100 text-center">
                          <h3 className="text-lg font-black text-gray-950 tracking-tight leading-tight">
                            {sprint.title}
                          </h3>
                        </div>
                        <div className="space-y-2 animate-fade-in">
                          <SectionHeading>Move's Insight</SectionHeading>
                          <div className="text-gray-800 font-normal text-base leading-[1.7] max-w-[60ch]">
                            <FormattedText text={currentContent.lessonText || "Lesson text will appear here..."} />
                          </div>
                        </div>
                        <div className="pt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setSprintViewGuidedStage('action');
                              setPreviewTaskIndex(0);
                            }}
                            className="w-full sm:w-auto px-6 py-3.5 bg-[#0E7850] hover:bg-[#0b5d3e] text-white rounded-2xl text-xs font-black uppercase tracking-[0.2em] shadow-lg shadow-[#0E7850]/20 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <span>Start First Step</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </div>
                      </>
                    ) : (
                    <>
                  <div className="space-y-6 animate-fade-in w-full">
                <div className="space-y-6">
                    {(() => {
                        const activePrompts = currentContent.taskPrompts?.filter(p => p && p.trim()) || (currentContent.taskPrompt ? [currentContent.taskPrompt] : []);
                        if (activePrompts.length === 0) {
                            return (
                                <div className="p-6 border border-dashed border-gray-200 text-gray-400 rounded-2xl relative overflow-hidden text-center font-medium text-xs animate-fade-in">
                                    No action steps defined yet. Use the curriculum section on the left to add your execution steps.
                                </div>
                            );
                        }
                        
                        const validIndex = Math.min(previewTaskIndex, activePrompts.length - 1);
                        const prompt = activePrompts[validIndex] || "";
                        const i = validIndex;

                        const isStepLinked = (stepIndex: number): boolean => {
                            if (Array.isArray(currentContent.taskLinkedSources?.[stepIndex]) && currentContent.taskLinkedSources[stepIndex].length > 0) {
                                return true;
                            }
                            for (let prevIndex = stepIndex - 1; prevIndex >= 0; prevIndex--) {
                                if (currentContent.taskLinkedToNext?.[prevIndex]) {
                                    return true;
                                }
                            }
                            return false;
                        };

                        const getPreviewTagsForStep = (stepIndex: number): string[] => {
                            const tags = getAvailableConnectedTags(stepIndex);
                            if (tags.length > 0) return tags;
                            if (isStepLinked(stepIndex)) {
                                return ["Mindset Shift", "Goal Alignment"];
                            }
                            return [];
                        };
                        
                        return (
                            <>
                                <div className="relative group mb-4 animate-fade-in text-left">
                                    <SectionHeading>Action Step {i + 1} of {activePrompts.length}</SectionHeading>

                                    <div className={`text-gray-950 font-black text-lg sm:text-xl md:text-2xl leading-relaxed ${currentContent.taskFootnotes?.[i] ? 'mb-2' : 'mb-4'}`}>
                                        <FormattedText boldQuestions text={formatInterpolatedText(prompt || "Submit your progress for this step.", currentContent, {}, sprint?.dailyContent)} />
                                    </div>
                                    {currentContent.taskFootnotes?.[i] && (
                                        <div className="mb-4 text-left text-emerald-600 font-bold text-sm sm:text-base leading-relaxed animate-fade-in">
                                            <FormattedText text={formatInterpolatedText(currentContent.taskFootnotes[i], currentContent, {}, sprint?.dailyContent)} />
                                        </div>
                                    )}
                                    {(() => {
                                        const resolvedHint = resolveTaskHintForUser(currentContent.taskHints?.[i], i, currentContent, previewInputs, sprint?.dailyContent);
                                        const rawResearch = currentContent.taskResearchPrompts?.[i];
                                        const isResearchEnabled = rawResearch !== undefined && rawResearch !== null;
                                        const versionedResearch = isResearchEnabled
                                            ? getStepVersionValue(String(rawResearch), resolveStepVersionIndex(i, currentContent, previewInputs, sprint?.dailyContent), '')
                                            : '';
                                        const resolvedResearchPrompt = versionedResearch
                                            ? formatInterpolatedText(versionedResearch, currentContent, previewInputs as any, sprint?.dailyContent)
                                            : '';
                                        const hasCopyableResearch = isResearchEnabled && resolvedResearchPrompt.trim().length > 0;
                                        if (!resolvedHint && !hasCopyableResearch) return null;
                                        return (
                                            <div className="mb-4">
                                                <div className="flex items-center justify-between gap-3 w-full">
                                                    {resolvedHint ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setRevealedHints(prev => ({ ...prev, [i]: !prev[i] }))}
                                                            className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[8px] font-extrabold uppercase tracking-widest transition-all ${revealedHints[i] ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-400 hover:text-primary hover:bg-primary/5'}`}
                                                        >
                                                            <svg className={`w-2.5 h-2.5 transition-transform duration-300 ${revealedHints[i] ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                                            </svg>
                                                            <span>Hint</span>
                                                        </button>
                                                    ) : (
                                                        <div />
                                                    )}
                                                    {hasCopyableResearch && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleCopyPreviewResearch(i, resolvedResearchPrompt)}
                                                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer active:scale-95 ml-auto border shadow-xs ${
                                                                copiedPreviewResearchIdx === i
                                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                    : 'bg-white text-sky-700 hover:bg-sky-50 border-sky-200'
                                                            }`}
                                                        >
                                                            {copiedPreviewResearchIdx === i ? (
                                                                <>
                                                                    <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                                                                    <span>Copied</span>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Copy className="w-3 h-3 text-sky-600 shrink-0" />
                                                                    <span>Copy Research Prompt</span>
                                                                </>
                                                            )}
                                                        </button>
                                                    )}
                                                </div>
                                                {resolvedHint && revealedHints[i] && (
                                                    <div className="mt-3 p-3 bg-amber-50/50 border border-amber-100/70 rounded-xl text-[11px] sm:text-xs font-medium text-amber-900/90 animate-fade-in leading-relaxed italic">
                                                        <FormattedText text={resolvedHint} />
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })()}
                                    {(() => {
                                        const type = currentContent.taskInputTypes?.[i] || 'text';
                                        const isLinked = isStepLinked(i);
                                        
                                        if (type === 'poll') {
                                            let parsedOpts: string[] = [];
                                            try {
                                                parsedOpts = JSON.parse(currentContent.taskPollOptions?.[i] || '[]');
                                            } catch (e) {}
                                            const optionsList = parsedOpts.filter(o => o.trim());
                                            
                                            const linkedTags = getPreviewTagsForStep(i);
                                            const allOptions = isLinked 
                                                ? Array.from(new Set([...linkedTags, ...optionsList])).filter(Boolean)
                                                : optionsList.filter(Boolean);
                                            
                                            const isMultiSelect = !!currentContent.taskPollMultiSelect?.[i];
                                            return (
                                                <div className="space-y-3 bg-indigo-50/5 border border-indigo-100/60 rounded-2xl p-4 text-left animate-fade-in">
                                                    <div className="flex items-center justify-between text-indigo-900/40 text-[10px] font-black uppercase tracking-wide">
                                                        <span className="flex items-center gap-1">📊 Poll Input {isLinked && <span className="text-[9px] text-indigo-500 bg-indigo-50 px-1.5 py-0.5 rounded-md font-bold">(Linked)</span>}</span>
                                                        {isMultiSelect && <span className="text-primary font-black uppercase tracking-widest text-[9px]">☑️ Multi-Select</span>}
                                                    </div>
                                                    <div className="space-y-2">
                                                        <PollStepInput
                                                            pollOptions={allOptions}
                                                            value={previewInputs[i] || ''}
                                                            onChange={(newVal) => setPreviewInputs(prev => ({ ...prev, [i]: newVal }))}
                                                            isMultiSelect={isMultiSelect}
                                                            isArrange={!!currentContent.taskPollArrange?.[i]}
                                                            isEditable={!!currentContent.taskPollEditable?.[i]}
                                                            isAddTagEnabled={!!currentContent.taskPollAddTag?.[i]}
                                                            isLabelEnabled={!!currentContent.taskPollLabelEnabled?.[i]}
                                                            labelOptions={getStepPollLabelOptions(currentContent, i, true)}
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        } else if (type === 'tags') {
                                            const linkedTags = getPreviewTagsForStep(i);
                                            if (linkedTags.length >= 2) {
                                                const rawIdx = previewActiveTagMap[i] || 0;
                                                const activeTagIdx = rawIdx < linkedTags.length ? rawIdx : 0;
                                                const activeTag = linkedTags[activeTagIdx] || linkedTags[0];
                                                let currentAnswers: Record<string, string> = {};
                                                const rawVal = (previewInputs[i] || '').trim();
                                                if (rawVal.startsWith('{')) {
                                                    try {
                                                        const parsed = JSON.parse(rawVal);
                                                        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                                                            currentAnswers = parsed;
                                                        }
                                                    } catch (e) {}
                                                }
                                                const tagVal = currentAnswers[activeTag] || '';
                                                return (
                                                    <div className="space-y-4 bg-emerald-50/15 border border-emerald-100 rounded-2xl p-4 text-left animate-fade-in">
                                                        <div className="flex flex-wrap gap-2 items-center">
                                                            {linkedTags.map((tag, tIdx) => {
                                                                const isSel = activeTagIdx === tIdx;
                                                                return (
                                                                    <button
                                                                        key={tIdx}
                                                                        type="button"
                                                                        onClick={() => setPreviewActiveTagMap(prev => ({ ...prev, [i]: tIdx }))}
                                                                        className={`px-3.5 py-2 text-xs sm:text-sm font-black rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                                                                            isSel
                                                                                ? 'bg-primary text-white border-primary shadow-sm ring-2 ring-primary/25'
                                                                                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                                                                        }`}
                                                                    >
                                                                        <span>{tag}</span>
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                        <div className="space-y-2 pt-2 border-t border-gray-100">
                                                            <div className="text-xs font-black text-gray-500 uppercase tracking-wider">
                                                                Answer for <span className="text-primary font-black">&quot;{activeTag}&quot;</span>:
                                                            </div>
                                                            <TagInput
                                                                value={tagVal}
                                                                onChange={(newVal) => {
                                                                    const next = { ...currentAnswers, [activeTag]: newVal };
                                                                    setPreviewInputs(prev => ({ ...prev, [i]: JSON.stringify(next) }));
                                                                }}
                                                                placeholder="One answer at a time, press Enter."
                                                            />
                                                        </div>
                                                    </div>
                                                );
                                            }
                                            let selectedTags: string[] = [];
                                            try {
                                                const val = previewInputs[i] || '["Mindset Shift"]';
                                                if (val.startsWith("[")) {
                                                    selectedTags = JSON.parse(val);
                                                }
                                            } catch (e) {}

                                            return (
                                                <div className="space-y-3 bg-emerald-50/20 border border-emerald-100 rounded-2xl p-4 text-left animate-fade-in">
                                                    <div className="flex items-center gap-1.5 text-emerald-800 text-[10px] font-black uppercase tracking-wide">
                                                        <span>🏷️ Dynamic growth focus tags selection (Preview)</span>
                                                    </div>
                                                    <div className="flex flex-wrap gap-2 mt-1">
                                                        {["Mindset Shift", "Process Scale", "Goal Alignment"].map((tag, idx) => {
                                                            const isChecked = selectedTags.includes(tag);
                                                            return (
                                                                <button 
                                                                    key={idx} 
                                                                    type="button"
                                                                    onClick={() => {
                                                                        let newTags: string[];
                                                                        if (isChecked) {
                                                                            newTags = selectedTags.filter(t => t !== tag);
                                                                        } else {
                                                                            newTags = [...selectedTags, tag];
                                                                        }
                                                                        setPreviewInputs(prev => ({ ...prev, [i]: JSON.stringify(newTags) }));
                                                                    }}
                                                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer shadow-sm transition-all select-none border ${
                                                                        isChecked 
                                                                            ? "bg-emerald-500 text-white border-emerald-600 scale-95" 
                                                                            : "bg-white border-emerald-200 text-emerald-800 hover:border-emerald-500 hover:bg-emerald-50/30"
                                                                    }`}
                                                                >
                                                                    <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                                                        isChecked ? "border-white bg-white text-emerald-600" : "border-emerald-300 bg-white"
                                                                    }`}>
                                                                        {isChecked && (
                                                                            <svg className="w-2.5 h-2.5 text-emerald-600" fill="none" stroke="currentColor" strokeWidth={5} viewBox="0 0 24 24">
                                                                                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                                                                            </svg>
                                                                        )}
                                                                    </div>
                                                                    <span className="uppercase tracking-wider text-[10px]">{tag}</span>
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            );
                                        } else if (type === 'mark') {
                                            const isChecked = previewInputs[i] === "Completed";
                                            return (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        if (isChecked) {
                                                            setPreviewInputs(prev => ({
                                                                ...prev,
                                                                [i]: ""
                                                            }));
                                                        } else {
                                                            setConfirmMarkStepIndex(i);
                                                        }
                                                    }}
                                                    className={`w-full space-y-3 border rounded-2xl p-4 text-left animate-fade-in flex items-center justify-between cursor-pointer transition-all ${
                                                        isChecked 
                                                            ? "bg-indigo-50/40 border-indigo-200 shadow-sm" 
                                                            : "bg-white border-gray-150 hover:border-indigo-200"
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div className={`w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 shadow-sm transition-all ${
                                                            isChecked ? "border-indigo-500 bg-indigo-50" : "border-gray-300 bg-white"
                                                        }`}>
                                                            {isChecked && (
                                                                <svg className="w-3.5 h-3.5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={3.5}>
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                                </svg>
                                                            )}
                                                        </div>
                                                        <span className={`text-xs font-black uppercase tracking-wider transition-colors ${
                                                            isChecked ? "text-indigo-900" : "text-gray-700"
                                                        }`}>
                                                            {isChecked ? "Completed" : "Mark complete"}
                                                        </span>
                                                    </div>
                                                    <span className="text-[9px] font-black text-indigo-500 bg-indigo-100/50 px-2 py-0.5 rounded-full uppercase tracking-widest shrink-0">
                                                        PROOFLY MARK
                                                    </span>
                                                </button>
                                            );
                                        } else if ((!type || type === 'text') && Array.isArray(currentContent.taskMultiTextLabels?.[i]) && currentContent.taskMultiTextLabels[i].filter((l: any) => l && String(l).trim()).length > 0) {
                                            const validLabels = currentContent.taskMultiTextLabels[i].filter((l: any) => l && String(l).trim());
                                            let currentAnswers: Record<string, string> = {};
                                            const val = previewInputs[i] || '';
                                            if (val) {
                                                try {
                                                    if (val.startsWith('{')) {
                                                        currentAnswers = JSON.parse(val);
                                                    } else {
                                                        currentAnswers = { [validLabels[0] || 'default']: val };
                                                    }
                                                } catch (e) {
                                                    currentAnswers = {};
                                                }
                                            }
                                            return (
                                                <div className="space-y-3 text-left animate-fade-in">
                                                    {validLabels.map((rawLbl: string, lblIndex: number) => {
                                                        const linkedTarget = currentContent.taskMultiTextLinks?.[i]?.[lblIndex];
                                                        const lbl = linkedTarget ? formatMultiTextLinkName(linkedTarget) : rawLbl;
                                                        const labelVal = currentAnswers[lbl] || currentAnswers[rawLbl] || '';
                                                        const sigs = (currentContent.taskMultiTextSignals?.[i]?.[lblIndex] || []).filter(Boolean);
                                                        const tgs = (currentContent.taskMultiTextTags?.[i]?.[lblIndex] || []).filter(Boolean);
                                                        return (
                                                            <div key={lblIndex} className="space-y-1.5 pl-3 border-l-2 border-primary/20">
                                                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-primary/10 text-primary">
                                                                        📝 {lbl}
                                                                    </span>
                                                                </div>

                                                                {/* S: Signal Tags (Interactive) */}
                                                                {sigs.length > 0 && (
                                                                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                                                        {sigs.map((sig: string, sIdx: number) => {
                                                                            const isSelected = labelVal.split(',').map((s: string) => s.trim().toLowerCase()).includes(sig.trim().toLowerCase()) || labelVal.trim().toLowerCase() === sig.trim().toLowerCase();
                                                                            return (
                                                                                <button
                                                                                    key={sIdx}
                                                                                    type="button"
                                                                                    onClick={() => {
                                                                                        let newLabelVal = '';
                                                                                        const existingParts = labelVal ? labelVal.split(',').map((s: string) => s.trim()).filter(Boolean) : [];
                                                                                        if (existingParts.some((p: string) => p.toLowerCase() === sig.trim().toLowerCase())) {
                                                                                            newLabelVal = existingParts.filter((p: string) => p.toLowerCase() !== sig.trim().toLowerCase()).join(', ');
                                                                                        } else {
                                                                                            newLabelVal = existingParts.length > 0 ? `${existingParts.join(', ')}, ${sig.trim()}` : sig.trim();
                                                                                        }
                                                                                        const newAnswers = { ...currentAnswers, [lbl]: newLabelVal };
                                                                                        setPreviewInputs(prev => ({
                                                                                            ...prev,
                                                                                            [i]: JSON.stringify(newAnswers)
                                                                                        }));
                                                                                    }}
                                                                                    className={`inline-flex items-center gap-1 px-2 py-0.5 text-[9.5px] font-black rounded-md border uppercase tracking-wider transition-all cursor-pointer ${
                                                                                        isSelected
                                                                                            ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                                                                                            : 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100 hover:border-purple-300'
                                                                                    }`}
                                                                                >
                                                                                    <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-white' : 'bg-purple-500 animate-pulse'}`} />
                                                                                    {sig}
                                                                                </button>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                )}

                                                                {/* T: Tags (Interactive) */}
                                                                {tgs.length > 0 && (
                                                                    <div className="flex flex-wrap gap-1 pt-0.5">
                                                                        {tgs.map((tagItem: string, tIdx: number) => {
                                                                            const isSelected = labelVal.split(',').map((s: string) => s.trim().toLowerCase()).includes(tagItem.trim().toLowerCase()) || labelVal.trim().toLowerCase() === tagItem.trim().toLowerCase();
                                                                            return (
                                                                                <button
                                                                                    key={tIdx}
                                                                                    type="button"
                                                                                    onClick={() => {
                                                                                        let newLabelVal = '';
                                                                                        const existingParts = labelVal ? labelVal.split(',').map((s: string) => s.trim()).filter(Boolean) : [];
                                                                                        if (existingParts.some((p: string) => p.toLowerCase() === tagItem.trim().toLowerCase())) {
                                                                                            newLabelVal = existingParts.filter((p: string) => p.toLowerCase() !== tagItem.trim().toLowerCase()).join(', ');
                                                                                        } else {
                                                                                            newLabelVal = existingParts.length > 0 ? `${existingParts.join(', ')}, ${tagItem.trim()}` : tagItem.trim();
                                                                                        }
                                                                                        const newAnswers = { ...currentAnswers, [lbl]: newLabelVal };
                                                                                        setPreviewInputs(prev => ({
                                                                                            ...prev,
                                                                                            [i]: JSON.stringify(newAnswers)
                                                                                        }));
                                                                                    }}
                                                                                    className={`px-2 py-0.5 text-[11px] rounded-md font-semibold border transition-all cursor-pointer ${
                                                                                        isSelected
                                                                                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                                                                            : 'bg-indigo-50/70 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                                                                                    }`}
                                                                                >
                                                                                    🏷️ {tagItem}
                                                                                </button>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                )}
                                                                <textarea
                                                                    value={labelVal}
                                                                    onChange={e => {
                                                                        const newAnswers = { ...currentAnswers, [lbl]: e.target.value };
                                                                        setPreviewInputs(prev => ({
                                                                            ...prev,
                                                                            [i]: JSON.stringify(newAnswers)
                                                                        }));
                                                                    }}
                                                                    className="w-full px-3 py-2 bg-white border border-gray-200 focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none rounded-xl text-xs font-semibold text-gray-800 placeholder-gray-400 min-h-[60px]"
                                                                    placeholder={`Your response for ${lbl}...`}
                                                                />
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            );
                                        } else {
                                            const rawFill = currentContent.taskFills?.[i];
                                            const defaultVal = rawFill ? formatInterpolatedText(rawFill, currentContent, previewInputs as any, sprint?.dailyContent) : '';
                                            const val = previewInputs[i] !== undefined ? previewInputs[i] : defaultVal;
                                            return (
                                                <div className="space-y-2 text-left animate-fade-in">
                                                    {isLinked && (
                                                        <div className="bg-indigo-50/40 border border-indigo-150/40 rounded-xl p-2 px-3 text-[10.5px] font-semibold text-indigo-900 italic flex items-center gap-1.5 mb-2">
                                                            <svg className="w-3.5 h-3.5 text-indigo-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                                            </svg>
                                                            <span>Text to Dynamic Tag link has been set. This participant's response adapts based on dynamic tag context.</span>
                                                        </div>
                                                    )}
                                                    <textarea 
                                                        value={val}
                                                        onChange={e => setPreviewInputs(prev => ({ ...prev, [i]: e.target.value }))}
                                                        className="w-full px-4 py-3 bg-white border border-gray-200 focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none rounded-2xl text-xs font-semibold text-gray-800 placeholder-gray-400 min-h-[80px]"
                                                        placeholder="Type simulated participant comments / text input here to test..."
                                                    />
                                                </div>
                                            );
                                        }
                                    })()}
                                    <div className="absolute top-4 right-4 w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></div>

                                    <div className="flex justify-between items-center gap-4 mt-6">
                                        {i > 0 ? (
                                            <button
                                                type="button"
                                                onClick={() => setPreviewTaskIndex(i - 1)}
                                                className="px-4 py-2 border border-gray-200 rounded-xl text-xs font-bold text-gray-500 hover:text-primary transition-colors bg-white active:scale-95"
                                            >
                                                Back
                                            </button>
                                        ) : <div />}
                                        
                                        {i < activePrompts.length - 1 ? (
                                            <button
                                                type="button"
                                                onClick={() => setPreviewTaskIndex(i + 1)}
                                                className="px-4 py-2 bg-primary text-white rounded-xl text-xs font-bold shadow-sm shadow-primary/10 active:scale-95"
                                            >
                                                Next
                                            </button>
                                        ) : <div />}
                                    </div>
                                </div>

                                {activePrompts.length > 1 && (
                                    <div className="flex justify-center items-center gap-2 mt-4">
                                        {activePrompts.map((_, idx) => (
                                            <button
                                                type="button"
                                                key={idx} 
                                                onClick={() => setPreviewTaskIndex(idx)}
                                                className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${idx === validIndex ? 'w-8 bg-primary' : 'w-2 bg-gray-200 hover:bg-primary/40'}`}
                                            />
                                        ))}
                                    </div>
                                )}
                            </>
                        );
                    })()}
                </div>

                <div className="mt-6 space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      const totalMoves = sprint?.duration || (Array.isArray(sprint?.dailyContent) ? sprint.dailyContent.length : 0) || 1;
                      const isLastMoveSelected = selectedDay >= totalMoves;
                      const moveEntries = compileProgressReportMoveEntries({
                        upToDay: selectedDay,
                        allDaysContent: sprint?.dailyContent,
                        currentDayContent: currentContent,
                        currentInputs: previewInputs as any,
                      });
                      const formattedProgress = moveEntries.map((e) => e.noteText).join('\n\n');
                      if (formattedProgress.trim()) {
                        setPendingSprintViewProgressNote({ noteText: formattedProgress, moveNotes: moveEntries });
                      } else if (isLastMoveSelected) {
                        setShowCompletionPreview(true);
                      } else {
                        setShowDaySuccessPreview(true);
                      }
                    }}
                    className="w-full py-4 bg-[#159E5B] text-white rounded-2xl text-xs font-black uppercase tracking-[0.2em] text-center shadow-lg shadow-emerald-500/20 hover:bg-[#128a4f] transition-all cursor-pointer active:scale-95 flex items-center justify-center gap-2"
                  >
                    <Sparkles size={15} />
                    <span>Submit Task</span>
                  </button>
                </div>
              </div>
                    </>
                    )}
                  </div>
                  {/* Persistent Move Progress Bar matching SprintView */}
                  <div className="h-1.5 bg-gray-100 w-full select-none">
                    <div
                      className="h-full bg-[#0E7850] transition-all duration-300 ease-out"
                      style={{
                        width: `${
                          sprintViewGuidedStage === 'insight'
                            ? 15
                            : 15 + ((Math.min(previewTaskIndex, Math.max(0, ((currentContent.taskPrompts?.filter(p => p && p.trim()) || (currentContent.taskPrompt ? [currentContent.taskPrompt] : [])).length) - 1)) + 1) / (Math.max(1, (currentContent.taskPrompts?.filter(p => p && p.trim()) || (currentContent.taskPrompt ? [currentContent.taskPrompt] : [])).length))) * 85
                        }%`
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div className="p-12 border-2 border-dashed border-gray-150 rounded-[2.5rem] flex flex-col items-center justify-center text-center text-gray-400 space-y-2 animate-fade-in">
                  <EyeOff className="w-8 h-8 text-gray-300" />
                  <p className="text-xs font-semibold">Preview Hidden</p>
                  <p className="text-[10px] text-gray-400 max-w-[200px]">Click the eye icon above to reveal the preview.</p>
                </div>
              )}
            </div>
          </div>
            </>
          )}
        </div>
      </div>

      {/* Clear Action Steps Confirmation Modal */}
      {showClearActionConfirm && (
        <div className="fixed inset-0 z-[155] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-[2rem] p-8 max-w-sm w-full shadow-2xl border border-gray-100 flex flex-col items-center text-center animate-scale-up">
            <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center text-red-500 mb-4">
              <Trash2 size={24} />
            </div>
            <h3 className="text-base font-black text-gray-900 uppercase tracking-wider mb-2">Clear Action Steps</h3>
            <p className="text-xs text-gray-500 mb-6 leading-relaxed">Are you sure you want to clear all Today's Action Steps? This action cannot be undone.</p>
            <div className="flex gap-3 w-full">
              <button 
                type="button"
                onClick={() => setShowClearActionConfirm(false)}
                className="flex-1 py-3 border border-gray-200 rounded-xl text-xs font-bold text-gray-500 hover:text-gray-700 bg-white active:scale-95 transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button 
                type="button"
                onClick={() => {
                  handleContentChange('taskPrompt', '');
                  handleContentChange('taskPrompts', ['', '', '']);
                  handleContentChange('taskInputTypes', ['text', 'text', 'text']);
                  handleContentChange('taskHints', []);
                  handleContentChange('taskFills', []);
                  handleContentChange('taskAskAis', []);
                  handleContentChange('taskResearchPrompts', []);
                  handleContentChange('taskNotes', []);
                  handleContentChange('taskTagNotes', []);
                  handleContentChange('taskTagNoteActive', []);
                  handleContentChange('taskFootnotes', []);
                  handleContentChange('taskPollMultiSelect', []);
                  handleContentChange('taskPollArrange', []);
                  handleContentChange('taskPollAdd', []);
                  handleContentChange('taskPollEditable', []);
                  handleContentChange('taskPollAddTag', []);
                  handleContentChange('taskPollLabelEnabled', []);
                  handleContentChange('taskPollLabelOptions', []);
                  handleContentChange('taskMultiTextLabels', []);
                  handleContentChange('taskLinkedToNext', []);
                  handleContentChange('taskLinkedSources', []);
                  handleContentChange('taskPollOptions', []);
                  setShowClearActionConfirm(false);
                }}
                className="flex-1 py-3 bg-red-500 hover:bg-red-600 text-white rounded-xl text-xs font-bold shadow-md active:scale-95 transition-all cursor-pointer"
              >
                Yes, Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Advanced Action Steps Workspace Modal Overlay */}
      {showAdvancedActionModal && (

        <DailyActionWorkspace
          sprint={sprint}
          setSprint={setSprint}
          selectedDay={selectedDay}
          setSelectedDay={(newDay) => setSelectedDay(newDay)}
          onClose={() => setShowAdvancedActionModal(false)}
          onSaveDraft={handleSaveDraft}
          saveStatus={saveStatus}
          allCatalogSprints={allCatalogSprints}
        />
      )}

      {/* Move's Insight Help Bottom Sheet */}
      {showInsightHelpSheet && (
        <>
          <div 
            className="fixed inset-0 bg-black/60 z-[300] backdrop-blur-sm transition-opacity duration-300 animate-fade-in-quick cursor-pointer"
            onClick={() => setShowInsightHelpSheet(false)}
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
              Move's Insight
            </h3>
            <p className="text-[9px] font-black uppercase tracking-widest text-emerald-600 text-center mb-6">How to write high-impact content</p>

            {/* Content list */}
            <div className="space-y-4 max-w-xs sm:max-w-sm mx-auto">
              <div className="flex items-start gap-3">
                <span className="text-emerald-600 text-sm font-black mt-0.5">•</span>
                <p className="text-xs font-bold leading-relaxed text-gray-700">
                  <span className="font-extrabold text-gray-900">Define the Context:</span> This is the core curriculum text the participant reads to start their day. Frame the context and introduce today's focus.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="text-emerald-600 text-sm font-black mt-0.5">•</span>
                <p className="text-xs font-bold leading-relaxed text-gray-700">
                  <span className="font-extrabold text-gray-950">Explain the Why:</span> Help participants understand why today's specific challenge matters and how it connects to their larger transformation goals.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="text-emerald-600 text-sm font-black mt-0.5">•</span>
                <p className="text-xs font-bold leading-relaxed text-gray-700">
                  <span className="font-extrabold text-gray-950">Formatting tools:</span> Use the formatting toolbar to highlight text blocks, italicize for emphasis, or structure with bold titles.
                </p>
              </div>
            </div>

            <button 
              type="button"
              onClick={() => setShowInsightHelpSheet(false)}
              className="mt-8 w-full py-3.5 bg-gray-900 hover:bg-gray-800 text-white rounded-xl text-xs font-black tracking-widest uppercase transition-all shadow-md active:scale-95 cursor-pointer text-center"
            >
              Understand
            </button>
          </div>
        </>
      )}

      {/* Today's Action Steps Help Bottom Sheet */}
      {showActionHelpSheet && (
        <>
          <div 
            className="fixed inset-0 bg-black/60 z-[300] backdrop-blur-sm transition-opacity duration-300 animate-fade-in-quick cursor-pointer"
            onClick={() => setShowActionHelpSheet(false)}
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
              Today's Action Steps
            </h3>
            <p className="text-[9px] font-black uppercase tracking-widest text-emerald-600 text-center mb-6">Designing daily exercises</p>

            {/* Content list */}
            <div className="space-y-4 max-w-xs sm:max-w-sm mx-auto">
              <div className="flex items-start gap-3">
                <span className="text-emerald-600 text-sm font-black mt-0.5">•</span>
                <p className="text-xs font-bold leading-relaxed text-gray-700">
                  <span className="font-extrabold text-gray-900">Make it Actionable:</span> Break down today's goal into distinct, bitesize actionable micro-exercises. A minimum of 3 steps is highly recommended.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="text-emerald-600 text-sm font-black mt-0.5">•</span>
                <p className="text-xs font-bold leading-relaxed text-gray-700">
                  <span className="font-extrabold text-gray-950">Custom Input Types:</span> Select text input, multi-line notes, custom tag selectors, or quick polls based on what type of input you expect from the user.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="text-emerald-600 text-sm font-black mt-0.5">•</span>
                <p className="text-xs font-bold leading-relaxed text-gray-700">
                  <span className="font-extrabold text-gray-950">Set Clear Guides:</span> Utilize footnotes, placeholder hints, and coach-specific tips to make sure participants never feel stuck.
                </p>
              </div>
            </div>

            <button 
              type="button"
              onClick={() => setShowActionHelpSheet(false)}
              className="mt-8 w-full py-3.5 bg-gray-900 hover:bg-gray-800 text-white rounded-xl text-xs font-black tracking-widest uppercase transition-all shadow-md active:scale-95 cursor-pointer text-center"
            >
              Understand
            </button>
          </div>
        </>
      )}

      {/* Floating Selection Tooltip */}
      {selectedText && tooltipPosition && (
        <div 
          className="fixed z-[300] bg-gray-900 text-white rounded-2xl shadow-xl border border-gray-850 p-3 flex flex-col gap-2 min-w-[200px] animate-scale-up select-none font-sans"
          style={{ 
            top: Math.max(80, tooltipPosition.y), 
            left: Math.max(20, Math.min(window.innerWidth - 240, tooltipPosition.x - 100)) 
          }}
        >
          <div className="text-[9px] font-black text-gray-400 uppercase tracking-widest pb-1 border-b border-gray-800 flex items-center justify-between">
            <span>Assign Selection</span>
            <button 
              type="button"
              onClick={() => {
                setSelectedText('');
                setTooltipPosition(null);
              }}
              className="text-gray-400 hover:text-white"
            >
              ✕
            </button>
          </div>
          <div className="space-y-2 py-1">
            {(currentContent.taskPrompts || ['', '', '']).map((_, index) => (
              <div key={index} className="space-y-1">
                <span className="text-[8px] font-black text-primary/80 uppercase tracking-widest pl-1">Step {index + 1}</span>
                <div className="grid grid-cols-5 gap-0.5">
                  <button
                    type="button"
                    onClick={() => assignSelectedText('prompt', index)}
                    className="py-1 px-0.5 bg-gray-800 hover:bg-primary rounded-md text-[8px] font-bold uppercase cursor-pointer text-center"
                    title="Assign to prompt"
                  >
                    Prpt
                  </button>
                  <button
                    type="button"
                    onClick={() => assignSelectedText('poll', index)}
                    className="py-1 px-0.5 bg-gray-800 hover:bg-purple-600 rounded-md text-[8px] font-bold uppercase cursor-pointer text-center"
                    title="Assign to Poll options (creates option per line)"
                  >
                    Poll
                  </button>
                  <button
                    type="button"
                    onClick={() => assignSelectedText('hint', index)}
                    className="py-1 px-0.5 bg-gray-800 hover:bg-amber-600 rounded-md text-[8px] font-bold uppercase cursor-pointer text-center"
                    title="Assign to Hint"
                  >
                    Hint
                  </button>
                  <button
                    type="button"
                    onClick={() => assignSelectedText('footnote', index)}
                    className="py-1 px-0.5 bg-gray-800 hover:bg-indigo-600 rounded-md text-[8px] font-bold uppercase cursor-pointer text-center"
                    title="Assign to Footnote"
                  >
                    Foot
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Delete Action Step Confirmation Modal */}
      {confirmDeleteIndex !== null && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-[2rem] p-8 max-w-sm w-full shadow-2xl border border-gray-100 flex flex-col items-center text-center animate-scale-up">
            <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center text-red-500 mb-4">
              <Trash2 size={24} />
            </div>
            <h3 className="text-base font-black text-gray-900 uppercase tracking-wider mb-2">Delete Action Step</h3>
            <p className="text-xs text-gray-500 mb-6 leading-relaxed">This action step has written content. Are you sure you want to delete it permanently?</p>
            <div className="flex gap-3 w-full">
              <button 
                type="button"
                onClick={() => setConfirmDeleteIndex(null)}
                className="flex-1 py-3 border border-gray-200 rounded-xl text-xs font-bold text-gray-500 hover:text-gray-700 bg-white active:scale-95 transition-all"
              >
                No, Keep
              </button>
              <button 
                type="button"
                onClick={() => {
                  removeTaskPrompt(confirmDeleteIndex);
                  setConfirmDeleteIndex(null);
                }}
                className="flex-1 py-3 bg-red-500 hover:bg-red-600 text-white rounded-xl text-xs font-bold shadow-md active:scale-95 transition-all"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Bleed Modal for Offer & Landing Page Setup */}
      {showOfferFullBleed && sprint && (
        <div className="fixed inset-0 z-[100] bg-white flex flex-col overflow-y-auto animate-fade-in text-gray-900 font-sans">
          <div className="max-w-4xl mx-auto w-full px-6 py-12 md:py-20 space-y-12 relative animate-scale-up">
            <button 
              onClick={() => setShowOfferFullBleed(false)}
              className="absolute top-8 right-6 text-gray-400 hover:text-gray-600 p-2.5 rounded-full hover:bg-gray-50 transition-all cursor-pointer"
              title="Close and Return"
            >
              <X className="h-6 w-6" />
            </button>
            
            <div className="space-y-4">
              <span className="text-[10px] font-black uppercase text-amber-600 tracking-[0.3em] block">Offer & Monetization Setup</span>
              <h1 className="text-3xl md:text-5xl font-black tracking-tight text-gray-900 uppercase">
                Setup Sprint Offer
              </h1>
              <p className="text-sm md:text-base text-gray-500 leading-relaxed max-w-xl">
                Configure the customized premium offer and landing page that will be automatically presented to participants at the very end of this Flow-sprint.
              </p>
            </div>

            {/* Offer Fields Form */}
            <div className="bg-gray-50 p-8 rounded-[2rem] border border-gray-100 space-y-8 shadow-sm">
              <div className="flex items-center gap-2 text-[10px] font-black text-gray-400 uppercase tracking-widest">
                <Tag className="h-4 w-4 text-amber-500" />
                Landing Page Offer Parameters
              </div>
              
              <div className="space-y-6">
                <div>
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">Offer Title / Headline</label>
                  <input
                    type="text"
                    value={offerTitleDraft}
                    onChange={(e) => setOfferTitleDraft(e.target.value)}
                    placeholder="e.g. Upgrade to the Masterclass Premium Certificate"
                    className="w-full px-5 py-4 bg-white border border-gray-200 focus:border-[#0E7850] focus:ring-1 focus:ring-[#0E7850] rounded-2xl text-sm font-semibold outline-none transition-all shadow-sm"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">Offer Description / Body Copy</label>
                  <textarea
                    rows={4}
                    value={offerDescriptionDraft}
                    onChange={(e) => setOfferDescriptionDraft(e.target.value)}
                    placeholder="e.g. Get lifetime access to over 50+ masterclass videos, live coaching sessions, and exclusive templates."
                    className="w-full px-5 py-4 bg-white border border-gray-200 focus:border-[#0E7850] focus:ring-1 focus:ring-[#0E7850] rounded-2xl text-sm font-semibold outline-none transition-all resize-none shadow-sm"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">Price Setup (Amount)</label>
                    <div className="relative">
                      <span className="absolute left-5 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-sm">
                        $
                      </span>
                      <input
                        type="number"
                        value={offerPriceDraft}
                        onChange={(e) => setOfferPriceDraft(e.target.value === '' ? '' : Number(e.target.value))}
                        placeholder="e.g. 49"
                        className="w-full pl-9 pr-5 py-4 bg-white border border-gray-200 focus:border-[#0E7850] focus:ring-1 focus:ring-[#0E7850] rounded-2xl text-sm font-semibold outline-none transition-all shadow-sm font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">Call to Action (CTA) Button Text</label>
                    <input
                      type="text"
                      value={offerCtaTextDraft}
                      onChange={(e) => setOfferCtaTextDraft(e.target.value)}
                      placeholder="e.g. Buy Now for $49"
                      className="w-full px-5 py-4 bg-white border border-gray-200 focus:border-[#0E7850] focus:ring-1 focus:ring-[#0E7850] rounded-2xl text-sm font-semibold outline-none transition-all shadow-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">Call to Action (CTA) URL / Redirect Link</label>
                  <input
                    type="url"
                    value={offerCtaUrlDraft}
                    onChange={(e) => setOfferCtaUrlDraft(e.target.value)}
                    placeholder="e.g. https://your-payment-gateway.com/checkout"
                    className="w-full px-5 py-4 bg-white border border-gray-200 focus:border-[#0E7850] focus:ring-1 focus:ring-[#0E7850] rounded-2xl text-sm font-semibold outline-none transition-all shadow-sm font-mono text-blue-600"
                  />
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-6 border-t border-gray-100">
              <button 
                type="button"
                onClick={() => setShowOfferFullBleed(false)}
                className="w-full sm:w-auto px-8 py-4 border border-gray-200 rounded-2xl text-xs font-black uppercase tracking-wider text-gray-500 hover:text-gray-700 hover:bg-gray-50 transition-all cursor-pointer text-center"
              >
                Cancel
              </button>
              <button 
                type="button"
                onClick={handleSaveOffer}
                disabled={isSavingOffer}
                className="w-full sm:w-auto px-10 py-4 bg-[#0E7850] hover:bg-[#0c6644] disabled:bg-gray-200 disabled:text-gray-400 text-white rounded-2xl text-xs font-black uppercase tracking-wider shadow-md hover:shadow-lg active:scale-[0.98] transition-all cursor-pointer text-center"
              >
                {isSavingOffer ? 'Saving Offer...' : 'Save Offer Setup'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Bleed Modal for Add New Version */}
      {showAddVersionFullBleed && (
        <div className="fixed inset-0 z-[100] bg-white flex flex-col overflow-y-auto animate-fade-in text-gray-900 font-sans">
          <div className="max-w-4xl mx-auto w-full px-6 py-12 md:py-20 space-y-12 relative animate-scale-up">
            <button 
              onClick={() => setShowAddVersionFullBleed(false)}
              className="absolute top-8 right-6 text-gray-400 hover:text-gray-600 p-2.5 rounded-full hover:bg-gray-50 transition-all cursor-pointer"
              title="Close and Return"
            >
              <X className="h-6 w-6" />
            </button>
            

            
            {/* Locked Identity Section */}
            <div className="bg-gray-50 p-8 rounded-[2rem] border border-gray-100 space-y-5">
              <div className="flex items-center gap-2 text-[10px] font-black text-gray-400 uppercase tracking-widest">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
                Sprint Identity (Locked)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest block mb-1">Sprint Title</label>
                  <p className="text-base font-black text-gray-800">{sprint.title}</p>
                </div>
                <div>
                  <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest block mb-1">Sprint Subtitle</label>
                  <p className="text-xs font-semibold text-gray-500">{sprint.subtitle || '—'}</p>
                </div>
                <div className="md:col-span-2">
                  <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest block mb-1">Cover Image URL</label>
                  <div className="flex items-center gap-3 mt-1">
                    {sprint.coverImageUrl && (
                      <img src={sprint.coverImageUrl} className="w-16 h-11 object-cover rounded-xl border border-gray-150 shadow-sm" alt="" />
                    )}
                    <span className="text-xs text-gray-400 truncate font-mono">{sprint.coverImageUrl || 'No cover image URL supplied'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Editable Settings Fields */}
            <div className="space-y-16">
              
              {/* 01 Version Profile */}
              <section className="space-y-6">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-8 h-8 bg-gray-50 rounded-xl flex items-center justify-center text-gray-400 text-xs font-black">01</div>
                  <h4 className="text-[10px] font-black text-primary uppercase tracking-widest">Version Profile</h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {/* Version Number */}
                  <div>
                    <label className={labelClasses}>Version Number</label>
                    <input 
                      type="number" 
                      value={versionSettings.versionNumber} 
                      onChange={e => setVersionSettings({...versionSettings, versionNumber: Math.max(1, Number(e.target.value))})}
                      className={registryInputClasses + " mt-2"}
                      placeholder="e.g. 2"
                    />
                  </div>

                  {/* Version Tag */}
                  <div>
                    <label className={labelClasses}>Version Tag (Admins/Coaches See This)</label>
                    <input 
                      type="text" 
                      value={versionSettings.versionTag} 
                      onChange={e => setVersionSettings({...versionSettings, versionTag: e.target.value})}
                      className={registryInputClasses + " mt-2"}
                      placeholder="e.g. Redesign, A/B Test, Marketing, v1-core"
                    />
                  </div>
                </div>
              </section>

              {/* 02 Sprint Overview */}
              <section className="space-y-6">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-8 h-8 bg-gray-50 rounded-xl flex items-center justify-center text-gray-400 text-xs font-black">02</div>
                  <h4 className="text-[10px] font-black text-primary uppercase tracking-widest">Sprint Overview</h4>
                </div>
                <div className="w-full">
                  <label className={labelClasses}>Sprint Description / Overview</label>
                  <textarea
                    value={versionSettings.description}
                    onChange={e => setVersionSettings({...versionSettings, description: e.target.value})}
                    className="w-full p-5 bg-white border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-sm font-bold transition-all resize-none mt-2"
                    rows={8}
                    placeholder="Enter the comprehensive sprint description or overview..."
                  />
                </div>
              </section>

              {/* 03 Metadata */}
              <section className="space-y-6">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-8 h-8 bg-gray-50 rounded-xl flex items-center justify-center text-gray-400 text-xs font-black">03</div>
                  <h4 className="text-[10px] font-black text-primary uppercase tracking-widest">Metadata</h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {/* Duration */}
                  <div>
                    <label className={labelClasses}>Duration (Move)</label>
                    <CustomSelect
                      value={versionSettings.duration}
                      onChange={val => setVersionSettings({...versionSettings, duration: Number(val)})}
                      options={[2, 3, 5, 7, 10, 14, 21, 30].map(d => ({ value: d, label: `${d} Continuous Days` }))}
                      className="mt-2"
                    />
                  </div>

                  {/* Discovery Category */}
                  <div>
                    <label className={labelClasses}>Discovery Category</label>
                    <CustomSelect
                      value={versionSettings.category}
                      onChange={val => setVersionSettings({...versionSettings, category: String(val)})}
                      options={ALL_CATEGORIES}
                      className="mt-2"
                    />
                  </div>

                  {/* Sprint Difficulty */}
                  <div>
                    <label className={labelClasses}>Difficulty</label>
                    <CustomSelect
                      value={versionSettings.difficulty}
                      onChange={val => setVersionSettings({...versionSettings, difficulty: val as any})}
                      options={["Beginner", "Intermediate", "Advanced"]}
                      className="mt-2"
                    />
                  </div>

                  {/* Sprint Type */}
                  <div>
                    <label className={labelClasses}>Sprint Type</label>
                    <CustomSelect
                      value={versionSettings.sprintType}
                      onChange={val => setVersionSettings({...versionSettings, sprintType: val as any})}
                      options={["Fundamentals", "Core", "Expert"]}
                      className="mt-2"
                    />
                  </div>

                  {/* Target Audience */}
                  <div className="md:col-span-2 relative">
                    <label className={labelClasses}>Audience</label>
                    <div 
                      onClick={() => setIsAudienceDropdownOpen(!isAudienceDropdownOpen)}
                      className={`${registryInputClasses} mt-2 cursor-pointer flex justify-between items-center bg-white border border-gray-100 px-4 py-2.5 rounded-xl`}
                    >
                      <span className="text-gray-700 font-bold text-xs select-none">
                        {versionSettings.audience && versionSettings.audience.length > 0 
                          ? versionSettings.audience.join(", ") 
                          : "Select target audience..."}
                      </span>
                      <span className="text-[10px] text-gray-400">▼</span>
                    </div>
                    {isAudienceDropdownOpen && (
                      <>
                        <div className="fixed inset-0 z-30" onClick={() => setIsAudienceDropdownOpen(false)}></div>
                        <div className="absolute left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border border-gray-250 rounded-2xl shadow-xl z-40 p-2 flex flex-col gap-0.5" onClick={e => e.stopPropagation()}>
                          {(() => {
                            const opts = ["Entrepreneur", "Business Owner", "Freelancer/Consultant", "9-5 Professional", "Student/Graduate", "Creative/Hustler"];
                            if (user?.role === UserRole.ADMIN) {
                              opts.push("Coach");
                            }
                            return opts;
                          })().map(opt => {
                            const isSelected = versionSettings.audience?.includes(opt);
                            return (
                              <div 
                                key={opt}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const currentAudience = versionSettings.audience || [];
                                  const updated = isSelected 
                                    ? currentAudience.filter(x => x !== opt)
                                    : [...currentAudience, opt];
                                  setVersionSettings(prev => ({ 
                                    ...prev, 
                                    audience: updated,
                                    overrideOrchestrator: updated.length === 0 ? false : prev.overrideOrchestrator
                                  }));
                                }}
                                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl cursor-pointer text-xs font-bold transition-all ${
                                  isSelected 
                                    ? 'bg-primary/5 text-primary' 
                                    : 'text-gray-600 hover:bg-gray-50'
                                }`}
                              >
                                <input 
                                  type="checkbox" 
                                  checked={isSelected}
                                  onChange={() => {}}
                                  className="rounded border-gray-350 text-primary focus:ring-primary h-3.5 w-3.5"
                                />
                                <span>{opt}</span>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Override Orchestrator */}
                  <div className={`md:col-span-2 flex items-center justify-between p-5 border rounded-2xl transition-all ${
                    (!versionSettings.audience || versionSettings.audience.length === 0)
                    ? 'bg-gray-50 border-gray-200 opacity-60'
                    : 'bg-[#F4F9F6] border-emerald-500/10'
                  }`}>
                    <div>
                      <label className={`text-[11px] font-black uppercase tracking-widest block mb-1 ${
                        (!versionSettings.audience || versionSettings.audience.length === 0)
                        ? 'text-gray-400'
                        : 'text-gray-900'
                      }`}>
                        Override Orchestrator to appear in the Explore page
                      </label>
                      <p className={`text-[10px] font-medium leading-relaxed ${
                        (!versionSettings.audience || versionSettings.audience.length === 0)
                        ? 'text-gray-400'
                        : 'text-emerald-700/70'
                      }`}>
                        {(!versionSettings.audience || versionSettings.audience.length === 0)
                          ? '⚠️ Select at least one target audience above to enable override.'
                          : 'Force this sprint to bypass orchestrator assignment and appear in the Explore page.'
                        }
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!versionSettings.audience || versionSettings.audience.length === 0}
                      onClick={() => setVersionSettings(prev => ({ ...prev, overrideOrchestrator: !prev.overrideOrchestrator }))}
                      className={`w-12 h-6 rounded-full transition-all duration-300 relative shrink-0 ${
                        (!versionSettings.audience || versionSettings.audience.length === 0)
                        ? "bg-gray-100 cursor-not-allowed"
                        : versionSettings.overrideOrchestrator 
                        ? "bg-[#047857] shadow-lg shadow-emerald-500/10" 
                        : "bg-gray-200"
                      }`}
                    >
                      <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all duration-300 shadow-sm ${
                        (!versionSettings.audience || versionSettings.audience.length === 0)
                        ? 'left-1'
                        : versionSettings.overrideOrchestrator 
                        ? "right-1" 
                        : "left-1"
                      }`} />
                    </button>
                  </div>
                </div>
              </section>

              {/* 04 Pricing & Economy */}
              <section className="space-y-6">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-8 h-8 bg-gray-50 rounded-xl flex items-center justify-center text-gray-400 text-xs font-black">04</div>
                  <h4 className="text-[10px] font-black text-primary uppercase tracking-widest">Pricing & Economy</h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {/* Pricing Type */}
                  <div>
                    <label className={labelClasses}>Pricing Type</label>
                    <CustomSelect
                      value={versionSettings.pricingType}
                      onChange={val => setVersionSettings({...versionSettings, pricingType: val as 'cash' | 'credits' | 'free'})}
                      options={[
                        { value: 'cash', label: 'Cash' },
                        { value: 'credits', label: 'Coin' },
                        { value: 'free', label: 'Free' }
                      ]}
                      className="mt-2"
                    />
                  </div>
                  {/* Sprint Preview Mode */}
                  <div>
                    <label className={labelClasses}>Sprint Preview Mode</label>
                    <CustomSelect
                      value={versionSettings.previewMode || 'vectorise'}
                      onChange={val => setVersionSettings({...versionSettings, previewMode: val as 'vectorise' | 'flow'})}
                      options={[
                        { value: 'vectorise', label: 'Vectorise Mode' },
                        { value: 'flow', label: 'Flow Mode' }
                      ]}
                      className="mt-2"
                    />
                    <p className="text-[8px] text-gray-400 font-bold mt-1 uppercase tracking-widest leading-relaxed">
                      Default is Vectorise. Flow Mode allows continuous preview from Move to Move without signing in.
                    </p>
                  </div>

                  {/* Price / points cost */}
                  {versionSettings.pricingType === 'free' ? (
                    <div className="md:col-span-2 bg-emerald-50/60 border border-emerald-200/70 rounded-2xl p-5 flex items-center justify-between gap-4">
                      <div>
                        <span className="text-[10px] font-black text-[#0E7850] uppercase tracking-widest block">Free Sprint Access</span>
                        <p className="text-xs font-medium text-gray-600 mt-1">
                          Participants can access and complete this sprint at no cost (₦0 / 0 Coins).
                        </p>
                      </div>
                      <span className="px-3 py-1 rounded-xl bg-white border border-emerald-200 text-xs font-black text-[#0E7850] uppercase tracking-widest shrink-0">
                        Free
                      </span>
                    </div>
                  ) : versionSettings.pricingType === 'credits' ? (
                    <div>
                      <label className={labelClasses}>Coin Cost</label>
                      <input 
                        type="number" 
                        min={0}
                        value={versionSettings.pointCost} 
                        onChange={e => setVersionSettings({...versionSettings, pointCost: Math.max(0, Number(e.target.value))})}
                        className={registryInputClasses + " mt-2"}
                        placeholder="0" 
                      />
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className={labelClasses}>01. Standard Access Price (NGN)</label>
                        <input 
                          type="number" 
                          min={0}
                          value={versionSettings.standardPrice ?? versionSettings.price} 
                          onChange={e => {
                            const val = Math.max(0, Number(e.target.value));
                            setVersionSettings({...versionSettings, standardPrice: val, price: val});
                          }}
                          className={registryInputClasses + " mt-2"}
                          placeholder="500" 
                        />
                      </div>
                      <div>
                        <label className={labelClasses}>02. Complete Access Price (NGN)</label>
                        <input 
                          type="number" 
                          min={0}
                          value={versionSettings.completePrice ?? 1000} 
                          onChange={e => setVersionSettings({...versionSettings, completePrice: Math.max(0, Number(e.target.value))})}
                          className={registryInputClasses + " mt-2"}
                          placeholder="1000" 
                        />
                      </div>
                    </>
                  )}

                  {/* Archive Outcome Tag */}
                  <div className="md:col-span-2">
                    <label className={labelClasses}>Archive Outcome Tag</label>
                    <CustomSelect
                      value={versionSettings.outcomeTag}
                      onChange={val => setVersionSettings({...versionSettings, outcomeTag: String(val)})}
                      options={OUTCOME_TAGS}
                      className="mt-2"
                    />
                  </div>
                </div>
              </section>

              {/* 05 Engagement Settings */}
              <section className="space-y-6">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-8 h-8 bg-gray-50 rounded-xl flex items-center justify-center text-gray-400 text-xs font-black">05</div>
                  <h4 className="text-[10px] font-black text-primary uppercase tracking-widest">Engagement Settings</h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {/* Check in Reminders */}
                  <div className="md:col-span-2 flex items-center justify-between p-5 bg-gray-50 border border-gray-100 rounded-2xl">
                    <div>
                      <label className="text-[11px] font-black text-gray-900 uppercase tracking-widest block mb-1">Daily Check-in Reminder</label>
                      <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">Enable to keep pushing reminders after completion</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setVersionSettings({...versionSettings, checkInReminder: !versionSettings.checkInReminder})}
                      className={`w-12 h-6 rounded-full transition-all duration-300 relative shrink-0 ${versionSettings.checkInReminder ? "bg-primary shadow-lg shadow-primary/20" : "bg-gray-200"}`}
                    >
                      <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all duration-300 shadow-sm ${versionSettings.checkInReminder ? "right-1" : "left-1"}`} />
                    </button>
                  </div>

                  {/* Check in Reminders Duration */}
                  {versionSettings.checkInReminder && (
                    <div className="md:col-span-2 space-y-2">
                      <label className={labelClasses}>Reminder Active Duration (Moves)</label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={versionSettings.checkInReminderDays}
                        onChange={e => setVersionSettings({...versionSettings, checkInReminderDays: Math.max(1, Number(e.target.value))})}
                        className={registryInputClasses + " mt-2"}
                      />
                    </div>
                  )}
                </div>
              </section>

            </div>

            {/* Create Button */}
            <div className="pt-8 border-t border-gray-100 flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setShowAddVersionFullBleed(false)} className="px-6 py-3.5 border-gray-200 font-black uppercase text-[10px] tracking-widest rounded-xl">
                Cancel
              </Button>
              <Button 
                onClick={handleCreateNewVersion} 
                isLoading={isCreatingVersion}
                className="px-8 py-3.5 bg-primary text-white font-black uppercase text-[10px] tracking-widest rounded-xl shadow-lg hover:shadow-primary/20"
              >
                Create New Version
              </Button>
            </div>

          </div>
        </div>
      )}

      {/* Success Dialog for view newly created sprint */}
      {showCreatedPopup && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in shadow-2xl">
          <div className="bg-white rounded-[2rem] p-8 max-w-sm w-full shadow-2xl border border-gray-100 flex flex-col items-center text-center animate-scale-up">
            <div className="w-12 h-12 bg-emerald-50 rounded-full flex items-center justify-center text-emerald-500 mb-4 border border-emerald-100">
              <CheckCircle2 size={24} />
            </div>
            <h3 className="text-base font-black text-gray-900 uppercase tracking-wider mb-2">New Version Created!</h3>
            <p className="text-xs text-gray-500 mb-6 leading-relaxed">The new version of the sprint has been created with all original contents duplicate. Choose view below to start editing settings for this version.</p>
            <div className="flex gap-3 w-full">
              <button 
                type="button"
                onClick={() => {
                  setShowCreatedPopup(false);
                  setNewlyCreatedSprintId('');
                }}
                className="flex-1 py-3 border border-gray-200 rounded-xl text-xs font-black uppercase tracking-widest text-gray-400 hover:text-gray-600 bg-white hover:bg-gray-50 transition-all cursor-pointer"
              >
                Close
              </button>
              <button 
                type="button"
                onClick={() => {
                  setShowCreatedPopup(false);
                  navigate(`/coach/sprint/edit/${newlyCreatedSprintId}`);
                  window.location.reload();
                }}
                className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-xs font-black uppercase tracking-widest shadow-md transition-all active:scale-95 cursor-pointer"
              >
                View
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Registry Settings Full Bleed Overlay */}
      {showSettings && (
        <div className="fixed inset-0 z-[60] bg-[#FAFAFA] flex flex-col overflow-y-auto animate-fade-in font-sans">
          <div className="w-full max-w-4xl mx-auto py-16 px-6 sm:px-8">
            <div className="flex justify-between items-center pb-8 border-b border-gray-200 mb-12 flex-shrink-0">
              <h3 className="text-3xl font-black text-gray-900 tracking-tight">{(isAdmin && !isFoundational) ? 'Sprint Audit Diff' : 'Sprint Settings'}</h3>
              <button onClick={() => setShowSettings(false)} className="bg-white hover:bg-gray-100 border border-gray-200 shadow-sm text-gray-400 hover:text-gray-600 transition-colors p-3 rounded-2xl flex items-center justify-center cursor-pointer">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="space-y-16">
                
                {isAdmin && !isFoundational ? (
                    <section className="space-y-8">
                        {/* FULL DIFF FOR ALL REGISTRY FIELDS */}
                        <div className="bg-primary/5 p-6 rounded-[2rem] border border-primary/10 mb-8">
                            <label className={labelClasses + " text-primary mb-4 block"}>Administrative Actions</label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2 block">Pricing Type</label>
                                    <CustomSelect 
                                        value={editSettings.pricingType || 'cash'} 
                                        onChange={val => setEditSettings({...editSettings, pricingType: val as 'cash' | 'credits' | 'free'})}
                                        options={[
                                            { value: 'cash', label: 'Cash' },
                                            { value: 'credits', label: 'Coin' },
                                            { value: 'free', label: 'Free' }
                                        ]}
                                        className="mt-2"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2 block">Currency</label>
                                    <CustomSelect 
                                        value={editSettings.currency || 'NGN'} 
                                        onChange={val => setEditSettings({...editSettings, currency: String(val)})}
                                        options={SUPPORTED_CURRENCIES}
                                        className="mt-2"
                                    />
                                </div>
                                {editSettings.pricingType === 'free' ? (
                                    <div className="sm:col-span-2 bg-white border border-emerald-200/80 rounded-2xl px-5 py-4 flex items-center justify-between gap-4">
                                        <div>
                                            <span className="text-[10px] font-black text-[#0E7850] uppercase tracking-widest block">Free Sprint Access</span>
                                            <p className="text-xs font-medium text-gray-500 mt-0.5">
                                                This sprint is free for participants (₦0 / 0 Coins).
                                            </p>
                                        </div>
                                        <span className="px-3 py-1 rounded-xl bg-emerald-50 text-xs font-black text-[#0E7850] uppercase tracking-widest shrink-0">
                                            Free
                                        </span>
                                    </div>
                                ) : editSettings.pricingType === 'credits' ? (
                                    <div className="sm:col-span-2">
                                        <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2 block">Coin Cost</label>
                                        <input 
                                            type="number" 
                                            min={0}
                                            value={editSettings.pointCost ?? 0} 
                                            onChange={e => setEditSettings({...editSettings, pointCost: Math.max(0, Number(e.target.value))})}
                                            className="w-full px-6 py-4 bg-white border border-primary/20 rounded-2xl text-lg font-black text-primary shadow-sm outline-none focus:ring-4 focus:ring-primary/5"
                                            placeholder="0"
                                        />
                                    </div>
                                ) : (
                                    <>
                                        <div>
                                            <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2 block">01. Standard Access Price</label>
                                            <input 
                                                type="number" 
                                                min={0}
                                                value={editSettings.standardPrice ?? editSettings.price ?? 500} 
                                                onChange={e => {
                                                    const val = Math.max(0, Number(e.target.value));
                                                    setEditSettings({...editSettings, standardPrice: val, price: val});
                                                }}
                                                className="w-full px-6 py-4 bg-white border border-primary/20 rounded-2xl text-lg font-black text-primary shadow-sm outline-none focus:ring-4 focus:ring-primary/5"
                                                placeholder="500"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2 block">02. Complete Access Price</label>
                                            <input 
                                                type="number" 
                                                min={0}
                                                value={editSettings.completePrice ?? 1000} 
                                                onChange={e => setEditSettings({...editSettings, completePrice: Math.max(0, Number(e.target.value))})}
                                                className="w-full px-6 py-4 bg-white border border-primary/20 rounded-2xl text-lg font-black text-primary shadow-sm outline-none focus:ring-4 focus:ring-primary/5"
                                                placeholder="1000"
                                            />
                                        </div>
                                    </>
                                )}
                                <div className="sm:col-span-2 pt-2">
                                    <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2 block">
                                        Referral Share Text (Optional Sprint Override)
                                    </label>
                                    <textarea
                                        rows={3}
                                        value={editSettings.referralText || ''}
                                        onChange={e => setEditSettings({...editSettings, referralText: e.target.value})}
                                        className="w-full px-5 py-3.5 bg-white border border-primary/20 rounded-2xl text-xs font-medium text-gray-800 shadow-sm outline-none focus:ring-4 focus:ring-primary/5 resize-y"
                                        placeholder="Leave blank to use global referral text from Admin -> Sprints -> Sprint Settings. Optional tokens: {sprintTitle}, {link}"
                                    />
                                </div>
                                <div className="sm:col-span-2 pt-4 mt-2 border-t border-primary/10">
                                    <label className="text-[10px] font-black text-primary uppercase tracking-widest mb-3 block">
                                        Going Live Setup
                                    </label>
                                    <GoingLiveSetupFields
                                        value={{
                                            isComingSoon: Boolean(editSettings.isComingSoon),
                                            launchDate: editSettings.launchDate || defaultLaunchIsoDate(),
                                            preRegistrationEnabled: Boolean(editSettings.preRegistrationEnabled),
                                            hasLimitedSlots: Boolean(editSettings.hasLimitedSlots),
                                            slotLimit: editSettings.slotLimit ?? null,
                                        }}
                                        onChange={next => setEditSettings({ ...editSettings, ...next })}
                                        interestCount={sprint?.interestCount || 0}
                                        reservedCount={sprint?.reservedCount || 0}
                                        showStats={true}
                                    />
                                </div>
                                <div className="sm:col-span-2 pt-4 mt-2 border-t border-primary/10">
                                    <ActionPreviewCardsConfigurator
                                        sprint={sprint}
                                        cards={Array.isArray(editSettings.actionPreviewCards) ? editSettings.actionPreviewCards : []}
                                        onChange={(next: ActionPreviewCardConfig[]) =>
                                            setEditSettings({ ...editSettings, actionPreviewCards: next })
                                        }
                                        onPreviewClick={() => setIsActionPreviewModalOpen(true)}
                                        compactHeader={true}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-6">
                            <DiffHighlight label="Title" original={originalSprint?.title} updated={editSettings.title} />
                            <DiffHighlight label="Subtitle" original={originalSprint?.subtitle} updated={editSettings.subtitle} />
                            <DiffHighlight label="Cover Image URL" original={originalSprint?.coverImageUrl} updated={editSettings.coverImageUrl} />
                            <DiffHighlight label="Sprint Description / Overview" original={originalSprint?.description} updated={editSettings.description} />
                            <DiffHighlight label="Archive Outcome Tag" original={originalSprint?.outcomeTag} updated={editSettings.outcomeTag} />
                            
                            <div className="grid grid-cols-2 gap-4">
                                <DiffHighlight label="Category" original={originalSprint?.category} updated={editSettings.category} />
                                <DiffHighlight label="Audience" original={originalSprint?.audience} updated={editSettings.audience} />
                            </div>
                            <DiffHighlight label="Override Orchestrator" original={originalSprint?.overrideOrchestrator ? "Yes" : "No"} updated={editSettings.overrideOrchestrator ? "Yes" : "No"} />
                            <div className="grid grid-cols-2 gap-4">
                                <DiffHighlight label="Duration" original={originalSprint?.duration} updated={editSettings.duration} />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <DiffHighlight label="Sprint Type" original={originalSprint?.sprintType} updated={editSettings.sprintType} />
                                <DiffHighlight label="Pricing Type" original={originalSprint?.pricingType} updated={editSettings.pricingType} />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <DiffHighlight label="Point Cost" original={originalSprint?.pointCost} updated={editSettings.pointCost} />
                                <DiffHighlight label="Preview Mode" original={originalSprint?.previewMode} updated={editSettings.previewMode} />
                            </div>
                            <DiffHighlight label="Action Step Preview Cards" original={originalSprint?.actionPreviewCards} updated={editSettings.actionPreviewCards} />
                            <div className="mt-8 pt-8 border-t border-gray-100">
                                <h4 className="text-[10px] font-black text-primary uppercase tracking-widest mb-6">Dynamic Sections Diff</h4>
                                <DiffHighlight label="Dynamic Sections" original={originalSprint?.dynamicSections} updated={editSettings.dynamicSections} />
                            </div>
                            <div className="mt-8 pt-8 border-t border-gray-100">
                                <h4 className="text-[10px] font-black text-primary uppercase tracking-widest mb-6">Curriculum Diff</h4>
                                <DiffHighlight label="Daily Content" original={originalSprint?.dailyContent} updated={sprint?.dailyContent} />
                            </div>
                        </div>
                    </section>
                ) : (
                    <>
                        {/* Dynamic Sections Loop ordered 01 -> 02 -> 03 -> 04 */}
                        {Array.isArray(editSettings.dynamicSections) && [...editSettings.dynamicSections]
                            .sort((a, b) => {
                                const order = ['identity', 'overview', 'metadata', 'pricing'];
                                const idxA = order.indexOf(a.id);
                                const idxB = order.indexOf(b.id);
                                return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
                            })
                            .map((section) => {
                            const sectionIndex = editSettings.dynamicSections?.findIndex(s => s.id === section.id) ?? -1;
                            if (section.id === 'identity') {
                                return (
                                    <section key={section.id} className="space-y-6">
                                        <div className="flex items-center gap-3 mb-6">
                                            <div className="w-8 h-8 bg-gray-150 rounded-xl flex items-center justify-center text-gray-500 text-xs font-black">01</div>
                                            <h4 className="text-[10px] font-black text-primary uppercase tracking-widest">Sprint Identity</h4>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="md:col-span-2">
                                                <label className={labelClasses}>Sprint Title</label>
                                                <input type="text" value={editSettings.title || ''} onChange={e => setEditSettings({...editSettings, title: e.target.value})} className={registryInputClasses + " mt-2"} />
                                            </div>
                                            <div className="md:col-span-2">
                                                <label className={labelClasses}>Sprint Subtitle</label>
                                                <input type="text" value={editSettings.subtitle || ''} onChange={e => setEditSettings({...editSettings, subtitle: e.target.value})} className={registryInputClasses + " mt-2"} />
                                            </div>
                                            <div className="md:col-span-2">
                                                <label className={labelClasses}>Action Trigger</label>
                                                <input type="text" value={editSettings.actionTrigger || ''} onChange={e => setEditSettings({...editSettings, actionTrigger: e.target.value})} className={registryInputClasses + " mt-2"} placeholder="e.g. Start by seeing how you actually spend your time." />
                                            </div>
                                            <div className="md:col-span-2">
                                                <label className={labelClasses}>Cover Image URL</label>
                                                <input type="url" value={editSettings.coverImageUrl || ''} onChange={e => setEditSettings({...editSettings, coverImageUrl: e.target.value})} className={registryInputClasses + " mt-2"} />
                                            </div>
                                        </div>
                                    </section>
                                );
                            }

                            if (section.id === 'metadata') {
                                return (
                                    <section key={section.id} className="space-y-6">
                                        <div className="flex items-center gap-3 mb-6">
                                            <div className="w-8 h-8 bg-gray-150 rounded-xl flex items-center justify-center text-gray-500 text-xs font-black">03</div>
                                            <h4 className="text-[10px] font-black text-primary uppercase tracking-widest">Metadata</h4>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                            <div>
                                                <label className={labelClasses}>Duration (Move)</label>
                                                <input
                                                    type="number"
                                                    min={1}
                                                    step={1}
                                                    inputMode="numeric"
                                                    value={editSettings.duration ?? ''}
                                                    onChange={e => {
                                                        const raw = e.target.value;
                                                        if (raw === '') {
                                                            setEditSettings({ ...editSettings, duration: undefined });
                                                            return;
                                                        }
                                                        const parsed = parseInt(raw, 10);
                                                        if (!Number.isNaN(parsed)) {
                                                            setEditSettings({ ...editSettings, duration: parsed });
                                                        }
                                                    }}
                                                    placeholder="e.g. 7"
                                                    className={registryInputClasses + " mt-2"}
                                                />
                                            </div>
                                            <div>
                                                <label className={labelClasses}>Discovery Category</label>
                                                <CustomSelect
                                                    value={editSettings.category || ''}
                                                    onChange={val => setEditSettings({...editSettings, category: String(val)})}
                                                    options={ALL_CATEGORIES}
                                                    className="mt-2"
                                                />
                                            </div>
                                            <div className="relative">
                                                <label className={labelClasses}>Audience</label>
                                                <div 
                                                    onClick={() => setIsAudienceDropdownOpen(!isAudienceDropdownOpen)}
                                                    className={`${registryInputClasses} mt-2 cursor-pointer flex justify-between items-center bg-white border border-gray-100 px-4 py-2.5 rounded-xl`}
                                                >
                                                    <span className="text-gray-700 font-bold text-xs select-none">
                                                        {editSettings.audience && editSettings.audience.length > 0 
                                                            ? editSettings.audience.join(", ") 
                                                            : "Select target audience..."}
                                                    </span>
                                                    <span className="text-[10px] text-gray-400">▼</span>
                                                </div>
                                                {isAudienceDropdownOpen && (
                                                    <>
                                                        <div className="fixed inset-0 z-30" onClick={() => setIsAudienceDropdownOpen(false)}></div>
                                                        <div className="absolute left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border border-gray-100 rounded-xl shadow-xl z-40 p-1 flex flex-col gap-0.5" onClick={e => e.stopPropagation()}>
                                                            {(() => {
                                                                const opts = ["Entrepreneur", "Business Owner", "Freelancer/Consultant", "9-5 Professional", "Student/Graduate", "Creative/Hustler"];
                                                                if (user?.role === UserRole.ADMIN) {
                                                                    opts.push("Coach");
                                                                }
                                                                return opts;
                                                            })().map(opt => {
                                                                const isSelected = editSettings.audience?.includes(opt);
                                                                return (
                                                                    <div 
                                                                        key={opt}
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            const currentAudience = editSettings.audience || [];
                                                                            const updated = isSelected 
                                                                                ? currentAudience.filter(x => x !== opt)
                                                                                : [...currentAudience, opt];
                                                                            setEditSettings(prev => ({ 
                                                                                ...prev, 
                                                                                audience: updated,
                                                                                overrideOrchestrator: updated.length === 0 ? false : (prev.overrideOrchestrator || false)
                                                                            }));
                                                                        }}
                                                                        className={`flex items-center gap-2.5 px-3 py-2 rounded-lg cursor-pointer text-xs font-bold transition-all ${
                                                                            isSelected 
                                                                                ? 'bg-primary/5 text-primary' 
                                                                                : 'text-gray-600 hover:bg-gray-50'
                                                                        }`}
                                                                    >
                                                                        <input 
                                                                            type="checkbox" 
                                                                            checked={isSelected}
                                                                            onChange={() => {}}
                                                                            className="rounded border-gray-300 text-primary focus:ring-primary h-3.5 w-3.5"
                                                                        />
                                                                        <span>{opt}</span>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </>
                                                )}
                                            </div>
                                            <div>
                                                <label className={labelClasses}>Sprint Type</label>
                                                <CustomSelect
                                                    value={editSettings.sprintType || 'Core'}
                                                    onChange={val => setEditSettings({...editSettings, sprintType: val as any})}
                                                    options={["Fundamentals", "Core", "Expert"]}
                                                    className="mt-2"
                                                />
                                            </div>
                                            <div>
                                                <label className={labelClasses}>Version Number</label>
                                                <input 
                                                    type="number" 
                                                    value={editSettings.versionNumber ?? 1} 
                                                    onChange={e => setEditSettings({...editSettings, versionNumber: Math.max(1, Number(e.target.value))})} 
                                                    className={registryInputClasses + " mt-2"} 
                                                    placeholder="e.g. 1"
                                                />
                                            </div>
                                            <div className="md:col-span-2">
                                                <label className={labelClasses}>Version Tag (Admins/Coaches See This)</label>
                                                <input 
                                                    type="text" 
                                                    value={editSettings.versionTag || ''} 
                                                    onChange={e => setEditSettings({...editSettings, versionTag: e.target.value})} 
                                                    className={registryInputClasses + " mt-2"} 
                                                    placeholder="e.g. Redesign, A/B Test, Marketing, v1-core"
                                                />
                                            </div>
                                            <div className={`md:col-span-2 flex items-center gap-3 border rounded-2xl p-4 mt-2 transition-all ${
                                                (!editSettings.audience || editSettings.audience.length === 0)
                                                ? 'bg-gray-50 border-gray-200 opacity-60'
                                                : 'bg-[#F4F9F6] border-emerald-500/10'
                                            }`}>
                                                <input
                                                    type="checkbox"
                                                    id="overrideOrchestratorEdit"
                                                    name="overrideOrchestrator"
                                                    checked={editSettings.overrideOrchestrator || false}
                                                    disabled={!editSettings.audience || editSettings.audience.length === 0}
                                                    onChange={(e) => {
                                                        const checked = e.target.checked;
                                                        setEditSettings(prev => ({ ...prev, overrideOrchestrator: checked }));
                                                    }}
                                                    className="rounded border-emerald-500/30 text-emerald-600 focus:ring-emerald-500 h-4 w-4 disabled:opacity-50 disabled:cursor-not-allowed"
                                                />
                                                <div>
                                                    <label htmlFor="overrideOrchestratorEdit" className={`block text-xs font-black uppercase tracking-wider ${
                                                        (!editSettings.audience || editSettings.audience.length === 0)
                                                        ? 'text-gray-400 cursor-not-allowed'
                                                        : 'text-gray-900 cursor-pointer'
                                                    }`}>
                                                        Override Orchestrator to appear in the Explore page
                                                    </label>
                                                    <p className={`text-[10px] font-medium ${
                                                        (!editSettings.audience || editSettings.audience.length === 0)
                                                        ? 'text-gray-400'
                                                        : 'text-emerald-700/70'
                                                    }`}>
                                                        {(!editSettings.audience || editSettings.audience.length === 0)
                                                            ? '⚠️ Select at least one target audience above to enable override.'
                                                            : 'Force this sprint to bypass orchestrator assignment and appear in the Explore page.'
                                                        }
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    </section>
                                );
                            }

                            if (section.id === 'pricing') {
                                const resolvedTiers = resolveSprintPricingTiers({
                                    ...editSettings,
                                    duration: editSettings.duration || sprint?.duration || 5,
                                });
                                return (
                                    <section key={section.id} className="space-y-6">
                                        <div className="flex items-center gap-3 mb-6">
                                            <div className="w-8 h-8 bg-gray-150 rounded-xl flex items-center justify-center text-gray-500 text-xs font-black">04</div>
                                            <h4 className="text-[10px] font-black text-primary uppercase tracking-widest">Pricing & Economy</h4>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                            <div>
                                                <label className={labelClasses}>Pricing Type</label>
                                                <CustomSelect
                                                    value={editSettings.pricingType || 'cash'}
                                                    onChange={val => setEditSettings({...editSettings, pricingType: val as 'cash' | 'credits' | 'free'})}
                                                    options={[
                                                        { value: "cash", label: "Cash" },
                                                        { value: "credits", label: "Coin" },
                                                        { value: "free", label: "Free" }
                                                    ]}
                                                    className="mt-2"
                                                />
                                            </div>
                                            <div>
                                                <label className={labelClasses}>Sprint Preview Mode</label>
                                                <CustomSelect
                                                    value={editSettings.previewMode || 'vectorise'}
                                                    onChange={val => setEditSettings({...editSettings, previewMode: val as 'vectorise' | 'flow'})}
                                                    options={[
                                                        { value: "vectorise", label: "Vectorise Mode" },
                                                        { value: "flow", label: "Flow Mode" }
                                                    ]}
                                                    className="mt-2"
                                                />
                                                <p className="text-[8px] text-gray-400 font-bold mt-1 uppercase tracking-widest leading-relaxed">
                                                    Default is Vectorise. Flow Mode allows continuous preview from Move to Move without signing in.
                                                </p>
                                            </div>
                                            {editSettings.pricingType === 'free' ? (
                                                <div className="md:col-span-2 bg-emerald-50/60 border border-emerald-200/70 rounded-2xl p-5 flex items-center justify-between gap-4">
                                                    <div>
                                                        <span className="text-[10px] font-black text-[#0E7850] uppercase tracking-widest block">Free Sprint Access</span>
                                                        <p className="text-xs font-medium text-gray-600 mt-1">
                                                            Participants can start and complete all {editSettings.duration || sprint?.duration || 7} moves for free (₦0 / 0 Coins).
                                                        </p>
                                                    </div>
                                                    <span className="px-3 py-1 rounded-xl bg-white border border-emerald-200 text-xs font-black text-[#0E7850] uppercase tracking-widest shrink-0">
                                                        Free
                                                    </span>
                                                </div>
                                            ) : editSettings.pricingType === 'credits' ? (
                                                <div>
                                                    <label className={labelClasses}>Coin Cost</label>
                                                    <input type="number" min={0} value={editSettings.pointCost || 0} onChange={e => setEditSettings({...editSettings, pointCost: Math.max(0, Number(e.target.value))})} className={registryInputClasses + " mt-2"} placeholder="0" />
                                                </div>
                                            ) : (
                                                <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-6">
                                                    {/* 01. Standard Access */}
                                                    <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4 shadow-2xs">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div>
                                                                <span className="text-[10px] font-black text-primary uppercase tracking-wider block">
                                                                    {resolvedTiers.standard.number} {resolvedTiers.standard.name}
                                                                </span>
                                                                <span className="inline-block mt-1 px-2 py-0.5 rounded bg-gray-100 text-gray-600 text-[9px] font-bold uppercase tracking-wider">
                                                                    {resolvedTiers.standard.badge}
                                                                </span>
                                                            </div>
                                                            <span className="text-lg font-black text-gray-900 tabular-nums">
                                                                {resolvedTiers.standard.formattedPrice}
                                                            </span>
                                                        </div>

                                                        <div>
                                                            <label className={labelClasses}>
                                                                Standard Price ({editSettings.currency || 'NGN'})
                                                            </label>
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                value={editSettings.standardPrice ?? editSettings.price ?? 500}
                                                                onChange={e => {
                                                                    const val = Math.max(0, Number(e.target.value));
                                                                    setEditSettings({
                                                                        ...editSettings,
                                                                        standardPrice: val,
                                                                        price: val
                                                                    });
                                                                }}
                                                                className={registryInputClasses + " mt-1.5"}
                                                                placeholder="500"
                                                            />
                                                        </div>

                                                        <div className="pt-3 border-t border-gray-100 space-y-1.5">
                                                            <span className="text-[9px] font-black text-gray-400 uppercase tracking-wider block">
                                                                Card Details (Auto-applied)
                                                            </span>
                                                            {resolvedTiers.standard.features.map((feat, fIdx) => (
                                                                <div key={fIdx} className="flex items-start gap-2 text-xs text-gray-600 font-medium">
                                                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0E7850] shrink-0 mt-0.5" />
                                                                    <span>{feat}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>

                                                    {/* 02. Complete Access */}
                                                    <div className="bg-white rounded-2xl border border-[#0E7850]/30 p-5 space-y-4 shadow-2xs">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div>
                                                                <span className="text-[10px] font-black text-gray-900 uppercase tracking-wider block">
                                                                    {resolvedTiers.complete.number} {resolvedTiers.complete.name}
                                                                </span>
                                                                <span className="inline-block mt-1 px-2 py-0.5 rounded bg-[#0E7850]/10 text-[#0E7850] text-[9px] font-black uppercase tracking-wider">
                                                                    {resolvedTiers.complete.badge}
                                                                </span>
                                                            </div>
                                                            <span className="text-lg font-black text-[#0E7850] tabular-nums">
                                                                {resolvedTiers.complete.formattedPrice}
                                                            </span>
                                                        </div>

                                                        <div>
                                                            <label className={labelClasses}>
                                                                Complete Price ({editSettings.currency || 'NGN'})
                                                            </label>
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                value={editSettings.completePrice ?? 1000}
                                                                onChange={e => {
                                                                    const val = Math.max(0, Number(e.target.value));
                                                                    setEditSettings({
                                                                        ...editSettings,
                                                                        completePrice: val
                                                                    });
                                                                }}
                                                                className={registryInputClasses + " mt-1.5"}
                                                                placeholder="1000"
                                                            />
                                                        </div>

                                                        <div className="pt-3 border-t border-gray-100 space-y-1.5">
                                                            <span className="text-[9px] font-black text-gray-400 uppercase tracking-wider block">
                                                                Card Details (Auto-applied)
                                                            </span>
                                                            {resolvedTiers.complete.features.map((feat, fIdx) => (
                                                                <div key={fIdx} className="flex items-start gap-2 text-xs text-gray-600 font-medium">
                                                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0E7850] shrink-0 mt-0.5" />
                                                                    <span>{feat}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </section>
                                );
                            }

                            if (section.id === 'overview') {
                                return (
                                    <section key={section.id} className="space-y-6">
                                        <div className="flex items-center gap-3 mb-6">
                                            <div className="w-8 h-8 bg-gray-150 rounded-xl flex items-center justify-center text-gray-500 text-xs font-black">02</div>
                                            <h4 className="text-[10px] font-black text-primary uppercase tracking-widest">Sprint Overview</h4>
                                        </div>
                                        <label className={labelClasses}>
                                            Detailed Overview
                                        </label>

                                        <div className="space-y-2">
                                            <FormattingToolbar 
                                                onFormat={(prefix, suffix) => {
                                                    const textarea = document.getElementById(`section-body-${section.id}`) as HTMLTextAreaElement;
                                                    if (!textarea) return;
                                                    const start = textarea.selectionStart;
                                                    const end = textarea.selectionEnd;
                                                    const text = textarea.value;
                                                    const before = text.substring(0, start);
                                                    const selection = text.substring(start, end);
                                                    const after = text.substring(end);
                                                    const newValue = before + prefix + selection + suffix + after;
                                                    if (sectionIndex >= 0) handleDynamicSectionChange(sectionIndex, 'body', newValue);
                                                    setTimeout(() => {
                                                        textarea.focus();
                                                        textarea.setSelectionRange(start + prefix.length, end + prefix.length);
                                                    }, 0);
                                                }}
                                            />
                                            <textarea 
                                                id={`section-body-${section.id}`}
                                                value={section.body} 
                                                onChange={e => sectionIndex >= 0 && handleDynamicSectionChange(sectionIndex, 'body', e.target.value)}
                                                rows={12} 
                                                className={registryInputClasses + " resize-none mt-2"} 
                                                placeholder="Enter the comprehensive sprint overview..."
                                            />
                                        </div>
                                        <div className="mt-4 p-4 bg-gray-50 rounded-lg border border-gray-100">
                                            <h5 className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-4">Preview:</h5>
                                            <div className="bg-white rounded-xl p-4 border border-gray-100">
                                                <DynamicSectionRenderer section={section} />
                                            </div>
                                        </div>
                                    </section>
                                );
                            }

                            return null;
                        })}

                        {isAdmin && (
                          <>
                            <section className="space-y-4 pt-6 border-t border-gray-100">
                              <div className="flex items-center gap-3 mb-2">
                                <div className="w-8 h-8 bg-primary/10 rounded-xl flex items-center justify-center text-primary text-xs font-black">05</div>
                                <h4 className="text-[10px] font-black text-primary uppercase tracking-widest">Admin Referral Text Override</h4>
                              </div>
                              <textarea
                                rows={3}
                                value={editSettings.referralText || ''}
                                onChange={e => setEditSettings({...editSettings, referralText: e.target.value})}
                                className={registryInputClasses + " resize-y"}
                                placeholder="Leave blank to use the global referral text written in Admin -> Sprints -> Sprint Settings. Optional tokens: {sprintTitle}, {link}"
                              />
                            </section>

                            <section className="space-y-4 pt-6 border-t border-gray-100">
                              <div className="flex items-center gap-3 mb-2">
                                <div className="w-8 h-8 bg-primary/10 rounded-xl flex items-center justify-center text-primary text-xs font-black">06</div>
                                <h4 className="text-[10px] font-black text-primary uppercase tracking-widest">Going Live Setup</h4>
                              </div>
                              <GoingLiveSetupFields
                                value={{
                                  isComingSoon: Boolean(editSettings.isComingSoon),
                                  launchDate: editSettings.launchDate || defaultLaunchIsoDate(),
                                  preRegistrationEnabled: Boolean(editSettings.preRegistrationEnabled),
                                  hasLimitedSlots: Boolean(editSettings.hasLimitedSlots),
                                  slotLimit: editSettings.slotLimit ?? null,
                                }}
                                onChange={next => setEditSettings({ ...editSettings, ...next })}
                                interestCount={sprint?.interestCount || 0}
                                reservedCount={sprint?.reservedCount || 0}
                                showStats={true}
                              />
                            </section>

                            <section className="space-y-4 pt-6 border-t border-gray-100">
                              <div className="flex items-center gap-3 mb-2">
                                <div className="w-8 h-8 bg-primary/10 rounded-xl flex items-center justify-center text-primary text-xs font-black">07</div>
                                <h4 className="text-[10px] font-black text-primary uppercase tracking-widest">What&apos;s Coming Next (Action Preview)</h4>
                              </div>
                              <ActionPreviewCardsConfigurator
                                sprint={sprint}
                                cards={Array.isArray(editSettings.actionPreviewCards) ? editSettings.actionPreviewCards : []}
                                onChange={(next: ActionPreviewCardConfig[]) =>
                                  setEditSettings({ ...editSettings, actionPreviewCards: next })
                                }
                                onPreviewClick={() => setIsActionPreviewModalOpen(true)}
                                compactHeader={true}
                              />
                            </section>
                          </>
                        )}
                    </>
                )}

                <div className="flex gap-4 pt-6 border-t border-gray-100 flex-shrink-0">
                    <Button 
                        className="flex-1 py-4 font-black uppercase tracking-widest text-xs rounded-2xl" 
                        onClick={handleApplySettings}
                        disabled={settingsSaveStatus === 'saving'}
                    >
                        {settingsSaveStatus === 'saving' ? 'Saving...' : settingsSaveStatus === 'saved' ? 'Saved!' : isAdmin ? 'Apply Audit' : 'Save Settings'}
                    </Button>
                    <button 
                        className="flex-1 py-4 bg-white text-gray-400 font-black uppercase tracking-widest text-xs rounded-2xl border border-gray-100" 
                        onClick={() => setShowSettings(false)}
                        disabled={settingsSaveStatus === 'saving'}
                    >
                        {isAdmin ? 'Close Audit' : 'Cancel'}
                    </button>
                </div>
            </div>
          </div>
        </div>
      )}


      </div>
      
      <CoachMirrorPreviewModal 
        isOpen={showMirrorPreview} 
        onClose={() => setShowMirrorPreview(false)} 
        day={selectedDay} 
        dayContent={currentContent} 
        totalDays={sprint?.duration}
      />

      <FullBleedProgressNoteSlide
        isOpen={pendingSprintViewProgressNote !== null}
        day={selectedDay}
        totalDays={sprint?.duration}
        sprintId={sprint?.id}
        sprintTitle={sprint?.title}
        noteText={pendingSprintViewProgressNote?.noteText || ''}
        moveNotes={pendingSprintViewProgressNote?.moveNotes}
        isCoachPreview={true}
        sprint={sprint}
        onContinue={() => {
          const totalMoves = sprint?.duration || (Array.isArray(sprint?.dailyContent) ? sprint.dailyContent.length : 0) || 1;
          const isLastMoveSelected = selectedDay >= totalMoves;
          setPendingSprintViewProgressNote(null);
          if (isLastMoveSelected) {
            setShowCompletionPreview(true);
          } else {
            setShowDaySuccessPreview(true);
          }
        }}
      />

      <FullBleedProgressNoteSlide
        isOpen={fullBleedProgressNotePreview !== null}
        day={fullBleedProgressNotePreview?.day || selectedDay}
        totalDays={sprint?.duration}
        sprintId={sprint?.id}
        sprintTitle={sprint?.title}
        noteText={fullBleedProgressNotePreview?.noteText || ''}
        moveNotes={fullBleedProgressNotePreview?.moveNotes}
        isCoachPreview={true}
        sprint={sprint}
        onContinue={() => setFullBleedProgressNotePreview(null)}
        onExitPreview={() => setFullBleedProgressNotePreview(null)}
      />

      <CoachDaySuccessPreviewModal
        isOpen={showDaySuccessPreview}
        onClose={() => setShowDaySuccessPreview(false)}
        day={selectedDay}
        dayContent={currentContent}
        sprintName={sprint?.title}
        allDaysContent={sprint?.dailyContent}
        totalDuration={sprint?.duration}
      />

      <SprintCompletionModal
        isOpen={showCompletionPreview}
        sprintId={sprint?.id}
        isPreview={true}
        onClose={() => setShowCompletionPreview(false)}
        onStartNext={() => setShowCompletionPreview(false)}
        sprintTitle={sprint?.title}
        referralText={sprint?.referralText}
        streakCount={1}
        totalDays={sprint?.duration || (Array.isArray(sprint?.dailyContent) ? sprint.dailyContent.length : 5)}
        completedDay={sprint?.duration || selectedDay}
        completionNote={currentContent.completionNote}
      />

      <SwitchModeModal
        isOpen={isSwitchModeModalOpen}
        onClose={() => setIsSwitchModeModalOpen(false)}
        user={user}
        activeRole={activeRole}
        onSelectMode={(role, route) => {
          switchRole(role);
          if (role === UserRole.COACH || role === UserRole.ADMIN) {
            toast.success(`Switched to ${role === UserRole.COACH ? 'Coach' : 'Admin'} Mode`);
          } else {
            navigate(route);
          }
        }}
      />

      <ActionStepConfirmModal
        isOpen={confirmMarkStepIndex !== null}
        onConfirm={() => {
          if (confirmMarkStepIndex !== null) {
            setPreviewInputs(prev => ({
              ...prev,
              [confirmMarkStepIndex]: "Completed"
            }));
            setConfirmMarkStepIndex(null);
          }
        }}
        onSkip={() => {
          if (confirmMarkStepIndex !== null) {
            setPreviewInputs(prev => ({
              ...prev,
              [confirmMarkStepIndex]: "Skipped"
            }));
            setConfirmMarkStepIndex(null);
          }
        }}
        onCancel={() => setConfirmMarkStepIndex(null)}
      />

      <WhatComingNextPreviewSlide
        isOpen={isActionPreviewModalOpen}
        sprint={sprint}
        cards={Array.isArray(editSettings.actionPreviewCards) ? editSettings.actionPreviewCards : []}
        onClose={() => {
          setIsActionPreviewModalOpen(false);
          setIsActionPreviewPaymentOpen(false);
        }}
        onContinue={() => {
          const effectiveSprint = sprint ? { ...sprint, ...editSettings } as Sprint : null;
          const { isPaidSprint } = getSprintPaymentMode(effectiveSprint);
          if (isPaidSprint) {
            setIsActionPreviewPaymentOpen(true);
          } else {
            toast.success('Live preview finished (this sprint is Free — no payment bar triggered).');
            setIsActionPreviewModalOpen(false);
          }
        }}
      />

      <PreviewPaymentBottomModal
        isOpen={isActionPreviewPaymentOpen}
        onClose={() => setIsActionPreviewPaymentOpen(false)}
        sprint={sprint ? { ...sprint, ...editSettings } as Sprint : null}
        enrollment={null}
        targetMoveDay={3}
        onUnlocked={() => {
          setIsActionPreviewPaymentOpen(false);
          setIsActionPreviewModalOpen(false);
        }}
      />

      {scrolledDown && !(isAdmin && !isFoundational) && !showAdvancedActionModal && (
        <button 
          type="button"
          id="fixed-save-draft-btn"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleSaveDraft();
          }}
          disabled={saveStatus === 'saving'}
          className={`fixed bottom-6 right-6 z-50 h-11 px-4 rounded-full shadow-lg hover:scale-105 active:scale-95 transition-all duration-300 flex items-center gap-2 cursor-pointer border ${
            saveStatus === 'saved'
              ? 'bg-green-600 border-green-700 text-white'
              : hasChanges
                ? 'bg-primary text-white border-primary shadow-primary/25 shadow-xl'
                : 'bg-white text-gray-700 border-gray-200 hover:border-primary/40'
          }`}
          title={saveStatus === 'saving' ? 'Saving...' : saveStatus === 'saved' ? 'Saved Successfully!' : hasChanges ? 'Save Unsaved Changes' : 'Save Draft'}
        >
          {saveStatus === 'saving' ? (
            <>
              <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
              <span className="text-xs font-bold">Saving...</span>
            </>
          ) : saveStatus === 'saved' ? (
            <>
              <CheckCircle2 className="h-4.5 w-4.5 text-white animate-bounce" />
              <span className="text-xs font-bold">Saved!</span>
            </>
          ) : (
            <>
              <div className="relative">
                <Save className={`h-4 w-4 ${hasChanges ? 'text-white' : 'text-primary'}`} />
                {hasChanges && (
                  <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-300 animate-ping" />
                )}
              </div>
              <span className="text-xs font-bold">
                {hasChanges ? 'Save Changes' : 'Save Draft'}
              </span>
            </>
          )}
        </button>
      )}

      {/* First-Time Spotlight Tour & Coach Guide */}
      <SprintSpotlightTour 
        isOpen={isSpotlightTourOpen} 
        onClose={() => setIsSpotlightTourOpen(false)} 
        onOpenCoachGuide={() => setIsCoachGuideOpen(true)}
      />
      <CoachGuideModal 
        isOpen={isCoachGuideOpen} 
        onClose={() => setIsCoachGuideOpen(false)} 
        onStartSpotlightTour={() => setIsSpotlightTourOpen(true)}
      />

      {/* Sprint History Modal */}
      <AnimatePresence>
        {isSprintHistoryOpen && sprint && (() => {
          const baseLiveSprint = liveSprintBackup || sprint;
          const liveVersionNum = Math.max(1, Number(baseLiveSprint.versionNumber || 1));
          const activeSprintId = baseLiveSprint.id;

          const clonedSorted = allVersions.length > 1
            ? [...allVersions].sort((a, b) => {
                const origId = baseLiveSprint.parentSprintId || baseLiveSprint.id;
                const vA = a.id === origId ? 1 : Number(a.versionNumber || 1);
                const vB = b.id === origId ? 1 : Number(b.versionNumber || 1);
                return vB - vA;
              })
            : [];

          const timelineMap = new Map<number, SprintVersionSummary>();
          if (Array.isArray(baseLiveSprint.versionTimeline)) {
            baseLiveSprint.versionTimeline.forEach((entry) => {
              timelineMap.set(entry.versionNumber, entry);
            });
          }
          archivedVersions.forEach((snap) => {
            if (!timelineMap.has(snap.versionNumber)) {
              timelineMap.set(snap.versionNumber, {
                versionNumber: snap.versionNumber,
                versionId: snap.id || `v${snap.versionNumber}`,
                actionStepCount: snap.actionStepCount,
                perMoveStepCounts: snap.perMoveStepCounts,
                createdAt: snap.createdAt,
                archivedAt: snap.archivedAt,
                isCurrent: snap.versionNumber === liveVersionNum,
                changeReason: snap.changeReason as any,
                stepDelta: snap.stepDelta,
              });
            }
          });
          if (!timelineMap.has(liveVersionNum)) {
            const liveDays = Array.isArray(baseLiveSprint.dailyContent) ? baseLiveSprint.dailyContent : [];
            const liveStepCount = liveDays.reduce((sum, d) => sum + countDayActionSteps(d), 0);
            timelineMap.set(liveVersionNum, {
              versionNumber: liveVersionNum,
              versionId: `v${liveVersionNum}`,
              actionStepCount: liveStepCount,
              perMoveStepCounts: liveDays.map((d) => countDayActionSteps(d)),
              createdAt: baseLiveSprint.versionUpdatedAt || baseLiveSprint.updatedAt || baseLiveSprint.createdAt || '',
              isCurrent: true,
            });
          }
          const timelineEntries = Array.from(timelineMap.values()).sort((a, b) => b.versionNumber - a.versionNumber);

          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSprintHistoryOpen(false)}
              className="fixed inset-0 z-[320] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 10 }}
                transition={{ duration: 0.18 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-[2rem] shadow-2xl border border-gray-100 w-full max-w-lg max-h-[82vh] overflow-hidden flex flex-col"
              >
                <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between gap-4 bg-gray-50/70">
                  <div>
                    <h3 className="text-lg font-black text-gray-900 tracking-tight">Sprint History</h3>
                    <p className="text-xs font-semibold text-gray-500 mt-0.5 truncate max-w-[320px]">
                      {baseLiveSprint.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsSprintHistoryOpen(false)}
                    className="p-2 rounded-xl bg-white border border-gray-200 text-gray-500 hover:text-gray-900 cursor-pointer transition-colors"
                    aria-label="Close Sprint History"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 overflow-y-auto space-y-5">
                  {clonedSorted.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-400 px-1">
                        Sprint Versions
                      </p>
                      <div className="space-y-2">
                        {clonedSorted.map((v) => {
                          const isOriginal = !v.parentSprintId;
                          const isActiveSprint = v.id === activeSprintId;
                          const vNum = isOriginal ? 1 : Number(v.versionNumber || 2);
                          const rawDate = v.updatedAt || v.createdAt;
                          const dateStr = rawDate
                            ? new Date(rawDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                            : '';

                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setIsSprintHistoryOpen(false);
                                if (isActiveSprint) {
                                  if (viewingArchivedVersion !== null && liveSprintBackup) {
                                    setSprint(liveSprintBackup);
                                    setLiveSprintBackup(null);
                                    setViewingArchivedVersion(null);
                                    setSelectedDay(1);
                                  }
                                  return;
                                }
                                setLiveSprintBackup(null);
                                setViewingArchivedVersion(null);
                                setSelectedDay(1);
                                navigate(`/coach/sprint/edit/${v.id}`);
                              }}
                              className={`w-full text-left px-4 py-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                                isActiveSprint && viewingArchivedVersion === null
                                  ? 'bg-emerald-50/70 border-emerald-200'
                                  : 'bg-white border-gray-200/80 hover:border-gray-300 hover:bg-gray-50/70'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span
                                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                    isActiveSprint
                                      ? 'bg-emerald-500 ring-4 ring-emerald-100'
                                      : 'bg-gray-200'
                                  }`}
                                  title={isActiveSprint ? 'Active version' : undefined}
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-black text-gray-900">
                                      {isOriginal ? 'Original Version' : `Version ${vNum}`}
                                    </span>
                                    {v.versionTag && (
                                      <span className="text-[10px] font-bold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md">
                                        {v.versionTag}
                                      </span>
                                    )}
                                    {isActiveSprint && (
                                      <span className="text-[10px] font-black uppercase tracking-wider text-[#0E7850]">
                                        Active
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] font-semibold text-gray-500 mt-0.5">
                                    {v.duration || 0} Moves{dateStr ? ` • ${dateStr}` : ''}
                                  </p>
                                </div>
                              </div>
                              <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    {clonedSorted.length > 0 && (
                      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-400 px-1">
                        Revision History
                      </p>
                    )}
                    <div className="space-y-2">
                      {timelineEntries.map((entry) => {
                        const matchedSnap = archivedVersions.find((v) => v.versionNumber === entry.versionNumber);
                        const isLive = entry.versionNumber === liveVersionNum;
                        const isCurrentlyViewing = isLive
                          ? viewingArchivedVersion === null
                          : viewingArchivedVersion === entry.versionNumber;
                        const dateStr = entry.createdAt
                          ? new Date(entry.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                          : '';
                        const deltaLabel = entry.stepDelta && entry.stepDelta !== 0
                          ? `${entry.stepDelta > 0 ? '+' : ''}${entry.stepDelta} ${Math.abs(entry.stepDelta) === 1 ? 'step' : 'steps'}`
                          : null;

                        return (
                          <button
                            key={entry.versionId || entry.versionNumber}
                            type="button"
                            onClick={() => {
                              if (isLive) {
                                if (viewingArchivedVersion !== null && liveSprintBackup) {
                                  setSprint(liveSprintBackup);
                                  setLiveSprintBackup(null);
                                  setViewingArchivedVersion(null);
                                  setSelectedDay(1);
                                }
                                setIsSprintHistoryOpen(false);
                                return;
                              }

                              if (!matchedSnap) {
                                toast.info(`No detailed snapshot stored for v${entry.versionNumber}.`);
                                return;
                              }

                              const mergedSnapshot = mergeSprintWithVersionSnapshot(baseLiveSprint, matchedSnap);
                              if (!liveSprintBackup) {
                                setLiveSprintBackup(sprint);
                              }
                              setSprint(mergedSnapshot);
                              setViewingArchivedVersion(entry.versionNumber);
                              setSelectedDay(1);
                              setIsSprintHistoryOpen(false);
                            }}
                            className={`w-full text-left px-4 py-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                              isCurrentlyViewing
                                ? isLive
                                  ? 'bg-emerald-50/70 border-emerald-200'
                                  : 'bg-amber-50/70 border-amber-200'
                                : 'bg-white border-gray-200/80 hover:border-gray-300 hover:bg-gray-50/70'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                  isLive
                                    ? 'bg-emerald-500 ring-4 ring-emerald-100'
                                    : 'bg-gray-200'
                                }`}
                                title={isLive ? 'Active version' : 'Archived version'}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-black text-gray-900">
                                    V{entry.versionNumber}
                                  </span>
                                  {isLive ? (
                                    <span className="text-[10px] font-black uppercase tracking-wider text-[#0E7850]">
                                      Active
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-700">
                                      Archived
                                    </span>
                                  )}
                                  {deltaLabel && (
                                    <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                                      (entry.stepDelta || 0) > 0
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-rose-100 text-rose-800'
                                    }`}>
                                      {deltaLabel}
                                    </span>
                                  )}
                                  {!isLive && isCurrentlyViewing && (
                                    <span className="text-[10px] font-bold text-gray-500">
                                      Viewing
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] font-semibold text-gray-500 mt-0.5">
                                  {entry.actionStepCount} Action {entry.actionStepCount === 1 ? 'Step' : 'Steps'}
                                  {dateStr ? ` • ${dateStr}` : ''}
                                </p>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </ErrorBoundary>
  );
};

// Interactive mirror report preview modal showing realistic answers formatted the way a participant sees them
interface CoachMirrorPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  day: number;
  dayContent: any;
  totalDays?: number;
}

const CoachMirrorPreviewModal: React.FC<CoachMirrorPreviewModalProps> = ({ isOpen, onClose, day, dayContent, totalDays }) => {
  if (!isOpen) return null;

  const prompts = dayContent?.taskPrompts || [dayContent?.taskPrompt || ''];

  const getDummyAnswerForStep = (i: number) => {
    const type = String(dayContent?.taskInputTypes?.[i] || '').trim().toLowerCase();
    if (type === 'tags') {
      let notesMap: Record<string, string> = {};
      if (dayContent?.taskTagNotes?.[i]) {
        try {
          notesMap = JSON.parse(dayContent.taskTagNotes[i]);
        } catch (e) {}
      }
      const activeTags = Object.keys(notesMap).filter(t => notesMap[t] && notesMap[t].trim() !== '');
      if (activeTags.length > 0) {
        return JSON.stringify(activeTags);
      }
      return JSON.stringify(["Mindset Shift", "Process Scale", "Goal Alignment"]);
    } else if (type === 'multiple') {
      const opts = dayContent?.taskSelectionOptions?.[i] || [];
      if (opts.length > 0 && opts[0]) return opts[0];
      return "Increase delegation and establish weekly review sprints";
    } else {
      return "Mainly focusing on automating manual database tasks to optimize our daily engineering workflow and decrease manual intervention.";
    }
  };

  const renderSubmittedAnswer = (answer: string) => {
    if (!answer) return <span className="text-gray-400 italic">No response submitted</span>;
    
    if (answer.startsWith("[") && answer.endsWith("]")) {
      try {
        const tags = JSON.parse(answer);
        if (Array.isArray(tags)) {
          return (
            <div className="flex flex-wrap gap-2 mt-2">
              {tags.map((tag, i) => (
                <span key={i} className="bg-indigo-50 text-indigo-800 border border-indigo-100 px-3.5 py-1.5 rounded-xl font-semibold text-xs shadow-sm inline-block normal-case tracking-normal max-w-full break-words whitespace-normal text-left">
                  {tag}
                </span>
              ))}
            </div>
          );
        }
      } catch(e) {}
    }
    
    return <p className="text-gray-800 text-sm font-semibold leading-relaxed">{answer}</p>;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-md animate-fade-in">
      <div className="bg-white rounded-[2.5rem] shadow-2xl p-8 max-w-2xl w-full max-h-[85vh] overflow-y-auto border border-gray-150 flex flex-col animate-slide-up text-left">
        {/* Header */}
        <div className="flex items-start justify-between mb-6 pb-4 border-b border-gray-100">
          <div className="flex items-start gap-4">
            {/* Removed Rise Report title block */}
            <div/>
          </div>
          <button 
            type="button"
            onClick={onClose}
            className="p-1 px-2.5 text-gray-400 hover:text-gray-600 transition-colors uppercase font-bold text-[10px] tracking-wider rounded-lg hover:bg-gray-50 flex items-center gap-1 shrink-0 cursor-pointer" 
            title="Close Preview"
          >
            <X size={15} />
            <span>Close</span>
          </button>
        </div>

        {/* Steps and responses */}
        <div className="space-y-6 flex-1 pr-1 overflow-y-auto">
          {prompts.map((prompt: string, index: number) => {
            if (!prompt || !prompt.trim()) return null;
            if (dayContent?.mirrorDisabledSteps?.[index]) return null;
            const framing = dayContent?.mirrorFraming?.[index];
            const answer = getDummyAnswerForStep(index);

            return (
              <div key={index} className="space-y-2 border-l-2 border-gray-150 pl-4 py-2 animate-fade-in">
                {/* Framing is what shows in the preview, representing/linking the question */}
                {framing ? (
                  <p className="text-xs font-black text-gray-400 uppercase tracking-widest leading-relaxed">
                    {framing}
                  </p>
                ) : (
                  <p className="text-xs font-bold text-gray-300 uppercase tracking-widest leading-relaxed italic">
                    [Framing Statement]
                  </p>
                )}

                {/* Participant's Response */}
                <div className="bg-gray-50 p-3.5 rounded-xl border border-gray-100 mt-1">
                  {renderSubmittedAnswer(answer)}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="mt-8 pt-4 border-t border-gray-100 flex flex-col sm:flex-row gap-3 justify-between items-center bg-white shrink-0">
          <span className="text-[10px] text-amber-600 font-bold uppercase tracking-wider italic">✨ Active Coach Design Preview (Interactive)</span>
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-3 bg-gray-900 text-white rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-gray-800 transition-colors shadow-lg active:scale-95 cursor-pointer w-full sm:w-auto"
          >
            Got it, Let's Continue
          </button>
        </div>
      </div>
    </div>
  );
};

export default EditSprint;

// Interactive Day Success Screen preview modal for coaches
interface CoachDaySuccessPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  day: number;
  dayContent: any;
  sprintName?: string;
  allDaysContent?: any[];
  totalDuration?: number;
}

const CoachDaySuccessPreviewModal: React.FC<CoachDaySuccessPreviewModalProps> = ({ isOpen, onClose, day, dayContent, sprintName, allDaysContent, totalDuration }) => {
  useEffect(() => {
    if (isOpen) {
      try {
        const audio = new Audio("https://assets.mixkit.co/active_storage/sfx/2013/2013-preview.mp3");
        audio.play().catch((e) => console.error("Sound playback deferred/failed:", e));
      } catch (e) {
        console.error("Audio initialization failed:", e);
      }
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isLastDay = day >= (totalDuration || 7);
  const rawBridgeNote = isLastDay ? '' : (dayContent?.bridgeNote || '');
  const formattedBridgeNote = rawBridgeNote
    ? formatInterpolatedText(rawBridgeNote, dayContent, null, allDaysContent)
    : '';

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-gray-900/70 backdrop-blur-md animate-fade-in">
      <div className="bg-[#FDFDFD] rounded-[2.5rem] shadow-2xl p-6 sm:p-10 max-w-md w-full border border-gray-150 flex flex-col items-center text-center relative animate-scale-up">
        {/* Close button */}
        <button 
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition-colors cursor-pointer"
          title="Close Move Success Preview"
        >
          <X size={18} />
        </button>

        {/* Header Logo */}
        <div className="mb-6">
          <LocalLogo type="green" className="h-6 w-auto text-[#0E7850]" />
        </div>

        {/* Left Aligned Celebration Header with Small Icon */}
        <div className="w-full flex items-start gap-3 sm:gap-4 text-left mb-6">
          {/* Small Celebration Icon on Left */}
          <div className="relative shrink-0 mt-0.5">
            <div className="w-10 h-10 sm:w-12 sm:h-12 bg-[#0E7850] rounded-2xl flex items-center justify-center text-white shadow-md relative">
              <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 text-white animate-pulse" />
            </div>
          </div>

          {/* Main Title and Subtext stacked on right */}
          <div className="flex-1 min-w-0">
            <h2 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight uppercase leading-tight">
              Move {day} Complete!
            </h2>
            <p className="text-gray-500 font-semibold text-xs uppercase tracking-wider mt-1">
              You've completed the sprint action step
            </p>
          </div>
        </div>

        {/* Bridge Note card (only for days before the last day) */}
        {!isLastDay && (
          <div className="w-full bg-purple-50/40 border border-purple-100/80 rounded-[2rem] p-5 mb-6 text-left shadow-sm flex flex-col gap-2 relative overflow-hidden">
            <div className="absolute right-0 top-0 translate-x-4 -translate-y-4 w-20 h-20 bg-purple-500/5 rounded-full blur-2xl" />
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-purple-600 rounded-xl flex items-center justify-center text-white shadow-sm shrink-0">
                <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                </svg>
              </div>
              <div>
                <p className="text-[10px] font-black text-purple-700 uppercase tracking-widest leading-none">
                  Bridge Note
                </p>
                <p className="text-[9px] text-gray-400 font-bold uppercase tracking-wider mt-0.5">
                  Your key to next move
                </p>
              </div>
            </div>
            <div className="text-left bg-white/80 border border-purple-50 p-3.5 rounded-2xl">
              <p className="text-xs text-gray-800 font-semibold italic leading-relaxed">
                "{formattedBridgeNote ? formattedBridgeNote : "No bridge note set for this move yet. Add one in the Bridge Note editor section to inspire participants!"}"
              </p>
            </div>
          </div>
        )}

        {/* Stats card */}
        <div className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 mb-6 grid grid-cols-2 gap-3 text-center">
          <div className="flex flex-col items-center">
            <div className="flex items-center gap-1 text-amber-500 mb-0.5">
              <Flame size={16} fill="currentColor" />
              <span className="text-base font-black">1 Move</span>
            </div>
            <span className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Current Streak</span>
          </div>
          <div className="flex flex-col items-center">
            <div className="flex items-center gap-1 text-amber-600 mb-0.5">
              <Coins size={16} />
              <span className="text-base font-black">+10</span>
            </div>
            <span className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Coins Unlocked</span>
          </div>
        </div>

        {/* Action Button */}
        <button
          type="button"
          onClick={onClose}
          className="w-full py-4 bg-[#0E7850] text-white rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-[#0E7850]/90 transition-all shadow-lg shadow-[#0E7850]/20 active:scale-95 cursor-pointer"
        >
          Close Preview
        </button>

        <span className="text-[9px] text-gray-400 font-bold uppercase tracking-wider mt-4">
          ✨ Participant Move Success Screen Preview
        </span>
      </div>
    </div>
  );
};
