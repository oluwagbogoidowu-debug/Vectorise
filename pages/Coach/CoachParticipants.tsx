import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { MOCK_USERS } from '../../services/mockData';
import { Participant, Sprint, ParticipantSprint, CoachingComment, UserRole, DailyContent, InteractionUser, SprintVersionSnapshot } from '../../types';
import Button from '../../components/Button';
import CustomSelect from '../../components/CustomSelect';
import { sprintService } from '../../services/sprintService';
import { userService } from '../../services/userService';
import { resolveVersionNumberForEnrollment, mergeSprintWithVersionSnapshot, getSprintActionStepSummary } from '../../src/utils/sprintVersionUtils';
import { sortSprintsByMostRecent } from '../../utils/sprintUtils';
import { chatService } from '../../services/chatService';
import { notificationService } from '../../services/notificationService';
import { db } from '../../services/firebase';
import { doc, getDoc, getDocs, collection, onSnapshot } from 'firebase/firestore';
import { 
    parseStepVersions, 
    formatInterpolatedText, 
    resolveTaskHintForUser, 
    resolveStepVersionIndex, 
    getStepVersionValue, 
    getStepInputType, 
    getStepPollOptions, 
    getAllStepPollOptions, 
    getStepPollLabelOptions,
    isStepOrSubStepPoll, 
    parsePollLinkInfo, 
    parseDualInputState,
    isStepVisibleForSprint 
} from '../../src/utils/stepPlaceholderUtils';
import FormattedText from '../../components/FormattedText';
import { ArrangePollOptions } from '../../src/components/ArrangePollOptions';
import { PollStepInput } from '../../src/components/PollStepInput';
import AiResearchModal from '../../components/AiResearchModal';
import { 
    Flame, Sparkles, BookOpen, Trophy, Eye, Heart, MessageSquare, 
    ChevronRight, ChevronLeft, ChevronDown, ArrowLeft, Search, Filter, Calendar, Clock, 
    Share2, UserCheck, CheckCircle2, Circle, Check, Award, Download, ExternalLink,
    Send, Trash2, X, RefreshCw, StickyNote, Save, Settings, RotateCcw
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';

interface ExtendedEnrollment extends ParticipantSprint {
    student: Participant;
    sprint: Sprint;
    canonicalSprint?: Sprint;
    isActiveToday: boolean;
    completedCount: number;
    currentMilestoneDay: number;
    latestActivityTime: number;
    resolvedVersionNumber?: number;
    canonicalVersionNumber?: number;
    isFormerVersion?: boolean;
    resolvedActionStepCount?: number;
}

const getEnrollmentLatestActivityTime = (ps: any): number => {
    let latestTime = 0;

    const checkTimestamp = (val: any) => {
        if (!val) return;
        try {
            const t = typeof val === 'number' ? val : new Date(val).getTime();
            if (!isNaN(t) && t > latestTime) {
                latestTime = t;
            }
        } catch (err) {}
    };

    // 1. Check top-level timestamps on enrollment
    checkTimestamp(ps.last_activity_at);
    checkTimestamp(ps.lastActivityAt);
    checkTimestamp(ps.updatedAt);
    checkTimestamp(ps.updated_at);
    checkTimestamp(ps.completed_at);
    checkTimestamp(ps.completedAt);
    checkTimestamp(ps.started_at);
    checkTimestamp(ps.startedAt);
    checkTimestamp(ps.created_at);
    checkTimestamp(ps.createdAt);

    // 2. Check each day's progress item for submission/completion/updated timestamps
    const progressList = Array.isArray(ps.progress) ? ps.progress : [];
    for (const p of progressList) {
        if (!p) continue;
        checkTimestamp(p.completedAt);
        checkTimestamp(p.completed_at);
        checkTimestamp(p.submittedAt);
        checkTimestamp(p.submitted_at);
        checkTimestamp(p.lastActivityAt);
        checkTimestamp(p.last_activity_at);
        checkTimestamp(p.updatedAt);
        checkTimestamp(p.updated_at);
        checkTimestamp(p.date);
    }

    // 3. Check past runs
    const pastRuns = Array.isArray(ps.pastRuns) ? ps.pastRuns : [];
    for (const pr of pastRuns) {
        if (!pr) continue;
        checkTimestamp(pr.completed_at);
        checkTimestamp(pr.completedAt);
        checkTimestamp(pr.started_at);
        checkTimestamp(pr.startedAt);
        const prProgress = Array.isArray(pr.progress) ? pr.progress : [];
        for (const p of prProgress) {
            if (!p) continue;
            checkTimestamp(p.completedAt);
            checkTimestamp(p.completed_at);
            checkTimestamp(p.submittedAt);
            checkTimestamp(p.submitted_at);
            checkTimestamp(p.lastActivityAt);
            checkTimestamp(p.last_activity_at);
            checkTimestamp(p.updatedAt);
            checkTimestamp(p.updated_at);
            checkTimestamp(p.date);
        }
    }

    return latestTime;
};

type ExperienceTypeFilter = 'all' | 'sprint' | 'blog' | 'challenge' | 'ignite';

export const CoachParticipants: React.FC = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [experienceTypeFilter, setExperienceTypeFilter] = useState<ExperienceTypeFilter>(() => {
        try {
            const saved = localStorage.getItem('coach_default_experience_type');
            if (saved && ['all', 'sprint', 'blog', 'challenge', 'ignite'].includes(saved)) {
                return saved as ExperienceTypeFilter;
            }
        } catch (e) {}
        return 'all';
    });
    const [isExperienceMenuOpen, setIsExperienceMenuOpen] = useState(false);
    const experienceMenuRef = useRef<HTMLDivElement>(null);
    const contentSectionRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (experienceMenuRef.current && !experienceMenuRef.current.contains(event.target as Node)) {
                setIsExperienceMenuOpen(false);
            }
        };
        if (isExperienceMenuOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isExperienceMenuOpen]);

    const handleSetExperienceType = (type: ExperienceTypeFilter) => {
        setExperienceTypeFilter(type);
        try {
            localStorage.setItem('coach_default_experience_type', type);
        } catch (e) {}
        setSelectedProgramId('all');
        setIsExperienceMenuOpen(false);
        setTimeout(() => {
            contentSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 60);
    };

    const renderExperienceIcon = (type: ExperienceTypeFilter) => {
        switch (type) {
            case 'sprint':
                return <Flame className="w-4 h-4 text-[#0E7850]" />;
            case 'blog':
                return <BookOpen className="w-4 h-4 text-blue-600" />;
            case 'challenge':
                return <Trophy className="w-4 h-4 text-amber-600" />;
            case 'ignite':
                return <Sparkles className="w-4 h-4 text-purple-600" />;
            case 'all':
            default:
                return <Settings className="w-4 h-4 text-gray-700" />;
        }
    };

    const [selectedProgramId, setSelectedProgramId] = useState<string>('all');
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
    const [sortBy, setSortBy] = useState<'recent' | 'progress' | 'engagement'>('recent');
    
    // Data state
    const [allEnrollments, setAllEnrollments] = useState<ExtendedEnrollment[]>([]);
    const [allExperiences, setAllExperiences] = useState<Sprint[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    
    // Interactive views
    const [versionsBySprintId, setVersionsBySprintId] = useState<Record<string, SprintVersionSnapshot[]>>({});
    const [viewingSubmission, setViewingSubmission] = useState<{enrollment: ExtendedEnrollment, day: number} | null>(null);
    const [selectedRunNumber, setSelectedRunNumber] = useState<number | null>(null);
    const [activeDayContent, setActiveDayContent] = useState<DailyContent | null>(null);
    const [isDayContentLoading, setIsDayContentLoading] = useState<boolean>(false);
    const [revealedHints, setRevealedHints] = useState<{ [key: number]: boolean }>({});
    const [isInsightExpanded, setIsInsightExpanded] = useState<boolean>(false);
    const actionStepsScrollRef = useRef<HTMLDivElement>(null);
    const [activeStepIndex, setActiveStepIndex] = useState<number>(0);
    const [participantStepPageOffset, setParticipantStepPageOffset] = useState<number>(0);

    // Express Note & AI Research State
    const [isExpressNoteOpen, setIsExpressNoteOpen] = useState(false);
    const [expressNoteStepIndex, setExpressNoteStepIndex] = useState(0);
    const [expressNoteText, setExpressNoteText] = useState("");
    const [expressNoteSaved, setExpressNoteSaved] = useState(false);

    const [isAiResearchOpen, setIsAiResearchOpen] = useState(false);
    const [aiResearchStepIndex, setAiResearchStepIndex] = useState(0);
    const [isAiResearchLoading, setIsAiResearchLoading] = useState(false);

    const handleOpenExpressNote = (stepIdx: number) => {
        setExpressNoteStepIndex(stepIdx);
        const sprintKey = viewingSubmission?.enrollment.sprint_id || viewingSubmission?.enrollment.sprint?.id || 'default';
        const day = viewingSubmission?.day || 1;
        const storageKey = `express_note_${sprintKey}_day_${day}_step_${stepIdx}`;
        const saved = localStorage.getItem(storageKey) || "";
        setExpressNoteText(saved);
        setExpressNoteSaved(false);
        setIsExpressNoteOpen(true);
    };

    const handleSaveExpressNote = () => {
        const sprintKey = viewingSubmission?.enrollment.sprint_id || viewingSubmission?.enrollment.sprint?.id || 'default';
        const day = viewingSubmission?.day || 1;
        const storageKey = `express_note_${sprintKey}_day_${day}_step_${expressNoteStepIndex}`;
        localStorage.setItem(storageKey, expressNoteText);
        setExpressNoteSaved(true);
        setTimeout(() => {
            setExpressNoteSaved(false);
        }, 2000);
    };

    const handleCloseExpressNote = () => {
        setIsExpressNoteOpen(false);
    };

    const handleOpenAiResearch = (stepIdx: number) => {
        setAiResearchStepIndex(stepIdx);
        setIsAiResearchOpen(true);
    };

    const handleCloseAiResearch = () => {
        setIsAiResearchOpen(false);
    };

    // Helper functions for dynamic step reconstruction matching SprintView
    const parseAnswerValues = (val: any, srcType: string): string[] => {
        if (val === undefined || val === null) return [];
        const res: string[] = [];
        if (typeof val === 'string') {
            const trimmed = val.trim();
            if (!trimmed) return [];
            if (trimmed.startsWith('[')) {
                try {
                    const parsed = JSON.parse(trimmed);
                    if (Array.isArray(parsed)) {
                        return parsed.map((s: any) => String(s).trim()).filter(Boolean);
                    }
                } catch (e) {}
            }
            if (trimmed.startsWith('{')) {
                try {
                    const parsed = JSON.parse(trimmed);
                    if (parsed && typeof parsed === 'object') {
                        if (typeof parsed.choice === 'string' && parsed.choice) res.push(parsed.choice.trim());
                        if (Array.isArray(parsed.choices)) res.push(...parsed.choices.map((c: any) => String(c).trim()).filter(Boolean));
                        if (Array.isArray(parsed.selectedChoices)) res.push(...parsed.selectedChoices.map((c: any) => String(c).trim()).filter(Boolean));
                        if (typeof parsed.text === 'string' && parsed.text && res.length === 0) res.push(parsed.text.trim());
                        if (typeof parsed.answer === 'string' && parsed.answer && res.length === 0) res.push(parsed.answer.trim());
                        if (res.length > 0) return Array.from(new Set(res));
                        if (parsed.optionEdits && typeof parsed.optionEdits === 'object' && Object.keys(parsed.optionEdits).length > 0) {
                            return Object.values(parsed.optionEdits).map((s: any) => String(s).trim()).filter(Boolean);
                        }
                        if (parsed.optionLabels && typeof parsed.optionLabels === 'object') {
                            return Object.keys(parsed.optionLabels).map((s: any) => String(s).trim()).filter(Boolean);
                        }
                        if (parsed.addTagActive) {
                            return Array.isArray(parsed.addedTags)
                                ? parsed.addedTags.map((t: any) => String(t).trim()).filter(Boolean)
                                : [];
                        }
                        return Object.values(parsed).flatMap((v: any) => {
                            if (Array.isArray(v)) return v.map((x: any) => String(x).trim()).filter(Boolean);
                            if (typeof v === 'string') {
                                const t = v.trim();
                                if (t.startsWith('[') && t.endsWith(']')) {
                                    try {
                                        const arr = JSON.parse(t);
                                        if (Array.isArray(arr)) return arr.map((x: any) => String(x).trim()).filter(Boolean);
                                    } catch (e) {}
                                }
                                return t ? [t] : [];
                            }
                            return [];
                        });
                    }
                } catch (e) {}
            }
            if (trimmed.includes(' | ')) {
                return trimmed.split(' | ').map(s => s.trim()).filter(Boolean);
            }
            if (srcType === 'tags' || srcType.includes('tags')) {
                return trimmed.split(',').map(s => s.trim().replace(/^["']+|["']+$/g, '')).filter(Boolean);
            }
            return [trimmed];
        }
        if (Array.isArray(val)) {
            return val.map((s: any) => typeof s === 'object' && s !== null ? JSON.stringify(s) : String(s).trim()).filter(Boolean);
        }
        if (typeof val === 'object' && val !== null) {
            if (val.choice) return [String(val.choice).trim()];
            if (Array.isArray(val.choices)) return val.choices.map((c: any) => String(c).trim()).filter(Boolean);
            if (Array.isArray(val.selectedChoices)) return val.selectedChoices.map((c: any) => String(c).trim()).filter(Boolean);
            return Object.values(val).flatMap((v: any) => {
                if (Array.isArray(v)) return v.map((x: any) => String(x).trim()).filter(Boolean);
                if (typeof v === 'string') {
                    const t = v.trim();
                    if (t.startsWith('[') && t.endsWith(']')) {
                        try {
                            const arr = JSON.parse(t);
                            if (Array.isArray(arr)) return arr.map((x: any) => String(x).trim()).filter(Boolean);
                        } catch (e) {}
                    }
                    return t ? [t] : [];
                }
                return [];
            });
        }
        return [String(val).trim()];
    };

    const extractAnswersForDay = (
        prog: any,
        dayCont: any
    ): string[] => {
        if (!prog) return [];

        const parseList = (val: any): string[] => {
            if (!val) return [];
            if (Array.isArray(val)) {
                return val.map((v: any) => typeof v === 'object' && v !== null ? JSON.stringify(v) : (v !== undefined && v !== null ? String(v) : ''));
            }
            if (typeof val === 'object' && val !== null) {
                const keys = Object.keys(val).sort((a, b) => Number(a) - Number(b));
                if (keys.length > 0) {
                    const maxKey = Math.max(...keys.map(k => Number(k)).filter(n => !isNaN(n)), -1);
                    if (maxKey >= 0) {
                        const result: string[] = [];
                        for (let i = 0; i <= maxKey; i++) {
                            const item = val[i] ?? val[String(i)];
                            result.push(typeof item === 'object' && item !== null ? JSON.stringify(item) : (item !== undefined && item !== null ? String(item) : ''));
                        }
                        return result;
                    }
                }
                return Object.values(val).map((v: any) => typeof v === 'object' && v !== null ? JSON.stringify(v) : (v !== undefined && v !== null ? String(v) : ''));
            }
            if (typeof val === 'string') {
                const trimmed = val.trim();
                if (!trimmed) return [];
                if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
                    try {
                        const parsed = JSON.parse(trimmed);
                        if (Array.isArray(parsed)) {
                            return parsed.map((v: any) => typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v));
                        }
                    } catch (e) {}
                }
                if (trimmed.includes(' | ')) {
                    return trimmed.split(' | ');
                }
                return [trimmed];
            }
            return [];
        };

        const fromAnswers = parseList(prog.answers);
        const fromTaskInputs = parseList(prog.taskInputs);
        const fromAnswersMap = parseList(prog.answersMap);
        const fromResponses = parseList(prog.responses || (prog as any).userAnswers);
        const fromSubmission = parseList(prog.submission);

        const numSteps = Math.max(
            Array.isArray(dayCont?.taskPrompts) ? dayCont.taskPrompts.length : 0,
            Array.isArray(dayCont?.taskInputTypes) ? dayCont.taskInputTypes.length : 0,
            Array.isArray(dayCont?.taskPollOptions) ? dayCont.taskPollOptions.length : 0,
            fromAnswers.length,
            fromTaskInputs.length,
            fromAnswersMap.length,
            fromResponses.length,
            fromSubmission.length,
            1
        );

        const merged: string[] = [];
        for (let i = 0; i < numSteps; i++) {
            const val = 
                (fromAnswers[i] && fromAnswers[i].trim() !== '') ? fromAnswers[i] :
                (fromTaskInputs[i] && fromTaskInputs[i].trim() !== '') ? fromTaskInputs[i] :
                (fromAnswersMap[i] && fromAnswersMap[i].trim() !== '') ? fromAnswersMap[i] :
                (fromResponses[i] && fromResponses[i].trim() !== '') ? fromResponses[i] :
                (fromSubmission[i] && fromSubmission[i].trim() !== '') ? fromSubmission[i] :
                '';
            merged.push(val);
        }

        return merged;
    };

    const getLinkedTagsForStep = (
        stepIndex: number, 
        dayContent: any, 
        taskInputs: string[], 
        dailyContent: any, 
        progressList: any
    ): string[] => {
        if (!dayContent) return [];
        const allTags: string[] = [];

        // Helper to extract a step's answer value for a specific day
        const getAnswerForDayStep = (targetDay: number, targetStep: number): any => {
            if (targetDay === Number(dayContent?.day || 1)) {
                if (taskInputs && taskInputs[targetStep] !== undefined && taskInputs[targetStep] !== null && String(taskInputs[targetStep]).trim() !== '') {
                    return taskInputs[targetStep];
                }
            }
            const prog = progressList?.find((p: any) => Number(p.day) === targetDay);
            if (!prog) return undefined;
            const targetDC = targetDay === Number(dayContent?.day || 1)
                ? dayContent
                : (Array.isArray(dailyContent) ? dailyContent.find((dc: any) => Number(dc.day) === targetDay) : undefined);
            const dayAnswers = extractAnswersForDay(prog, targetDC);
            if (dayAnswers[targetStep] !== undefined && dayAnswers[targetStep] !== null && String(dayAnswers[targetStep]).trim() !== '') {
                return dayAnswers[targetStep];
            }
            return undefined;
        };

        // 1. Check if taskLinkedSources has explicit links
        if (Array.isArray(dayContent.taskLinkedSources?.[stepIndex]) && dayContent.taskLinkedSources[stepIndex].length > 0) {
            const sources = dayContent.taskLinkedSources[stepIndex];
            sources.forEach((srcIndex: any) => {
                if (typeof srcIndex !== 'number') return;
                let targetDay = Number(dayContent.day || 1);
                let targetStepIdx = srcIndex;

                if (srcIndex < 0) {
                    const absVal = Math.abs(srcIndex);
                    targetDay = Math.floor(absVal / 100);
                    targetStepIdx = absVal % 100;
                }

                const targetDayContent = targetDay === Number(dayContent.day || 1)
                    ? dayContent
                    : (Array.isArray(dailyContent) ? dailyContent.find((dc: any) => Number(dc.day) === targetDay) : undefined);

                if (targetDayContent) {
                    const rawTargetType = targetDayContent.taskInputTypes?.[targetStepIdx];
                    const targetType = getStepInputType(targetDayContent, targetStepIdx, taskInputs, dailyContent, progressList);
                    if (isStepOrSubStepPoll(rawTargetType) || targetType === "poll" || targetType === "tags" || targetType.includes("tags") || targetType === "dual") {
                        const val = getAnswerForDayStep(targetDay, targetStepIdx);
                        if (val) {
                            allTags.push(...parseAnswerValues(val, targetType));
                        } else {
                            const specificOpts = getStepPollOptions(targetDayContent, targetStepIdx, taskInputs, dailyContent, progressList);
                            if (specificOpts) {
                                try {
                                    const parsed = JSON.parse(specificOpts);
                                    if (Array.isArray(parsed)) allTags.push(...parsed);
                                } catch (e) {}
                            }
                            if (allTags.length === 0) {
                                const configuredOpts = getAllStepPollOptions(targetDayContent, targetStepIdx, taskInputs, dailyContent, progressList);
                                if (configuredOpts.length > 0) {
                                    allTags.push(...configuredOpts);
                                }
                            }
                        }
                    }
                }
            });
            if (allTags.length > 0) {
                return Array.from(new Set(allTags)).filter(Boolean);
            }
        }

        // 2. Check taskPollOptionLinks (e.g. "Step 2" or "step1:poll 1")
        const pollLinkRaw = dayContent.taskPollOptionLinks?.[stepIndex];
        if (pollLinkRaw) {
            const pollLinkInfo = parsePollLinkInfo(pollLinkRaw);
            if (pollLinkInfo && pollLinkInfo.targetPollIdx >= 0) {
                const tIdx = pollLinkInfo.targetPollIdx;
                const targetDay = Number(dayContent.day || 1);
                const rawSrcType = dayContent.taskInputTypes?.[tIdx];
                const srcType = getStepInputType(dayContent, tIdx, taskInputs, dailyContent, progressList);
                const val = getAnswerForDayStep(targetDay, tIdx);
                if (val) {
                    allTags.push(...parseAnswerValues(val, srcType));
                } else {
                    const configuredOpts = getAllStepPollOptions(dayContent, tIdx, taskInputs, dailyContent, progressList);
                    if (configuredOpts.length > 0) {
                        if (pollLinkInfo.optNum !== undefined && configuredOpts[pollLinkInfo.optNum - 1]) {
                            allTags.push(configuredOpts[pollLinkInfo.optNum - 1]);
                        } else {
                            allTags.push(...configuredOpts);
                        }
                    }
                }
                if (allTags.length > 0) {
                    return Array.from(new Set(allTags)).filter(Boolean);
                }
            }
        }

        // 3. Check taskLinkedToNext
        if (stepIndex > 0 && dayContent.taskLinkedToNext?.[stepIndex - 1] === true) {
            const prevIdx = stepIndex - 1;
            const targetDay = Number(dayContent.day || 1);
            const rawSrcType = dayContent.taskInputTypes?.[prevIdx];
            const srcType = getStepInputType(dayContent, prevIdx, taskInputs, dailyContent, progressList);
            if (isStepOrSubStepPoll(rawSrcType) || srcType === "poll" || srcType === "tags" || srcType.includes("tags") || srcType === "dual") {
                const val = getAnswerForDayStep(targetDay, prevIdx);
                if (val) {
                    allTags.push(...parseAnswerValues(val, srcType));
                } else {
                    const configuredOpts = getAllStepPollOptions(dayContent, prevIdx, taskInputs, dailyContent, progressList);
                    if (configuredOpts.length > 0) {
                        allTags.push(...configuredOpts);
                    }
                }
                if (allTags.length > 0) {
                    return Array.from(new Set(allTags)).filter(Boolean);
                }
            }
        }

        // 4. Check explicit placeholders configured directly inside taskPollOptions (e.g. "{Step 2}")
        const pollOptsRaw = dayContent.taskPollOptions?.[stepIndex];
        if (typeof pollOptsRaw === 'string' && /\{[^{}]+\}/.test(pollOptsRaw)) {
            const currentDay = Number(dayContent.day || 1);
            const regex = /\{(?:\s*[dDmM](?:ay|ove)?\s*(\d+)\s+)?\s*[sS]?tep\s*(\d+)?(?:\s*[oO][pP]\s*(\d+))?(?:\s*(list|normal|hide|sentence|disconnect|main|h|s|l|n|d|m))?\}/gi;
            let match: RegExpExecArray | null;
            let lastStepNum = 1;
            while ((match = regex.exec(pollOptsRaw)) !== null) {
                const dNum = match[1] ? parseInt(match[1], 10) : currentDay;
                const sNum = match[2] ? parseInt(match[2], 10) : lastStepNum;
                if (match[2]) lastStepNum = sNum;
                const targetStepIdx = sNum - 1;
                
                const targetDayContent = dNum === currentDay
                    ? dayContent
                    : (Array.isArray(dailyContent) ? dailyContent.find((dc: any) => Number(dc.day) === dNum) : undefined);

                if (targetDayContent) {
                    const rawTargetType = targetDayContent.taskInputTypes?.[targetStepIdx];
                    const targetType = getStepInputType(targetDayContent, targetStepIdx, taskInputs, dailyContent, progressList);
                    const val = getAnswerForDayStep(dNum, targetStepIdx);
                    if (val) {
                        allTags.push(...parseAnswerValues(val, targetType));
                    } else {
                        const configuredOpts = getAllStepPollOptions(targetDayContent, targetStepIdx, taskInputs, dailyContent, progressList);
                        if (configuredOpts.length > 0) {
                            allTags.push(...configuredOpts);
                        }
                    }
                }
            }
            if (allTags.length > 0) {
                return Array.from(new Set(allTags)).filter(Boolean);
            }
        }

        return [];
    };

    const isMultiTextStep = (stepIndex: number, dayContent: any): boolean => {
        if (!dayContent) return false;
        const type = String(dayContent.taskInputTypes?.[stepIndex] || "").trim().toLowerCase();
        const isText = type === "text" || type === "" || type === "undefined";
        const labels = Array.isArray(dayContent.taskMultiTextLabels?.[stepIndex])
            ? dayContent.taskMultiTextLabels[stepIndex].filter((l: any) => l && String(l).trim().length > 0)
            : [];
        return isText && labels.length > 0;
    };
    
    // Experience interaction tracking modal (for Ignite, Riseblog, Challenge)
    const [viewingExperienceTracker, setViewingExperienceTracker] = useState<Sprint | null>(null);
    const [trackerInteractions, setTrackerInteractions] = useState<{ views: InteractionUser[]; likes: InteractionUser[]; viewCount: number; likeCount: number }>({ views: [], likes: [], viewCount: 0, likeCount: 0 });
    const [trackerActiveTab, setTrackerActiveTab] = useState<'views' | 'likes'>('views');
    const [trackerSearchTerm, setTrackerSearchTerm] = useState('');
    const [isTrackerLoading, setIsTrackerLoading] = useState(false);
    
    // Previews for non-sprint experiences in tracker
    const [previewingIgnite, setPreviewingIgnite] = useState<Sprint | null>(null);
    const [previewingBlog, setPreviewingBlog] = useState<Sprint | null>(null);

    // Sprint Review / Chat state
    const [isChatOpen, setIsChatOpen] = useState(false);
    const [feedbackText, setFeedbackText] = useState('');
    const [isSendingFeedback, setIsSendingFeedback] = useState(false);
    const [feedbackSent, setFeedbackSent] = useState(false);
    const [dayComments, setDayComments] = useState<CoachingComment[]>([]);
    const chatScrollRef = useRef<HTMLDivElement>(null);

    // Initial Data Fetching
    useEffect(() => {
        const fetchData = async () => {
            if (!user) return;
            setIsLoading(true);

            try {
                let availableSprints: Sprint[] = [];
                let enrollments: ParticipantSprint[] = [];
                
                if (user.role === UserRole.ADMIN) {
                    const [adminAllSprints, adminCoachSprints, myOwnSprints, allDbEnrollments] = await Promise.all([
                        sprintService.getAdminSprints(),
                        sprintService.getAdminCoachSprints(),
                        sprintService.getCoachSprints(user.id),
                        sprintService.getAllEnrollments()
                    ]);
                    
                    const combined = [...adminAllSprints, ...adminCoachSprints, ...myOwnSprints];
                    const uniqueMap = new Map<string, Sprint>();
                    combined.forEach(s => {
                        if (s?.id && !uniqueMap.has(s.id)) {
                            uniqueMap.set(s.id, s);
                        }
                    });
                    availableSprints = Array.from(uniqueMap.values());
                    enrollments = allDbEnrollments;
                } else {
                    const [coachSprints, allDbEnrollments] = await Promise.all([
                        sprintService.getCoachSprints(user.id),
                        sprintService.getAllEnrollments()
                    ]);
                    
                    availableSprints = coachSprints || [];
                    const coachSprintIds = new Set(availableSprints.map(s => s.id));
                    
                    enrollments = allDbEnrollments.filter(e => 
                        (e.coach_id && e.coach_id === user.id) || 
                        (e.sprint_id && coachSprintIds.has(e.sprint_id))
                    );

                    const missingSprintIds = Array.from(new Set(
                        enrollments.map(e => e.sprint_id).filter(id => !!id && !coachSprintIds.has(id))
                    ));
                    
                    if (missingSprintIds.length > 0) {
                        const fetchedMissing = await Promise.all(
                            missingSprintIds.map(id => sprintService.getSprintById(id))
                        );
                        fetchedMissing.forEach(s => {
                            if (s && !coachSprintIds.has(s.id)) {
                                availableSprints.push(s);
                                coachSprintIds.add(s.id);
                            }
                        });
                    }
                }

                setAllExperiences(sortSprintsByMostRecent(availableSprints));

                if (enrollments.length === 0) {
                    setAllEnrollments([]);
                    setIsLoading(false);
                    return;
                }

                const uniqueParticipantIds = Array.from(new Set(enrollments.map(e => e.user_id).filter(id => !!id))) as string[];
                const dbParticipants = await userService.getUsersByIds(uniqueParticipantIds);

                const now = new Date();
                const sprintMap = new Map<string, Sprint>(availableSprints.map(s => [s.id, s]));

                // Pre-load archived version snapshots for sprints with version history
                const versionedSprintIds = Array.from(new Set(
                    availableSprints
                        .filter(s =>
                            (Number(s.versionNumber || 1) > 1) ||
                            (Number(s.archivedVersionsCount || 0) > 0) ||
                            (Array.isArray(s.versionTimeline) && s.versionTimeline.length > 1)
                        )
                        .map(s => s.id)
                ));
                // Also include any sprintId referenced by enrollments that already carry sprintVersionNumber
                enrollments.forEach(enr => {
                    if (enr.sprint_id && enr.sprintVersionNumber && !versionedSprintIds.includes(enr.sprint_id)) {
                        versionedSprintIds.push(enr.sprint_id);
                    }
                });

                const loadedVersionsMap: Record<string, SprintVersionSnapshot[]> = {};
                if (versionedSprintIds.length > 0) {
                    await Promise.all(
                        versionedSprintIds.map(async (sId) => {
                            try {
                                const snaps = await sprintService.getSprintVersions(sId);
                                if (snaps.length > 0) {
                                    loadedVersionsMap[sId] = snaps;
                                }
                            } catch (e) {}
                        })
                    );
                }
                setVersionsBySprintId(loadedVersionsMap);

                const enriched = enrollments.map((ps): ExtendedEnrollment | null => {
                    if (!ps || !ps.user_id) return null;

                    const student = (dbParticipants.find(u => u.id === ps.user_id) || 
                                   MOCK_USERS.find(u => u.id === ps.user_id) || {
                                       id: ps.user_id,
                                       name: (ps as any).userName || (ps as any).studentName || (ps as any).userEmail?.split('@')[0] || `Participant ${ps.user_id.slice(0, 6)}`,
                                       email: (ps as any).userEmail || '',
                                       role: UserRole.PARTICIPANT,
                                       profileImageUrl: (ps as any).userPhoto || (ps as any).profileImageUrl || `https://picsum.photos/seed/${ps.user_id}/100/100`
                                   }) as Participant;

                    let canonicalSprint = sprintMap.get(ps.sprint_id);
                    if (!canonicalSprint) {
                        canonicalSprint = {
                            id: ps.sprint_id,
                            title: (ps as any).sprintTitle || `Sprint #${ps.sprint_id.slice(0, 8)}`,
                            duration: ps.progress?.length || 7,
                            category: 'Core',
                            coachId: user.id
                        } as Sprint;
                    }

                    const sprintVersions = loadedVersionsMap[ps.sprint_id] || [];
                    const canonicalVersionNumber = Math.max(1, Number(canonicalSprint.versionNumber || 1));
                    const resolvedVersionNumber = resolveVersionNumberForEnrollment(ps, canonicalSprint, sprintVersions);
                    const matchedSnapshot = resolvedVersionNumber < canonicalVersionNumber
                        ? sprintVersions.find(v => v.versionNumber === resolvedVersionNumber)
                        : undefined;
                    const sprint = matchedSnapshot
                        ? mergeSprintWithVersionSnapshot(canonicalSprint, matchedSnapshot)
                        : canonicalSprint;

                    const stepSummary = getSprintActionStepSummary(sprint);
                    const resolvedActionStepCount = ps.sprintActionStepCount || stepSummary.totalSteps;

                    const progressList = Array.isArray(ps.progress) ? ps.progress : [];
                    const completions = progressList.filter(p => p && p.completed);
                    const lastCompletion = completions.length > 0 
                        ? [...completions].sort((a, b) => new Date(b.completedAt || 0).getTime() - new Date(a.completedAt || 0).getTime())[0]
                        : null;

                    const isActiveToday = lastCompletion 
                        ? (now.getTime() - new Date(lastCompletion.completedAt!).getTime()) < (24 * 60 * 60 * 1000)
                        : false;

                    const nextIncomplete = progressList.find(p => p && !p.completed);
                    const latestActivityTime = getEnrollmentLatestActivityTime(ps);

                    const sprintDuration = sprint.duration || progressList.length || 5;
                    const clampedCompletedCount = Math.min(completions.length, sprintDuration);
                    const clampedMilestoneDay = nextIncomplete ? Math.min(nextIncomplete.day, sprintDuration) : sprintDuration;

                    return {
                        ...ps,
                        progress: progressList,
                        student,
                        sprint,
                        canonicalSprint,
                        isActiveToday,
                        completedCount: clampedCompletedCount,
                        currentMilestoneDay: clampedMilestoneDay,
                        latestActivityTime,
                        resolvedVersionNumber,
                        canonicalVersionNumber,
                        isFormerVersion: resolvedVersionNumber < canonicalVersionNumber,
                        resolvedActionStepCount
                    };
                }).filter((e): e is ExtendedEnrollment => e !== null);

                setAllEnrollments(enriched);
            } catch (err) {
                console.error("Failed to load coaching data:", err);
            } finally {
                setIsLoading(false);
            }
        };

        fetchData();
    }, [user]);

    // Handle deep links in URL
    useEffect(() => {
        if (!isLoading && allEnrollments.length > 0) {
            const params = new URLSearchParams(window.location.search);
            const studentId = params.get('studentId');
            const sprintId = params.get('sprintId');
            const dayStr = params.get('day');
            
            if (studentId && sprintId && dayStr) {
                const day = parseInt(dayStr, 10);
                const matchingEnrollment = allEnrollments.find(e => e.user_id === studentId && e.sprint_id === sprintId);
                if (matchingEnrollment) {
                    setViewingSubmission({ enrollment: matchingEnrollment, day });
                    const newUrl = window.location.pathname;
                    window.history.replaceState({}, '', newUrl);
                }
            }
        }
    }, [isLoading, allEnrollments]);

    // Reset selected run when switching to a different participant enrollment
    useEffect(() => {
        if (!viewingSubmission) {
            setSelectedRunNumber(null);
            return;
        }
        const enr = viewingSubmission.enrollment;
        const defaultRunNum = enr.currentRun || enr.runNumber || ((enr.pastRuns?.length || 0) + 1);
        setSelectedRunNumber(defaultRunNum);
    }, [viewingSubmission?.enrollment.id]);

    // Derive active run / version view context when reviewing a submission
    const activeReviewContext = useMemo(() => {
        if (!viewingSubmission) return null;
        const enr = viewingSubmission.enrollment;
        const pastRuns = Array.isArray(enr.pastRuns) ? enr.pastRuns : [];
        const currentRunNum = enr.currentRun || enr.runNumber || (pastRuns.length + 1);
        const targetRunNum = selectedRunNumber || currentRunNum;
        const matchedPastRun = targetRunNum !== currentRunNum
            ? pastRuns.find(r => r.runNumber === targetRunNum)
            : undefined;

        const canonicalSprint = enr.canonicalSprint || enr.sprint;
        const canonicalVer = Math.max(1, Number(canonicalSprint?.versionNumber || enr.canonicalVersionNumber || 1));
        const sprintVersions = versionsBySprintId[enr.sprint_id] || [];

        const runDescriptor: Partial<ParticipantSprint> = matchedPastRun
            ? {
                ...enr,
                started_at: matchedPastRun.started_at,
                completed_at: matchedPastRun.completed_at,
                status: matchedPastRun.status,
                progress: matchedPastRun.progress,
                sprintVersionNumber: matchedPastRun.sprintVersionNumber,
                sprintActionStepCount: matchedPastRun.sprintActionStepCount,
              }
            : enr;

        const resolvedVer = resolveVersionNumberForEnrollment(runDescriptor, canonicalSprint, sprintVersions);
        const snap = resolvedVer < canonicalVer
            ? sprintVersions.find(v => v.versionNumber === resolvedVer)
            : undefined;
        const resolvedSprint = snap
            ? mergeSprintWithVersionSnapshot(canonicalSprint, snap)
            : (matchedPastRun ? canonicalSprint : enr.sprint);

        const activeProgress = matchedPastRun
            ? (Array.isArray(matchedPastRun.progress) ? matchedPastRun.progress : [])
            : (Array.isArray(enr.progress) ? enr.progress : []);
        const completedCount = Math.min(
            activeProgress.filter(p => p && p.completed).length,
            resolvedSprint.duration || activeProgress.length || 5
        );
        const stepCount = (matchedPastRun?.sprintActionStepCount)
            || (!matchedPastRun ? enr.resolvedActionStepCount : undefined)
            || getSprintActionStepSummary(resolvedSprint).totalSteps;

        const runTabs = [
            ...pastRuns.map(pr => ({
                runNumber: pr.runNumber,
                versionNumber: resolveVersionNumberForEnrollment(pr, canonicalSprint, sprintVersions),
                isCurrent: false
            })),
            {
                runNumber: currentRunNum,
                versionNumber: resolveVersionNumberForEnrollment(enr, canonicalSprint, sprintVersions),
                isCurrent: true
            }
        ];

        return {
            isPastRun: Boolean(matchedPastRun),
            runNumber: targetRunNum,
            currentRunNum,
            runTabs,
            sprint: resolvedSprint,
            canonicalSprint,
            canonicalVersionNumber: canonicalVer,
            versionNumber: resolvedVer,
            isFormerVersion: resolvedVer < canonicalVer,
            stepCount,
            progress: activeProgress,
            completedCount
        };
    }, [viewingSubmission, selectedRunNumber, versionsBySprintId]);

    // Load day content and fresh participant enrollment when reviewing a submission
    useEffect(() => {
        if (!viewingSubmission) {
            setActiveDayContent(null);
            return;
        }

        let isMounted = true;
        const sprintId = viewingSubmission.enrollment.sprint_id || viewingSubmission.enrollment.sprint?.id;
        const day = viewingSubmission.day;
        const currentSprintForRun = activeReviewContext?.sprint || viewingSubmission.enrollment.sprint;

        const existingContent = Array.isArray(currentSprintForRun?.dailyContent)
            ? currentSprintForRun.dailyContent.find(c => c && Number(c.day) === Number(day))
            : null;

        if (existingContent && ((existingContent.taskPrompts && existingContent.taskPrompts.length > 0) || existingContent.taskPrompt || existingContent.lessonText)) {
            setActiveDayContent(existingContent);
        }

        let unsubscribeEnrollment: (() => void) | null = null;

        const fetchDayAndEnrollment = async () => {
            setIsDayContentLoading(true);
            try {
                // 1. Fetch live fresh enrollment data and subscribe in real-time to avoid stale progress cache
                const userId = viewingSubmission.enrollment.user_id;
                const enrollId = viewingSubmission.enrollment.id;
                if (userId && enrollId) {
                    try {
                        const enrollRef = doc(db, 'users', userId, 'enrollments', enrollId);
                        unsubscribeEnrollment = onSnapshot(enrollRef, (enrollSnap) => {
                            if (enrollSnap.exists() && isMounted) {
                                const freshData = enrollSnap.data() as ParticipantSprint;
                                setViewingSubmission(prev => {
                                    if (!prev || prev.enrollment.id !== enrollId) return prev;
                                    return {
                                        ...prev,
                                        enrollment: {
                                            ...prev.enrollment,
                                            ...freshData,
                                            progress: Array.isArray(freshData.progress) && freshData.progress.length > 0 
                                                ? freshData.progress 
                                                : prev.enrollment.progress
                                        }
                                    };
                                });
                            }
                        }, async () => {
                            try {
                                const snapSing = await getDoc(doc(db, 'users', userId, 'enrollment', enrollId));
                                if (snapSing.exists() && isMounted) {
                                    const freshData = snapSing.data() as ParticipantSprint;
                                    setViewingSubmission(prev => {
                                        if (!prev || prev.enrollment.id !== enrollId) return prev;
                                        return {
                                            ...prev,
                                            enrollment: {
                                                ...prev.enrollment,
                                                ...freshData,
                                                progress: Array.isArray(freshData.progress) && freshData.progress.length > 0
                                                    ? freshData.progress
                                                    : prev.enrollment.progress
                                            }
                                        };
                                    });
                                }
                            } catch (e) {}
                        });
                    } catch (e) {}
                }

                // 2. Fetch canonical sprint + archive snapshots and resolve the exact version this participant did
                if (sprintId) {
                    const [fullSprint, versions] = await Promise.all([
                        sprintService.getSprintById(sprintId, true),
                        sprintService.getSprintVersions(sprintId)
                    ]);
                    if (versions.length > 0 && isMounted) {
                        setVersionsBySprintId(prev => ({ ...prev, [sprintId]: versions }));
                    }
                    const effectiveRunDescriptor: Partial<ParticipantSprint> = activeReviewContext
                        ? {
                            ...viewingSubmission.enrollment,
                            sprintVersionNumber: activeReviewContext.versionNumber
                          }
                        : viewingSubmission.enrollment;

                    const resolvedForUser = fullSprint
                        ? (await sprintService.resolveSprintForEnrollment(fullSprint, effectiveRunDescriptor, versions)) || fullSprint
                        : currentSprintForRun;

                    if (resolvedForUser && Array.isArray(resolvedForUser.dailyContent)) {
                        const dayMatch = resolvedForUser.dailyContent.find(c => c && Number(c.day) === Number(day));
                        if (isMounted) {
                            if (dayMatch) {
                                setActiveDayContent(dayMatch);
                            }
                            if (!activeReviewContext?.isPastRun) {
                                setViewingSubmission(prev => {
                                    if (!prev || prev.enrollment.id !== enrollId) return prev;
                                    return {
                                        ...prev,
                                        enrollment: {
                                            ...prev.enrollment,
                                            canonicalSprint: fullSprint || prev.enrollment.canonicalSprint,
                                            sprint: resolvedForUser
                                        }
                                    };
                                });
                            }
                            if (dayMatch) {
                                setIsDayContentLoading(false);
                                return;
                            }
                        }
                    }
                }

                const docNames = ['Core', 'Blog', 'Ignite', 'Sprint', 'Custom', 'Default', 'Experiences'];
                if (sprintId) {
                    for (const docName of docNames) {
                        try {
                            const snap = await getDoc(doc(db, 'experiences', docName, 'items', sprintId, 'days', `day ${day}`));
                            if (snap.exists() && isMounted) {
                                setActiveDayContent({ day, ...snap.data() } as DailyContent);
                                setIsDayContentLoading(false);
                                return;
                            }
                        } catch (e) {}
                    }
                }
            } catch (err) {
                console.error("[CoachParticipants] Failed to fetch day content:", err);
            } finally {
                if (isMounted) setIsDayContentLoading(false);
            }
        };

        fetchDayAndEnrollment();

        return () => {
            isMounted = false;
            if (unsubscribeEnrollment) {
                unsubscribeEnrollment();
            }
        };
    }, [viewingSubmission?.enrollment.id, viewingSubmission?.enrollment.sprint_id, viewingSubmission?.day, selectedRunNumber]);

    // Live chat messages for the reviewed day
    useEffect(() => {
        if (!viewingSubmission || !user) {
            setDayComments([]);
            return;
        }

        const fetchChat = async () => {
            const dayMessages = await chatService.getConversation(
                viewingSubmission.enrollment.sprint_id, 
                viewingSubmission.enrollment.user_id,
                viewingSubmission.day
            );
            setDayComments(dayMessages);
        };

        fetchChat();
        const interval = setInterval(fetchChat, 3000);
        return () => clearInterval(interval);
    }, [viewingSubmission, user]);

    // Load Experience Interactions when opening Experience Tracker Modal
    useEffect(() => {
        if (!viewingExperienceTracker) return;

        setIsTrackerLoading(true);
        const unsubscribe = sprintService.subscribeToExperienceInteractions(
            viewingExperienceTracker.id,
            (data) => {
                setTrackerInteractions(data);
                setIsTrackerLoading(false);
            }
        );

        return () => {
            unsubscribe();
        };
    }, [viewingExperienceTracker]);

    // Filter Sprints and Enrollments
    const sprintEnrollments = useMemo(() => {
        return allEnrollments.filter(e => {
            const matchesProgram = selectedProgramId === 'all' || e.sprint_id === selectedProgramId;
            const matchesSearch = e.student.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                                 e.sprint.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                 e.student.email.toLowerCase().includes(searchTerm.toLowerCase());
            
            let matchesStatus = true;
            if (statusFilter === 'active') {
                matchesStatus = e.completedCount < e.sprint.duration;
            } else if (statusFilter === 'inactive') {
                matchesStatus = e.completedCount === e.sprint.duration;
            }

            return matchesProgram && matchesSearch && matchesStatus;
        }).sort((a, b) => {
            const timeA = a.latestActivityTime || (new Date(a.started_at || 0).getTime());
            const timeB = b.latestActivityTime || (new Date(b.started_at || 0).getTime());

            if (sortBy === 'recent') {
                return timeB - timeA;
            } else if (sortBy === 'progress') {
                if (b.completedCount !== a.completedCount) {
                    return b.completedCount - a.completedCount;
                }
                return timeB - timeA;
            } else {
                return timeB - timeA;
            }
        });
    }, [allEnrollments, selectedProgramId, searchTerm, statusFilter, sortBy]);

    // Non-Sprint Experiences Filtered
    const filteredNonSprintExperiences = useMemo(() => {
        const list = allExperiences.filter(exp => {
            const ct = String(exp.contentType || 'sprint').toLowerCase();
            
            let matchesType = false;
            if (experienceTypeFilter === 'all') {
                matchesType = ct === 'ignite' || ct === 'blog' || ct === 'challenge';
            } else if (experienceTypeFilter === 'ignite') {
                matchesType = ct === 'ignite';
            } else if (experienceTypeFilter === 'blog') {
                matchesType = ct === 'blog';
            } else if (experienceTypeFilter === 'challenge') {
                matchesType = ct === 'challenge';
            }

            const matchesSearch = !searchTerm || 
                exp.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                exp.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                exp.category?.toLowerCase().includes(searchTerm.toLowerCase());

            return matchesType && matchesSearch;
        });

        const typeRank: Record<string, number> = {
            'sprint': 1,
            'blog': 2,
            'riseblog': 2,
            'challenge': 3,
            'ignite': 4
        };

        return list.sort((a, b) => {
            const orderA = typeRank[String(a.contentType || '').toLowerCase()] || 99;
            const orderB = typeRank[String(b.contentType || '').toLowerCase()] || 99;
            return orderA - orderB;
        });
    }, [allExperiences, experienceTypeFilter, searchTerm]);

    // Filtered Views & Likes inside the Account Tracker
    const filteredTrackerAccounts = useMemo(() => {
        const list = trackerActiveTab === 'views' ? trackerInteractions.views : trackerInteractions.likes;
        if (!trackerSearchTerm) return list;
        return list.filter(acc => 
            acc.userName?.toLowerCase().includes(trackerSearchTerm.toLowerCase()) ||
            acc.userEmail?.toLowerCase().includes(trackerSearchTerm.toLowerCase())
        );
    }, [trackerInteractions, trackerActiveTab, trackerSearchTerm]);

    // Filtered programs for Program Select based on experienceTypeFilter
    const filteredProgramsForSelect = useMemo(() => {
        return allExperiences.filter(exp => {
            const ct = String(exp.contentType || 'sprint').toLowerCase();
            if (experienceTypeFilter === 'all') return true;
            if (experienceTypeFilter === 'ignite') return ct === 'ignite';
            if (experienceTypeFilter === 'blog') return ct === 'blog' || ct === 'riseblog';
            if (experienceTypeFilter === 'challenge') return ct === 'challenge';
            if (experienceTypeFilter === 'sprint') return ct === 'sprint' || !exp.contentType;
            return true;
        });
    }, [allExperiences, experienceTypeFilter]);

    // Send coach feedback
    const handleSendFeedback = async (e: React.FormEvent) => {
        e.preventDefault();
        const content = feedbackText.trim();
        if (!content || !user || !viewingSubmission) return;

        setIsSendingFeedback(true);
        const newMessage: Omit<CoachingComment, 'id'> = {
            sprintId: viewingSubmission.enrollment.sprint_id,
            day: viewingSubmission.day,
            participantId: viewingSubmission.enrollment.user_id,
            authorId: user.id,
            content: content,
            timestamp: new Date().toISOString(),
            read: false
        };

        try {
            await chatService.sendMessage(newMessage);
            setFeedbackSent(true);
            setFeedbackText('');
            setTimeout(() => setFeedbackSent(false), 3000);
        } catch (error) {
            console.error("Failed to send feedback", error);
            toast.error("Failed to send feedback");
        } finally {
            setIsSendingFeedback(false);
        }
    };

    // Helper to format timestamps
    const formatTimestamp = (iso?: string) => {
        if (!iso) return 'Recently';
        try {
            const date = new Date(iso);
            if (isNaN(date.getTime())) return 'Recently';
            return date.toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch {
            return 'Recently';
        }
    };

    const formatTimeAgo = (iso?: string) => {
        if (!iso) return 'recently';
        try {
            const diff = Date.now() - new Date(iso).getTime();
            if (diff < 0 || diff < 60000) return 'just now';
            const mins = Math.floor(diff / (1000 * 60));
            if (mins < 60) return `${mins}m ago`;
            const hours = Math.floor(mins / 60);
            if (hours < 24) return `${hours}h ago`;
            const days = Math.floor(hours / 24);
            if (days === 1) return 'yesterday';
            if (days < 30) return `${days}d ago`;
            const months = Math.floor(days / 30);
            if (months === 1) return '1mo ago';
            return `${months}mo ago`;
        } catch {
            return 'recently';
        }
    };

    if (!user) return null;

    return (
        <div className="max-w-7xl mx-auto px-4 py-8 pb-32 animate-fade-in font-sans">
            {/* 1. SPRINT SUBMISSION REVIEW - SPRINT VIEW DESIGN STYLE */}
            {viewingSubmission ? (
                <div className="space-y-8 animate-fade-in max-w-4xl mx-auto">
                    {/* Header Bar */}
                    <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-gray-100">
                        <div className="flex items-center gap-4">
                            <button 
                                type="button"
                                onClick={() => setViewingSubmission(null)}
                                className="p-3 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer flex items-center gap-2 text-xs font-black uppercase tracking-wider"
                                title="Back to Participants"
                            >
                                <ArrowLeft className="w-4 h-4" />
                                <span>Participants</span>
                            </button>
                            <div>
                                <h1 className="text-xl md:text-2xl font-black text-gray-900 tracking-tight">
                                    {(activeReviewContext?.sprint || viewingSubmission.enrollment.sprint).title}
                                </h1>
                                <div className="flex flex-wrap items-center gap-2 mt-0.5">
                                    <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">
                                        Move {viewingSubmission.day} Review
                                    </p>
                                    {((activeReviewContext?.canonicalVersionNumber || 1) > 1 || activeReviewContext?.isFormerVersion) && (
                                        <>
                                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border bg-gray-100 text-gray-700 border-gray-200">
                                                V{activeReviewContext?.versionNumber || 1}
                                            </span>
                                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${
                                                activeReviewContext?.isFormerVersion
                                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            }`}>
                                                {activeReviewContext?.isFormerVersion ? 'Archived' : 'Latest'}
                                            </span>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Right Cluster: Launch Sprint View + Student Badge */}
                        <div className="flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                onClick={() => {
                                    const enroll = viewingSubmission.enrollment;
                                    const targetSprint = activeReviewContext?.sprint || enroll.sprint;
                                    const runEnrollment = activeReviewContext?.isPastRun
                                        ? {
                                            ...enroll,
                                            progress: activeReviewContext.progress,
                                            sprintVersionNumber: activeReviewContext.versionNumber,
                                            status: 'completed' as const
                                          }
                                        : enroll;
                                    navigate(`/participant/sprint/${enroll.id}?day=${viewingSubmission.day}&coachReview=true`, {
                                        state: {
                                            coachReview: true,
                                            enrollment: runEnrollment,
                                            sprint: targetSprint,
                                            student: enroll.student,
                                            targetDay: viewingSubmission.day,
                                            isPastRunView: activeReviewContext?.isPastRun || false,
                                            requestedVersionNumber: activeReviewContext?.versionNumber,
                                            returnToUrl: `/coach/participants?studentId=${encodeURIComponent(enroll.user_id)}&sprintId=${encodeURIComponent(enroll.sprint_id)}&day=${viewingSubmission.day}`,
                                        },
                                    });
                                }}
                                className="px-4 py-2.5 bg-[#0E7850] hover:bg-[#085C3D] text-white rounded-2xl shadow-sm active:scale-95 transition-all cursor-pointer inline-flex items-center gap-2 text-xs font-black uppercase tracking-wider whitespace-nowrap shrink-0"
                                title="Open exactly as the participant sees it in Sprint View"
                            >
                                <Eye className="w-4 h-4 shrink-0" />
                                <span>Sprint View</span>
                            </button>

                            {/* Student Badge */}
                            <div className="flex items-center gap-3 bg-white p-2.5 px-4 rounded-2xl border border-gray-100 shadow-sm">
                                <img 
                                    src={viewingSubmission.enrollment.student.profileImageUrl || 'https://picsum.photos/seed/student/100/100'} 
                                    alt="" 
                                    className="w-9 h-9 rounded-full object-cover border border-emerald-100"
                                />
                                <div>
                                    <p className="text-xs font-black text-gray-900 leading-tight">
                                        {viewingSubmission.enrollment.student.name}
                                    </p>
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                        {((viewingSubmission.enrollment.currentRun && viewingSubmission.enrollment.currentRun > 1) || (viewingSubmission.enrollment.runNumber && viewingSubmission.enrollment.runNumber > 1) || (Array.isArray(viewingSubmission.enrollment.pastRuns) && viewingSubmission.enrollment.pastRuns.length > 0)) && (
                                            <span className="text-[8px] font-black bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded uppercase tracking-wider border border-purple-100 flex items-center gap-0.5">
                                                <RotateCcw className="w-2.5 h-2.5" />
                                                <span>Run {activeReviewContext?.runNumber || viewingSubmission.enrollment.currentRun || viewingSubmission.enrollment.runNumber || ((viewingSubmission.enrollment.pastRuns?.length || 0) + 1)}</span>
                                            </span>
                                        )}
                                        <p className="text-[9px] font-bold text-emerald-600 uppercase tracking-wider">
                                            {Math.min(activeReviewContext?.completedCount ?? viewingSubmission.enrollment.completedCount, (activeReviewContext?.sprint || viewingSubmission.enrollment.sprint).duration || 5)} / {(activeReviewContext?.sprint || viewingSubmission.enrollment.sprint).duration || 5} Moves Completed
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </header>

                    {/* Run Switcher when participant has completed multiple runs (possibly across versions) */}
                    {activeReviewContext && activeReviewContext.runTabs.length > 1 && (
                        <div className="flex flex-wrap items-center gap-2 bg-white border border-gray-100 rounded-2xl px-4 py-3 shadow-xs">
                            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest mr-1">
                                Recorded Runs:
                            </span>
                            {activeReviewContext.runTabs.map((tab) => {
                                const isSelected = tab.runNumber === activeReviewContext.runNumber;
                                return (
                                    <button
                                        key={tab.runNumber}
                                        type="button"
                                        onClick={() => {
                                            setSelectedRunNumber(tab.runNumber);
                                            setViewingSubmission(prev => prev ? { ...prev, day: 1 } : prev);
                                        }}
                                        className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer border flex items-center gap-1.5 ${
                                            isSelected
                                                ? 'bg-gray-900 text-white border-gray-900 shadow-xs'
                                                : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                                        }`}
                                    >
                                        <RotateCcw className="w-3 h-3" />
                                        <span>Run {tab.runNumber}</span>
                                        <span className={`px-1.5 py-0.5 rounded text-[9px] ${
                                            isSelected ? 'bg-white/20 text-white' : 'bg-white text-gray-700 border border-gray-200'
                                        }`}>
                                            v{tab.versionNumber}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {/* Move Day Selector - Exact SprintView Style */}
                    <div className="space-y-3">
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                            Select Move Day
                        </p>
                        <div className="flex overflow-x-auto gap-4 pb-4 no-scrollbar scroll-smooth px-1">
                            {Array.from({ length: (activeReviewContext?.sprint || viewingSubmission.enrollment.sprint).duration || 5 }, (_, i) => i + 1).map((day) => {
                                const isActive = viewingSubmission.day === day;
                                const progList = activeReviewContext?.progress || viewingSubmission.enrollment.progress;
                                const prog = progList?.find((p) => p.day === day);
                                const isCompleted = prog?.completed;

                                return (
                                    <button
                                        key={day}
                                        type="button"
                                        onClick={() => {
                                            setViewingSubmission({
                                                ...viewingSubmission,
                                                day
                                            });
                                        }}
                                        className={`flex-shrink-0 w-20 h-20 rounded-[1.5rem] flex flex-col items-center justify-center relative transition-all duration-300 active:scale-95 cursor-pointer ${
                                            isActive
                                                ? "bg-[#0E7850] text-white shadow-xl shadow-primary/20 scale-105"
                                                : isCompleted
                                                    ? "bg-white text-gray-800 border-2 border-emerald-100 hover:border-emerald-300"
                                                    : "bg-[#F3F4F6] text-gray-400"
                                        }`}
                                    >
                                        {isCompleted && (
                                            <div className={`absolute top-3 right-3 w-2.5 h-2.5 rounded-full ${isActive ? "bg-white" : "bg-[#0E7850]"}`}></div>
                                        )}
                                        <span className={`text-[8px] font-black uppercase tracking-widest ${isActive ? "text-white/70" : "text-gray-400"}`}>
                                            Move
                                        </span>
                                        <span className="text-3xl font-black leading-none">
                                            {day}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Sprint View Main Workspace */}
                    <div className="space-y-8 animate-fade-in">
                        {/* 1. Move's Insight (Daily Lesson) - Collapsed by default with top-right toggle arrow */}
                        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden transition-all duration-200">
                            <button
                                type="button"
                                onClick={() => setIsInsightExpanded(prev => !prev)}
                                className="w-full p-6 sm:p-7 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-gray-50/70 transition-colors"
                                aria-expanded={isInsightExpanded}
                            >
                                <div className="flex items-center gap-2.5">
                                    <div className="w-2.5 h-2.5 rounded-full bg-[#0E7850]"></div>
                                    <h3 className="text-xs font-black uppercase tracking-[0.25em] text-gray-700">
                                        Move's Insight
                                    </h3>
                                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider hidden sm:inline">
                                        {isInsightExpanded ? '• Click to collapse' : '• Click to reveal'}
                                    </span>
                                </div>
                                <div className="p-2 rounded-xl bg-gray-50 text-gray-500 hover:text-gray-900 border border-gray-100 transition-all">
                                    <ChevronDown className={`w-4 h-4 transition-transform duration-300 ${isInsightExpanded ? 'rotate-180' : ''}`} />
                                </div>
                            </button>
                            {isInsightExpanded && (
                                <div className="px-6 pb-6 sm:px-8 sm:pb-8 pt-0 text-gray-700 font-medium text-base leading-[1.6] max-w-[65ch] animate-fade-in border-t border-gray-50">
                                    <div className="pt-4">
                                        {isDayContentLoading ? (
                                            <div className="animate-pulse space-y-2 py-4">
                                                <div className="h-4 bg-gray-100 rounded w-3/4"></div>
                                                <div className="h-4 bg-gray-100 rounded w-full"></div>
                                                <div className="h-4 bg-gray-100 rounded w-2/3"></div>
                                            </div>
                                        ) : (
                                            <FormattedText text={activeDayContent?.lessonText || (activeReviewContext?.sprint || viewingSubmission.enrollment.sprint).dailyContent?.find(c => c.day === viewingSubmission.day)?.lessonText || "No lesson text recorded for this day."} />
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* 2. Today's Moves (Participant's Submitted Responses - Sideways Swipe Cards) */}
                        <div className="space-y-4">
                            {(() => {
                                const targetSprintForReview = activeReviewContext?.sprint || viewingSubmission.enrollment.sprint;
                                const progressList = activeReviewContext?.progress || viewingSubmission.enrollment.progress;
                                let progressObj = progressList.find(p => Number(p.day) === Number(viewingSubmission.day));
                                if (!activeReviewContext?.isPastRun && (!progressObj || (!progressObj.completed && (!progressObj.answers || progressObj.answers.length === 0) && !progressObj.submission))) {
                                    const pastRuns = (viewingSubmission.enrollment as any).pastRuns;
                                    if (Array.isArray(pastRuns)) {
                                        for (let r = pastRuns.length - 1; r >= 0; r--) {
                                            const pastProg = pastRuns[r]?.progress?.find((p: any) => Number(p.day) === Number(viewingSubmission.day));
                                            if (pastProg && (pastProg.completed || (Array.isArray(pastProg.answers) && pastProg.answers.length > 0) || pastProg.submission)) {
                                                progressObj = pastProg;
                                                break;
                                            }
                                        }
                                    }
                                }
                                const sub = progressObj?.submission;
                                const contentData = activeDayContent || targetSprintForReview.dailyContent?.find(c => Number(c.day) === Number(viewingSubmission.day));
                                const sprintDailyContent = targetSprintForReview.dailyContent;
                                
                                let candidatePrompts: string[] = [];
                                if (Array.isArray(contentData?.taskPrompts) && contentData.taskPrompts.some(p => p && typeof p === 'string' && p.trim().length > 0)) {
                                    candidatePrompts = contentData.taskPrompts;
                                } else if (contentData?.taskPrompt && typeof contentData.taskPrompt === 'string' && contentData.taskPrompt.trim().length > 0) {
                                    candidatePrompts = [contentData.taskPrompt];
                                } else if (Array.isArray((progressObj as any)?.taskPrompts) && (progressObj as any).taskPrompts.length > 0) {
                                    candidatePrompts = (progressObj as any).taskPrompts;
                                }

                                // Robust answers normalization across all possible storage shapes using extractAnswersForDay
                                const answers: string[] = extractAnswersForDay(progressObj, contentData);
                                const totalCount = Math.max(answers.length, candidatePrompts.length, 1);

                                if (!progressObj?.completed && answers.length === 0 && !sub) {
                                    return (
                                        <div className="p-10 bg-white rounded-3xl border-2 border-dashed border-gray-100 text-center">
                                            <p className="text-gray-400 italic text-sm font-bold uppercase tracking-widest">
                                                Move {viewingSubmission.day} Not Yet Completed by Student
                                            </p>
                                        </div>
                                    );
                                }

                                const isStepVisible = (stepIdx: number): boolean => {
                                    return isStepVisibleForSprint(
                                        stepIdx,
                                        contentData,
                                        answers,
                                        sprintDailyContent,
                                        progressList,
                                        viewingSubmission.enrollment.sprint_id || viewingSubmission.enrollment.sprint?.id
                                    );
                                };

                                let visibleStepCounter = 0;
                                const renderedSteps = Array.from({ length: totalCount }).map((_, idx) => {
                                    const isVisible = isStepVisible(idx);
                                    const hasAnswer = answers[idx] !== undefined && String(answers[idx]).trim().length > 0;
                                    if (!isVisible && !hasAnswer) return null;
                                    visibleStepCounter++;
                                    return { idx, order: visibleStepCounter };
                                }).filter((item): item is { idx: number; order: number } => item !== null);

                                 return (
                                    <div className="space-y-4">
                                        {/* Action Steps Header with Smart Setup-style 1 2 3 4 5 Step Selector */}
                                        <div className="flex items-center justify-between gap-3 px-1 pb-2 border-b border-gray-100">
                                            <div className="flex items-center gap-2">
                                                <div className="w-2.5 h-2.5 rounded-full bg-[#0E7850]"></div>
                                                <h3 className="text-xs font-black uppercase tracking-[0.2em] text-gray-600">
                                                    Action Steps
                                                </h3>
                                            </div>

                                            {/* 1 2 3 4 5 Step Selector Buttons with Pagination */}
                                            {renderedSteps.length > 1 && (() => {
                                                const PAGE_SIZE = 5;
                                                const hasMultiplePages = renderedSteps.length > PAGE_SIZE;
                                                const rawOffset = participantStepPageOffset;
                                                let currentOffset = rawOffset;
                                                if (activeStepIndex < currentOffset) {
                                                    currentOffset = activeStepIndex;
                                                } else if (activeStepIndex >= currentOffset + PAGE_SIZE) {
                                                    currentOffset = activeStepIndex - PAGE_SIZE + 1;
                                                }
                                                currentOffset = Math.max(0, Math.min(Math.max(0, renderedSteps.length - PAGE_SIZE), currentOffset));

                                                const canGoLeft = hasMultiplePages && currentOffset > 0;
                                                const canGoRight = hasMultiplePages && currentOffset + PAGE_SIZE < renderedSteps.length;
                                                const visibleSteps = hasMultiplePages
                                                    ? renderedSteps.slice(currentOffset, currentOffset + PAGE_SIZE)
                                                    : renderedSteps;

                                                return (
                                                    <div className="flex items-center gap-1.5 bg-gray-50 p-1 border border-gray-150 rounded-xl">
                                                        {canGoLeft && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setParticipantStepPageOffset(Math.max(0, currentOffset - 1))}
                                                                className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-xs font-bold transition-all bg-white text-gray-600 hover:bg-gray-100 border border-gray-200/60 cursor-pointer select-none"
                                                                title="Previous steps"
                                                                aria-label="Previous action steps"
                                                            >
                                                                <ChevronLeft className="w-3.5 h-3.5" />
                                                            </button>
                                                        )}

                                                        {visibleSteps.map((step) => {
                                                            const sIdx = renderedSteps.findIndex(s => s.idx === step.idx);
                                                            const isCurrentActiveStep = activeStepIndex === sIdx;
                                                            return (
                                                                <button
                                                                    key={step.idx}
                                                                    type="button"
                                                                    onClick={() => setActiveStepIndex(sIdx)}
                                                                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-xs font-black transition-all select-none cursor-pointer ${
                                                                        isCurrentActiveStep
                                                                            ? 'bg-[#0E7850] text-white shadow-xs scale-105'
                                                                            : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200/60'
                                                                    }`}
                                                                    title={`Action Step ${step.order}`}
                                                                >
                                                                    {step.order}
                                                                </button>
                                                            );
                                                        })}

                                                        {canGoRight && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setParticipantStepPageOffset(Math.min(renderedSteps.length - PAGE_SIZE, currentOffset + 1))}
                                                                className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-xs font-bold transition-all bg-white text-gray-600 hover:bg-gray-100 border border-gray-200/60 cursor-pointer select-none"
                                                                title="Next steps"
                                                                aria-label="Next action steps"
                                                            >
                                                                <ChevronRight className="w-3.5 h-3.5" />
                                                            </button>
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                        </div>

                                        {/* Active Step Card Display */}
                                        {(() => {
                                            const activeStep = renderedSteps[activeStepIndex] || renderedSteps[0];
                                            if (!activeStep) return null;
                                            const { idx, order } = activeStep;
                                            const stepVerIdx = resolveStepVersionIndex(idx, contentData, answers, sprintDailyContent, progressList);
                                            const rawPrompt = candidatePrompts[idx] || (idx === 0 && contentData?.taskPrompt ? contentData.taskPrompt : `Move ${viewingSubmission.day} Question ${idx + 1}`);
                                            const effectivePrompt = getStepVersionValue(rawPrompt, stepVerIdx);
                                            
                                            let formattedPrompt = effectivePrompt;
                                            try {
                                                formattedPrompt = formatInterpolatedText(
                                                    effectivePrompt,
                                                    contentData,
                                                    answers,
                                                    sprintDailyContent,
                                                    progressList
                                                );
                                            } catch (e) {
                                                formattedPrompt = effectivePrompt;
                                            }

                                            const rawFootnote = contentData?.taskFootnotes?.[idx];
                                            const effectiveFootnote = getStepVersionValue(rawFootnote, stepVerIdx, '');
                                            let formattedFootnote = '';
                                            if (effectiveFootnote) {
                                                try {
                                                    formattedFootnote = formatInterpolatedText(effectiveFootnote, contentData, answers, sprintDailyContent, progressList);
                                                } catch (e) {
                                                    formattedFootnote = effectiveFootnote;
                                                }
                                            }

                                            const resolvedHint = resolveTaskHintForUser(contentData?.taskHints?.[idx], idx, contentData, answers, sprintDailyContent, progressList);
                                            const effectiveInputType = getStepInputType(contentData, idx, answers, sprintDailyContent, progressList);
                                            const rawPollOptionsStr = getStepPollOptions(contentData, idx, answers, sprintDailyContent, progressList);
                                            
                                            // Extract custom options cleanly from sprint configuration without mangling comma-containing choices
                                            let parsedCustomOptions: string[] = [];
                                            const optsSource = rawPollOptionsStr || contentData?.taskPollOptions?.[idx] || (contentData as any)?.pollOptions?.[idx] || (contentData as any)?.taskInputChoices?.[idx];

                                            if (optsSource) {
                                                if (typeof optsSource === 'string') {
                                                    const trimmed = optsSource.trim();
                                                    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
                                                        try {
                                                            const parsed = JSON.parse(trimmed);
                                                            if (Array.isArray(parsed)) {
                                                                parsedCustomOptions = parsed.map((s: any) => typeof s === 'string' ? s.trim() : String(s)).filter(Boolean);
                                                            }
                                                        } catch (e) {}
                                                    }
                                                    if (parsedCustomOptions.length === 0) {
                                                        if (trimmed.includes('|||')) {
                                                            const versions = parseStepVersions(trimmed);
                                                            const chosen = versions[stepVerIdx] || versions[0];
                                                            if (chosen) {
                                                                try {
                                                                    const parsed = JSON.parse(chosen);
                                                                    if (Array.isArray(parsed)) parsedCustomOptions = parsed.map(s => String(s).trim()).filter(Boolean);
                                                                } catch (e) {
                                                                    parsedCustomOptions = chosen.split('\n').map(s => s.trim()).filter(Boolean);
                                                                }
                                                            }
                                                        } else if (trimmed.includes('\n')) {
                                                            parsedCustomOptions = trimmed.split('\n').map(s => s.trim()).filter(Boolean);
                                                        } else if (trimmed.includes(',') && !trimmed.startsWith('{') && !trimmed.startsWith('[')) {
                                                            parsedCustomOptions = trimmed.split(',').map(s => s.trim()).filter(Boolean);
                                                        } else if (trimmed && trimmed !== '[]') {
                                                            parsedCustomOptions = [trimmed];
                                                        }
                                                    }
                                                } else if (Array.isArray(optsSource)) {
                                                    parsedCustomOptions = optsSource.map((s: any) => typeof s === 'string' ? s.trim() : String(s)).filter(Boolean);
                                                }
                                            }

                                            if (parsedCustomOptions.length === 0) {
                                                const allFallback = getAllStepPollOptions(contentData, idx, answers, sprintDailyContent, progressList);
                                                if (allFallback.length > 0) {
                                                    parsedCustomOptions.push(...allFallback);
                                                }
                                            }

                                            const pAny = progressObj as any;
                                            let rawAnswer: any = '';
                                            if (Array.isArray(answers) && answers[idx] !== undefined && answers[idx] !== null && String(answers[idx]).trim() !== '') {
                                                rawAnswer = answers[idx];
                                            } else if (Array.isArray(pAny?.answers) && pAny.answers[idx] !== undefined && pAny.answers[idx] !== null && String(pAny.answers[idx]).trim() !== '') {
                                                rawAnswer = pAny.answers[idx];
                                            } else if (Array.isArray(pAny?.taskInputs) && pAny.taskInputs[idx] !== undefined && pAny.taskInputs[idx] !== null && String(pAny.taskInputs[idx]).trim() !== '') {
                                                rawAnswer = pAny.taskInputs[idx];
                                            } else if (pAny?.answersMap && (pAny.answersMap[idx] || pAny.answersMap[String(idx)])) {
                                                rawAnswer = pAny.answersMap[idx] || pAny.answersMap[String(idx)];
                                            } else if (typeof sub === 'string' && sub.trim()) {
                                                const subParts = sub.includes(' | ') ? sub.split(' | ') : [sub];
                                                if (subParts[idx] !== undefined && String(subParts[idx]).trim() !== '') {
                                                    rawAnswer = subParts[idx];
                                                }
                                            }

                                            const answerVal = rawAnswer !== undefined && rawAnswer !== null ? (typeof rawAnswer === 'object' ? JSON.stringify(rawAnswer) : String(rawAnswer)) : '';
                                            const isDualMode = Boolean((contentData as any)?.taskInputChoices?.[idx] && (contentData as any)?.taskInputChoices[idx].length > 0) || effectiveInputType === 'dual';

                                            const isMultiSelect = Boolean(contentData?.taskPollMultiSelect?.[idx]);
                                            const isArrange = Boolean(contentData?.taskPollArrange?.[idx]);
                                            const isMultiText = isMultiTextStep(idx, contentData);

                                            // Merge with linked tags from previous steps
                                            const linkedTags = getLinkedTagsForStep(idx, contentData, answers, sprintDailyContent, progressList);
                                            const rawMergedOptions = Array.from(new Set([...linkedTags, ...parsedCustomOptions]))
                                                .filter(Boolean)
                                                .filter(opt => {
                                                    const trimmed = String(opt).trim();
                                                    return trimmed !== '[' && trimmed !== ']' && trimmed !== '"' && trimmed !== ',' && trimmed !== '[]';
                                                });

                                            // Interpolate dynamic placeholders in poll options (e.g. {Step 1})
                                            const effectivePollOptions = rawMergedOptions.map(opt => {
                                                try {
                                                    return formatInterpolatedText(opt, contentData, answers, sprintDailyContent, progressList);
                                                } catch (e) {
                                                    return opt;
                                                }
                                            }).filter(Boolean);

                                            // Parse selected choices for polls / tags / dual strictly for this step
                                            let selectedPollChoices: string[] = [];
                                            const addChoice = (c: any) => {
                                                if (c === undefined || c === null) return;
                                                if (typeof c === 'string') {
                                                    const trimmed = c.trim();
                                                    if (!trimmed) return;
                                                    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
                                                        try {
                                                            const parsed = JSON.parse(trimmed);
                                                            if (Array.isArray(parsed)) {
                                                                parsed.forEach(addChoice);
                                                                return;
                                                            }
                                                        } catch (e) {
                                                            trimmed.slice(1, -1).split(',').forEach(s => addChoice(s.replace(/^["'`]+|["'`]+$/g, '')));
                                                            return;
                                                        }
                                                    }
                                                    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
                                                        try {
                                                            const parsed = JSON.parse(trimmed);
                                                            if (parsed && typeof parsed === 'object') {
                                                                if (parsed.choice) addChoice(parsed.choice);
                                                                if (Array.isArray(parsed.choices)) parsed.choices.forEach(addChoice);
                                                                if (Array.isArray(parsed.selectedChoices)) parsed.selectedChoices.forEach(addChoice);
                                                                if (!('optionLabels' in parsed) && !('optionEdits' in parsed) && !('choice' in parsed) && !('selectedChoices' in parsed)) {
                                                                    if (parsed.selected !== undefined) addChoice(parsed.selected);
                                                                    else if (parsed.answer !== undefined) addChoice(parsed.answer);
                                                                    else if (parsed.value !== undefined) addChoice(parsed.value);
                                                                    else if (parsed.text !== undefined) addChoice(parsed.text);
                                                                    else Object.values(parsed).forEach(addChoice);
                                                                }
                                                                return;
                                                            }
                                                        } catch (e) {}
                                                    }
                                                    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
                                                        try {
                                                            const parsed = JSON.parse(trimmed);
                                                            if (typeof parsed === 'string') {
                                                                addChoice(parsed);
                                                                return;
                                                            }
                                                        } catch (e) {}
                                                        addChoice(trimmed.slice(1, -1));
                                                        return;
                                                    }
                                                    if (isMultiSelect) {
                                                        if (trimmed.includes(' | ')) {
                                                            trimmed.split(' | ').forEach(addChoice);
                                                            return;
                                                        }
                                                        if (trimmed.includes(',') && !effectivePollOptions.some(opt => opt.trim().toLowerCase() === trimmed.toLowerCase())) {
                                                            trimmed.split(',').forEach(addChoice);
                                                            return;
                                                        }
                                                    }
                                                    selectedPollChoices.push(trimmed);
                                                } else if (Array.isArray(c)) {
                                                    c.forEach(addChoice);
                                                } else if (typeof c === 'object') {
                                                    if (c.choice) addChoice(c.choice);
                                                    if (Array.isArray(c.choices)) c.choices.forEach(addChoice);
                                                    if (Array.isArray(c.selectedChoices)) c.selectedChoices.forEach(addChoice);
                                                    if (!('optionLabels' in c) && !('optionEdits' in c) && !('choice' in c) && !('selectedChoices' in c)) {
                                                        if (c.selected !== undefined) addChoice(c.selected);
                                                        else if (c.answer !== undefined) addChoice(c.answer);
                                                        else if (c.value !== undefined) addChoice(c.value);
                                                        else if (c.text !== undefined) addChoice(c.text);
                                                        else Object.values(c).forEach(addChoice);
                                                    }
                                                } else if (typeof c === 'number') {
                                                    selectedPollChoices.push(String(c));
                                                }
                                            };

                                            if (rawAnswer && String(rawAnswer).trim() !== '') {
                                                addChoice(rawAnswer);
                                            }

                                            selectedPollChoices = Array.from(new Set(selectedPollChoices)).filter(Boolean);

                                            // Helper to verify if an option was selected by student (supporting exact text, unquoted, index numbers, letter codes A/B/C)
                                            const isOptionSelected = (opt: string, optIndex: number, selections: string[]): boolean => {
                                                if (!selections || selections.length === 0 || !opt) return false;
                                                const cleanOpt = String(opt).trim().toLowerCase();
                                                const unquotedOpt = cleanOpt.replace(/^["'`]+|["'`]+$/g, '').trim();
                                                const optLetter = String.fromCharCode(65 + optIndex).toLowerCase();
                                                const optNum0 = String(optIndex);
                                                const optNum1 = String(optIndex + 1);

                                                const normalizePunctuation = (str: string) => {
                                                    return str
                                                        .replace(/&amp;/g, '&')
                                                        .replace(/&quot;/g, '"')
                                                        .replace(/&#39;/g, "'")
                                                        .replace(/[\u2018\u2019]/g, "'")
                                                        .replace(/[\u201C\u201D]/g, '"')
                                                        .replace(/[\s\u00a0]+/g, ' ')
                                                        .replace(/[*_~`]/g, '')
                                                        .trim();
                                                };

                                                const normOpt = normalizePunctuation(unquotedOpt);
                                                const strippedOpt = normOpt
                                                    .replace(/^(?:option|op|choice|poll)?\s*(?:[a-z]|\d+)[.):\-\s]+\s*/i, '')
                                                    .trim();

                                                return selections.some(s => {
                                                    if (s === undefined || s === null) return false;
                                                    const cleanS = String(s).trim().toLowerCase();
                                                    const unquotedS = cleanS.replace(/^["'`]+|["'`]+$/g, '').trim();
                                                    if (!cleanS && !unquotedS) return false;

                                                    const normS = normalizePunctuation(unquotedS);
                                                    const strippedS = normS
                                                        .replace(/^(?:option|op|choice|poll)?\s*(?:[a-z]|\d+)[.):\-\s]+\s*/i, '')
                                                        .trim();

                                                    // 1. Direct equality
                                                    if (cleanS === cleanOpt || unquotedS === unquotedOpt || normS === normOpt) return true;
                                                    if (strippedS && (strippedS === strippedOpt || strippedS === normOpt || normS === strippedOpt)) return true;

                                                    // 2. Letter match ('a', 'b', 'option a', '(a)', '[a]', 'a.', 'a)')
                                                    if (
                                                        unquotedS === optLetter ||
                                                        normS === optLetter ||
                                                        unquotedS === `option ${optLetter}` ||
                                                        unquotedS === `choice ${optLetter}` ||
                                                        unquotedS === `op ${optLetter}` ||
                                                        unquotedS === `op${optLetter}` ||
                                                        unquotedS === `poll ${optLetter}` ||
                                                        unquotedS === `(${optLetter})` ||
                                                        unquotedS === `[${optLetter}]` ||
                                                        unquotedS === `${optLetter}.` ||
                                                        unquotedS === `${optLetter})` ||
                                                        unquotedS === `${optLetter}:` ||
                                                        unquotedS === `${optLetter}-`
                                                    ) {
                                                        return true;
                                                    }

                                                    // 3. Numeric index match ('0', '1', 'option 1', etc.)
                                                    if (
                                                        unquotedS === optNum0 ||
                                                        unquotedS === optNum1 ||
                                                        unquotedS === `option ${optNum1}` ||
                                                        unquotedS === `option ${optNum0}` ||
                                                        unquotedS === `choice ${optNum1}` ||
                                                        unquotedS === `choice ${optNum0}` ||
                                                        unquotedS === `op ${optNum1}` ||
                                                        unquotedS === `op${optNum1}` ||
                                                        unquotedS === `poll ${optNum1}` ||
                                                        unquotedS === `poll${optNum1}` ||
                                                        unquotedS === `(${optNum1})` ||
                                                        unquotedS === `[${optNum1}]` ||
                                                        unquotedS === `${optNum1}.` ||
                                                        unquotedS === `${optNum1})` ||
                                                        unquotedS === `${optNum1}:`
                                                    ) {
                                                        return true;
                                                    }

                                                    // 4. Prefix match (e.g. "A. Option Text" vs "Option Text")
                                                    if (strippedS && (strippedS === normOpt || strippedS === strippedOpt)) return true;
                                                    if (strippedOpt && (normS === strippedOpt || strippedS === strippedOpt)) return true;

                                                    // 5. Interpolated matching (e.g. raw placeholder vs resolved value)
                                                    try {
                                                        const interpS = normalizePunctuation(formatInterpolatedText(unquotedS, contentData, answers, sprintDailyContent, progressList).toLowerCase());
                                                        if (interpS && (interpS === normOpt || interpS === strippedOpt)) return true;
                                                    } catch (e) {}

                                                    // 6. Alphanumeric only match
                                                    const noPunctS = normS.replace(/[^a-z0-9]/gi, '');
                                                    const noPunctOpt = normOpt.replace(/[^a-z0-9]/gi, '');
                                                    if (noPunctS && noPunctOpt && noPunctS === noPunctOpt) {
                                                        return true;
                                                    }

                                                    return false;
                                                });
                                            };

                                            // Fallback: If no configured options exist, show the student's selections as the choices
                                            if (effectivePollOptions.length === 0 && selectedPollChoices.length > 0) {
                                                effectivePollOptions.push(...selectedPollChoices);
                                            }

                                            const isPollStep = effectiveInputType !== 'none' && effectiveInputType !== 'mark' && effectiveInputType !== 'note' && (
                                                effectiveInputType === "poll" ||
                                                isStepOrSubStepPoll(contentData?.taskInputTypes?.[idx]) ||
                                                Boolean(contentData?.taskPollOptions?.[idx]) ||
                                                Boolean((contentData as any)?.pollOptions?.[idx]) ||
                                                Boolean((contentData as any)?.taskInputChoices?.[idx]) ||
                                                (effectivePollOptions.length > 0 && effectiveInputType !== 'tags')
                                            );

                                            return (
                                                <div 
                                                    key={idx} 
                                                    className="w-full text-left space-y-4 animate-fade-in pt-1"
                                                >
                                                    {/* Prompt with High-Contrast Typography */}
                                                    <div className={`text-gray-950 font-black ${effectiveInputType === 'none' ? 'text-xl sm:text-2xl md:text-3xl leading-[1.5]' : 'text-lg sm:text-xl md:text-2xl leading-relaxed'}`}>
                                                        <FormattedText
                                                            boldQuestions
                                                            className={effectiveInputType === 'none' ? 'text-xl sm:text-2xl md:text-3xl leading-[1.5] text-gray-950' : ''}
                                                            text={formattedPrompt}
                                                        />
                                                    </div>

                                                    {/* Footnote */}
                                                    {formattedFootnote && (
                                                        <div className="text-left text-emerald-600 font-bold text-xs leading-relaxed">
                                                            <FormattedText className="text-xs font-bold text-emerald-600" text={formattedFootnote} />
                                                        </div>
                                                    )}

                                                    {/* Hint Button & Revealed State */}
                                                    {resolvedHint && (
                                                        <div>
                                                            <button
                                                                type="button"
                                                                onClick={() => setRevealedHints(prev => ({ ...prev, [idx]: !prev[idx] }))}
                                                                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[9px] font-extrabold uppercase tracking-widest transition-all cursor-pointer ${
                                                                    revealedHints[idx] ? "bg-amber-100 text-amber-800 border border-amber-200" : "bg-gray-100 text-gray-500 hover:text-[#0E7850] hover:bg-emerald-50"
                                                                }`}
                                                            >
                                                                <svg
                                                                    className={`w-3 h-3 transition-transform duration-300 ${revealedHints[idx] ? "rotate-180" : ""}`}
                                                                    fill="none"
                                                                    viewBox="0 0 24 24"
                                                                    stroke="currentColor"
                                                                >
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                                                </svg>
                                                                <span>Hint</span>
                                                            </button>
                                                            {revealedHints[idx] && (
                                                                <div className="mt-3 p-4 rounded-2xl text-xs font-medium bg-amber-50/70 border border-amber-200/80 text-amber-950 animate-fade-in leading-relaxed italic">
                                                                    <FormattedText className="text-xs font-medium italic text-amber-950" text={resolvedHint} />
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}

                                                    {/* Exact Interactive Render of Student's Response State (SprintView Parity) */}
                                                    <div className="pt-2">
                                                        {effectiveInputType === "none" ? null : (effectiveInputType === "poll" || (isPollStep && effectiveInputType !== 'tags' && effectiveInputType !== 'mark' && effectiveInputType !== 'note')) ? (
                                                            <div className="space-y-3">
                                                                {(() => {
                                                                    if (isArrange) {
                                                                        return (
                                                                            <ArrangePollOptions
                                                                                options={effectivePollOptions}
                                                                                value={answerVal || ""}
                                                                                onChange={() => {}}
                                                                                disabled={true}
                                                                            />
                                                                        );
                                                                    }

                                                                    if (Boolean(contentData?.taskPollEditable?.[idx]) || Boolean(contentData?.taskPollLabelEnabled?.[idx]) || Boolean(contentData?.taskPollAddTag?.[idx]) || answerVal.trim().startsWith('{')) {
                                                                        return (
                                                                            <PollStepInput
                                                                                pollOptions={effectivePollOptions}
                                                                                value={answerVal || ""}
                                                                                onChange={() => {}}
                                                                                isMultiSelect={isMultiSelect}
                                                                                isArrange={false}
                                                                                isEditable={Boolean(contentData?.taskPollEditable?.[idx])}
                                                                                isAddTagEnabled={Boolean(contentData?.taskPollAddTag?.[idx])}
                                                                                isLabelEnabled={Boolean(contentData?.taskPollLabelEnabled?.[idx])}
                                                                                labelOptions={getStepPollLabelOptions(contentData, idx, true)}
                                                                                disabled={true}
                                                                            />
                                                                        );
                                                                    }

                                                                    if (effectivePollOptions.length > 6) {
                                                                        if (isMultiSelect) {
                                                                            return (
                                                                                <>
                                                                                    <p className="text-[10px] font-black uppercase text-[#0E7850] tracking-widest pl-1 mb-3 flex items-center gap-2">
                                                                                        <span>☑️ Select one or more:</span>
                                                                                    </p>
                                                                                    <div className="flex flex-wrap gap-2 w-full">
                                                                                        {effectivePollOptions
                                                                                            .filter(Boolean)
                                                                                            .map((opt: string, optIndex: number) => {
                                                                                                const isSel = isOptionSelected(opt, optIndex, selectedPollChoices);
                                                                                                return (
                                                                                                    <div
                                                                                                        key={optIndex}
                                                                                                        className={`px-3 py-1.5 text-[9px] rounded-full font-black uppercase tracking-widest transition-all border ${
                                                                                                            isSel
                                                                                                                ? "bg-[#0E7850] text-white border-[#0E7850] shadow-md ring-2 ring-emerald-400/40"
                                                                                                                : "bg-gray-50 border-gray-100 text-gray-400"
                                                                                                        }`}
                                                                                                    >
                                                                                                        {isSel ? `✓ ${opt}` : opt}
                                                                                                    </div>
                                                                                                );
                                                                                            })}
                                                                                    </div>
                                                                                </>
                                                                            );
                                                                        }

                                                                        return (
                                                                            <div className="flex flex-wrap gap-2 w-full">
                                                                                {effectivePollOptions
                                                                                    .filter(Boolean)
                                                                                    .map((opt: string, optIndex: number) => {
                                                                                        const isSel = isOptionSelected(opt, optIndex, selectedPollChoices);
                                                                                        return (
                                                                                            <div
                                                                                                key={optIndex}
                                                                                                className={`px-3 py-1.5 text-[9px] rounded-full font-black uppercase tracking-widest transition-all border ${
                                                                                                    isSel
                                                                                                        ? "bg-[#0E7850] text-white border-[#0E7850] shadow-md ring-2 ring-emerald-400/40"
                                                                                                        : "bg-gray-50 border-gray-100 text-gray-400"
                                                                                                }`}
                                                                                            >
                                                                                                {isSel ? `✓ ${opt}` : opt}
                                                                                            </div>
                                                                                        );
                                                                                    })}
                                                                            </div>
                                                                        );
                                                                    }

                                                                    if (isMultiSelect) {
                                                                        return (
                                                                            <>
                                                                                <p className="text-[10px] font-black uppercase text-[#0E7850] tracking-widest pl-1 mb-3 flex items-center gap-2">
                                                                                    <span>☑️ Select one or more:</span>
                                                                                </p>
                                                                                <div className="space-y-3 w-full">
                                                                                    {effectivePollOptions
                                                                                        .filter(Boolean)
                                                                                        .map((opt: string, optIndex: number) => {
                                                                                            const isSel = isOptionSelected(opt, optIndex, selectedPollChoices);
                                                                                            return (
                                                                                                <div
                                                                                                    key={optIndex}
                                                                                                    className={`w-full py-3.5 px-4 rounded-xl text-sm font-bold transition-all text-left border flex items-center justify-between ${
                                                                                                        isSel
                                                                                                            ? "bg-emerald-50 border-emerald-500 text-emerald-950 ring-1 ring-emerald-500/30 shadow-xs"
                                                                                                            : "bg-white border-gray-200 text-gray-700"
                                                                                                    }`}
                                                                                                >
                                                                                                    <span className={isSel ? "text-emerald-950 font-black" : "text-gray-700 font-bold"}>
                                                                                                        {String.fromCharCode(65 + optIndex)}. {opt}
                                                                                                    </span>
                                                                                                    <div
                                                                                                        className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                                                                                            isSel ? "border-emerald-600 bg-[#0E7850] text-white shadow-xs" : "border-gray-300 bg-white"
                                                                                                        }`}
                                                                                                    >
                                                                                                        {isSel && (
                                                                                                            <svg
                                                                                                                className="w-3 h-3 text-white animate-fade-in"
                                                                                                                fill="none"
                                                                                                                stroke="currentColor"
                                                                                                                strokeWidth={4}
                                                                                                                viewBox="0 0 24 24"
                                                                                                            >
                                                                                                                <path
                                                                                                                    strokeLinecap="round"
                                                                                                                    strokeLinejoin="round"
                                                                                                                    d="M4.5 12.75l6 6 9-13.5"
                                                                                                                />
                                                                                                            </svg>
                                                                                                        )}
                                                                                                    </div>
                                                                                                </div>
                                                                                            );
                                                                                        })}
                                                                                </div>
                                                                            </>
                                                                        );
                                                                    }

                                                                    return (
                                                                        <div className="space-y-3 w-full">
                                                                            {effectivePollOptions
                                                                                .filter(Boolean)
                                                                                .map((opt: string, optIndex: number) => {
                                                                                    const isSel = isOptionSelected(opt, optIndex, selectedPollChoices);
                                                                                    return (
                                                                                        <div
                                                                                            key={optIndex}
                                                                                            className={`w-full py-3.5 px-4 rounded-xl text-sm font-bold transition-all text-left border flex items-center justify-between ${
                                                                                                isSel
                                                                                                    ? "bg-emerald-50 border-emerald-500 text-emerald-950 ring-1 ring-emerald-500/30 shadow-xs"
                                                                                                    : "bg-white border-gray-200 text-gray-700"
                                                                                            }`}
                                                                                        >
                                                                                            <div className="flex items-center gap-3">
                                                                                                <div
                                                                                                    className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-all ${
                                                                                                        isSel ? "border-emerald-600 bg-[#0E7850]" : "border-gray-300 bg-white"
                                                                                                    }`}
                                                                                                >
                                                                                                    {isSel && <div className="w-2 h-2 rounded-full bg-white" />}
                                                                                                </div>
                                                                                                <span className={isSel ? "text-emerald-950 font-black" : "text-gray-700 font-bold"}>
                                                                                                    {String.fromCharCode(65 + optIndex)}. {opt}
                                                                                                </span>
                                                                                            </div>
                                                                                            {isSel && (
                                                                                                <div className="w-5 h-5 rounded-full bg-[#0E7850] text-white flex items-center justify-center shrink-0 shadow-xs">
                                                                                                    <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                                                                                                </div>
                                                                                            )}
                                                                                        </div>
                                                                                    );
                                                                                })}
                                                                        </div>
                                                                    );
                                                                })()}
                                                            </div>
                                                        ) : effectiveInputType === "tags" ? (
                                                            (() => {
                                                                const trimmedAns = (answerVal || "").trim();
                                                                let groupedTagEntries: Array<[string, string[]]> | null = null;
                                                                if (trimmedAns.startsWith('{')) {
                                                                    try {
                                                                        const parsedObj = JSON.parse(trimmedAns);
                                                                        if (
                                                                            parsedObj &&
                                                                            typeof parsedObj === 'object' &&
                                                                            !Array.isArray(parsedObj) &&
                                                                            !('choice' in parsedObj) &&
                                                                            !('choices' in parsedObj) &&
                                                                            !('selectedChoices' in parsedObj) &&
                                                                            !('optionLabels' in parsedObj) &&
                                                                            !('optionEdits' in parsedObj)
                                                                        ) {
                                                                            const entries: Array<[string, string[]]> = Object.entries(parsedObj).map(([lbl, rawList]) => {
                                                                                let items: string[] = [];
                                                                                if (Array.isArray(rawList)) {
                                                                                    items = rawList.map(String).filter(Boolean);
                                                                                } else if (typeof rawList === 'string') {
                                                                                    const t = rawList.trim();
                                                                                    if (t.startsWith('[')) {
                                                                                        try {
                                                                                            const arr = JSON.parse(t);
                                                                                            if (Array.isArray(arr)) items = arr.map(String).filter(Boolean);
                                                                                        } catch (e) {}
                                                                                    } else if (t) {
                                                                                        items = t.split(',').map(s => s.trim()).filter(Boolean);
                                                                                    }
                                                                                }
                                                                                return [lbl, items];
                                                                            });
                                                                            if (entries.length > 0) groupedTagEntries = entries;
                                                                        }
                                                                    } catch (e) {}
                                                                }

                                                                if (groupedTagEntries) {
                                                                    return (
                                                                        <div className="space-y-3">
                                                                            {groupedTagEntries.map(([lbl, subTags], gIdx) => (
                                                                                <div key={gIdx} className="p-4 bg-white rounded-2xl border border-gray-100 shadow-sm space-y-2">
                                                                                    <span className="inline-flex items-center px-2.5 py-0.5 text-[10px] font-black bg-primary/10 text-[#0E7850] uppercase tracking-wider rounded-md">
                                                                                        🏷️ {lbl}
                                                                                    </span>
                                                                                    <div className="flex flex-wrap gap-2">
                                                                                        {subTags.length > 0 ? (
                                                                                            subTags.map((t, tIdx) => (
                                                                                                <span
                                                                                                    key={tIdx}
                                                                                                    className="px-3.5 py-1.5 bg-[#0E7850] text-white font-bold text-xs rounded-xl shadow-sm flex items-center gap-1.5"
                                                                                                >
                                                                                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                                                                                    <span>{t}</span>
                                                                                                </span>
                                                                                            ))
                                                                                        ) : (
                                                                                            <span className="text-xs text-gray-400 italic">No tags selected</span>
                                                                                        )}
                                                                                    </div>
                                                                                </div>
                                                                            ))}
                                                                        </div>
                                                                    );
                                                                }

                                                                return (
                                                                    <div className="space-y-3">
                                                                        <div className="space-y-1.5">
                                                                            <p className="text-[10px] font-black uppercase text-[#0E7850] tracking-widest pl-1">
                                                                                Student Tag Selections:
                                                                            </p>
                                                                            <div className="flex flex-wrap gap-2">
                                                                                {selectedPollChoices.length > 0 ? (
                                                                                    selectedPollChoices.map((t, tIdx) => (
                                                                                        <span 
                                                                                            key={tIdx}
                                                                                            className="px-3.5 py-1.5 bg-[#0E7850] text-white font-bold text-xs rounded-xl shadow-sm flex items-center gap-1.5"
                                                                                        >
                                                                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                                                                            <span>{t}</span>
                                                                                        </span>
                                                                                    ))
                                                                                ) : (
                                                                                    <span className="text-xs text-gray-400 italic">No tags selected</span>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })()
                                                        ) : effectiveInputType === "mark" ? (
                                                            (() => {
                                                                const cleanAns = (answerVal || "").trim().toLowerCase();
                                                                const isMarkDone = cleanAns === 'completed' || 
                                                                                   cleanAns === 'done' || 
                                                                                   cleanAns === 'true' || 
                                                                                   cleanAns === 'yes' || 
                                                                                   (Boolean(progressObj?.completed) && cleanAns !== 'not completed' && cleanAns !== 'false' && cleanAns !== 'no' && cleanAns !== '');

                                                                if (isMarkDone) {
                                                                    return (
                                                                        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between">
                                                                            <div className="flex items-center gap-3">
                                                                                <div className="w-9 h-9 rounded-full bg-[#0E7850] text-white flex items-center justify-center shrink-0 shadow-xs">
                                                                                    <CheckCircle2 className="w-5 h-5" />
                                                                                </div>
                                                                                <div>
                                                                                    <p className="text-xs font-black text-emerald-950 uppercase tracking-wider">Completed &amp; Verified!</p>
                                                                                    <p className="text-xs text-emerald-700 font-medium">Participant completed and verified this action step.</p>
                                                                                </div>
                                                                            </div>
                                                                            <span className="px-3 py-1 bg-[#0E7850] text-white text-[10px] font-black uppercase tracking-widest rounded-lg shadow-sm">
                                                                                DONE
                                                                            </span>
                                                                        </div>
                                                                    );
                                                                }

                                                                return (
                                                                    <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 flex items-center justify-between">
                                                                        <div className="flex items-center gap-3">
                                                                            <div className="w-9 h-9 rounded-full bg-gray-200 text-gray-500 flex items-center justify-center shrink-0">
                                                                                <div className="w-3.5 h-3.5 rounded-full border-2 border-gray-400" />
                                                                            </div>
                                                                            <div>
                                                                                <p className="text-xs font-black text-gray-800 uppercase tracking-wider">Not Completed</p>
                                                                                <p className="text-xs text-gray-500 font-semibold">Participant has not marked this step as completed.</p>
                                                                            </div>
                                                                        </div>
                                                                        <span className="px-3 py-1 bg-gray-200 text-gray-600 text-[10px] font-black uppercase tracking-widest rounded-lg">
                                                                            PENDING
                                                                        </span>
                                                                    </div>
                                                                );
                                                            })()
                                                        ) : effectiveInputType === "note" ? (
                                                            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/15 flex items-center gap-3">
                                                                <div className="w-9 h-9 rounded-full bg-[#0E7850] text-white flex items-center justify-center shrink-0">
                                                                    <CheckCircle2 className="w-5 h-5" />
                                                                </div>
                                                                <div>
                                                                    <p className="text-xs font-black text-emerald-900 uppercase tracking-wider">Informational Step Completed</p>
                                                                    <p className="text-xs text-emerald-700 font-semibold">Reviewed and acknowledged by participant.</p>
                                                                </div>
                                                            </div>
                                                        ) : isMultiText && answerVal.startsWith('{') ? (
                                                            <div className="space-y-3">
                                                                {(() => {
                                                                    try {
                                                                        const parsed = JSON.parse(answerVal);
                                                                        return Object.entries(parsed).map(([lbl, ans], pIdx) => (
                                                                            <div key={pIdx} className="p-4 bg-white rounded-2xl border border-gray-100 shadow-sm space-y-1.5">
                                                                                <span className="inline-flex items-center px-2.5 py-0.5 text-[10px] font-black bg-primary/10 text-[#0E7850] uppercase tracking-wider rounded-md">
                                                                                    📝 {lbl}
                                                                                </span>
                                                                                <p className="text-gray-800 font-medium text-sm sm:text-base leading-relaxed pl-1 whitespace-pre-wrap">
                                                                                    {String(ans) || <span className="text-gray-400 italic">No entry</span>}
                                                                                </p>
                                                                            </div>
                                                                        ));
                                                                    } catch (e) {
                                                                        return (
                                                                            <div className="p-4 bg-white rounded-2xl border border-gray-100 shadow-sm text-gray-800 text-sm">
                                                                                {answerVal}
                                                                            </div>
                                                                        );
                                                                    }
                                                                })()}
                                                            </div>
                                                        ) : isDualMode && answerVal.startsWith('{') ? (
                                                            <div className="space-y-3">
                                                                {(() => {
                                                                    const dualState = parseDualInputState(answerVal);
                                                                    return (
                                                                        <>
                                                                            {dualState.choice && (
                                                                                <div className="space-y-1">
                                                                                    <p className="text-[10px] font-black uppercase text-gray-400 tracking-widest pl-1">Selected Focus:</p>
                                                                                    <span className="inline-flex items-center px-3.5 py-1.5 bg-[#0E7850] text-white font-bold text-xs rounded-xl shadow-sm">
                                                                                        ✓ {dualState.choice}
                                                                                    </span>
                                                                                </div>
                                                                            )}
                                                                            {dualState.text && (
                                                                                <div className="space-y-1">
                                                                                    <p className="text-[10px] font-black uppercase text-gray-400 tracking-widest pl-1">Participant Note / Reflection:</p>
                                                                                    <div className="p-4 bg-white rounded-2xl border border-gray-100 shadow-sm text-gray-900 font-medium text-sm sm:text-base leading-relaxed whitespace-pre-wrap">
                                                                                        {dualState.text}
                                                                                    </div>
                                                                                </div>
                                                                            )}
                                                                        </>
                                                                    );
                                                                })()}
                                                            </div>
                                                        ) : (
                                                            <div className="p-4 sm:p-5 bg-white rounded-2xl border border-gray-100 shadow-sm text-gray-900 font-medium text-sm sm:text-base whitespace-pre-wrap leading-relaxed">
                                                                {answerVal || <span className="text-gray-400 italic">No response written</span>}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })()}

                                        {/* Move Completion Summary and Bridge Note (Matching SprintView) */}
                                        {progressObj?.completed && (
                                            <div className="space-y-4 pt-2">
                                                <div className="w-full py-4 bg-emerald-50 text-[#0E7850] rounded-2xl text-[11px] font-black uppercase tracking-[0.25em] text-center border border-emerald-100 flex items-center justify-center gap-2">
                                                    <CheckCircle2 className="w-4 h-4 text-[#0E7850]" />
                                                    <span>Move {viewingSubmission.day} Mission Complete</span>
                                                </div>

                                                {/* Confirmed Outcome / Proof Selection */}
                                                {progressObj?.proofSelection && (
                                                    <div className="p-5 bg-white rounded-3xl border border-gray-100 shadow-sm space-y-2">
                                                        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-400">
                                                            Confirmed Outcome
                                                        </p>
                                                        <p className="text-gray-900 font-bold text-sm">
                                                            {progressObj.proofSelection}
                                                        </p>
                                                    </div>
                                                )}

                                                {/* Bridge Note */}
                                                {contentData?.bridgeNote && (
                                                    <div className="p-5 bg-[#0E7850]/5 rounded-3xl border border-[#0E7850]/15 space-y-2">
                                                        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#0E7850]">
                                                            Bridge Note
                                                        </p>
                                                        <div className="text-gray-700 font-medium text-sm leading-relaxed">
                                                            <FormattedText text={formatInterpolatedText(contentData.bridgeNote, contentData, answers, sprintDailyContent, progressList)} />
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}
                        </div>

                        {/* 3. Coaching Feedback & Live Conversation Channel */}
                        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 sm:p-8 space-y-6">
                            <div className="flex items-center justify-between pb-4 border-b border-gray-100">
                                <div className="flex items-center gap-2">
                                    <MessageSquare className="w-5 h-5 text-[#0E7850]" />
                                    <h3 className="text-xs font-black uppercase tracking-[0.25em] text-gray-900">
                                        Coaching Dialogue (Move {viewingSubmission.day})
                                    </h3>
                                </div>
                                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                                    Direct with {viewingSubmission.enrollment.student.name}
                                </span>
                            </div>

                            {/* Dialogue Messages History */}
                            <div className="space-y-4 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar" ref={chatScrollRef}>
                                {dayComments.length === 0 ? (
                                    <div className="py-8 text-center text-gray-400">
                                        <p className="text-xs font-bold uppercase tracking-wider">No comments yet for Move {viewingSubmission.day}</p>
                                        <p className="text-[11px] text-gray-400 mt-1">Send a supportive coaching note or guidance below.</p>
                                    </div>
                                ) : (
                                    dayComments.map((msg) => {
                                        const isMe = msg.authorId === user.id;
                                        return (
                                            <div 
                                                key={msg.id} 
                                                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                                            >
                                                <div className={`p-4 rounded-2xl max-w-[85%] text-xs font-medium leading-relaxed ${
                                                    isMe 
                                                        ? 'bg-[#0E7850] text-white rounded-tr-none' 
                                                        : 'bg-gray-100 text-gray-800 rounded-tl-none'
                                                }`}>
                                                    <p className="whitespace-pre-wrap">{msg.content}</p>
                                                </div>
                                                <span className="text-[9px] text-gray-400 font-bold uppercase mt-1 px-1">
                                                    {isMe ? 'You' : viewingSubmission.enrollment.student.name} • {formatTimestamp(msg.timestamp)}
                                                </span>
                                            </div>
                                        );
                                    })
                                )}
                            </div>

                            {/* Suggestion Chips */}
                            <div className="space-y-2">
                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                                    Quick Feedback Prompts
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    {[
                                        "Brilliant insight on this move! 🌟",
                                        "Love the clarity in your reflection.",
                                        "Notice how this connects to tomorrow's goal.",
                                        "Keep this strong momentum going!"
                                    ].map((prompt, pIdx) => (
                                        <button
                                            key={pIdx}
                                            type="button"
                                            onClick={() => setFeedbackText(prompt)}
                                            className="px-3 py-1.5 bg-gray-50 hover:bg-emerald-50 hover:text-emerald-700 text-gray-600 rounded-xl text-xs font-semibold border border-gray-100 transition-all cursor-pointer"
                                        >
                                            {prompt}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Feedback Input Form */}
                            <form onSubmit={handleSendFeedback} className="space-y-3">
                                <div className="relative">
                                    <textarea
                                        value={feedbackText}
                                        onChange={(e) => setFeedbackText(e.target.value)}
                                        placeholder={`Send feedback or coaching advice for Move ${viewingSubmission.day}...`}
                                        rows={3}
                                        className="w-full p-4 bg-gray-50 border border-gray-200 rounded-2xl text-xs font-medium text-gray-900 placeholder:text-gray-400 focus:bg-white focus:border-[#0E7850] focus:ring-4 focus:ring-[#0E7850]/10 transition-all outline-none resize-none"
                                    />
                                </div>
                                <div className="flex items-center justify-between">
                                    {feedbackSent ? (
                                        <span className="text-xs font-bold text-emerald-600 flex items-center gap-1.5 animate-fade-in">
                                            <CheckCircle2 className="w-4 h-4" /> Feedback Sent to Student!
                                        </span>
                                    ) : <div></div>}
                                    <button
                                        type="submit"
                                        disabled={isSendingFeedback || !feedbackText.trim()}
                                        className="px-6 py-3 bg-[#0E7850] hover:bg-[#0b5d3e] text-white text-xs font-black uppercase tracking-wider rounded-2xl shadow-lg shadow-[#0E7850]/20 active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                                    >
                                        <Send className="w-3.5 h-3.5" />
                                        <span>{isSendingFeedback ? 'Sending...' : 'Send Coaching Note'}</span>
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            ) : (
                /* 2. MAIN PARTICIPANTS & EXPERIENCES DASHBOARD */
                <>
                    {/* Search & Program Filter */}
                    <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between mb-8">
                        <div className="relative flex-1 min-w-[200px] max-w-md">
                            <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-gray-400" />
                            <input 
                                type="text"
                                placeholder="Search title, student..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full pl-10 pr-4 py-3 bg-white border border-gray-200 rounded-2xl text-xs font-bold text-gray-800 placeholder:text-gray-400 focus:ring-4 focus:ring-primary/10 focus:border-primary transition-all outline-none shadow-sm h-11"
                            />
                        </div>

                        {/* Setting Icon & Program Filter on a straight line */}
                        <div className="flex items-center gap-2 shrink-0">
                            {/* Setting Icon Trigger in front of All Programs with Kebab-style Overlay Dropdown */}
                            <div className="relative" ref={experienceMenuRef}>
                                <button
                                    type="button"
                                    onClick={() => setIsExperienceMenuOpen(!isExperienceMenuOpen)}
                                    className="h-11 w-11 flex items-center justify-center bg-white border border-gray-200 hover:border-gray-300 rounded-2xl text-gray-700 shadow-sm transition-all active:scale-95 cursor-pointer shrink-0"
                                    title="Default Experience Type Filter"
                                    aria-label="Default Experience Type Filter"
                                >
                                    {renderExperienceIcon(experienceTypeFilter)}
                                </button>

                                {/* Overlay Dropdown like Kebab Style */}
                                {isExperienceMenuOpen && (
                                    <div className="absolute right-0 top-full mt-2 w-52 bg-white rounded-2xl shadow-xl border border-gray-100 p-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
                                        <div className="px-3 py-2 text-[10px] font-black uppercase tracking-wider text-gray-400 border-b border-gray-100 mb-1">
                                            Default Experience Type
                                        </div>
                                        {[
                                            { value: 'all' as ExperienceTypeFilter, label: 'All experience', icon: <Settings className="w-4 h-4 text-gray-600" /> },
                                            { value: 'sprint' as ExperienceTypeFilter, label: 'Sprint', icon: <Flame className="w-4 h-4 text-[#0E7850]" /> },
                                            { value: 'blog' as ExperienceTypeFilter, label: 'Riseblog', icon: <BookOpen className="w-4 h-4 text-blue-600" /> },
                                            { value: 'challenge' as ExperienceTypeFilter, label: 'Challenge', icon: <Trophy className="w-4 h-4 text-amber-600" /> },
                                            { value: 'ignite' as ExperienceTypeFilter, label: 'Ignite', icon: <Sparkles className="w-4 h-4 text-purple-600" /> },
                                        ].map((opt) => (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() => handleSetExperienceType(opt.value)}
                                                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                                                    experienceTypeFilter === opt.value
                                                        ? 'bg-gray-100 text-gray-950 font-black'
                                                        : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                                                }`}
                                            >
                                                <div className="flex items-center gap-2.5">
                                                    <span>{opt.icon}</span>
                                                    <span>{opt.label}</span>
                                                </div>
                                                {experienceTypeFilter === opt.value && (
                                                    <Check className="w-3.5 h-3.5 text-[#0E7850]" />
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Program Filter */}
                            <CustomSelect 
                                value={selectedProgramId}
                                onChange={(val) => {
                                    setSelectedProgramId(String(val));
                                    setTimeout(() => {
                                        contentSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                                    }, 60);
                                }}
                                options={[
                                    { 
                                        value: 'all', 
                                        label: experienceTypeFilter === 'all' 
                                            ? 'All Programs' 
                                            : experienceTypeFilter === 'sprint' 
                                                ? 'All Sprints' 
                                                : experienceTypeFilter === 'blog' 
                                                    ? 'All Riseblogs' 
                                                    : experienceTypeFilter === 'challenge' 
                                                        ? 'All Challenges' 
                                                        : 'All Ignites' 
                                    },
                                    ...filteredProgramsForSelect.map(s => ({ 
                                        value: s.id, 
                                        label: s.title || (s.contentType === 'ignite' ? s.igniteBody?.slice(0, 30) || 'Ignite' : 'Untitled') 
                                    }))
                                ]}
                                className="min-w-[180px]"
                            />
                        </div>
                    </div>

                    {/* SECTION 1: NON-SPRINT EXPERIENCES (SPRINT, RISEBLOG, CHALLENGE, IGNITE) */}
                    {(experienceTypeFilter === 'all' || experienceTypeFilter !== 'sprint') && (
                        <div ref={contentSectionRef} className="space-y-6 mb-12 scroll-mt-20">
                            <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                                <div className="flex items-center gap-2">
                                    {experienceTypeFilter === 'ignite' && <Sparkles className="w-5 h-5 text-purple-600" />}
                                    {experienceTypeFilter === 'blog' && <BookOpen className="w-5 h-5 text-blue-600" />}
                                    {experienceTypeFilter === 'challenge' && <Trophy className="w-5 h-5 text-amber-600" />}
                                    {experienceTypeFilter === 'all' && <Sparkles className="w-5 h-5 text-purple-600" />}
                                    <h2 className="text-sm font-black uppercase tracking-widest text-gray-900">
                                        {experienceTypeFilter === 'ignite' ? `Ignite Sparks (${filteredNonSprintExperiences.length})` :
                                         experienceTypeFilter === 'blog' ? `Riseblog Articles (${filteredNonSprintExperiences.length})` :
                                         experienceTypeFilter === 'challenge' ? `Challenges (${filteredNonSprintExperiences.length})` :
                                         `Experiences (Sprint, Riseblog, Challenge, Ignite)`}
                                    </h2>
                                </div>
                            </div>

                            {filteredNonSprintExperiences.length > 0 ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                    {filteredNonSprintExperiences.map((exp) => {
                                        const ct = String(exp.contentType || 'ignite').toLowerCase();
                                        const isIgnite = ct === 'ignite';
                                        const isBlog = ct === 'blog';
                                        const isChallenge = ct === 'challenge';

                                        return (
                                            <div
                                                key={exp.id}
                                                onClick={() => setViewingExperienceTracker(exp)}
                                                className="bg-white rounded-[2rem] border-2 border-gray-100 p-6 shadow-sm hover:border-[#0E7850]/30 hover:shadow-lg transition-all duration-300 flex flex-col justify-between cursor-pointer group"
                                            >
                                                <div className="space-y-4">
                                                    {/* Top Badges */}
                                                    <div className="flex items-center justify-between">
                                                        <span className={`px-3 py-1 text-[9px] font-black uppercase tracking-widest rounded-full flex items-center gap-1.5 ${
                                                            isIgnite ? 'bg-purple-50 text-purple-700 border border-purple-100' :
                                                            isBlog ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' :
                                                            'bg-amber-50 text-amber-700 border border-amber-100'
                                                        }`}>
                                                            {isIgnite && <Sparkles className="w-3 h-3" />}
                                                            {isBlog && <BookOpen className="w-3 h-3" />}
                                                            {isChallenge && <Trophy className="w-3 h-3" />}
                                                            <span>{isIgnite ? 'Ignite' : isBlog ? 'Riseblog' : 'Challenge'}</span>
                                                        </span>

                                                        <span className="text-[10px] font-bold text-gray-400 uppercase">
                                                            {formatTimeAgo(exp.createdAt)}
                                                        </span>
                                                    </div>

                                                    {/* Card Preview / Content Snippet */}
                                                    {isIgnite && (
                                                        <div 
                                                            className="p-5 rounded-2xl text-white shadow-inner flex flex-col justify-between min-h-[120px]"
                                                            style={{ backgroundColor: exp.igniteBgColor || '#6D28D9' }}
                                                        >
                                                            <p className="text-xs font-black leading-relaxed line-clamp-3">
                                                                "{exp.igniteBody || exp.description || 'Sparks of daily inspiration'}"
                                                            </p>
                                                            {exp.igniteDate && (
                                                                <span className="text-[9px] font-bold text-white/80 uppercase tracking-widest mt-2">
                                                                    Scheduled: {exp.igniteDate}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}

                                                    {isBlog && (
                                                        <div className="space-y-3">
                                                            {exp.blogImage || exp.coverImageUrl ? (
                                                                <div className="w-full h-32 rounded-2xl overflow-hidden bg-gray-900">
                                                                    <img 
                                                                        src={exp.blogImage || exp.coverImageUrl} 
                                                                        alt="" 
                                                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                                                    />
                                                                </div>
                                                            ) : null}
                                                            <h3 className="text-sm font-black text-gray-900 leading-snug line-clamp-2">
                                                                {exp.title}
                                                            </h3>
                                                        </div>
                                                    )}

                                                    {isChallenge && (
                                                        <div className="space-y-2">
                                                            <h3 className="text-sm font-black text-gray-900 leading-snug">
                                                                {exp.title}
                                                            </h3>
                                                            <p className="text-xs text-gray-500 font-medium line-clamp-2">
                                                                {exp.challengeData?.whatToDo || exp.description || 'Action-driven habit challenge'}
                                                            </p>
                                                        </div>
                                                    )}
                                                </div>

                                                {/* Bottom Action & Live View/Like Counters */}
                                                <div className="mt-5 pt-4 border-t border-gray-100 flex items-center justify-between">
                                                    <div className="flex items-center gap-3">
                                                        <div className="flex items-center gap-1 text-gray-500 text-xs font-bold">
                                                            <Eye className="w-3.5 h-3.5 text-gray-400" />
                                                            <span>{exp.views || 0}</span>
                                                        </div>
                                                        <div className="flex items-center gap-1 text-rose-500 text-xs font-bold">
                                                            <Heart className="w-3.5 h-3.5 fill-rose-500 text-rose-500" />
                                                            <span>{exp.likes || 0}</span>
                                                        </div>
                                                    </div>

                                                    <span className="text-[10px] font-black text-[#0E7850] uppercase tracking-wider flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                                                        <span>View Accounts</span>
                                                        <span>&rarr;</span>
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                experienceTypeFilter !== 'all' && (
                                    <div className="py-20 text-center flex flex-col items-center bg-white rounded-3xl border-2 border-dashed border-gray-100">
                                        <Sparkles className="w-10 h-10 text-gray-300 mb-3" />
                                        <h3 className="text-lg font-bold text-gray-800">No Experiences Found</h3>
                                        <p className="text-gray-400 text-xs mt-1">Create an Ignite spark, Riseblog article, or Challenge to track viewer accounts.</p>
                                    </div>
                                )
                            )}
                        </div>
                    )}

                    {/* SECTION 2: SPRINT PARTICIPANT CARDS */}
                    {(experienceTypeFilter === 'all' || experienceTypeFilter === 'sprint') && (
                        <div ref={experienceTypeFilter === 'sprint' ? contentSectionRef : undefined} className="space-y-6 scroll-mt-20">
                            {experienceTypeFilter === 'all' && (
                                <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                                    <div className="flex items-center gap-2">
                                        <Flame className="w-5 h-5 text-primary" />
                                        <h2 className="text-sm font-black uppercase tracking-widest text-gray-900">
                                            Sprint Participants ({sprintEnrollments.length})
                                        </h2>
                                    </div>
                                </div>
                            )}

                            {isLoading ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
                                    {[1, 2, 3].map((i) => (
                                        <div key={i} className="bg-white rounded-[2rem] border-2 border-gray-100 p-6 shadow-sm space-y-4">
                                            <div className="h-10 bg-gray-100 rounded-full w-10"></div>
                                            <div className="h-4 bg-gray-100 rounded w-3/4"></div>
                                            <div className="h-8 bg-gray-100 rounded-xl"></div>
                                        </div>
                                    ))}
                                </div>
                            ) : sprintEnrollments.length > 0 ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                    {sprintEnrollments.map((e) => {
                                        const latestCompleted = [...e.progress].filter(p => p.completed).sort((a,b) => b.day - a.day)[0];
                                        const displayDay = latestCompleted ? latestCompleted.day : 1;

                                        return (
                                            <div 
                                                key={e.id} 
                                                className="bg-white rounded-[2rem] border-2 border-gray-100 p-6 shadow-sm hover:border-primary/20 hover:shadow-md transition-all duration-300 flex flex-col justify-between relative overflow-hidden group"
                                            >
                                                <div>
                                                    {/* Profile Header */}
                                                    <div className="flex items-center justify-between mb-4">
                                                        <div className="flex items-center gap-3">
                                                            <div className="relative">
                                                                <img 
                                                                    src={e.student.profileImageUrl || 'https://picsum.photos/seed/student/100/100'} 
                                                                    alt="" 
                                                                    className="w-11 h-11 rounded-full object-cover border-2 border-white shadow-sm" 
                                                                />
                                                                {e.isActiveToday && (
                                                                    <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-white rounded-full shadow-sm"></span>
                                                                )}
                                                            </div>
                                                            <div>
                                                                <p className="text-sm font-black text-gray-900 leading-tight">
                                                                    {e.student.name}
                                                                </p>
                                                                <p className="text-[9px] text-gray-400 font-bold uppercase tracking-wide">
                                                                    {e.latestActivityTime > 0 ? `Active ${formatTimeAgo(new Date(e.latestActivityTime).toISOString())}` : `Started ${formatTimeAgo(e.started_at)}`}
                                                                </p>
                                                            </div>
                                                        </div>

                                                        {/* Quick Direct Discussion */}
                                                        <button 
                                                            onClick={() => {
                                                                setViewingSubmission({ enrollment: e, day: displayDay });
                                                            }}
                                                            className="p-2 text-gray-400 hover:text-primary hover:bg-primary/5 rounded-xl transition-all cursor-pointer"
                                                            title="Review move submissions"
                                                        >
                                                            <MessageSquare className="h-5 w-5" />
                                                        </button>
                                                    </div>

                                                    {/* Sprint Title & Progress Info */}
                                                    <div className="mb-4">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest">
                                                                {e.sprint.title} • {e.completedCount} / {e.sprint.duration || e.progress.length || 5} Moves
                                                            </p>
                                                            {(e.canonicalVersionNumber && e.canonicalVersionNumber > 1) && (
                                                                <>
                                                                    <span className="text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider border bg-gray-100 text-gray-700 border-gray-200 shadow-xs">
                                                                        V{e.resolvedVersionNumber || 1}
                                                                    </span>
                                                                    <span className={`text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider border shadow-xs ${
                                                                        e.isFormerVersion
                                                                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                    }`}>
                                                                        {e.isFormerVersion ? 'Archived' : 'Latest'}
                                                                    </span>
                                                                </>
                                                            )}
                                                            {((e.currentRun && e.currentRun > 1) || (e.runNumber && e.runNumber > 1) || (Array.isArray(e.pastRuns) && e.pastRuns.length > 0)) && (
                                                                <span className="text-[8px] font-black bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded uppercase tracking-wider border border-purple-100 flex items-center gap-1 shadow-xs">
                                                                    <RotateCcw className="w-2.5 h-2.5 stroke-[2.5]" />
                                                                    <span>Run {e.currentRun || e.runNumber || ((e.pastRuns?.length || 0) + 1)}</span>
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Structural Divider */}
                                                    <div className="border-t border-gray-100 my-3"></div>

                                                    {/* Schedule Tracker: ■ ■ ■ ■ ■ */}
                                                    <div className="mb-4">
                                                        <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest mb-1.5">
                                                            Schedule Tracker
                                                        </p>
                                                        <div className="flex gap-1 items-center flex-wrap">
                                                            {e.progress.map((p) => {
                                                                const isCompleted = p.completed;
                                                                const isCurrentMilestone = !isCompleted && p.day === e.currentMilestoneDay;
                                                                return (
                                                                    <button 
                                                                        key={p.day}
                                                                        onClick={() => {
                                                                            if (isCompleted) {
                                                                                setViewingSubmission({ enrollment: e, day: p.day });
                                                                            }
                                                                        }}
                                                                        disabled={!isCompleted}
                                                                        title={`Move ${p.day}: ${isCompleted ? 'Click to Review Submission' : 'Pending'}`}
                                                                        className={`text-base leading-none transition-all duration-200 select-none ${
                                                                            isCompleted 
                                                                                ? 'text-primary hover:scale-125 cursor-pointer' 
                                                                                : isCurrentMilestone
                                                                                    ? 'text-amber-500 animate-pulse'
                                                                                    : 'text-gray-200 cursor-default'
                                                                        }`}
                                                                    >
                                                                        ■
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Review Day button - Click opens Sprint View style */}
                                                <div className="mt-2 pt-2 border-t border-gray-50 flex flex-col">
                                                    <button 
                                                        onClick={() => {
                                                            setViewingSubmission({ enrollment: e, day: displayDay });
                                                        }}
                                                        className="w-full py-2.5 px-4 bg-primary text-white hover:bg-primary-dark font-black text-[10px] uppercase tracking-widest rounded-xl transition-all flex items-center justify-between group/vbtn cursor-pointer"
                                                    >
                                                        <span>Review Day {displayDay}</span>
                                                        <span className="font-bold text-xs transform group-hover/vbtn:translate-x-1 transition-transform">&rarr;</span>
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                experienceTypeFilter === 'sprint' && (
                                    <div className="py-20 text-center flex flex-col items-center bg-white rounded-3xl border-2 border-dashed border-gray-100">
                                        <Flame className="w-10 h-10 text-gray-300 mb-3" />
                                        <h3 className="text-lg font-bold text-gray-800">No Sprint Participants Found</h3>
                                        <p className="text-gray-400 text-xs mt-1">Once students enroll in your sprints, they'll appear here.</p>
                                    </div>
                                )
                            )}
                        </div>
                    )}
                </>
            )}

            {/* 3. NON-SPRINT VIEW & LIKES ACCOUNT TRACKER MODAL */}
            <AnimatePresence>
                {viewingExperienceTracker && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0, y: 16 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.95, opacity: 0, y: 16 }}
                            className="bg-white rounded-[2.5rem] shadow-2xl border border-gray-100 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]"
                        >
                            {/* Modal Header */}
                            <div className="p-6 sm:p-8 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2">
                                        <span className="px-2.5 py-1 bg-[#0E7850]/10 text-[#0E7850] text-[9px] font-black uppercase tracking-widest rounded-md">
                                            {viewingExperienceTracker.contentType?.toUpperCase() || 'EXPERIENCE'}
                                        </span>
                                        <span className="text-[10px] text-gray-400 font-bold uppercase">
                                            Account Tracker
                                        </span>
                                    </div>
                                    <h3 className="text-lg font-black text-gray-900 leading-tight">
                                        {viewingExperienceTracker.title || viewingExperienceTracker.igniteBody?.slice(0, 40) || 'Experience Analytics'}
                                    </h3>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setViewingExperienceTracker(null)}
                                    className="p-2.5 rounded-full bg-white hover:bg-gray-100 text-gray-500 border border-gray-200 transition-all cursor-pointer"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            {/* Quick Metrics Bar */}
                            <div className="p-6 grid grid-cols-2 gap-4 bg-white border-b border-gray-100">
                                <div className="p-4 bg-gray-50 rounded-2xl flex items-center gap-4">
                                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                                        <Eye className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Total Views</p>
                                        <p className="text-2xl font-black text-gray-900">{trackerInteractions.viewCount}</p>
                                    </div>
                                </div>

                                <div className="p-4 bg-gray-50 rounded-2xl flex items-center gap-4">
                                    <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                                        <Heart className="w-5 h-5 fill-rose-500" />
                                    </div>
                                    <div>
                                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Total Likes</p>
                                        <p className="text-2xl font-black text-rose-600">{trackerInteractions.likeCount}</p>
                                    </div>
                                </div>
                            </div>

                            {/* Tab Switcher: Views vs Likes */}
                            <div className="px-6 pt-4 flex items-center justify-between gap-4">
                                <div className="inline-flex p-1 bg-gray-100 rounded-xl">
                                    <button
                                        type="button"
                                        onClick={() => setTrackerActiveTab('views')}
                                        className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5 ${
                                            trackerActiveTab === 'views'
                                                ? 'bg-white text-gray-900 shadow-sm'
                                                : 'text-gray-500 hover:text-gray-900'
                                        }`}
                                    >
                                        <Eye className="w-3.5 h-3.5" />
                                        <span>Views ({trackerInteractions.viewCount})</span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setTrackerActiveTab('likes')}
                                        className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5 ${
                                            trackerActiveTab === 'likes'
                                                ? 'bg-white text-rose-600 shadow-sm'
                                                : 'text-gray-500 hover:text-gray-900'
                                        }`}
                                    >
                                        <Heart className="w-3.5 h-3.5" />
                                        <span>Likes ({trackerInteractions.likeCount})</span>
                                    </button>
                                </div>

                                {/* Account Search Input */}
                                <div className="relative min-w-[180px]">
                                    <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
                                    <input
                                        type="text"
                                        placeholder="Search account..."
                                        value={trackerSearchTerm}
                                        onChange={(e) => setTrackerSearchTerm(e.target.value)}
                                        className="w-full pl-8 pr-3 py-1.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none focus:bg-white focus:border-primary transition-all"
                                    />
                                </div>
                            </div>

                            {/* Accounts List */}
                            <div className="p-6 overflow-y-auto flex-1 space-y-3 custom-scrollbar min-h-[220px]">
                                {isTrackerLoading ? (
                                    <div className="py-12 text-center flex flex-col items-center">
                                        <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mb-2"></div>
                                        <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">Loading Accounts...</p>
                                    </div>
                                ) : filteredTrackerAccounts.length > 0 ? (
                                    filteredTrackerAccounts.map((acc, aIdx) => (
                                        <div
                                            key={acc.userId || aIdx}
                                            className="p-3.5 bg-gray-50 rounded-2xl border border-gray-100 flex items-center justify-between hover:bg-emerald-50/40 hover:border-emerald-100 transition-colors"
                                        >
                                            <div className="flex items-center gap-3">
                                                <img
                                                    src={acc.userPhoto || `https://picsum.photos/seed/${acc.userId}/80/80`}
                                                    alt=""
                                                    className="w-10 h-10 rounded-full object-cover border-2 border-white shadow-sm"
                                                />
                                                <div>
                                                    <p className="text-xs font-black text-gray-900 leading-tight">
                                                        {acc.userName}
                                                    </p>
                                                    <p className="text-[10px] text-gray-400 font-medium truncate max-w-[200px] sm:max-w-none">
                                                        {acc.userEmail}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="text-right">
                                                <span className="text-[9px] font-bold text-gray-400 uppercase tracking-wider block">
                                                    {formatTimestamp(acc.timestamp)}
                                                </span>
                                                <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-full inline-block mt-0.5 ${
                                                    trackerActiveTab === 'views' 
                                                        ? 'bg-blue-100 text-blue-700' 
                                                        : 'bg-rose-100 text-rose-700'
                                                }`}>
                                                    {trackerActiveTab === 'views' ? 'Viewed' : 'Liked'}
                                                </span>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <div className="py-12 text-center flex flex-col items-center text-gray-400">
                                        <UserCheck className="w-8 h-8 text-gray-300 mb-2" />
                                        <p className="text-xs font-bold uppercase tracking-wider">
                                            No {trackerActiveTab} recorded yet
                                        </p>
                                        <p className="text-[10px] text-gray-400 mt-0.5">
                                            When participants interact with this experience, their accounts will appear here.
                                        </p>
                                    </div>
                                )}
                            </div>

                            {/* Modal Footer */}
                            <div className="p-4 px-6 bg-gray-50 border-t border-gray-100 flex items-center justify-end">
                                <button
                                    type="button"
                                    onClick={() => setViewingExperienceTracker(null)}
                                    className="px-6 py-2.5 bg-gray-900 text-white rounded-xl text-xs font-black uppercase tracking-wider hover:bg-gray-800 transition-all cursor-pointer"
                                >
                                    Close Tracker
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Express Note Full Bleed Modal */}
            {isExpressNoteOpen && (
                <div className="fixed inset-0 z-[250] bg-white dark:bg-zinc-950 flex flex-col p-6 sm:p-12 md:p-16 animate-fade-in text-left">
                    {/* Top Bar */}
                    <div className="flex items-center justify-between border-b border-gray-100 dark:border-zinc-800 pb-4 mb-4">
                        <div className="flex flex-col">
                            <span className="text-xs sm:text-sm font-black uppercase tracking-[0.25em] text-gray-400 dark:text-gray-500">
                                Express Note
                            </span>
                            <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400 mt-0.5">
                                {viewingSubmission?.enrollment.sprint?.title || "Sprint"} • Move {viewingSubmission?.day || 1} • Step {expressNoteStepIndex + 1}
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={handleCloseExpressNote}
                            className="p-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-gray-500 dark:text-gray-300 transition-all cursor-pointer active:scale-95 flex items-center justify-center"
                            title="Close Express Note"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Full Bleed Note Text Area */}
                    <div className="flex-1 flex flex-col relative w-full max-w-5xl mx-auto py-2">
                        <textarea
                            value={expressNoteText}
                            onChange={(e) => setExpressNoteText(e.target.value)}
                            placeholder="Write your quick thoughts, coaching notes, or step reflections here..."
                            autoFocus
                            className="flex-1 w-full bg-transparent resize-none outline-none border-none text-gray-900 dark:text-zinc-100 text-lg sm:text-xl md:text-2xl leading-relaxed placeholder-gray-300 dark:placeholder-zinc-700 focus:ring-0"
                        />
                    </div>

                    {/* Fixed Save Icon at bottom right of the screen */}
                    <div className="fixed bottom-6 sm:bottom-10 right-6 sm:right-10 z-[260] flex items-center gap-3">
                        {expressNoteSaved && (
                            <span className="bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-xs font-black uppercase tracking-widest px-3.5 py-1.5 rounded-full shadow-lg animate-fade-in">
                                Saved!
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={handleSaveExpressNote}
                            className="p-4 sm:p-5 bg-[#0E7850] hover:bg-[#0b5d3e] text-white rounded-full shadow-2xl hover:scale-105 active:scale-95 transition-all flex items-center justify-center cursor-pointer border border-white/20"
                            title="Save Note"
                        >
                            {expressNoteSaved ? (
                                <CheckCircle2 className="w-6 h-6 text-white" />
                            ) : (
                                <Save className="w-6 h-6 text-white" />
                            )}
                        </button>
                    </div>
                </div>
            )}

            {/* AI Research Full Bleed Modal using Gemini AI */}
            <AiResearchModal
                isOpen={isAiResearchOpen}
                onClose={handleCloseAiResearch}
                sprintTitle={viewingSubmission?.enrollment.sprint?.title || "Sprint"}
                sprintKey={viewingSubmission?.enrollment.sprint_id || viewingSubmission?.enrollment.sprint?.id || 'default'}
                sprintDescription={viewingSubmission?.enrollment.sprint?.description || viewingSubmission?.enrollment.sprint?.subtitle}
                sprintOutcomes={viewingSubmission?.enrollment.sprint?.outcomes}
                category={viewingSubmission?.enrollment.sprint?.category}
                totalMoves={viewingSubmission?.enrollment.sprint?.duration || viewingSubmission?.enrollment.sprint?.dailyContent?.length || 1}
                dailyContent={(() => {
                    const dcList = viewingSubmission?.enrollment.sprint?.dailyContent;
                    if (!dcList || !Array.isArray(dcList)) return dcList;
                    const progressList = viewingSubmission?.enrollment.progress || [];
                    return dcList.map((dc) => {
                        if (!dc) return dc;
                        const progForDay = progressList.find((p: any) => Number(p.day) === Number(dc.day));
                        const answers = progForDay?.answers || {};
                        const prompts = Array.isArray(dc.taskPrompts)
                            ? dc.taskPrompts.map((p: string, idx: number) => {
                                try {
                                    const stepVerIdx = resolveStepVersionIndex(idx, dc, answers, dcList, progressList);
                                    const effectiveP = getStepVersionValue(p, stepVerIdx);
                                    return formatInterpolatedText(effectiveP, dc, answers, dcList, progressList);
                                } catch (e) {
                                    return p;
                                }
                            })
                            : dc.taskPrompts;

                        const footnotes = Array.isArray(dc.taskFootnotes)
                            ? dc.taskFootnotes.map((fn: string, idx: number) => {
                                try {
                                    const stepVerIdx = resolveStepVersionIndex(idx, dc, answers, dcList, progressList);
                                    const effectiveFn = getStepVersionValue(fn, stepVerIdx, '');
                                    return effectiveFn ? formatInterpolatedText(effectiveFn, dc, answers, dcList, progressList) : effectiveFn;
                                } catch (e) {
                                    return fn;
                                }
                            })
                            : dc.taskFootnotes;

                        return {
                            ...dc,
                            taskPrompts: prompts,
                            taskFootnotes: footnotes,
                            taskPrompt: dc.taskPrompt
                                ? (() => {
                                    try {
                                        return formatInterpolatedText(dc.taskPrompt, dc, answers, dcList, progressList);
                                    } catch {
                                        return dc.taskPrompt;
                                    }
                                })()
                                : dc.taskPrompt,
                        };
                    });
                })()}
                moveDay={viewingSubmission?.day || 1}
                stepIndex={aiResearchStepIndex}
                stepPrompt={(() => {
                    if (!activeDayContent) return "";
                    const prog = viewingSubmission?.enrollment.progress?.find(p => Number(p.day) === Number(viewingSubmission?.day));
                    const answers = prog?.answers || {};
                    const progressList = viewingSubmission?.enrollment.progress || [];
                    const sprintDailyContent = viewingSubmission?.enrollment.sprint?.dailyContent || [];
                    const stepVerIdx = resolveStepVersionIndex(aiResearchStepIndex, activeDayContent, answers, sprintDailyContent, progressList);
                    const rawPrompt = Array.isArray(activeDayContent?.taskPrompts) && activeDayContent.taskPrompts.length > 1
                        ? activeDayContent.taskPrompts[aiResearchStepIndex]
                        : (activeDayContent?.taskPrompt || activeDayContent?.taskPrompts?.[0] || "");
                    const effectivePrompt = getStepVersionValue(rawPrompt, stepVerIdx);
                    try {
                        return formatInterpolatedText(effectivePrompt, activeDayContent, answers, sprintDailyContent, progressList);
                    } catch {
                        return effectivePrompt;
                    }
                })()}
                footnote={(() => {
                    if (!activeDayContent) return undefined;
                    const prog = viewingSubmission?.enrollment.progress?.find(p => Number(p.day) === Number(viewingSubmission?.day));
                    const answers = prog?.answers || {};
                    const progressList = viewingSubmission?.enrollment.progress || [];
                    const sprintDailyContent = viewingSubmission?.enrollment.sprint?.dailyContent || [];
                    const stepVerIdx = resolveStepVersionIndex(aiResearchStepIndex, activeDayContent, answers, sprintDailyContent, progressList);
                    const rawFootnote = activeDayContent?.taskFootnotes?.[aiResearchStepIndex];
                    const effectiveFootnote = getStepVersionValue(rawFootnote, stepVerIdx, '');
                    if (!effectiveFootnote) return undefined;
                    try {
                        return formatInterpolatedText(effectiveFootnote, activeDayContent, answers, sprintDailyContent, progressList);
                    } catch {
                        return effectiveFootnote;
                    }
                })()}
                askAiGuidance={(() => {
                    if (!activeDayContent) return undefined;
                    const rawAskAi = typeof activeDayContent?.taskAskAis?.[aiResearchStepIndex] === 'string'
                        ? activeDayContent?.taskAskAis?.[aiResearchStepIndex]
                        : typeof activeDayContent?.taskAskAi?.[aiResearchStepIndex] === 'string'
                        ? activeDayContent?.taskAskAi?.[aiResearchStepIndex]
                        : undefined;
                    if (!rawAskAi) return undefined;
                    const prog = viewingSubmission?.enrollment.progress?.find(p => Number(p.day) === Number(viewingSubmission?.day));
                    const answers = prog?.answers || {};
                    const progressList = viewingSubmission?.enrollment.progress || [];
                    const sprintDailyContent = viewingSubmission?.enrollment.sprint?.dailyContent || [];
                    try {
                        return formatInterpolatedText(rawAskAi, activeDayContent, answers, sprintDailyContent, progressList);
                    } catch {
                        return rawAskAi;
                    }
                })()}
                userAnswer={(() => {
                    const prog = viewingSubmission?.enrollment.progress?.find(p => Number(p.day) === Number(viewingSubmission?.day));
                    if (!prog) return '';
                    const ans = Array.isArray(prog.answers) ? prog.answers[aiResearchStepIndex] : '';
                    return typeof ans === 'string' ? ans : JSON.stringify(ans || '');
                })()}
                onSaveToNote={(noteText) => {
                    if (aiResearchStepIndex === expressNoteStepIndex) {
                        setExpressNoteText(noteText);
                    }
                }}
                onLoadingChange={setIsAiResearchLoading}
            />
        </div>
    );
};

export default CoachParticipants;
