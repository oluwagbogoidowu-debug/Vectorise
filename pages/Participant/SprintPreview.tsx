import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate, Link, useLocation } from 'react-router-dom';
import { Sprint, DailyContent, UserRole, Participant, ParticipantSprint } from '../../types';
import { sprintService } from '../../services/sprintService';
import { sprintAnalyticsService } from '../../services/sprintAnalyticsService';
import FormattedText from '../../components/FormattedText';
import ExploreFurtherPrompt from '../../components/ExploreFurtherPrompt';

import { formatInterpolatedText, compileCumulativeProgressReportNote, compileProgressReportMoveEntries, ProgressReportMoveEntry, resolveTaskHintForUser, resolveStepVersionIndex, getStepVersionValue, getStepInputType, getStepPollOptions, getAllStepPollOptions, getStepPollLabelOptions, isStepOrSubStepPoll, parsePollLinkInfo, resolveProgressiveStepSelections, StepPlaceholderMode, parsePlaceholderMode, getExplicitLinkedSteps, isMainActiveForStep, parseDualInputState, serializeDualInputState, replaceOptionInLinkedSourceAnswer, DualInputState, isStepVisibleForSprint, resolveUserMetadataValue } from '../../src/utils/stepPlaceholderUtils';
import LocalLogo from '../../components/LocalLogo';
import { useAuth } from '../../contexts/AuthContext';
import { createPortal } from 'react-dom';
import { auth, db } from '../../services/firebase';
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  updateProfile as updateFbProfile, 
  GoogleAuthProvider, 
  signInWithPopup 
} from 'firebase/auth';
import { doc, updateDoc } from 'firebase/firestore';
import { userService, safeJSONStringify } from '../../services/userService';
import PagedSprintDescription from '../../components/PagedSprintDescription';
import { triggerHaptic, hapticPatterns, getSoundSettings } from '../../utils/haptics';
import { motion, AnimatePresence } from 'motion/react';
import { X, Eye, EyeOff, Mail, Youtube, Sparkles, ArrowRight, Minimize2, Copy, Check, AlignLeft, Tag } from 'lucide-react';

import { toast } from 'sonner';
import ActionStepConfirmModal from '../../components/ActionStepConfirmModal';
import { ArrangePollOptions } from '../../src/components/ArrangePollOptions';
import { PollStepInput, PollAnswerSummary } from '../../src/components/PollStepInput';
import { userIdentificationService } from '../../services/userIdentificationService';
import TagInput from '../../components/TagInput';
import { FullBleedProgressNoteSlide } from '../../components/FullBleedProgressNoteSlide';
import { applyEntityOgMeta } from '../../utils/seoMeta';

const AutoGrowingTextarea: React.FC<{
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
}> = ({ value, onChange, placeholder = "What's on your mind...", className = "" }) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  const adjustHeight = () => {
    const el = ref.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
    }
  };

  useEffect(() => {
    adjustHeight();
  }, [value]);

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={`text-gray-950 ${className} overflow-y-auto min-h-[80px]`}
      style={{ maxHeight: "180px" }}
    />
  );
};

interface SectionHeadingProps {
  children: React.ReactNode;
  color?: string;
  showDot?: boolean;
}

const SectionHeading: React.FC<SectionHeadingProps> = ({
  children,
  color = "primary",
  showDot = false,
}) => (
  <h2
    className={`text-[8px] font-black text-${color} uppercase tracking-[0.4em] mb-4 flex items-center gap-2`}
  >
    {showDot && (
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
    )}
    <span>{children}</span>
  </h2>
);

const SprintPreview: React.FC = () => {
    const { sprintId } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { user, loading, checkVerification, logout, deferVerification, resetVerificationDeferral } = useAuth();
    
    const [sprint, setSprint] = useState<Sprint | null>(() => {
        if (location.state?.sprint) {
            const targetSource = location.state.sprint;
            const approvedDailyContent = (Array.isArray(targetSource.dailyContent) && targetSource.dailyContent.length > 0)
                ? targetSource.dailyContent
                : (Array.isArray(targetSource.pendingChanges?.dailyContent) ? targetSource.pendingChanges.dailyContent : []);
            return {
                ...targetSource,
                dailyContent: approvedDailyContent.map((c: any) => ({
                    ...c,
                    taskPrompts: (c as any).taskPrompts || [c.taskPrompt || '']
                })),
                duration: targetSource.duration || targetSource.pendingChanges?.duration || 0,
                outcomes: Array.isArray(targetSource.outcomes) ? targetSource.outcomes : (Array.isArray(targetSource.pendingChanges?.outcomes) ? targetSource.pendingChanges.outcomes : []),
                forWho: Array.isArray(targetSource.forWho) ? targetSource.forWho : (Array.isArray(targetSource.pendingChanges?.forWho) ? targetSource.pendingChanges.forWho : []),
                notForWho: Array.isArray(targetSource.notForWho) ? targetSource.notForWho : (Array.isArray(targetSource.pendingChanges?.notForWho) ? targetSource.pendingChanges.notForWho : []),
                methodSnapshot: Array.isArray(targetSource.methodSnapshot) ? targetSource.methodSnapshot : (Array.isArray(targetSource.pendingChanges?.methodSnapshot) ? targetSource.pendingChanges.methodSnapshot : []),
                dynamicSections: Array.isArray(targetSource.dynamicSections) ? targetSource.dynamicSections : (Array.isArray(targetSource.pendingChanges?.dynamicSections) ? targetSource.pendingChanges.dynamicSections : [])
            };
        }
        return null;
    });
    const targetSprintId = sprint?.id || sprintId || 'default';

    const preselectedTier = useMemo<'standard' | 'complete' | undefined>(() => {
        const fromState = (location.state as any)?.selectedTier;
        if (fromState === 'standard' || fromState === 'complete') return fromState;
        try {
            const raw = localStorage.getItem('pending_first_action');
            if (raw) {
                const parsed = JSON.parse(raw);
                if (
                    parsed?.sprintId === targetSprintId &&
                    (parsed?.selectedTier === 'standard' || parsed?.selectedTier === 'complete')
                ) {
                    return parsed.selectedTier;
                }
            }
        } catch (e) {}
        return undefined;
    }, [location.state, targetSprintId]);

    const [completedDays, setCompletedDays] = useState<number[]>(() => {
        const sId = location.state?.sprint?.id || sprintId;
        if (!sId) return [];
        try {
            const stored = localStorage.getItem(`preview_completed_days_${sId}`);
            if (stored) {
                const parsed = JSON.parse(stored);
                if (Array.isArray(parsed)) return parsed;
            }
        } catch (e) {}
        return [];
    });

    const [allDayInputs, setAllDayInputs] = useState<Record<number, string[]>>(() => {
        const sId = location.state?.sprint?.id || sprintId;
        if (!sId) return {};
        try {
            const stored = localStorage.getItem(`preview_all_inputs_${sId}`);
            if (stored) {
                const parsed = JSON.parse(stored);
                if (parsed && typeof parsed === 'object') return parsed;
            }
        } catch (e) {}
        return {};
    });

    const [previewDay, setPreviewDay] = useState(() => {
        const params = new URLSearchParams(location.search);
        const dayParam = params.get('day');
        if (dayParam) {
            const parsed = parseInt(dayParam, 10);
            if (!isNaN(parsed) && parsed >= 1) return parsed;
        }
        return Number(location.state?.targetDay || 1);
    });

    const [activeTaskIndex, setActiveTaskIndex] = useState(0);
    const [guidedStage, setGuidedStage] = useState<"insight" | "action">("insight");
    const [completedThoughtsMap, setCompletedThoughtsMap] = useState<Record<number, boolean>>({});
    const [activeTextTagIndexMap, setActiveTextTagIndexMap] = useState<Record<number, number>>({});

    useEffect(() => {
        setCompletedThoughtsMap({});
        setActiveTextTagIndexMap({});
    }, [previewDay]);

    const [taskInputs, setTaskInputs] = useState<string[]>(() => {
        const params = new URLSearchParams(location.search);
        const dayParam = params.get('day');
        const initialDay = (dayParam && !isNaN(parseInt(dayParam, 10))) ? parseInt(dayParam, 10) : Number(location.state?.targetDay || 1);
        const sId = location.state?.sprint?.id || sprintId;
        try {
            const stored = localStorage.getItem(`preview_all_inputs_${sId}`);
            if (stored) {
                const parsed = JSON.parse(stored);
                if (parsed && Array.isArray(parsed[initialDay]) && parsed[initialDay].length > 0) {
                    return parsed[initialDay];
                }
            }
        } catch (e) {}
        return [];
    });

    const switchDay = (newDay: number) => {
        const sId = sprint?.id || sprintId;
        const updatedInputs = { ...allDayInputs, [previewDay]: taskInputs };
        setAllDayInputs(updatedInputs);
        if (sId) {
            try {
                localStorage.setItem(`preview_all_inputs_${sId}`, JSON.stringify(updatedInputs));
            } catch (e) {}
        }

        lastSpreadStepKeyRef.current = "";
        setPreviewDay(newDay);
        setActiveTaskIndex(0);
        setGuidedStage("insight");
        const dayInputs = updatedInputs[newDay] || [];
        setTaskInputs(dayInputs);
    };

    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const dayParam = params.get('day');
        const target = dayParam ? parseInt(dayParam, 10) : Number(location.state?.targetDay);
        if (target && !isNaN(target) && target >= 1) {
            lastSpreadStepKeyRef.current = "";
            setPreviewDay(target);
            setActiveTaskIndex(0);
            setGuidedStage("insight");
            const saved = allDayInputs[target] || [];
            setTaskInputs(saved);
        }
    }, [location.search, location.state?.targetDay]);

    useEffect(() => {
        const sId = sprint?.id || sprintId;
        if (!sId) return;
        try {
            const storedDays = localStorage.getItem(`preview_completed_days_${sId}`);
            if (storedDays) {
                const parsed = JSON.parse(storedDays);
                if (Array.isArray(parsed)) setCompletedDays(parsed);
            }
            const storedInputs = localStorage.getItem(`preview_all_inputs_${sId}`);
            if (storedInputs) {
                const parsed = JSON.parse(storedInputs);
                if (parsed && typeof parsed === 'object') setAllDayInputs(parsed);
            }
        } catch (e) {}
    }, [sprintId, sprint?.id]);

    useEffect(() => {
        if (!sprint) return;
        applyEntityOgMeta({
            title: sprint.title || 'Vectorise Sprint',
            description: sprint.subtitle || sprint.description || 'Start your personal growth journey today.',
            rawImage: sprint.coverImageUrl || (sprint as any).blogImage || '',
            entityType: 'sprint',
            entityId: sprint.id,
        });
    }, [sprint]);

    useEffect(() => {
        const sId = sprint?.id || sprintId;
        if (!sId) return;
        setAllDayInputs(prev => {
            const next = { ...prev, [previewDay]: taskInputs };
            try {
                localStorage.setItem(`preview_all_inputs_${sId}`, JSON.stringify(next));
            } catch (e) {}
            return next;
        });
    }, [taskInputs, previewDay, sprint?.id, sprintId]);

    const isDayCompleted = completedDays.includes(previewDay);
    const isCoachPreview = location.pathname.startsWith('/coach') || (user as any)?.role === 'coach' || user?.role === UserRole.COACH || (user as any)?.isCoach || (user as any)?.accountType === 'coach';
    const [showLockModal, setShowLockModal] = useState(false);
    const [pendingProgressNoteSlide, setPendingProgressNoteSlide] = useState<{
        day: number;
        formattedNote: string;
        moveNotes?: ProgressReportMoveEntry[];
        onContinue: () => void;
    } | null>(null);
    const [previewEnrollment, setPreviewEnrollment] = useState<ParticipantSprint | null>(null);
    const [revealedHints, setRevealedHints] = useState<Record<number, boolean>>({});
    const [copiedResearchStepIndex, setCopiedResearchStepIndex] = useState<number | null>(null);
    const copyResearchTimerRef = useRef<number | null>(null);
    const handleCopyResearchPrompt = async (stepIndex: number, promptText: string) => {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(promptText);
            } else {
                throw new Error("Clipboard API unavailable");
            }
        } catch {
            const textarea = document.createElement("textarea");
            textarea.value = promptText;
            textarea.style.position = "fixed";
            textarea.style.opacity = "0";
            document.body.appendChild(textarea);
            textarea.select();
            try {
                document.execCommand("copy");
            } finally {
                document.body.removeChild(textarea);
            }
        }
        triggerHaptic(hapticPatterns.light);
        setCopiedResearchStepIndex(stepIndex);
        toast.success("Research prompt copied!");
        if (copyResearchTimerRef.current) window.clearTimeout(copyResearchTimerRef.current);
        copyResearchTimerRef.current = window.setTimeout(() => setCopiedResearchStepIndex(null), 2000);
    };
    const [isInsightExpanded, setIsInsightExpanded] = useState(true);
    const [showBottomCancelConfirm, setShowBottomCancelConfirm] = useState(false);
    const [isSprintOverviewOpen, setIsSprintOverviewOpen] = useState(false);
    const [soundEnabled] = useState(() => getSoundSettings());
    const [loadingSprint, setLoadingSprint] = useState<boolean>(!location.state?.sprint);
    const prevTaskIndexRef = useRef(0);
    const lastSpreadStepKeyRef = useRef<string>("");

    const day1Content = useMemo(() => {
        return Array.isArray(sprint?.dailyContent) ? sprint.dailyContent.find(dc => dc.day === previewDay) : undefined;
    }, [sprint?.dailyContent, previewDay]);

    useEffect(() => {
        if (activeTaskIndex > prevTaskIndexRef.current) {
            if (soundEnabled) {
                try {
                    const sound = new Audio("https://assets.mixkit.co/active_storage/sfx/2568/2568-preview.mp3");
                    sound.volume = 0.55;
                    sound.play().catch((e) => console.log("Mint sound play deferred/blocked:", e));
                } catch (e) {
                    console.error("Failed to load mint sound audio:", e);
                }
            }
        }
        prevTaskIndexRef.current = activeTaskIndex;
        triggerHaptic(hapticPatterns.light);
    }, [activeTaskIndex, soundEnabled]);
    
    const isNavigatingToSuccessRef = useRef(false);

    // Bottom modal bar states
    const [confirmMarkStepIndex, setConfirmMarkStepIndex] = useState<number | null>(null);
    const [bottomModalStep, setBottomModalStep] = useState(1); // 1 = locked completion, 2 = signup/login
    const [authMode, setAuthMode] = useState<'signup' | 'login'>('signup');
    const [authFirstName, setAuthFirstName] = useState('');
    const [authLastName, setAuthLastName] = useState('');
    const [authPhone, setAuthPhone] = useState('');
    const [authEmail, setAuthEmail] = useState('');
    const [authPassword, setAuthPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [authError, setAuthError] = useState('');
    const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);
    const [createdEnrollmentId, setCreatedEnrollmentId] = useState<string | null>(null);
    
    const previewStepsContainerRef = useRef<HTMLDivElement>(null);
    const isScrollingInternal = useRef(false);

    // Auto-redirect already logged-in users so they get the normal sprint view
    useEffect(() => {
        const isCoachPreview = location.pathname.startsWith('/coach') || (user as any)?.role === 'coach' || user?.role === UserRole.COACH;
        if (isCoachPreview || sprint?.previewMode === 'flow') return;
        if (isNavigatingToSuccessRef.current || isSubmittingAuth) return;
        
        if (!loading && user) {
            // Check if there are task inputs or pending action from preview
            const effectiveInputs = getEffectiveTaskInputs();
            const hasInputs = effectiveInputs.some(v => v && String(v).trim().length > 0);
            const pendingRaw = localStorage.getItem('pending_first_action');
            
            if (hasInputs || pendingRaw) {
                const targetSprint = sprint;
                const targetSprintId = sprint?.id || sprintId;
                
                if (targetSprintId) {
                    const sId = targetSprintId;
                    let localCompletedDays = completedDays.includes(previewDay) ? completedDays : [...completedDays, previewDay];
                    let localAllDayInputs = { ...allDayInputs, [previewDay]: effectiveInputs };
                    try {
                        const storedDays = localStorage.getItem(`preview_completed_days_${sId}`);
                        if (storedDays) {
                            const parsed = JSON.parse(storedDays);
                            if (Array.isArray(parsed) && parsed.length > 0) {
                                localCompletedDays = Array.from(new Set([...localCompletedDays, ...parsed, previewDay]));
                            }
                        }
                        const storedInputs = localStorage.getItem(`preview_all_inputs_${sId}`);
                        if (storedInputs) {
                            const parsed = JSON.parse(storedInputs);
                            if (parsed && typeof parsed === 'object') {
                                localAllDayInputs = { ...parsed, ...localAllDayInputs };
                            }
                        }
                    } catch (e) {}

                    const firstInput = (localAllDayInputs[1] && localAllDayInputs[1][0]) || effectiveInputs[0] || "";

                    const pendingObj = {
                        sprintId: sId,
                        pricingType: targetSprint?.pricingType || 'cash',
                        firstActionInput: firstInput,
                        taskInputs: localAllDayInputs[1] || effectiveInputs,
                        allDayInputs: localAllDayInputs,
                        activeTaskIndex: activeTaskIndex,
                        prefilledEmail: user.email || '',
                        ...(preselectedTier ? { selectedTier: preselectedTier } : {}),
                        updatedAt: new Date().toISOString()
                    };
                    localStorage.setItem('pending_first_action', safeJSONStringify(pendingObj));

                    // Check if user has a conflicting DIFFERENT active sprint before auto enrolling
                    sprintService.getUserEnrollments(user.id).then(async (userEnrollments) => {
                        const conflictingActiveEnrollment = (userEnrollments || []).find(e => {
                            if (!e || e.status !== 'active' || e.completed_at) return false;
                            const isAllDone = Array.isArray(e.progress) && e.progress.length > 0 && e.progress.every(p => p && p.completed);
                            if (isAllDone) return false;
                            return e.sprint_id !== targetSprintId;
                        });

                        if (conflictingActiveEnrollment) {
                            // STRICT CONFLICT CASE: User has another different sprint actively running.
                            // Let SprintConflictManager display the multi-sprint conflict modal
                            setShowLockModal(false);
                            return;
                        }

                        isNavigatingToSuccessRef.current = true;
                        const enrollment = await sprintService.enrollUser(user.id, targetSprintId, targetSprint?.duration || 7, {
                            firstActionInput: firstInput,
                            taskInputs: localAllDayInputs[1] || effectiveInputs,
                            startedFromPreview: true,
                            ...(preselectedTier ? { selectedTier: preselectedTier } : {})
                        });

                        if (enrollment && enrollment.progress) {
                            const updatedProgress = [...enrollment.progress];
                            localCompletedDays.forEach(cDay => {
                                const dayIdx = cDay - 1;
                                if (updatedProgress[dayIdx]) {
                                    const dayInputs = localAllDayInputs[cDay] || (cDay === previewDay ? effectiveInputs : []);
                                    updatedProgress[dayIdx] = {
                                        ...updatedProgress[dayIdx],
                                        completed: true,
                                        completedAt: new Date().toISOString(),
                                        answers: dayInputs,
                                        submission: dayInputs[0] || ""
                                    };
                                }
                            });
                            const enrollmentRef = doc(db, "users", user.id, "enrollments", enrollment.id);
                            await updateDoc(enrollmentRef, { 
                                progress: updatedProgress,
                                last_activity_at: new Date().toISOString()
                            });
                            enrollment.progress = updatedProgress;
                        }
                        await userService.addUserEnrollment(user.id, targetSprintId);
                        localStorage.removeItem('pending_first_action');
                        localStorage.removeItem('vectorise_last_sprint');
                        setShowLockModal(false);
                        const currentDayContent = Array.isArray(targetSprint?.dailyContent) ? targetSprint.dailyContent.find((dc: any) => dc.day === previewDay) : undefined;
                        navigate('/participant/day-success', { 
                            state: { 
                                day: previewDay, 
                                coinsUnlocked: 10 * localCompletedDays.length, 
                                bridgeNote: currentDayContent?.bridgeNote || day1Content?.bridgeNote,
                                sprintId: targetSprintId,
                                sprint: targetSprint,
                                enrollment: enrollment,
                                enrollmentId: enrollment?.id,
                                taskInputs: effectiveInputs,
                                isPreview: false,
                                returnToPreviewUrl: undefined,
                                redirectToDaySuccess: true,
                                ...(preselectedTier ? { selectedTier: preselectedTier } : {})
                            }, 
                            replace: true 
                        });
                    }).catch(err => {
                        console.error("Auto enrollment check failed:", err);
                    });
                    return;
                }
            }

            // User is signed in: route to normal sprint view
            const targetSprintId = sprint?.id || sprintId;
            sprintService.getUserEnrollments(user.id)
                .then(async (enrollments) => {
                    if (isNavigatingToSuccessRef.current) return;
                    const enrolled = enrollments.find(e => e.sprint_id === targetSprintId);
                    if (enrolled) {
                        navigate(`/participant/sprint/${enrolled.id}`, { replace: true });
                    } else if (targetSprintId) {
                        try {
                            const newEnrollment = await sprintService.enrollUser(user.id, targetSprintId, sprint?.duration || 7);
                            navigate(`/participant/sprint/${newEnrollment.id}`, { replace: true });
                        } catch (e) {
                            navigate('/explore', { replace: true });
                        }
                    } else {
                        navigate('/explore', { replace: true });
                    }
                })
                .catch(() => {
                    if (isNavigatingToSuccessRef.current) return;
                    navigate('/explore', { replace: true });
                });
        }
    }, [user, loading, sprintId, navigate, location.pathname, isSubmittingAuth, sprint, previewDay, completedDays, allDayInputs, day1Content]);

    const handleCompletePreviewDay = async () => {
        const isCoachPreview = location.pathname.startsWith('/coach') || (user as any)?.role === 'coach' || user?.role === UserRole.COACH || (user as any)?.isCoach || (user as any)?.accountType === 'coach';
        const currentDayContent = Array.isArray(sprint?.dailyContent) ? sprint.dailyContent.find(dc => dc.day === previewDay) : day1Content;

        // When unauthenticated user (not yet signed up) reaches Move 1 completion, show Progress Note slide if set, then bring up bottom sign up modal bar
        if (!user && !isCoachPreview && previewDay >= 1) {
            const sId = sprint?.id || sprintId;
            const effectiveInputs = getEffectiveTaskInputs();
            const nextAllInputs = { ...allDayInputs, [previewDay]: effectiveInputs };
            setAllDayInputs(nextAllInputs);

            const pendingObj = {
                sprintId: sId,
                firstActionInput: (nextAllInputs[1] && nextAllInputs[1][0]) || effectiveInputs[0] || "",
                taskInputs: effectiveInputs,
                allDayInputs: nextAllInputs,
                completedDays: completedDays, // Do not complete yet
                previewDay: previewDay,
                activeTaskIndex: activeTaskIndex,
                prefilledEmail: prefilledEmail || '',
                ...(preselectedTier ? { selectedTier: preselectedTier } : {}),
                updatedAt: new Date().toISOString()
            };
            localStorage.setItem('pending_first_action', safeJSONStringify(pendingObj));

            const previewMoveEntries = compileProgressReportMoveEntries({
                upToDay: previewDay,
                allDaysContent: sprint?.dailyContent,
                currentDayContent: currentDayContent || day1Content,
                currentInputs: effectiveInputs,
                allDaysInputs: nextAllInputs,
                userOrMetadata: user,
            });
            const formattedProgressNote = previewMoveEntries.map((e) => e.noteText).join('\n\n');

            const openAuthBottomBar = () => {
                setShowLockModal(true);
                setBottomModalStep(1);
            };

            if (formattedProgressNote && formattedProgressNote.trim()) {
                setPendingProgressNoteSlide({
                    day: previewDay,
                    formattedNote: formattedProgressNote,
                    moveNotes: previewMoveEntries,
                    onContinue: openAuthBottomBar,
                });
            } else {
                openAuthBottomBar();
            }
            return;
        }

        if (soundEnabled) {
            try {
                const audio = new Audio("https://assets.mixkit.co/active_storage/sfx/2013/2013-preview.mp3");
                audio.play().catch((e) => console.error("Sound playback failed:", e));
            } catch (e) {
                console.error("Audio initialization failed:", e);
            }
        }
        triggerHaptic(hapticPatterns.success);

        const sId = sprint?.id || sprintId;
        const nextCompleted = completedDays.includes(previewDay) ? completedDays : [...completedDays, previewDay];
        setCompletedDays(nextCompleted);

        const effectiveInputs = getEffectiveTaskInputs();
        const nextAllInputs = { ...allDayInputs, [previewDay]: effectiveInputs };
        setAllDayInputs(nextAllInputs);

        if (sId) {
            try {
                localStorage.setItem(`preview_completed_days_${sId}`, JSON.stringify(nextCompleted));
                localStorage.setItem(`preview_all_inputs_${sId}`, JSON.stringify(nextAllInputs));
            } catch (e) {}
        }
        
        let enrollmentId = "";
        if (user && sprint && !isCoachPreview) {
            isNavigatingToSuccessRef.current = true;
            try {
                const firstInput = (nextAllInputs[1] && nextAllInputs[1][0]) || effectiveInputs[0] || "";
                const enrollment = await sprintService.enrollUser(user.id, sprint.id, sprint.duration, {
                    firstActionInput: firstInput,
                    taskInputs: effectiveInputs,
                    ...(preselectedTier ? { selectedTier: preselectedTier } : {})
                } as any);
                if (enrollment) {
                    enrollmentId = enrollment.id;
                    setPreviewEnrollment(enrollment as ParticipantSprint);
                    const updatedProgress = [...(enrollment.progress || [])];
                    const dayIdx = previewDay - 1;
                    if (updatedProgress[dayIdx]) {
                        updatedProgress[dayIdx] = {
                            ...updatedProgress[dayIdx],
                            completed: true,
                            completedAt: new Date().toISOString(),
                            answers: effectiveInputs,
                            submission: firstInput
                        };
                        const enrollmentRef = doc(db, "users", user.id, "enrollments", enrollment.id);
                        await updateDoc(enrollmentRef, { 
                            progress: updatedProgress,
                            last_activity_at: new Date().toISOString()
                        });
                    }
                }
                localStorage.removeItem('pending_first_action');
            } catch (e) {
                console.error("Error saving preview progress for logged-in user:", e);
            }
        }

        const daySuccessState = { 
            day: previewDay, 
            coinsUnlocked: user ? 10 * nextCompleted.length : 10, 
            bridgeNote: currentDayContent?.bridgeNote || day1Content?.bridgeNote,
            taskInputs: effectiveInputs,
            allDaysInputs: nextAllInputs,
            sprintId: sprint?.id || sprintId,
            sprint: sprint,
            enrollmentId: enrollmentId,
            isPreview: isCoachPreview || !user || !enrollmentId,
            returnToPreviewUrl: isCoachPreview ? (location.pathname.startsWith('/coach') ? `/coach/sprint/preview/${sprint?.id || sprintId}` : `/sprint/preview/${sprint?.id || sprintId}`) : `/sprint/preview/${sprint?.id || sprintId}`,
            redirectToDaySuccess: true,
            ...(preselectedTier ? { selectedTier: preselectedTier } : {})
        };
        const targetTrackId = sprint?.id || sprintId;
        if (targetTrackId && previewDay === 1) {
            sprintAnalyticsService.trackMove1Success(targetTrackId, user?.id);
        }

        const previewMoveEntries = compileProgressReportMoveEntries({
            upToDay: previewDay,
            allDaysContent: sprint?.dailyContent,
            currentDayContent: currentDayContent || day1Content,
            currentInputs: effectiveInputs,
            allDaysInputs: nextAllInputs,
            userOrMetadata: user,
        });
        const formattedProgressNote = previewMoveEntries.map((e) => e.noteText).join('\n\n');

        const proceedToDaySuccess = () => {
            navigate('/participant/day-success', { state: daySuccessState, replace: true });
        };

        if (formattedProgressNote && formattedProgressNote.trim()) {
            setPendingProgressNoteSlide({
                day: previewDay,
                formattedNote: formattedProgressNote,
                moveNotes: previewMoveEntries,
                onContinue: proceedToDaySuccess,
            });
        } else {
            proceedToDaySuccess();
        }
    };

    const prefilledEmail = location.state?.prefilledEmail || localStorage.getItem('guest_email');

    useEffect(() => {
        if (prefilledEmail) {
            setAuthEmail(prefilledEmail);
        }
    }, [prefilledEmail]);

    // Restore pending sprint preview state from localStorage on load/mount
    useEffect(() => {
        if (!sprintId) return;
        const pendingRaw = localStorage.getItem('pending_first_action');
        if (pendingRaw) {
            try {
                const parsed = JSON.parse(pendingRaw);
                if (parsed && parsed.sprintId === sprintId) {
                    if (Array.isArray(parsed.taskInputs) && parsed.taskInputs.length > 0) {
                        setTaskInputs(parsed.taskInputs);
                    }
                    if (typeof parsed.activeTaskIndex === 'number' && parsed.activeTaskIndex >= 0) {
                        setActiveTaskIndex(parsed.activeTaskIndex);
                    }
                }
            } catch (e) {
                console.error("Error restoring pending sprint preview:", e);
            }
        }
    }, [sprintId]);

    // Continuously store sprint preview inputs locally before login so page reloads maintain state
    useEffect(() => {
        if (!sprint || user) return;
        const sId = sprint.id || sprintId;
        const updatedAllInputs = { ...allDayInputs, [previewDay]: taskInputs };
        
        if (sId) {
            try {
                localStorage.setItem(`preview_all_inputs_${sId}`, JSON.stringify(updatedAllInputs));
            } catch (e) {}
        }

        const hasSomeInput = taskInputs.some(val => val && String(val).trim().length > 0);
        if (hasSomeInput && sId) {
            const pendingObj = {
                sprintId: sId,
                pricingType: sprint.pricingType || 'cash',
                firstActionInput: taskInputs.find(t => t && t.trim().length > 0) || taskInputs[0] || "",
                taskInputs: taskInputs,
                allDayInputs: updatedAllInputs,
                activeTaskIndex: activeTaskIndex,
                prefilledEmail: prefilledEmail || '',
                ...(preselectedTier ? { selectedTier: preselectedTier } : {}),
                updatedAt: new Date().toISOString()
            };
            localStorage.setItem('pending_first_action', safeJSONStringify(pendingObj));
        }
    }, [sprint, sprintId, taskInputs, activeTaskIndex, user, prefilledEmail, previewDay, allDayInputs, preselectedTier]);

    useEffect(() => {
        if (!showLockModal) {
            setBottomModalStep(1);
            setAuthError('');
            setAuthPassword('');
        }
    }, [showLockModal]);

    // Helper to get effective task inputs from state, allDayInputs, and localStorage
    const getEffectiveTaskInputs = () => {
        let inputs = [...taskInputs];
        const sId = sprint?.id || sprintId;

        // 1. Check allDayInputs state
        if (allDayInputs) {
            const candidate = allDayInputs[previewDay] || allDayInputs[1];
            if (Array.isArray(candidate) && candidate.length > 0) {
                const maxLen = Math.max(inputs.length, candidate.length);
                const merged: string[] = [];
                for (let i = 0; i < maxLen; i++) {
                    merged[i] = (inputs[i] && String(inputs[i]).trim().length > 0) ? inputs[i] : (candidate[i] || "");
                }
                inputs = merged;
            }
        }

        // 2. Check localStorage preview_all_inputs
        if (sId) {
            try {
                const storedInputs = localStorage.getItem(`preview_all_inputs_${sId}`);
                if (storedInputs) {
                    const parsed = JSON.parse(storedInputs);
                    const candidate = parsed?.[previewDay] || parsed?.[1];
                    if (Array.isArray(candidate) && candidate.length > 0) {
                        const maxLen = Math.max(inputs.length, candidate.length);
                        const merged: string[] = [];
                        for (let i = 0; i < maxLen; i++) {
                            merged[i] = (inputs[i] && String(inputs[i]).trim().length > 0) ? inputs[i] : (candidate[i] || "");
                        }
                        inputs = merged;
                    }
                }
            } catch (e) {}
        }

        // 3. Check localStorage pending_first_action
        const raw = localStorage.getItem('pending_first_action');
        if (raw) {
            try {
                const parsed = JSON.parse(raw);
                if (parsed?.taskInputs && Array.isArray(parsed.taskInputs) && parsed.taskInputs.length > 0) {
                    const maxLen = Math.max(inputs.length, parsed.taskInputs.length);
                    const merged: string[] = [];
                    for (let i = 0; i < maxLen; i++) {
                        merged[i] = (inputs[i] && String(inputs[i]).trim().length > 0) ? inputs[i] : (parsed.taskInputs[i] || "");
                    }
                    inputs = merged;
                } else if (parsed?.allDayInputs?.[1] && Array.isArray(parsed.allDayInputs[1])) {
                    const maxLen = Math.max(inputs.length, parsed.allDayInputs[1].length);
                    const merged: string[] = [];
                    for (let i = 0; i < maxLen; i++) {
                        merged[i] = (inputs[i] && String(inputs[i]).trim().length > 0) ? inputs[i] : (parsed.allDayInputs[1][i] || "");
                    }
                    inputs = merged;
                } else if (parsed?.firstActionInput && (!inputs[0] || String(inputs[0]).trim().length === 0)) {
                    inputs[0] = parsed.firstActionInput;
                }
            } catch(e) {}
        }

        // 4. Fill in default taskFills or completed marks for empty steps if configured
        const stepPrompts = day1Content?.taskPrompts?.filter((p: any) => p && String(p).trim()) || (day1Content?.taskPrompt ? [day1Content.taskPrompt] : []);
        const numSteps = stepPrompts.length;
        if (inputs.length < numSteps) {
            const extended = [...inputs];
            while (extended.length < numSteps) extended.push("");
            inputs = extended;
        }

        for (let i = 0; i < numSteps; i++) {
            if (!inputs[i] || String(inputs[i]).trim().length === 0) {
                const stepType = getStepInputType(day1Content, i, inputs, sprint?.dailyContent);
                if (day1Content?.taskFills?.[i]) {
                    try {
                        inputs[i] = formatInterpolatedText(day1Content.taskFills[i] || '', day1Content, inputs, sprint?.dailyContent, undefined, user);
                    } catch (e) {
                        inputs[i] = day1Content.taskFills[i] || '';
                    }
                } else if (stepType === "mark") {
                    inputs[i] = "Completed";
                } else if (stepType === "note") {
                    inputs[i] = "Informational Step Completed";
                }
            }
        }

        return inputs;
    };

    const handleGoogleSignIn = async () => {
        const provider = new GoogleAuthProvider();
        setIsSubmittingAuth(true);
        setAuthError('');
        isNavigatingToSuccessRef.current = true;
        try {
            const effectiveInputs = getEffectiveTaskInputs();
            const sId = sprint?.id || sprintId;
            if (sId) {
                const pendingObj = {
                    sprintId: sId,
                    pricingType: sprint?.pricingType || 'cash',
                    firstActionInput: effectiveInputs.find(t => t && t.trim().length > 0) || effectiveInputs[0] || "",
                    taskInputs: effectiveInputs,
                    allDayInputs: { ...allDayInputs, [previewDay]: effectiveInputs },
                    activeTaskIndex: activeTaskIndex,
                    prefilledEmail: prefilledEmail || '',
                    ...(preselectedTier ? { selectedTier: preselectedTier } : {}),
                    updatedAt: new Date().toISOString()
                };
                localStorage.setItem('pending_first_action', safeJSONStringify(pendingObj));
            }

            const res = await signInWithPopup(auth, provider);
            const firebaseUser = res.user;
            toast.success("Connected with Google successfully!");

            let targetSprint = sprint;
            const targetSprintId = sprint?.id || sprintId;
            if (!targetSprint && targetSprintId) {
                targetSprint = await sprintService.getSprintById(targetSprintId);
            }

            const existingDoc = await userService.getUserDocument(firebaseUser.uid);
            const storedRef = localStorage.getItem('vectorise_ref') || undefined;
            if (!existingDoc) {
                const isCoachRegistration = !!(targetSprint?.audience && targetSprint.audience.some((a: any) => typeof a === 'string' && a.toLowerCase().includes("coach")));
                const nameParts = (firebaseUser.displayName || 'Rise Seeker').split(' ');
                const newUser: Partial<any> = {
                    id: firebaseUser.uid,
                    name: firebaseUser.displayName || 'Rise Seeker',
                    email: firebaseUser.email || '',
                    role: UserRole.PARTICIPANT,
                    profileImageUrl: firebaseUser.photoURL || `https://ui-avatars.com/api/?name=${nameParts[0]}+${nameParts[1] || ''}&background=0E7850&color=fff`,
                    persona: isCoachRegistration ? 'Coach' : 'Seeker',
                    onboardingAnswers: {},
                    enrolledSprintIds: targetSprint?.id ? [targetSprint.id] : [],
                    isPartner: false,
                    partnerData: null,
                    walletBalance: 0,
                    referrerId: storedRef || null,
                    referralFirstTouch: storedRef || null,
                    defaultLoginMode: undefined,
                    bio: isCoachRegistration ? "Specialized Coach." : "Ready to grow.",
                    isCoachRequestMode: isCoachRegistration ? true : undefined
                };
                await userService.createUserDocument(firebaseUser.uid, newUser);
            }

            if (targetSprint) {
                const firstInput = effectiveInputs.find(t => t && t.trim().length > 0) || effectiveInputs[0] || "";
                // Auto enroll and complete Day 1 in database (mark startedFromPreview for Move 2 -> Move 3 payment gate)
                const enrollment = await sprintService.enrollUser(firebaseUser.uid, targetSprint.id, targetSprint.duration, {
                    firstActionInput: firstInput,
                    taskInputs: effectiveInputs,
                    startedFromPreview: true,
                    ...(preselectedTier ? { selectedTier: preselectedTier } : {})
                });

                await userService.addUserEnrollment(firebaseUser.uid, targetSprint.id);

                if (enrollment && enrollment.progress && enrollment.progress[0]) {
                    const updatedProgress = [...enrollment.progress];
                    updatedProgress[0] = {
                        ...updatedProgress[0],
                        completed: true,
                        completedAt: new Date().toISOString(),
                        answers: effectiveInputs,
                        submission: firstInput
                    };
                    const enrollmentRef = doc(db, "users", firebaseUser.uid, "enrollments", enrollment.id);
                    await updateDoc(enrollmentRef, { 
                        progress: updatedProgress,
                        last_activity_at: new Date().toISOString()
                    });
                    enrollment.progress = updatedProgress;
                }
                if (enrollment && enrollment.id) {
                    console.log("[SprintPreview:GoogleSignIn] Confirmed target enrollment created/updated:", enrollment.id);
                    localStorage.removeItem('pending_first_action');
                    localStorage.removeItem('vectorise_last_sprint');
                    if (effectiveInputs.length > 0) {
                        userIdentificationService.applyUserIdentificationTracking(firebaseUser.uid, targetSprint, 1, effectiveInputs).catch(console.warn);
                    }
                }
                const d1Content = Array.isArray(targetSprint?.dailyContent) ? targetSprint.dailyContent.find(dc => dc.day === 1) : undefined;
                setShowLockModal(false);
                navigate('/participant/day-success', { 
                    state: { 
                        day: 1, 
                        coinsUnlocked: 10, 
                        bridgeNote: d1Content?.bridgeNote,
                        sprintId: targetSprint.id,
                        sprint: targetSprint,
                        enrollment: enrollment,
                        enrollmentId: enrollment?.id,
                        taskInputs: effectiveInputs,
                        answers: effectiveInputs,
                        isPreview: false,
                        returnToPreviewUrl: undefined,
                        redirectToDaySuccess: true,
                        ...(preselectedTier ? { selectedTier: preselectedTier } : {})
                    },
                    replace: true
                });
            } else {
                setShowLockModal(false);
                navigate('/dashboard', { replace: true });
            }
        } catch (error: any) {
            isNavigatingToSuccessRef.current = false;
            console.error("Google Sign-In Failure:", error);
            if (error.code === 'auth/unauthorized-domain') {
                setAuthError("Google Sign-In is not enabled for this domain. Please use Email & Password instead.");
            } else if (error.code === 'auth/too-many-requests') {
                setAuthError("Too many attempts. Please wait a few minutes before trying again.");
            } else if (error.code !== 'auth/popup-closed-by-user' && error.code !== 'auth/cancelled-popup-request') {
                setAuthError("Google authentication failed. Please try again.");
            }
        } finally {
            setIsSubmittingAuth(false);
        }
    };

    const handleSignUpSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!authFirstName || !authLastName || !authPhone || !authEmail || !authPassword) {
            setAuthError("All fields are required.");
            return;
        }
        setAuthError('');
        setIsSubmittingAuth(true);
        isNavigatingToSuccessRef.current = true;

        try {
            const effectiveInputs = getEffectiveTaskInputs();
            const sId = sprint?.id || sprintId;
            if (sId) {
                const pendingObj = {
                    sprintId: sId,
                    pricingType: sprint?.pricingType || 'cash',
                    firstActionInput: effectiveInputs.find(t => t && t.trim().length > 0) || effectiveInputs[0] || "",
                    taskInputs: effectiveInputs,
                    allDayInputs: { ...allDayInputs, [previewDay]: effectiveInputs },
                    activeTaskIndex: activeTaskIndex,
                    prefilledEmail: authEmail.trim().toLowerCase(),
                    ...(preselectedTier ? { selectedTier: preselectedTier } : {}),
                    updatedAt: new Date().toISOString()
                };
                localStorage.setItem('pending_first_action', safeJSONStringify(pendingObj));
            }

            resetVerificationDeferral();
            const userCredential = await createUserWithEmailAndPassword(auth, authEmail.trim().toLowerCase(), authPassword);
            const firebaseUser = userCredential.user;

            await updateFbProfile(firebaseUser, { displayName: `${authFirstName} ${authLastName}` });

            let targetSprint = sprint;
            const targetSprintId = sprint?.id || sprintId;
            if (!targetSprint && targetSprintId) {
                targetSprint = await sprintService.getSprintById(targetSprintId);
            }

            const storedRef = localStorage.getItem('vectorise_ref') || undefined;
            const isCoachRegistration = !!(targetSprint?.audience && targetSprint.audience.some((a: any) => typeof a === 'string' && a.toLowerCase().includes("coach")));
            const newUser: Partial<any> = {
                id: firebaseUser.uid,
                name: `${authFirstName} ${authLastName}`,
                email: authEmail.trim().toLowerCase(),
                phone: authPhone.trim(),
                phoneNumber: authPhone.trim(),
                role: UserRole.PARTICIPANT,
                profileImageUrl: `https://ui-avatars.com/api/?name=${authFirstName}+${authLastName}&background=0E7850&color=fff`,
                persona: isCoachRegistration ? 'Coach' : 'Seeker',
                onboardingAnswers: {},
                enrolledSprintIds: targetSprintId ? [targetSprintId] : [],
                isPartner: false,
                partnerData: null,
                walletBalance: 0,
                referrerId: storedRef || null,
                referralFirstTouch: storedRef || null,
                defaultLoginMode: undefined,
                coachApplicationSubmitted: isCoachRegistration ? false : undefined,
                coachApplicationApproved: isCoachRegistration ? false : undefined,
                hasCoachProfile: isCoachRegistration ? false : undefined,
                approved: isCoachRegistration ? false : undefined,
                bio: isCoachRegistration ? "Specialized Coach." : "Ready to grow.",
                niche: isCoachRegistration ? "Executive Coaching" : undefined,
                isCoachRequestMode: isCoachRegistration ? true : undefined,
            };
            await userService.createUserDocument(firebaseUser.uid, newUser);

            let enrollmentId = "";
            let createdEnrollmentObj: any = null;
            const d1Content = Array.isArray(targetSprint?.dailyContent) ? targetSprint.dailyContent.find(dc => dc.day === 1) : undefined;
            let day1BridgeNote = d1Content?.bridgeNote;
            if (targetSprint) {
                const firstInput = effectiveInputs.find(t => t && t.trim().length > 0) || effectiveInputs[0] || "";
                // Auto enroll and complete Day 1 in database (allow Move 2 before payment gate on Move 3)
                const enrollment = await sprintService.enrollUser(firebaseUser.uid, targetSprint.id, targetSprint.duration, {
                    firstActionInput: firstInput,
                    taskInputs: effectiveInputs,
                    startedFromPreview: true,
                    ...(preselectedTier ? { selectedTier: preselectedTier } : {})
                });

                await userService.addUserEnrollment(firebaseUser.uid, targetSprint.id);

                if (enrollment && enrollment.progress && enrollment.progress[0]) {
                    const updatedProgress = [...enrollment.progress];
                    updatedProgress[0] = {
                        ...updatedProgress[0],
                        completed: true,
                        completedAt: new Date().toISOString(),
                        answers: effectiveInputs,
                        submission: firstInput
                    };
                    const enrollmentRef = doc(db, "users", firebaseUser.uid, "enrollments", enrollment.id);
                    await updateDoc(enrollmentRef, { 
                        progress: updatedProgress,
                        last_activity_at: new Date().toISOString()
                    });
                    enrollment.progress = updatedProgress;
                }
                createdEnrollmentObj = enrollment;
                enrollmentId = enrollment?.id || "";
                setCreatedEnrollmentId(enrollmentId);
                if (enrollment && enrollment.id) {
                    console.log("[SprintPreview:EmailSignUp] Confirmed target enrollment created/updated:", enrollment.id);
                    localStorage.removeItem('pending_first_action');
                    localStorage.removeItem('vectorise_last_sprint');
                    if (effectiveInputs.length > 0) {
                        userIdentificationService.applyUserIdentificationTracking(firebaseUser.uid, targetSprint, 1, effectiveInputs).catch(console.warn);
                    }
                }
            }

            const daySuccessState = {
                redirectToDaySuccess: true,
                day: 1,
                coinsUnlocked: 10,
                bridgeNote: day1BridgeNote,
                enrollmentId,
                enrollment: createdEnrollmentObj,
                sprintId: targetSprint?.id || targetSprintId,
                sprint: targetSprint,
                taskInputs: effectiveInputs,
                answers: effectiveInputs,
                isPreview: false,
                returnToPreviewUrl: undefined,
                ...(preselectedTier ? { selectedTier: preselectedTier } : {})
            };

            toast.success("Account created successfully!");
            setShowLockModal(false);
            navigate('/participant/day-success', { state: daySuccessState, replace: true });
        } catch (error: any) {
            isNavigatingToSuccessRef.current = false;
            console.error("Signup error:", error);
            if (error.code === 'auth/email-already-in-use') setAuthError("Email already in use. Try logging in instead.");
            else if (error.code === 'auth/weak-password') setAuthError("Password must be at least 6 characters.");
            else if (error.code === 'auth/too-many-requests') setAuthError("Too many attempts. Please wait a few minutes before trying again.");
            else setAuthError("Account creation failed. Please try again.");
        } finally {
            setIsSubmittingAuth(false);
        }
    };

    const handleLoginSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!authEmail || !authPassword) {
            setAuthError("Email and Password are required.");
            return;
        }
        setAuthError('');
        setIsSubmittingAuth(true);
        isNavigatingToSuccessRef.current = true;

        try {
            const effectiveInputs = getEffectiveTaskInputs();
            const sId = sprint?.id || sprintId;
            if (sId) {
                const pendingObj = {
                    sprintId: sId,
                    pricingType: sprint?.pricingType || 'cash',
                    firstActionInput: effectiveInputs.find(t => t && t.trim().length > 0) || effectiveInputs[0] || "",
                    taskInputs: effectiveInputs,
                    allDayInputs: { ...allDayInputs, [previewDay]: effectiveInputs },
                    activeTaskIndex: activeTaskIndex,
                    prefilledEmail: authEmail.trim().toLowerCase(),
                    ...(preselectedTier ? { selectedTier: preselectedTier } : {}),
                    updatedAt: new Date().toISOString()
                };
                localStorage.setItem('pending_first_action', safeJSONStringify(pendingObj));
            }

            const userCredential = await signInWithEmailAndPassword(auth, authEmail.trim().toLowerCase(), authPassword);
            const firebaseUser = userCredential.user;
            toast.success("Logged in successfully!");

            let targetSprint = sprint;
            const targetSprintId = sprint?.id || sprintId;
            if (!targetSprint && targetSprintId) {
                targetSprint = await sprintService.getSprintById(targetSprintId);
            }

            // Check if user has a conflicting DIFFERENT active sprint
            const userEnrollments = await sprintService.getUserEnrollments(firebaseUser.uid);
            const conflictingActiveEnrollment = (userEnrollments || []).find(e => {
                if (!e || e.status !== 'active' || e.completed_at) return false;
                const isAllDone = Array.isArray(e.progress) && e.progress.length > 0 && e.progress.every(p => p && p.completed);
                if (isAllDone) return false;
                return e.sprint_id !== targetSprintId;
            });

            if (conflictingActiveEnrollment) {
                // STRICT CONFLICT: User has a different active sprint.
                // Keep pending_first_action in localStorage, close lock modal, and let SprintConflictManager show the popup!
                setShowLockModal(false);
                return;
            }

            if (targetSprint) {
                const firstInput = effectiveInputs.find(t => t && t.trim().length > 0) || effectiveInputs[0] || "";
                // Auto enroll and complete Day 1 in database (mark startedFromPreview for Move 2 -> Move 3 payment gate)
                const enrollment = await sprintService.enrollUser(firebaseUser.uid, targetSprint.id, targetSprint.duration, {
                    firstActionInput: firstInput,
                    taskInputs: effectiveInputs,
                    startedFromPreview: true,
                    ...(preselectedTier ? { selectedTier: preselectedTier } : {})
                });

                await userService.addUserEnrollment(firebaseUser.uid, targetSprint.id);

                if (enrollment && enrollment.progress && enrollment.progress[0]) {
                    const updatedProgress = [...enrollment.progress];
                    updatedProgress[0] = {
                        ...updatedProgress[0],
                        completed: true,
                        completedAt: new Date().toISOString(),
                        answers: effectiveInputs,
                        submission: firstInput
                    };
                    const enrollmentRef = doc(db, "users", firebaseUser.uid, "enrollments", enrollment.id);
                    await updateDoc(enrollmentRef, { 
                        progress: updatedProgress,
                        last_activity_at: new Date().toISOString()
                    });
                    enrollment.progress = updatedProgress;
                }
                setCreatedEnrollmentId(enrollment.id);
                if (enrollment && enrollment.id) {
                    console.log("[SprintPreview:EmailLogin] Confirmed target enrollment created/updated:", enrollment.id);
                    localStorage.removeItem('pending_first_action');
                    localStorage.removeItem('vectorise_last_sprint');
                    if (effectiveInputs.length > 0) {
                        userIdentificationService.applyUserIdentificationTracking(firebaseUser.uid, targetSprint, 1, effectiveInputs).catch(console.warn);
                    }
                }

                const d1Content = Array.isArray(targetSprint?.dailyContent) ? targetSprint.dailyContent.find(dc => dc.day === 1) : undefined;
                setShowLockModal(false);
                const daySuccessState = { 
                    day: 1, 
                    coinsUnlocked: 10, 
                    bridgeNote: d1Content?.bridgeNote || day1Content?.bridgeNote,
                    enrollmentId: enrollment.id,
                    enrollment: enrollment,
                    sprintId: targetSprint.id,
                    sprint: targetSprint,
                    taskInputs: effectiveInputs,
                    answers: effectiveInputs,
                    isPreview: false,
                    returnToPreviewUrl: undefined,
                    redirectToDaySuccess: true,
                    ...(preselectedTier ? { selectedTier: preselectedTier } : {})
                };

                navigate('/participant/day-success', { state: daySuccessState, replace: true });
            } else {
                setShowLockModal(false);
                navigate('/dashboard', { replace: true });
            }
        } catch (error: any) {
            isNavigatingToSuccessRef.current = false;
            console.error("Login error:", error);
            if (error.code === 'auth/wrong-password' || error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential') {
                setAuthError("Incorrect email or password.");
            } else if (error.code === 'auth/too-many-requests') {
                setAuthError("Too many attempts. Please wait a few minutes before trying again.");
            } else {
                setAuthError("Login failed. Please check your credentials.");
            }
        } finally {
            setIsSubmittingAuth(false);
        }
    };

    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    useEffect(() => {
        if (!sprintId) return;
        
        console.log("[SprintPreview] Initializing subscription or loading static fallback for sprint ID:", sprintId);
        
        const processSprint = (data: any) => {
            const targetSource = data || location.state?.sprint;
            if (!targetSource) return null;
            const approvedDailyContent = (Array.isArray(targetSource.dailyContent) && targetSource.dailyContent.length > 0)
                ? targetSource.dailyContent
                : (Array.isArray(targetSource.pendingChanges?.dailyContent) ? targetSource.pendingChanges.dailyContent : []);

            return {
                ...targetSource,
                dailyContent: approvedDailyContent.map((c: any) => ({
                    ...c,
                    taskPrompts: (c as any).taskPrompts || [c.taskPrompt || '']
                })),
                duration: targetSource.duration || targetSource.pendingChanges?.duration || 0,
                outcomes: Array.isArray(targetSource.outcomes) ? targetSource.outcomes : (Array.isArray(targetSource.pendingChanges?.outcomes) ? targetSource.pendingChanges.outcomes : []),
                forWho: Array.isArray(targetSource.forWho) ? targetSource.forWho : (Array.isArray(targetSource.pendingChanges?.forWho) ? targetSource.pendingChanges.forWho : []),
                notForWho: Array.isArray(targetSource.notForWho) ? targetSource.notForWho : (Array.isArray(targetSource.pendingChanges?.notForWho) ? targetSource.pendingChanges.notForWho : []),
                methodSnapshot: Array.isArray(targetSource.methodSnapshot) ? targetSource.methodSnapshot : (Array.isArray(targetSource.pendingChanges?.methodSnapshot) ? targetSource.pendingChanges.methodSnapshot : []),
                dynamicSections: Array.isArray(targetSource.dynamicSections) ? targetSource.dynamicSections : (Array.isArray(targetSource.pendingChanges?.dynamicSections) ? targetSource.pendingChanges.dynamicSections : [])
            };
        };

        let active = true;

        if (location.state?.sprint) {
            const initialProcessed = processSprint(location.state.sprint);
            if (initialProcessed) {
                setSprint(initialProcessed);
                setLoadingSprint(false);
            }
        }

        sprintService.getSprintById(sprintId)
            .then((data: any) => {
                if (!active) return;
                const processed = processSprint(data);
                if (processed) {
                    console.log("[SprintPreview] Successfully processed static sprint data:", processed.id);
                    setSprint(processed);
                    if (sprintId) {
                        sprintAnalyticsService.trackPreviewStart(sprintId, user?.id, { title: processed.title });
                    }
                }
                setLoadingSprint(false);
            })
            .catch((err: any) => {
                console.error("[SprintPreview] Error fetching static sprint data:", err);
                setLoadingSprint(false);
            });

        // Also subscribe for realtime updates, wrapping in try/catch to avoid crash if permissions are missing
        let unsubscribe = () => {};
        try {
            unsubscribe = sprintService.subscribeToSprint(sprintId, (data) => {
                if (!active) return;
                const processed = processSprint(data);
                if (processed) {
                    console.log("[SprintPreview] Received realtime sprint details snapshot updates.");
                    setSprint(processed);
                }
                setLoadingSprint(false);
            });
        } catch (err) {
            console.error("[SprintPreview] Realtime subscription failed (usually expected for guest users):", err);
        }

        return () => {
            active = false;
            unsubscribe();
        };
    }, [sprintId, location.state?.sprint]);

    // Sync Horizontal Scroll Container offset on activeTaskIndex changes
    useEffect(() => {
        if (previewStepsContainerRef.current) {
            const container = previewStepsContainerRef.current;
            const cards = container.querySelectorAll('.action-step-card-item');
            const targetCard = cards[activeTaskIndex] as HTMLElement;
            if (targetCard) {
                isScrollingInternal.current = true;
                container.scrollTo({
                    left: targetCard.offsetLeft - container.offsetLeft,
                    behavior: 'smooth'
                });
                const timer = setTimeout(() => {
                    isScrollingInternal.current = false;
                }, 500);
                return () => clearTimeout(timer);
            }
        }
    }, [activeTaskIndex]);

    const handlePreviewScroll = () => {
        if (isScrollingInternal.current) return;
        if (previewStepsContainerRef.current) {
            const container = previewStepsContainerRef.current;
            const scrollLeft = container.scrollLeft;
            const cardWidth = container.clientWidth;
            if (cardWidth > 0) {
                const index = Math.round(scrollLeft / cardWidth);
                const activePrompts = day1Content?.taskPrompts?.filter(p => p && p.trim()) || (day1Content?.taskPrompt ? [day1Content.taskPrompt] : []);
                if (index >= 0 && index < activePrompts.length && index !== activeTaskIndex) {
                    setActiveTaskIndex(index);
                }
            }
        }
    };

    const isStepVisible = (stepIndex: number): boolean => {
        return isStepVisibleForSprint(
            stepIndex,
            day1Content,
            taskInputs,
            Array.isArray(sprint?.dailyContent) ? sprint.dailyContent : undefined,
            undefined,
            sprint?.id
        );
    };

    const getNextVisibleStepIndex = (currentIndex: number): number => {
        if (!day1Content || !day1Content.taskPrompts) return currentIndex;
        for (let i = currentIndex + 1; i < day1Content.taskPrompts.length; i++) {
            if (isStepVisible(i)) {
                return i;
            }
        }
        return -1;
    };

    const getPrevVisibleStepIndex = (currentIndex: number): number => {
        if (!day1Content || !day1Content.taskPrompts) return currentIndex;
        for (let i = currentIndex - 1; i >= 0; i--) {
            if (isStepVisible(i)) {
                return i;
            }
        }
        return -1;
    };

    const getTotalVisibleStepsCount = (): number => {
        if (!day1Content || !day1Content.taskPrompts) return 1;
        return day1Content.taskPrompts.filter((_, idx) => isStepVisible(idx)).length;
    };

    const getFirstVisibleStepIndex = (): number => {
        if (!day1Content || !day1Content.taskPrompts) return 0;
        for (let i = 0; i < day1Content.taskPrompts.length; i++) {
            if (isStepVisible(i)) return i;
        }
        return 0;
    };

    const getVisibleStepIndexOrder = (currentIndex: number): number => {
        if (!day1Content || !day1Content.taskPrompts) return 0;
        let order = 0;
        for (let i = 0; i <= currentIndex; i++) {
            if (isStepVisible(i)) {
                order++;
            }
        }
        return order;
    };

    const getRemainingVisibleStepsCount = (currentIndex: number): number => {
        if (!day1Content || !day1Content.taskPrompts) return 0;
        let count = 0;
        for (let i = currentIndex + 1; i < day1Content.taskPrompts.length; i++) {
            if (isStepVisible(i)) {
                count++;
            }
        }
        return count;
    };

    useEffect(() => {
        if (day1Content?.taskPrompts && day1Content.taskPrompts.length > 0) {
            if (!isStepVisible(activeTaskIndex)) {
                const nextVis = getNextVisibleStepIndex(activeTaskIndex);
                if (nextVis !== -1) {
                    setActiveTaskIndex(nextVis);
                } else {
                    const prevVis = getPrevVisibleStepIndex(activeTaskIndex);
                    if (prevVis !== -1) {
                        setActiveTaskIndex(prevVis);
                    } else {
                        setActiveTaskIndex(0);
                    }
                }
            }
        }
    }, [taskInputs, activeTaskIndex, day1Content]);

    const getLinkedTagsForStep = (
        stepIndex: number,
        overrideInputs?: string[],
        visited?: Set<string>,
        overrideDayContent?: any
    ): string[] => {
        const dc = overrideDayContent || day1Content;
        if (!dc) return [];
        const dcDay = Number(dc.day || previewDay || 1);
        const visitKey = `${dcDay}:${stepIndex}`;
        const nextVisited = visited ? new Set(visited) : new Set<string>();
        if (nextVisited.has(visitKey)) return [];
        nextVisited.add(visitKey);

        const effectiveInputs =
            overrideDayContent && dcDay !== Number(day1Content?.day || previewDay || 1)
                ? ((sprint as any)?.enrollment?.progress?.find((p: any) => Number(p.day) === dcDay)?.answers || allDayInputs[dcDay] || [])
                : (overrideInputs || taskInputs);
        const targetStepType = getStepInputType(dc, stepIndex, effectiveInputs, sprint?.dailyContent);
        if (!overrideDayContent && (targetStepType === 'none' || targetStepType === 'mark' || targetStepType === 'note')) {
            return [];
        }

        const allTags: string[] = [];

        const parseAnswerValues = (
            val: any,
            srcType: string,
            srcDc?: any,
            srcStepIdx?: number
        ): string[] => {
            if (!val) return [];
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
                            const isEditOnlyPoll = Boolean(
                                srcDc &&
                                typeof srcStepIdx === 'number' &&
                                srcDc.taskPollEditable?.[srcStepIdx]
                            );
                            if (!isEditOnlyPoll) {
                                if (typeof parsed.choice === 'string' && parsed.choice) res.push(parsed.choice.trim());
                                if (Array.isArray(parsed.choices)) res.push(...parsed.choices.map((c: any) => String(c).trim()).filter(Boolean));
                                if (Array.isArray(parsed.selectedChoices)) res.push(...parsed.selectedChoices.map((c: any) => String(c).trim()).filter(Boolean));
                                if (typeof parsed.text === 'string' && parsed.text && res.length === 0) res.push(parsed.text.trim());
                                if (typeof parsed.answer === 'string' && parsed.answer && res.length === 0) res.push(parsed.answer.trim());
                                if (res.length > 0) return Array.from(new Set(res));
                            }
                            if (parsed.optionEdits && typeof parsed.optionEdits === 'object' && Object.keys(parsed.optionEdits).length > 0) {
                                if (srcDc && typeof srcStepIdx === 'number') {
                                    const editsMap = parsed.optionEdits as Record<string, string>;
                                    const upstream = getLinkedTagsForStep(srcStepIdx, undefined, nextVisited, srcDc);
                                    const configured = getAllStepPollOptions(srcDc, srcStepIdx, effectiveInputs, sprint?.dailyContent);
                                    const merged = Array.from(new Set([...upstream, ...configured])).filter(Boolean);
                                    if (merged.length > 0) {
                                        return merged.map((opt) => (editsMap[opt] || opt).trim()).filter(Boolean);
                                    }
                                }
                                return Object.values(parsed.optionEdits).map((s: any) => String(s).trim()).filter(Boolean);
                            }
                            if (parsed.optionLabels && typeof parsed.optionLabels === 'object') {
                                return Object.keys(parsed.optionLabels).map((s: any) => String(s).trim()).filter(Boolean);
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
                if (srcType === 'tags' || srcType.includes('tags')) {
                    return trimmed.split(',').map(s => s.trim()).filter(Boolean);
                }
                return [trimmed];
            }
            if (Array.isArray(val)) {
                return val.map((s: any) => String(s).trim()).filter(Boolean);
            }
            return [];
        };

        // 1. Check if taskLinkedSources tells us which steps are explicitly linked
        if (Array.isArray(dc.taskLinkedSources?.[stepIndex]) && dc.taskLinkedSources[stepIndex].length > 0) {
            const sources = dc.taskLinkedSources[stepIndex];
            sources.forEach((srcIndex: number) => {
                if (typeof srcIndex !== 'number') return;
                if (srcIndex >= 0) {
                    const rawSrcType = dc.taskInputTypes?.[srcIndex];
                    const srcType = getStepInputType(dc, srcIndex, effectiveInputs, sprint?.dailyContent);
                    if (isStepOrSubStepPoll(rawSrcType) || srcType === "poll" || srcType === "tags" || srcType.includes("tags") || srcType === "dual") {
                        const val = effectiveInputs && effectiveInputs[srcIndex];
                        if (val) {
                            allTags.push(...parseAnswerValues(val, srcType, dc, srcIndex));
                        } else {
                            const configuredOpts = getAllStepPollOptions(dc, srcIndex, effectiveInputs, sprint?.dailyContent);
                            if (configuredOpts.length > 0) {
                                allTags.push(...configuredOpts);
                            }
                        }
                    }
                } else {
                    // Cross-day link!
                    const absVal = Math.abs(srcIndex);
                    const targetDay = Math.floor(absVal / 100);
                    const targetStepIdx = absVal % 100;

                    const targetProgress = (sprint as any)?.enrollment?.progress?.find((p: any) => Number(p.day) === targetDay);
                    const targetDayContent = Array.isArray(sprint?.dailyContent)
                        ? sprint.dailyContent.find((ddc) => Number(ddc.day) === targetDay)
                        : undefined;

                    if (targetDayContent) {
                        const rawTargetType = targetDayContent.taskInputTypes?.[targetStepIdx];
                        const targetType = getStepInputType(targetDayContent, targetStepIdx, effectiveInputs, sprint?.dailyContent);
                        if (isStepOrSubStepPoll(rawTargetType) || targetType === "poll" || targetType === "tags" || targetType.includes("tags") || targetType === "dual") {
                            const val = targetProgress?.answers?.[targetStepIdx] || allDayInputs[targetDay]?.[targetStepIdx];
                            if (val) {
                                allTags.push(...parseAnswerValues(val, targetType, targetDayContent, targetStepIdx));
                            } else {
                                const configuredOpts = getAllStepPollOptions(targetDayContent, targetStepIdx, effectiveInputs, sprint?.dailyContent);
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
        const pollLinkRaw = dc.taskPollOptionLinks?.[stepIndex];
        if (pollLinkRaw) {
            const pollLinkInfo = parsePollLinkInfo(pollLinkRaw);
            if (pollLinkInfo && pollLinkInfo.targetPollIdx >= 0) {
                const tIdx = pollLinkInfo.targetPollIdx;
                const srcType = getStepInputType(dc, tIdx, effectiveInputs, sprint?.dailyContent);
                const val = effectiveInputs && effectiveInputs[tIdx];
                if (val) {
                    allTags.push(...parseAnswerValues(val, srcType, dc, tIdx));
                } else {
                    const configuredOpts = getAllStepPollOptions(dc, tIdx, effectiveInputs, sprint?.dailyContent);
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

        // 3. Check taskLinkedToNext (if previous step was explicitly linked to feed into this step)
        if (stepIndex > 0 && dc.taskLinkedToNext?.[stepIndex - 1] === true) {
            const prevIdx = stepIndex - 1;
            const rawSrcType = dc.taskInputTypes?.[prevIdx];
            const srcType = getStepInputType(dc, prevIdx, effectiveInputs, sprint?.dailyContent);
            if (isStepOrSubStepPoll(rawSrcType) || srcType === "poll" || srcType === "tags" || srcType.includes("tags") || srcType === "dual") {
                const val = effectiveInputs && effectiveInputs[prevIdx];
                if (val) {
                    allTags.push(...parseAnswerValues(val, srcType, dc, prevIdx));
                } else {
                    const configuredOpts = getAllStepPollOptions(dc, prevIdx, effectiveInputs, sprint?.dailyContent);
                    if (configuredOpts.length > 0) {
                        allTags.push(...configuredOpts);
                    }
                }
                if (allTags.length > 0) {
                    return Array.from(new Set(allTags)).filter(Boolean);
                }
            }
        }

        // 4. Check explicit placeholders configured directly inside taskPollOptions (e.g. ["{Step 2}", "Option A"] or "{D1 Step 2}")
        const pollOptsRaw = dc.taskPollOptions?.[stepIndex];
        if (typeof pollOptsRaw === 'string' && /\{[^{}]+\}/.test(pollOptsRaw)) {
            const regex = /\{(?:\s*[dDmM](?:ay|ove)?\s*(\d+)\s+)?\s*[sS]?tep\s*(\d+)?(?:\s*[oO][pP]\s*(\d+))?(?:\s*(list|normal|hide|sentence|disconnect|main|h|s|l|n|d|m))?\}/gi;
            let match: RegExpExecArray | null;
            let lastStepNum = 1;
            while ((match = regex.exec(pollOptsRaw)) !== null) {
                const dNum = match[1] ? parseInt(match[1], 10) : dcDay;
                const sNum = match[2] ? parseInt(match[2], 10) : lastStepNum;
                if (match[2]) lastStepNum = sNum;
                const targetStepIdx = sNum - 1;

                if (dNum === dcDay) {
                    const srcType = getStepInputType(dc, targetStepIdx, effectiveInputs, sprint?.dailyContent);
                    const val = effectiveInputs && effectiveInputs[targetStepIdx];
                    if (val) {
                        allTags.push(...parseAnswerValues(val, srcType, dc, targetStepIdx));
                    } else {
                        const configuredOpts = getAllStepPollOptions(dc, targetStepIdx, effectiveInputs, sprint?.dailyContent);
                        if (configuredOpts.length > 0) {
                            allTags.push(...configuredOpts);
                        }
                    }
                } else {
                    const targetProgress = (sprint as any)?.enrollment?.progress?.find((p: any) => Number(p.day) === dNum);
                    const targetDayContent = Array.isArray(sprint?.dailyContent)
                        ? sprint.dailyContent.find((ddc: any) => Number(ddc.day) === dNum)
                        : undefined;
                    if (targetDayContent) {
                        const targetType = getStepInputType(targetDayContent, targetStepIdx, effectiveInputs, sprint?.dailyContent);
                        const val = targetProgress?.answers?.[targetStepIdx] || allDayInputs[dNum]?.[targetStepIdx];
                        if (val) {
                            allTags.push(...parseAnswerValues(val, targetType, targetDayContent, targetStepIdx));
                        } else {
                            const configuredOpts = getAllStepPollOptions(targetDayContent, targetStepIdx, effectiveInputs, sprint?.dailyContent);
                            if (configuredOpts.length > 0) {
                                allTags.push(...configuredOpts);
                            }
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

    const propagatePollEditToLinkedSources = (
        pollStepIndex: number,
        oldText: string,
        newText: string,
        originalRawKey?: string
    ) => {
        if (!day1Content) return;
        const currentDayNum = Number(day1Content.day || previewDay || 1);

        const getDayDc = (dayNum: number) =>
            dayNum === currentDayNum
                ? day1Content
                : Array.isArray(sprint?.dailyContent)
                    ? sprint.dailyContent.find((dc: any) => Number(dc.day) === dayNum)
                    : undefined;

        const getDirectSources = (dc: any, sIdx: number): Array<{ day: number; stepIdx: number }> => {
            if (!dc) return [];
            const dcDay = Number(dc.day || currentDayNum);
            const targets: Array<{ day: number; stepIdx: number }> = [];

            if (Array.isArray(dc.taskLinkedSources?.[sIdx])) {
                dc.taskLinkedSources[sIdx].forEach((srcIndex: number) => {
                    if (typeof srcIndex !== 'number') return;
                    if (srcIndex >= 0) {
                        targets.push({ day: dcDay, stepIdx: srcIndex });
                    } else {
                        const absVal = Math.abs(srcIndex);
                        targets.push({ day: Math.floor(absVal / 100), stepIdx: absVal % 100 });
                    }
                });
            }

            const pollLinkRaw = dc.taskPollOptionLinks?.[sIdx];
            if (pollLinkRaw) {
                const info = parsePollLinkInfo(pollLinkRaw);
                if (info && info.targetPollIdx >= 0) {
                    targets.push({ day: dcDay, stepIdx: info.targetPollIdx });
                }
            }

            if (sIdx > 0 && dc.taskLinkedToNext?.[sIdx - 1] === true) {
                targets.push({ day: dcDay, stepIdx: sIdx - 1 });
            }

            const pollOptsRaw = dc.taskPollOptions?.[sIdx];
            if (typeof pollOptsRaw === 'string' && /\{[^{}]+\}/.test(pollOptsRaw)) {
                const regex = /\{(?:\s*[dDmM](?:ay|ove)?\s*(\d+)\s+)?\s*[sS]?tep\s*(\d+)?(?:\s*[oO][pP]\s*(\d+))?(?:\s*(list|normal|hide|sentence|disconnect|main|h|s|l|n|d|m))?\}/gi;
                let match: RegExpExecArray | null;
                let lastStepNum = 1;
                while ((match = regex.exec(pollOptsRaw)) !== null) {
                    const dNum = match[1] ? parseInt(match[1], 10) : dcDay;
                    const sNum = match[2] ? parseInt(match[2], 10) : lastStepNum;
                    if (match[2]) lastStepNum = sNum;
                    if (sNum >= 1) {
                        targets.push({ day: dNum, stepIdx: sNum - 1 });
                    }
                }
            }

            return targets;
        };

        const tryReplaceVal = (curVal: string | undefined): string | null => {
            let updated = replaceOptionInLinkedSourceAnswer(curVal, oldText, newText);
            if (updated === null && originalRawKey && originalRawKey !== oldText) {
                updated = replaceOptionInLinkedSourceAnswer(curVal, originalRawKey, newText);
            }
            return updated;
        };

        const visited = new Set<string>([`${currentDayNum}:${pollStepIndex}`]);
        const queue: Array<{ day: number; stepIdx: number }> = [{ day: currentDayNum, stepIdx: pollStepIndex }];
        const upstreamTargets: Array<{ day: number; stepIdx: number }> = [];

        while (queue.length > 0) {
            const curr = queue.shift()!;
            const currDc = getDayDc(curr.day);
            const directSources = getDirectSources(currDc, curr.stepIdx);
            for (const target of directSources) {
                if (target.stepIdx < 0) continue;
                const key = `${target.day}:${target.stepIdx}`;
                if (!visited.has(key)) {
                    visited.add(key);
                    upstreamTargets.push(target);
                    queue.push(target);
                }
            }
        }

        if (upstreamTargets.length === 0) return;

        const sameDayIndices = new Set<number>(
            upstreamTargets.filter((t) => t.day === currentDayNum).map((t) => t.stepIdx)
        );

        const stepCount = Math.max(
            day1Content.taskPrompts?.length || 0,
            day1Content.taskInputTypes?.length || 0,
            taskInputs.length
        );
        for (let k = 0; k < stepCount; k++) {
            if (k === pollStepIndex || sameDayIndices.has(k)) continue;
            const srcs = getDirectSources(day1Content, k);
            if (srcs.some((s) => (s.day === currentDayNum && (s.stepIdx === pollStepIndex || sameDayIndices.has(s.stepIdx))) || upstreamTargets.some((u) => u.day === s.day && u.stepIdx === s.stepIdx))) {
                sameDayIndices.add(k);
            }
        }

        if (sameDayIndices.size > 0) {
            setTaskInputs((prev) => {
                let changed = false;
                const next = [...prev];
                sameDayIndices.forEach((idx) => {
                    const updated = tryReplaceVal(next[idx]);
                    if (updated !== null && updated !== next[idx]) {
                        next[idx] = updated;
                        changed = true;
                    }
                });
                return changed ? next : prev;
            });
        }

        const crossDayByDay = new Map<number, Set<number>>();
        upstreamTargets.forEach((t) => {
            if (t.day !== currentDayNum) {
                if (!crossDayByDay.has(t.day)) crossDayByDay.set(t.day, new Set());
                crossDayByDay.get(t.day)!.add(t.stepIdx);
            }
        });

        if (crossDayByDay.size > 0) {
            setAllDayInputs((prev) => {
                let changed = false;
                const next = { ...prev };
                crossDayByDay.forEach((stepSet, targetDay) => {
                    const dayArr = Array.isArray(next[targetDay]) ? [...next[targetDay]] : [];
                    let dayChanged = false;
                    stepSet.forEach((sIdx) => {
                        const updated = tryReplaceVal(dayArr[sIdx]);
                        if (updated !== null && updated !== dayArr[sIdx]) {
                            dayArr[sIdx] = updated;
                            dayChanged = true;
                        }
                    });
                    if (dayChanged) {
                        next[targetDay] = dayArr;
                        changed = true;
                    }
                });
                if (changed) {
                    const sId = sprint?.id || sprintId;
                    if (sId) {
                        try {
                            localStorage.setItem(`preview_all_inputs_${sId}`, JSON.stringify(next));
                        } catch (e) {}
                    }
                    return next;
                }
                return prev;
            });

            if ((sprint as any)?.enrollment?.progress) {
                setSprint((prevSprint: any) => {
                    if (!prevSprint?.enrollment?.progress) return prevSprint;
                    let didChange = false;
                    const nextProgress = prevSprint.enrollment.progress.map((p: any) => {
                        const stepSet = crossDayByDay.get(Number(p.day));
                        if (!stepSet || !Array.isArray(p.answers)) return p;
                        let pChanged = false;
                        const nextAnswers = [...p.answers];
                        stepSet.forEach((sIdx) => {
                            const updated = tryReplaceVal(nextAnswers[sIdx]);
                            if (updated !== null && updated !== nextAnswers[sIdx]) {
                                nextAnswers[sIdx] = updated;
                                pChanged = true;
                            }
                        });
                        if (!pChanged) return p;
                        didChange = true;
                        return { ...p, answers: nextAnswers };
                    });
                    if (!didChange) return prevSprint;
                    return {
                        ...prevSprint,
                        enrollment: {
                            ...prevSprint.enrollment,
                            progress: nextProgress,
                        },
                    };
                });
            }
        }
    };

    const extractYouTubeId = (url: string): string | null => {
        if (!url) return null;
        const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
        const match = url.match(regExp);
        return (match && match[2].length === 11) ? match[2] : null;
    };

    const parseTimeToSeconds = (timeStr?: string | number | null): number => {
        if (timeStr === undefined || timeStr === null || timeStr === '') return 0;
        if (typeof timeStr === 'number') return timeStr;
        const parts = String(timeStr).split(':');
        if (parts.length === 2) {
            return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
        }
        return parseInt(String(timeStr), 10) || 0;
    };

    const getLinkedItemsForTarget = (linkId: string | null | undefined): string[] => {
        if (!linkId || typeof linkId !== 'string') return [];
        try {
            if (linkId.startsWith('step')) {
                if (linkId.includes(':poll')) {
                    const parts = linkId.split(':');
                    const stepIdx = parseInt(parts[0].replace('step', ''), 10);
                    const optNum = parseInt(parts[1].replace('poll ', ''), 10);
                    const options = getAllStepPollOptions(day1Content, stepIdx, taskInputs, sprint?.dailyContent);
                    const chosenOpt = options[optNum - 1];
                    return chosenOpt ? [chosenOpt] : [`Option ${optNum}`];
                }
                if (linkId.includes(':tag')) {
                    const parts = linkId.split(':');
                    const stepIdx = parseInt(parts[0].replace('step', ''), 10);
                    const tagNum = parseInt(parts[1].replace('tag ', ''), 10);
                    const tagOpts = (day1Content as any)?.taskTags?.[stepIdx] || (day1Content as any)?.taskInputCustomTags?.[stepIdx] || [];
                    if (Array.isArray(tagOpts) && tagOpts[tagNum - 1]) return [tagOpts[tagNum - 1]];
                    return [`Tag ${tagNum}`];
                }
                const stepIdx = parseInt(linkId.replace('step', ''), 10);
                if (!isNaN(stepIdx)) {
                    const val = (taskInputs && taskInputs[stepIdx]) || allDayInputs[previewDay]?.[stepIdx];
                    if (val) {
                        if (typeof val === 'string') {
                            const trimmed = val.trim();
                            if (trimmed.startsWith('[')) {
                                try {
                                    const parsed = JSON.parse(trimmed);
                                    if (Array.isArray(parsed) && parsed.length > 0) {
                                        return parsed.map((s: any) => String(s).trim()).filter(Boolean);
                                    }
                                } catch (e) {}
                            }
                            if (trimmed.startsWith('{')) {
                                try {
                                    const parsed = JSON.parse(trimmed);
                                    if (parsed && typeof parsed === 'object') {
                                        const choices: string[] = [];
                                        if (Array.isArray(parsed.choices)) choices.push(...parsed.choices.map((c: any) => String(c).trim()).filter(Boolean));
                                        if (Array.isArray(parsed.selectedChoices)) choices.push(...parsed.selectedChoices.map((c: any) => String(c).trim()).filter(Boolean));
                                        if (typeof parsed.choice === 'string' && parsed.choice) choices.push(parsed.choice.trim());
                                        if (choices.length > 0) return Array.from(new Set(choices));
                                        if (!('optionLabels' in parsed) && !('optionEdits' in parsed) && !('choice' in parsed) && !('selectedChoices' in parsed)) {
                                            const vals = Object.values(parsed).filter((v: any) => v && typeof v !== 'object').map((v: any) => String(v).trim()).filter(Boolean);
                                            if (vals.length > 0) return vals;
                                        }
                                    }
                                } catch (e) {}
                            }
                            if (trimmed.includes(',')) {
                                const parts = trimmed.split(',').map((s: string) => s.trim()).filter(Boolean);
                                if (parts.length > 0) return parts;
                            }
                            if (trimmed.length > 0) return [trimmed];
                        } else if (Array.isArray(val)) {
                            return (val as any[]).map((s: any) => String(s).trim()).filter(Boolean);
                        }
                    }
                    const configuredOpts = getAllStepPollOptions(day1Content, stepIdx, taskInputs, sprint?.dailyContent);
                    if (configuredOpts.length > 0) {
                        return configuredOpts;
                    }
                    return [`Step ${stepIdx + 1}`];
                }
            }
            if (linkId.startsWith('prev-')) {
                const parts = linkId.split('-');
                const prevDay = parseInt(parts[1], 10);
                const prevStepIdx = parseInt(parts[2], 10);
                const val = allDayInputs[prevDay]?.[prevStepIdx];
                if (val) {
                    if (typeof val === 'string') {
                        const trimmed = val.trim();
                        if (trimmed.startsWith('[')) {
                            try {
                                const parsed = JSON.parse(trimmed);
                                if (Array.isArray(parsed) && parsed.length > 0) return parsed.map((s: any) => String(s).trim()).filter(Boolean);
                            } catch (e) {}
                        }
                        if (trimmed.startsWith('{')) {
                            try {
                                const parsed = JSON.parse(trimmed);
                                if (parsed && typeof parsed === 'object') {
                                    const choices: string[] = [];
                                    if (Array.isArray(parsed.choices)) choices.push(...parsed.choices.map((c: any) => String(c).trim()).filter(Boolean));
                                    if (Array.isArray(parsed.selectedChoices)) choices.push(...parsed.selectedChoices.map((c: any) => String(c).trim()).filter(Boolean));
                                    if (typeof parsed.choice === 'string' && parsed.choice) choices.push(parsed.choice.trim());
                                    if (choices.length > 0) return Array.from(new Set(choices));
                                }
                            } catch (e) {}
                        }
                        if (trimmed.includes(',')) {
                            return trimmed.split(',').map(s => s.trim()).filter(Boolean);
                        }
                        return [trimmed];
                    } else if (Array.isArray(val)) {
                        return (val as any[]).map((s: any) => String(s).trim()).filter(Boolean);
                    }
                }
                const prevDC = Array.isArray(sprint?.dailyContent) ? sprint.dailyContent.find(c => c && Number(c.day) === prevDay) : null;
                if (prevDC) {
                    const configuredOpts = getAllStepPollOptions(prevDC, prevStepIdx, taskInputs, sprint?.dailyContent);
                    if (configuredOpts.length > 0) return configuredOpts;
                    const opt = prevDC.taskPrompts?.[prevStepIdx];
                    if (opt) return [opt];
                }
                return [`Move ${prevDay} Step ${prevStepIdx + 1}`];
            }
        } catch (e) {
            console.warn('Error extracting linked items:', e);
        }
        return [];
    };

    const getResolvedMultiTextFields = (stepIndex: number): Array<{
        id: string;
        label: string;
        rawLabel: string;
        isLinked: boolean;
        linkId?: string | null;
        signals: string[];
        tags: string[];
        sourceIndex: number;
    }> => {
        if (!day1Content) return [];
        const type = getStepInputType(day1Content, stepIndex, taskInputs, sprint?.dailyContent);
        const isText = type === "text" || type === "" || type === "undefined";
        if (!isText) return [];

        const rawLabels = day1Content.taskMultiTextLabels?.[stepIndex] || [];
        const links = day1Content.taskMultiTextLinks?.[stepIndex] || [];
        const signalsList = day1Content.taskMultiTextSignals?.[stepIndex] || [];
        const tagsList = day1Content.taskMultiTextTags?.[stepIndex] || [];
        const maxCount = Math.max(rawLabels.length, links.length, signalsList.length, tagsList.length);
        if (maxCount === 0) return [];

        const fields: Array<{
            id: string;
            label: string;
            rawLabel: string;
            isLinked: boolean;
            linkId?: string | null;
            signals: string[];
            tags: string[];
            sourceIndex: number;
        }> = [];

        for (let idx = 0; idx < maxCount; idx++) {
            const rawLbl = rawLabels[idx] || `Field ${idx + 1}`;
            const linkedTarget = links[idx];
            const rawSigs: any = signalsList[idx];
            let sigs: string[] = [];
            if (Array.isArray(rawSigs)) {
                sigs = rawSigs.filter((s: any) => s && String(s).trim().length > 0).map(String);
            } else if (typeof rawSigs === 'string' && rawSigs.trim().length > 0) {
                try {
                    const parsed = JSON.parse(rawSigs);
                    sigs = Array.isArray(parsed) ? parsed.filter((s: any) => s && String(s).trim().length > 0).map(String) : [rawSigs.trim()];
                } catch {
                    sigs = rawSigs.split(',').map((s: string) => s.trim()).filter(Boolean);
                }
            }

            const rawTgs: any = tagsList[idx];
            let tgs: string[] = [];
            if (Array.isArray(rawTgs)) {
                tgs = rawTgs.filter((t: any) => t && String(t).trim().length > 0).map(String);
            } else if (typeof rawTgs === 'string' && rawTgs.trim().length > 0) {
                try {
                    const parsed = JSON.parse(rawTgs);
                    tgs = Array.isArray(parsed) ? parsed.filter((t: any) => t && String(t).trim().length > 0).map(String) : [rawTgs.trim()];
                } catch {
                    tgs = rawTgs.split(',').map((t: string) => t.trim()).filter(Boolean);
                }
            }

            if (linkedTarget) {
                const linkedItems = getLinkedItemsForTarget(linkedTarget);
                if (linkedItems.length > 0) {
                    linkedItems.forEach((itemLabel, itemIdx) => {
                        fields.push({
                            id: `${idx}_${itemIdx}_${itemLabel}`,
                            label: itemLabel,
                            rawLabel: rawLbl,
                            isLinked: true,
                            linkId: linkedTarget,
                            signals: sigs,
                            tags: tgs,
                            sourceIndex: idx,
                        });
                    });
                } else {
                    const resolvedSingleLabel = resolveLinkedMultiTextLabel(linkedTarget, rawLbl);
                    fields.push({
                        id: `${idx}_0_${resolvedSingleLabel}`,
                        label: resolvedSingleLabel,
                        rawLabel: rawLbl,
                        isLinked: true,
                        linkId: linkedTarget,
                        signals: sigs,
                        tags: tgs,
                        sourceIndex: idx,
                    });
                }
            } else {
                fields.push({
                    id: `${idx}_${rawLbl}`,
                    label: rawLbl,
                    rawLabel: rawLbl,
                    isLinked: false,
                    linkId: null,
                    signals: sigs,
                    tags: tgs,
                    sourceIndex: idx,
                });
            }
        }

        return fields;
    };

    const isMultiTextStep = (stepIndex: number): boolean => {
        return getResolvedMultiTextFields(stepIndex).length > 0;
    };

    const hasValidTagList = (val: any): boolean => {
        if (Array.isArray(val)) return val.some((v) => String(v || "").trim().length > 0);
        if (typeof val === "string") {
            const t = val.trim();
            if (!t || t === "[]" || t === "{}") return false;
            if (t.startsWith("[")) {
                try {
                    const parsed = JSON.parse(t);
                    return Array.isArray(parsed) && parsed.some((v) => String(v || "").trim().length > 0);
                } catch (e) {
                    return false;
                }
            }
            return t.length > 0;
        }
        return false;
    };

    const isLinkedTagsObjectAnswer = (val: any): boolean => {
        if (typeof val !== "string") return false;
        const trimmed = val.trim();
        if (!trimmed.startsWith("{")) return false;
        try {
            const parsed = JSON.parse(trimmed);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
            if (
                "choice" in parsed ||
                "choices" in parsed ||
                "selectedChoices" in parsed ||
                "optionLabels" in parsed ||
                "optionEdits" in parsed ||
                "addTagActive" in parsed ||
                "addedTags" in parsed ||
                "text" in parsed
            ) {
                return false;
            }
            const vals = Object.values(parsed);
            return vals.some(
                (v) =>
                    Array.isArray(v) ||
                    (typeof v === "string" && v.trim().startsWith("[") && v.trim().endsWith("]"))
            );
        } catch (e) {
            return false;
        }
    };

    const parseLinkedTagAnswers = (raw: any): Record<string, string> => {
        if (!raw || typeof raw !== "string") return {};
        const trimmed = raw.trim();
        if (!trimmed.startsWith("{")) return {};
        try {
            const parsed = JSON.parse(trimmed);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
            if (
                "choice" in parsed ||
                "choices" in parsed ||
                "selectedChoices" in parsed ||
                "optionLabels" in parsed ||
                "optionEdits" in parsed ||
                "addTagActive" in parsed ||
                "addedTags" in parsed ||
                "text" in parsed
            ) {
                return {};
            }
            const result: Record<string, string> = {};
            Object.entries(parsed).forEach(([k, v]) => {
                if (Array.isArray(v)) {
                    result[k] = JSON.stringify(v);
                } else if (typeof v === "string") {
                    result[k] = v;
                }
            });
            return result;
        } catch (e) {
            return {};
        }
    };

    const isLinkedTextStep = (stepIndex: number): boolean => {
        if (!day1Content) return false;
        const stepType = getStepInputType(day1Content, stepIndex, taskInputs, sprint?.dailyContent);
        const isTextType = !stepType || stepType === "text" || stepType === "undefined";
        if (!isTextType || isMultiTextStep(stepIndex)) return false;
        if (day1Content?.taskSpread?.[stepIndex] === true) return false;
        const tags = getLinkedTagsForStep(stepIndex);
        return tags.length > 0;
    };

    const isLinkedTagsStep = (stepIndex: number): boolean => {
        if (!day1Content) return false;
        const stepType = getStepInputType(day1Content, stepIndex, taskInputs, sprint?.dailyContent);
        if (stepType !== "tags") return false;
        // When Tag Spread is explicitly ON, spread all linked tags directly into TagInput as editable chips
        if (day1Content?.taskSpread?.[stepIndex] === true) return false;
        const tags = getLinkedTagsForStep(stepIndex);
        return tags.length >= 2;
    };

    const isStepCompletedForIndex = (i: number): boolean => {
        if (!day1Content) return false;
        if (isDayCompleted) return true;
        const effectiveInputType = getStepInputType(day1Content, i, taskInputs, sprint?.dailyContent);
        const val = taskInputs[i];
        if (effectiveInputType === "note" || effectiveInputType === "none") return true;
        if (isMainActiveForStep(i, day1Content, sprint?.dailyContent)) {
            const parsed = parseDualInputState(val);
            return Boolean(parsed.choice || (parsed.selectedChoices && parsed.selectedChoices.length > 0) || (parsed.text && parsed.text.trim().length > 0) || (val && val.trim().length > 0));
        }
        if (effectiveInputType === "mark") {
            return val === "Completed" || val === "Skipped";
        }
        if (!val) return false;
        if (effectiveInputType === "dual") {
            const parsed = parseDualInputState(val);
            return Boolean((parsed.selectedChoices && parsed.selectedChoices.length > 0) || parsed.choice || (parsed.text && parsed.text.trim().length > 0));
        }
        if (effectiveInputType === "tags" || effectiveInputType === "poll") {
            if (isLinkedTagsStep(i)) {
                const linkedTags = getLinkedTagsForStep(i);
                const parsedAnswers = parseLinkedTagAnswers(val);
                return linkedTags.every((t) => hasValidTagList(parsedAnswers[t]));
            }
            if (val === "[]" || val.trim() === "") return false;
            try {
                if (val.trim().startsWith("[")) {
                    const parsed = JSON.parse(val);
                    return Array.isArray(parsed) && parsed.length > 0;
                }
                if (val.trim().startsWith("{")) {
                    const parsed = parseDualInputState(val);
                    const hasClassif = Boolean(
                        day1Content?.taskPollLabelEnabled?.[i] &&
                        parsed.optionLabels &&
                        Object.values(parsed.optionLabels).some(Boolean)
                    );
                    const hasEdits = Boolean(
                        day1Content?.taskPollEditable?.[i] &&
                        parsed.optionEdits &&
                        Object.values(parsed.optionEdits).some(Boolean)
                    );
                    return Boolean(
                        (!day1Content?.taskPollEditable?.[i] && ((parsed.selectedChoices && parsed.selectedChoices.length > 0) || parsed.choice)) ||
                        hasClassif ||
                        hasEdits
                    );
                }
            } catch (e) {}
            return val.trim().length > 0;
        }
        if (day1Content?.taskSpread?.[i] !== true && isLinkedTextStep(i)) {
            const tags = getLinkedTagsForStep(i);
            if (tags.length > 0) {
                try {
                    if (!val.startsWith("{")) return false;
                    const parsed = JSON.parse(val);
                    return tags.every(t => parsed[t] && String(parsed[t]).trim().length > 0);
                } catch (e) {
                    return false;
                }
            }
        }
        if (isMultiTextStep(i)) {
            const fields = getResolvedMultiTextFields(i);
            if (fields.length > 0) {
                try {
                    if (!val.startsWith("{")) return false;
                    const parsed = JSON.parse(val);
                    return fields.every(field => {
                        const answer = parsed[field.label] || parsed[field.rawLabel] || parsed[field.id];
                        return Boolean(answer && String(answer).trim().length > 0);
                    });
                } catch (e) {
                    return false;
                }
            }
        }
        return String(val).trim().length > 0;
    };

    const isPreviewProofMet = useMemo(() => {
        if (!day1Content) return false;
        const prompts = day1Content.taskPrompts || [day1Content.taskPrompt || ''];
        if (prompts.length === 0) return true;
        return prompts.every((_: string, idx: number) => {
            if (!isStepVisible(idx)) return true;
            return isStepCompletedForIndex(idx);
        });
    }, [day1Content, taskInputs, sprint, isDayCompleted]);

    const resolveLinkedMultiTextLabel = (linkId: string | null | undefined, fallbackLabel: string): string => {
        if (!linkId) return fallbackLabel;
        if (linkId.startsWith('step')) {
            if (linkId.includes(':poll')) {
                const parts = linkId.split(':');
                const stepIdx = parseInt(parts[0].replace('step', ''), 10);
                const optNum = parseInt(parts[1].replace('poll ', ''), 10);
                const options = getAllStepPollOptions(day1Content, stepIdx, taskInputs, sprint?.dailyContent);
                const chosenOpt = options[optNum - 1];
                if (chosenOpt) return chosenOpt;
                return `Option ${optNum}`;
            }
            const stepIdx = parseInt(linkId.replace('step', ''), 10);
            const val = taskInputs[stepIdx];
            if (val) {
                if (val.startsWith('{')) {
                    try {
                        const parsed = JSON.parse(val);
                        const vals = Object.values(parsed).filter(Boolean);
                        if (vals.length > 0) return String(vals[0]);
                    } catch (e) {}
                }
                if (val.startsWith('[')) {
                    try {
                        const parsed = JSON.parse(val);
                        if (Array.isArray(parsed) && parsed.length > 0) return parsed.join(', ');
                    } catch (e) {}
                }
                return val;
            }
            return fallbackLabel || `Step ${stepIdx + 1}`;
        }
        if (linkId.startsWith('prev-')) {
            const parts = linkId.split('-');
            const prevDay = parseInt(parts[1], 10);
            const prevStepIdx = parseInt(parts[2], 10);
            const prevDC = Array.isArray(sprint?.dailyContent) ? sprint.dailyContent.find(c => c.day === prevDay) : null;
            if (prevDC) {
                const opt = prevDC.taskPrompts?.[prevStepIdx];
                if (opt) return opt;
            }
            return `Move ${prevDay} Step ${prevStepIdx + 1}`;
        }
        return fallbackLabel;
    };

    const getSpreadTextForLoadedInputs = (stepIndex: number, currentInputs: string[]): string => {
        if (!day1Content) return "";

        const targetStepType = getStepInputType(day1Content, stepIndex, currentInputs, sprint?.dailyContent);
        const isStrictText = !targetStepType || targetStepType === 'text' || targetStepType === 'undefined';
        if (!isStrictText) return "";

        const isSpreadEnabled = day1Content.taskSpread?.[stepIndex] === true;
        if (!isSpreadEnabled) return "";

        let sources: number[] = [];
        if (Array.isArray(day1Content.taskLinkedSources?.[stepIndex]) && day1Content.taskLinkedSources[stepIndex].length > 0) {
            sources = day1Content.taskLinkedSources[stepIndex];
        } else if (stepIndex > 0) {
            sources = [stepIndex - 1];
        }

        const extractReadableValues = (val: any): string[] => {
            if (!val) return [];
            const trimmed = typeof val === 'string' ? val.trim() : '';
            if (typeof val === 'string') {
                if (!trimmed) return [];
                if (trimmed.startsWith("{")) {
                    try {
                        const parsed = JSON.parse(trimmed);
                        if (parsed && typeof parsed === 'object') {
                            const collected: string[] = [];
                            if (Array.isArray(parsed.choices)) collected.push(...parsed.choices.filter(Boolean).map((v: any) => String(v).trim()));
                            if (Array.isArray(parsed.selectedChoices)) collected.push(...parsed.selectedChoices.filter(Boolean).map((v: any) => String(v).trim()));
                            if (typeof parsed.choice === 'string' && parsed.choice.trim()) collected.push(parsed.choice.trim());
                            if (typeof parsed.text === 'string' && parsed.text.trim()) collected.push(parsed.text.trim());
                            if (typeof parsed.answer === 'string' && parsed.answer.trim()) collected.push(parsed.answer.trim());
                            if (collected.length > 0) return Array.from(new Set(collected)).filter(Boolean);
                            return Object.values(parsed).filter(Boolean).map(v => String(v).trim()).filter(Boolean);
                        }
                    } catch (e) {
                        return [trimmed];
                    }
                }
                if (trimmed.startsWith("[")) {
                    try {
                        const parsed = JSON.parse(trimmed);
                        if (Array.isArray(parsed)) {
                            return parsed.filter(Boolean).map((v: any) => String(v).trim()).filter(Boolean);
                        }
                    } catch (e) {
                        return [trimmed];
                    }
                }
                return [trimmed];
            }
            if (Array.isArray(val)) {
                return val.filter(Boolean).map((v: any) => String(v).trim()).filter(Boolean);
            }
            return [String(val).trim()].filter(Boolean);
        };

        const texts: string[] = [];
        sources.forEach(srcRef => {
            if (typeof srcRef !== 'number') return;
            let val: any = "";
            if (srcRef >= 0) {
                val = currentInputs[srcRef] || allDayInputs[previewDay]?.[srcRef];
            } else {
                const absVal = Math.abs(srcRef);
                const targetDay = Math.floor(absVal / 100);
                const targetStepIdx = absVal % 100;
                const targetProgress = (sprint as any)?.enrollment?.progress?.find((p: any) => Number(p.day) === targetDay);
                val = targetProgress?.answers?.[targetStepIdx] || allDayInputs[targetDay]?.[targetStepIdx];
            }
            if (val) {
                texts.push(...extractReadableValues(val));
            }
        });

        if (texts.length === 0) {
            const linkedTags = getLinkedTagsForStep(stepIndex, currentInputs);
            if (linkedTags.length > 0) {
                return linkedTags.join(", ");
            }
        }

        return Array.from(new Set(texts)).filter(Boolean).join(", ");
    };

    const unwrapArrayToPlainText = (raw: string): string => {
        const trimmed = String(raw || "").trim();
        if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) {
                    return parsed.map((v) => String(v || "").trim()).filter(Boolean).join(", ");
                }
            } catch {}
        }
        return raw;
    };

    const getSpreadTagsForLoadedInputs = (stepIndex: number, currentInputs: string[]): string => {
        if (!day1Content) return "";
        const targetStepType = getStepInputType(day1Content, stepIndex, currentInputs, sprint?.dailyContent);
        if (targetStepType !== 'tags') return "";
        const rawSpread = day1Content.taskSpread?.[stepIndex];
        if (rawSpread === false) return "";

        const tags = getLinkedTagsForStep(stepIndex, currentInputs);
        if (!tags || tags.length === 0) return "";
        // Explicit Tag Spread ON spreads ALL linked tags directly into TagInput as editable chips
        if (rawSpread === true) {
            return JSON.stringify(tags);
        }
        // Legacy unset spread: only flat-spread when a single tag reaches the step
        if (tags.length >= 2) return "";
        return JSON.stringify(tags);
    };

    useEffect(() => {
        if (!day1Content || !taskInputs) return;

        const visitKey = `${previewDay}-${activeTaskIndex}`;
        if (lastSpreadStepKeyRef.current === visitKey) return;
        lastSpreadStepKeyRef.current = visitKey;

        const type = getStepInputType(day1Content, activeTaskIndex, taskInputs, sprint?.dailyContent);
        const isText = type === "text" || type === "" || type === "undefined";
        const isTags = type === "tags";
        const isSpreadActive = isTags
            ? day1Content.taskSpread?.[activeTaskIndex] !== false
            : (isText && day1Content.taskSpread?.[activeTaskIndex] === true);

        if ((isText || isTags) && !isMultiTextStep(activeTaskIndex)) {
            const currentValue = taskInputs[activeTaskIndex];
            if (!currentValue || currentValue.trim() === "" || currentValue === "[]") {
                let prefillVal = "";
                if (isTags) {
                    if (isSpreadActive) {
                        prefillVal = getSpreadTagsForLoadedInputs(activeTaskIndex, taskInputs);
                    }
                } else {
                    const rawFill = day1Content.taskFills?.[activeTaskIndex];
                    const fillValue = rawFill ? formatInterpolatedText(rawFill, day1Content, taskInputs, sprint?.dailyContent, undefined, user) : "";
                    const spreadValue = isSpreadActive ? getSpreadTextForLoadedInputs(activeTaskIndex, taskInputs) : "";
                    prefillVal = fillValue || spreadValue;
                }

                if (prefillVal && prefillVal.trim() !== "" && prefillVal !== "[]") {
                    setTaskInputs(prev => {
                        const cur = prev[activeTaskIndex];
                        if (cur && cur.trim() !== "" && cur !== "[]") return prev;
                        const updated = [...prev];
                        updated[activeTaskIndex] = prefillVal;
                        return updated;
                    });
                }
            }
        }
    }, [activeTaskIndex, previewDay, day1Content, taskInputs, sprint?.dailyContent, user]);

    if (isNavigatingToSuccessRef.current || isSubmittingAuth || (user && !isCoachPreview)) {
        return (
            <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center bg-[#FAFAFA] p-6 text-center animate-fade-in">
                <div className="w-10 h-10 border-3 border-[#0E7850] border-t-transparent rounded-full animate-spin mb-4"></div>
                <p className="text-xs font-black uppercase tracking-[0.25em] text-gray-500">
                    {isNavigatingToSuccessRef.current || isSubmittingAuth ? 'Completing Move 1...' : 'Loading Move...'}
                </p>
            </div>
        );
    }

    if (loadingSprint && !sprint) {
        return (
            <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-[#FAFAFA] p-4 text-center">
                <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mb-4"></div>
                <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">Loading Move 1...</p>
            </div>
        );
    }

    if (!sprint) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAFAFA] p-4 text-center">
                <h2 className="text-base font-black mb-4 text-gray-800">Sprint preview not found.</h2>
                <button 
                    onClick={() => navigate('/discover')} 
                    className="text-primary font-black uppercase tracking-widest text-xs px-4 py-2 bg-primary/10 rounded-xl hover:bg-primary/20 transition-all cursor-pointer"
                >
                    Back to Discover
                </button>
            </div>
        );
    }

    return (
        <div className="w-full bg-white min-h-screen flex flex-col font-sans text-dark animate-fade-in pb-8">
            <header className="px-6 sm:px-12 md:px-16 pt-8 pb-4 max-w-5xl mx-auto w-full sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-gray-100/80">
                <div className="flex items-center justify-between">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="p-2.5 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer"
                        title="Go back"
                    >
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
                    </button>
                    <div className="flex items-center gap-2">
                        <span className="px-3.5 py-1.5 bg-[#0E7850]/10 text-[#0E7850] rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 border border-[#0E7850]/20">
                            <Sparkles className="w-3.5 h-3.5" />
                            Guided Mode
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="h-10 px-3.5 rounded-2xl bg-[#0E7850] text-white flex items-center justify-center shadow-md shrink-0 select-none whitespace-nowrap">
                            <span className="text-xs font-black tracking-tight leading-none tabular-nums">Move {previewDay}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsSprintOverviewOpen(true)}
                            className="p-2.5 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer"
                            title="Sprint Description"
                        >
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                        </button>
                    </div>
                </div>
            </header>

            <div className="px-6 sm:px-12 md:px-16 max-w-5xl mx-auto w-full flex-1 flex flex-col pt-8">
                {/* Centered Sprint Title */}
                <div className="pb-5 border-b border-gray-100 mb-6 text-center">
                    <h1 className="text-xl sm:text-2xl font-black text-gray-950 tracking-tight leading-tight max-w-xl mx-auto">
                        {sprint.title}
                    </h1>
                </div>

                {/* Move Switcher (only shown once multiple moves are unlocked or in coach preview) */}
                {sprint.duration > 1 && (completedDays.length > 0 || isCoachPreview) && (
                    <div className="flex overflow-x-auto gap-3 pb-4 no-scrollbar scroll-smooth justify-start sm:justify-center">
                        {Array.from({ length: sprint.duration }, (_, i) => i + 1).map((day) => {
                            const isDayDone = completedDays.includes(day);
                            const isCurrentActive = day === previewDay;
                            const maxCompleted = completedDays.length > 0 ? Math.max(...completedDays) : 0;
                            const isUnlocked = isCoachPreview || isDayDone || day <= maxCompleted + 1;

                            return (
                                <button
                                    key={day}
                                    type="button"
                                    onClick={() => {
                                        if (isUnlocked) {
                                            switchDay(day);
                                        } else {
                                            setShowLockModal(true);
                                        }
                                    }}
                                    className={`flex-shrink-0 h-11 px-4 rounded-2xl flex items-center justify-center relative transition-all duration-300 whitespace-nowrap ${
                                        isCurrentActive
                                            ? 'bg-[#0E7850] text-white shadow-lg shadow-emerald-900/10 scale-105'
                                            : isDayDone
                                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/60 hover:bg-emerald-100/80 cursor-pointer'
                                                : isUnlocked
                                                    ? 'bg-white text-gray-700 border border-gray-200 hover:border-[#0E7850]/40 cursor-pointer'
                                                    : 'bg-gray-50 text-gray-400 border border-gray-100 hover:bg-gray-100 cursor-pointer'
                                    }`}
                                >
                                    <span className="text-xs font-black tracking-tight leading-none tabular-nums">Move {day}</span>
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* Guided Mode Stage 1: Move's Insight */}
                <div className="flex flex-col">
                    {/* Move's Insight */}
                    <div className="space-y-3 text-left mt-2 mb-0 animate-slide-up">
                        <SectionHeading showDot={!isDayCompleted}>Move's Insight</SectionHeading>
                        <div className="text-gray-800 font-normal text-lg sm:text-xl md:text-2xl leading-[1.8] tracking-normal max-w-3xl">
                            <FormattedText text={day1Content?.lessonText || ""} />
                        </div>
                    </div>

                    {/* Start First Step button with reduced vertical spacing */}
                    <div className="mt-5 mb-2 flex justify-end">
                        <button
                            type="button"
                            onClick={() => {
                                setGuidedStage("action");
                                setActiveTaskIndex(getFirstVisibleStepIndex());
                                window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                            className="w-full sm:w-auto px-8 py-4 bg-[#0E7850] hover:bg-[#0b5d3e] text-white rounded-2xl text-xs font-black uppercase tracking-[0.2em] shadow-lg shadow-[#0E7850]/20 active:scale-95 transition-all flex items-center justify-center gap-2.5 cursor-pointer"
                        >
                            <span>Start First Step</span>
                            <ArrowRight className="w-4 h-4" />
                        </button>
                    </div>
                </div>

                {/* Guided Mode Stage 2: Full-Bleed Action Step Focus Portal */}
                {guidedStage === "action" && createPortal(
                    <div className="fixed inset-0 z-40 bg-white w-screen h-screen overflow-y-auto">
                    <div className="space-y-6 relative min-h-full">
                        {(day1Content?.taskPrompts || [day1Content?.taskPrompt || '']).map((prompt: string, i: number) => {
                            if (i !== activeTaskIndex) return null;
                            if (!isStepVisible(i)) return null;

                            const baseVerIdx = resolveStepVersionIndex(i, day1Content, taskInputs, sprint?.dailyContent);
                            const effectiveInputType = getStepInputType(day1Content, i, taskInputs, sprint?.dailyContent);
                            const isLinkedTextOnly = day1Content?.taskSpread?.[i] !== true && (!effectiveInputType || effectiveInputType === "text") && !isMultiTextStep(i) && getLinkedTagsForStep(i).length > 0;
                            const isLinkedTagsMulti = isLinkedTagsStep(i);
                            const stepVerIdx = (isLinkedTextOnly || isLinkedTagsMulti) ? (activeTextTagIndexMap[i] || 0) : baseVerIdx;
                            const effectivePrompt = getStepVersionValue(prompt, stepVerIdx);
                            const effectivePollOptions = getStepPollOptions(day1Content, i, taskInputs, sprint?.dailyContent);
                            const rawFootnote = day1Content?.taskFootnotes?.[i];
                            const effectiveFootnote = getStepVersionValue(rawFootnote, stepVerIdx, '');
                            const resolvedHint = resolveTaskHintForUser(day1Content?.taskHints?.[i], i, day1Content, taskInputs, sprint?.dailyContent);
                            const stepCompleted = isStepCompletedForIndex(i);

                            return (
                                <div key={i} className="w-full min-h-screen bg-white px-4 sm:px-12 md:px-20 lg:px-24 py-12 md:py-20 relative text-left flex flex-col">
                                    {/* Top Bar with Guided Mode pill & Back-to-Insight control */}
                                    <div className="w-full max-w-7xl mx-auto flex items-center justify-between mb-6">
                                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0E7850]/10 text-[#0E7850] rounded-full text-[10px] font-black uppercase tracking-widest border border-[#0E7850]/20">
                                            <Sparkles className="w-3 h-3" />
                                            Guided Mode
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setGuidedStage("insight");
                                                window.scrollTo({ top: 0, behavior: "smooth" });
                                            }}
                                            className="p-1.5 rounded-lg bg-white hover:bg-gray-50 text-gray-500 hover:text-primary border border-gray-200 shadow-sm transition-all cursor-pointer flex items-center justify-center active:scale-95"
                                            title="Back to Move's Insight"
                                        >
                                            <Minimize2 className="h-3.5 w-3.5" />
                                        </button>
                                    </div>

                                    <div className="w-full max-w-7xl mx-auto space-y-6 flex flex-col relative pb-12">
                                    <SectionHeading showDot={!isDayCompleted}>
                                        Action Step {getVisibleStepIndexOrder(i)}
                                    </SectionHeading>
                                    <ExploreFurtherPrompt
                                        rawPrompt={effectivePrompt}
                                        formatText={(seg) => formatInterpolatedText(seg, day1Content, taskInputs, sprint?.dailyContent, undefined, user)}
                                        isFullBleed
                                        resetKey={`${day1Content?.day ?? 1}-${i}-${stepVerIdx}`}
                                        wrapperClassName={`text-gray-950 text-xl sm:text-2xl md:text-3xl leading-tight relative ${effectiveFootnote ? 'mb-3' : 'mb-6'}`}
                                        className={effectiveInputType === "none" ? "text-xl sm:text-2xl md:text-3xl leading-[1.5] text-gray-950" : "text-[18px] leading-relaxed text-gray-950"}
                                    />
                                    {effectiveFootnote && (
                                        <div className="mb-6 text-left text-emerald-600 font-bold text-xs leading-relaxed animate-fade-in">
                                            <FormattedText className="text-xs font-bold text-emerald-600" text={formatInterpolatedText(effectiveFootnote, day1Content, taskInputs, sprint?.dailyContent, undefined, user)} />
                                        </div>
                                    )}

                                    {(() => {
                                        const rawResearchPrompt = day1Content?.taskResearchPrompts?.[i];
                                        const isResearchEnabled = rawResearchPrompt !== undefined && rawResearchPrompt !== null;
                                        const versionedResearchPrompt = isResearchEnabled
                                            ? getStepVersionValue(String(rawResearchPrompt), stepVerIdx, "")
                                            : "";
                                        const resolvedResearchPrompt = versionedResearchPrompt
                                            ? formatInterpolatedText(versionedResearchPrompt, day1Content, taskInputs, sprint?.dailyContent, undefined, user)
                                            : "";
                                        const hasCopyableResearchPrompt = isResearchEnabled && resolvedResearchPrompt.trim().length > 0;
                                        if (!resolvedHint && !hasCopyableResearchPrompt) return null;
                                        return (
                                            <div className="mb-4">
                                                <div className="flex items-center justify-between gap-3 w-full">
                                                    {resolvedHint ? (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setRevealedHints((prev) => ({
                                                                    ...prev,
                                                                    [i]: !prev[i],
                                                                }))
                                                            }
                                                            className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-widest transition-all cursor-pointer ${revealedHints[i] ? "bg-amber-100 text-amber-700" : "bg-gray-100 text-gray-400 hover:text-primary hover:bg-primary/5"}`}
                                                        >
                                                            <svg
                                                                className={`w-3 h-3 transition-transform duration-300 ${revealedHints[i] ? "rotate-180" : ""}`}
                                                                fill="none"
                                                                viewBox="0 0 24 24"
                                                                stroke="currentColor"
                                                            >
                                                                <path
                                                                    strokeLinecap="round"
                                                                    strokeLinejoin="round"
                                                                    strokeWidth={3}
                                                                    d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                                                                />
                                                            </svg>
                                                            <span>Hint</span>
                                                        </button>
                                                    ) : (
                                                        <div />
                                                    )}

                                                    {hasCopyableResearchPrompt && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleCopyResearchPrompt(i, resolvedResearchPrompt)}
                                                            className={`inline-flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer active:scale-95 ml-auto px-2.5 py-1 rounded-lg border shadow-xs ${
                                                                copiedResearchStepIndex === i
                                                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                                    : "text-sky-700 hover:text-sky-800 hover:bg-sky-50 border-sky-200/70 bg-white/90"
                                                            }`}
                                                            title="Copy Research Prompt"
                                                        >
                                                            {copiedResearchStepIndex === i ? (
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

                                                {resolvedHint && revealedHints[i] && (
                                                    <div className="mt-3 p-3 rounded-lg text-xs font-medium bg-amber-50/50 border border-amber-100/70 text-amber-900/90 animate-fade-in leading-relaxed italic">
                                                        <FormattedText
                                                            className="text-xs font-medium italic text-amber-900/90"
                                                            text={resolvedHint}
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })()}

                                    {!isDayCompleted && (
                                        effectiveInputType === "tags" ? (
                                            isLinkedTagsStep(i) ? (
                                                <div className="space-y-4 animate-fade-in text-left">
                                                    {(() => {
                                                        const tags = getLinkedTagsForStep(i);
                                                        const rawActiveIdx = activeTextTagIndexMap[i] || 0;
                                                        const activeTagIdx = rawActiveIdx < tags.length ? rawActiveIdx : 0;
                                                        const activeTag = tags[activeTagIdx] || tags[0];
                                                        const currentAnswers = parseLinkedTagAnswers(taskInputs[i]);
                                                        const tagVal = currentAnswers[activeTag] || "";

                                                        return (
                                                            <div className="space-y-4">
                                                                <div className="flex flex-wrap gap-2 items-center">
                                                                    {tags.map((tag, tIdx) => {
                                                                        const isSel = activeTagIdx === tIdx;
                                                                        const hasEntry = hasValidTagList(currentAnswers[tag]);
                                                                        return (
                                                                            <button
                                                                                key={tIdx}
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    setActiveTextTagIndexMap(prev => ({ ...prev, [i]: tIdx }));
                                                                                }}
                                                                                className={`px-3.5 py-2 text-xs sm:text-sm font-black rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${isSel ? "bg-primary text-white border-primary shadow-sm ring-2 ring-primary/25" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"}`}
                                                                            >
                                                                                <span>{tag}</span>
                                                                                {!isSel && hasEntry && (
                                                                                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                                                                )}
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </div>
                                                                <div className="space-y-2 pt-2 border-t border-gray-100">
                                                                    <div className="text-xs font-black text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
                                                                        <Tag className="w-3.5 h-3.5 text-primary shrink-0" />
                                                                        <span>Tags for <span className="text-primary font-black">&quot;{activeTag}&quot;</span>:</span>
                                                                    </div>
                                                                    <TagInput
                                                                        value={tagVal}
                                                                        onChange={(newVal) => {
                                                                            const newAnswers: Record<string, string> = { ...currentAnswers, [activeTag]: newVal };
                                                                            if (!hasValidTagList(newVal)) {
                                                                                delete newAnswers[activeTag];
                                                                            }
                                                                            const newInputs = [...taskInputs];
                                                                            newInputs[i] = Object.keys(newAnswers).length > 0 ? JSON.stringify(newAnswers) : "";
                                                                            setTaskInputs(newInputs);
                                                                        }}
                                                                        onNext={() => {
                                                                            if (!hasValidTagList(tagVal)) return;
                                                                            const latestAnswers: Record<string, string> = { ...currentAnswers, [activeTag]: tagVal };
                                                                            const allDone = tags.every((t) => hasValidTagList(latestAnswers[t]));
                                                                            if (!allDone) {
                                                                                const nextUnfilledIdx = tags.findIndex((t, idx) => idx !== activeTagIdx && !hasValidTagList(latestAnswers[t]));
                                                                                if (nextUnfilledIdx !== -1) {
                                                                                    setActiveTextTagIndexMap(prev => ({ ...prev, [i]: nextUnfilledIdx }));
                                                                                }
                                                                                return;
                                                                            }
                                                                            if (getNextVisibleStepIndex(i) !== -1) {
                                                                                setActiveTaskIndex(getNextVisibleStepIndex(i));
                                                                            } else if (isPreviewProofMet) {
                                                                                handleCompletePreviewDay();
                                                                            }
                                                                        }}
                                                                        placeholder="One answer at a time, press Enter."
                                                                    />
                                                                </div>
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                            ) : (
                                                <div className="space-y-2.5">
                                                    {day1Content?.taskSpread?.[i] === true && (
                                                        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                                                            <Tag className="w-3.5 h-3.5 shrink-0" />
                                                            <span>Tag Input · Add, edit, or remove tags</span>
                                                        </div>
                                                    )}
                                                    <TagInput
                                                        value={taskInputs[i] || ""}
                                                        onChange={(newVal) => {
                                                            const newInputs = [...taskInputs];
                                                            newInputs[i] = newVal;
                                                            setTaskInputs(newInputs);
                                                        }}
                                                        onNext={() => {
                                                            const tagsVal = taskInputs[i];
                                                            const isValid = !!tagsVal && tagsVal !== "[]" && tagsVal !== "";
                                                            if (isValid) {
                                                                if (getNextVisibleStepIndex(i) !== -1) {
                                                                    setActiveTaskIndex(getNextVisibleStepIndex(i));
                                                                } else if (isPreviewProofMet) {
                                                                    handleCompletePreviewDay();
                                                                }
                                                            }
                                                        }}
                                                        placeholder="One answer at a time, press Enter."
                                                    />
                                                </div>
                                            )
                                        ) : effectiveInputType === "note" ? (
                                            <div className="space-y-4 animate-fade-in text-left">
                                                <div className="p-4 rounded-2xl gap-3 bg-emerald-500/10 border border-emerald-500/15 flex items-center">
                                                    <div className="w-10 h-10 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                                                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                                                    </div>
                                                    <div>
                                                        <p className="text-xs font-black text-emerald-800 uppercase tracking-widest">Informational Step Completed</p>
                                                        <p className="text-xs text-emerald-700 font-semibold">Review the notes above and click Next to continue.</p>
                                                    </div>
                                                </div>
                                            </div>
                                        ) : effectiveInputType === "poll" ? (
                                            <div className="space-y-3">
                                                {(() => {
                                                    let pollOptions: string[] = [];
                                                    let customOptions: string[] = [];
                                                    const optsStr = effectivePollOptions || day1Content?.taskPollOptions?.[i] || "[]";
                                                    try {
                                                        customOptions = JSON.parse(optsStr);
                                                    } catch (e) {
                                                        try {
                                                            customOptions = JSON.parse(day1Content?.taskPollOptions?.[i] || "[]");
                                                        } catch (err) {}
                                                    }
                                                    if (!Array.isArray(customOptions)) customOptions = [];
                                                    customOptions = customOptions.filter(Boolean);

                                                    const isMetadataEnabled = !!day1Content?.taskMetadataEnabled?.[i];
                                                    const metadataConfig = day1Content?.taskMetadataConfigs?.[i];
                                                    let receivedMetadataOpt: string | null = null;
                                                    if (isMetadataEnabled && (metadataConfig?.mode === 'receive' || !metadataConfig?.mode)) {
                                                        const attrKey = metadataConfig?.attribute || 'primary_goal';
                                                        const val = resolveUserMetadataValue(
                                                            attrKey,
                                                            user,
                                                            day1Content,
                                                            taskInputs,
                                                            sprint?.dailyContent
                                                        );
                                                        if (val && typeof val === 'string' && val.trim().length > 0) {
                                                            receivedMetadataOpt = val.trim();
                                                        }
                                                    }

                                                    const linkedTags = getLinkedTagsForStep(i);
                                                    const mergedPollOptions = [...linkedTags, ...customOptions];
                                                    if (receivedMetadataOpt && !mergedPollOptions.includes(receivedMetadataOpt)) {
                                                        mergedPollOptions.push(receivedMetadataOpt);
                                                    }
                                                    pollOptions = Array.from(new Set(mergedPollOptions)).filter(Boolean);

                                                    return (
                                                        <PollStepInput
                                                            pollOptions={pollOptions}
                                                            value={taskInputs[i] || ""}
                                                            onChange={(newVal) => {
                                                                setTaskInputs((prev) => {
                                                                    const next = [...prev];
                                                                    next[i] = newVal;
                                                                    return next;
                                                                });
                                                            }}
                                                            onOptionEdit={(oldText, newText, origKey) => {
                                                                propagatePollEditToLinkedSources(i, oldText, newText, origKey);
                                                            }}
                                                            isMultiSelect={!!day1Content?.taskPollMultiSelect?.[i]}
                                                            isArrange={!!day1Content?.taskPollArrange?.[i]}
                                                            isEditable={!!day1Content?.taskPollEditable?.[i]}
                                                            isAddTagEnabled={!!day1Content?.taskPollAddTag?.[i]}
                                                            isLabelEnabled={!!day1Content?.taskPollLabelEnabled?.[i]}
                                                            labelOptions={getStepPollLabelOptions(day1Content, i, true)}
                                                        />
                                                    );
                                                })()}
                                            </div>
                                        ) : effectiveInputType === "mark" ? (
                                            <div className="space-y-4 animate-fade-in text-left">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        if (taskInputs[i] === "Completed") {
                                                            const newInputs = [...taskInputs];
                                                            newInputs[i] = "";
                                                            setTaskInputs(newInputs);
                                                        } else {
                                                            setConfirmMarkStepIndex(i);
                                                        }
                                                    }}
                                                    className={`w-full p-4 rounded-2xl border flex items-center justify-between transition-all duration-200 shadow-sm cursor-pointer ${taskInputs[i] === "Completed" ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-950" : "bg-white border-primary/10 hover:border-primary/20 text-gray-700 hover:bg-gray-50/50"}`}
                                                >
                                                    <div className="flex items-center gap-3.5">
                                                        <div className={`w-5 h-5 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all ${taskInputs[i] === "Completed" ? "border-emerald-500 bg-emerald-500 text-white" : "border-gray-300 bg-white"}`}>
                                                            {taskInputs[i] === "Completed" && (
                                                                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3.5}>
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                                </svg>
                                                            )}
                                                        </div>
                                                        <span className="text-sm font-bold tracking-wide">
                                                            {taskInputs[i] === "Completed" ? "Completed & Verified!" : taskInputs[i] === "Skipped" ? "Skipped" : "Mark as Completed"}
                                                        </span>
                                                    </div>
                                                    {(taskInputs[i] === "Completed" || taskInputs[i] === "Skipped") && (
                                                        <span className="text-[9px] px-2.5 py-0.5 font-black text-emerald-600 bg-emerald-100 rounded-full uppercase tracking-widest shrink-0">
                                                            {taskInputs[i] === "Skipped" ? "SKIPPED" : "DONE"}
                                                        </span>
                                                    )}
                                                </button>
                                            </div>
                                        ) : effectiveInputType === "none" ? null : effectiveInputType === "dual" ? (
                                            <div className="space-y-4 animate-fade-in text-left">
                                                {(() => {
                                                    let pollOptions: string[] = [];
                                                    let customOptions: string[] = [];
                                                    const optsStr = effectivePollOptions || day1Content?.taskPollOptions?.[i] || "[]";
                                                    try {
                                                        customOptions = JSON.parse(optsStr);
                                                    } catch (e) {
                                                        try {
                                                            customOptions = JSON.parse(day1Content?.taskPollOptions?.[i] || "[]");
                                                        } catch (err) {}
                                                    }
                                                    if (!Array.isArray(customOptions)) customOptions = [];
                                                    customOptions = customOptions.filter(Boolean);

                                                    const linkedTags = getLinkedTagsForStep(i);
                                                    pollOptions = Array.from(new Set([...linkedTags, ...customOptions])).filter(Boolean);

                                                    const isMultiSelect = !!day1Content?.taskPollMultiSelect?.[i];
                                                    const dualState = parseDualInputState(taskInputs[i]);
                                                    const selectedOpts = dualState.selectedChoices && dualState.selectedChoices.length > 0
                                                        ? dualState.selectedChoices
                                                        : (dualState.choice ? [dualState.choice] : []);

                                                    return (
                                                        <div className="space-y-4">
                                                            {pollOptions.length > 0 && (
                                                                <div className="space-y-2">
                                                                    <p className="text-[10px] font-black uppercase text-primary tracking-widest pl-1 flex items-center gap-2">
                                                                        <span>{isMultiSelect ? 'Select Option(s):' : 'Select an Option:'}</span>
                                                                    </p>
                                                                    <div className="flex flex-col gap-2.5 w-full">
                                                                        {pollOptions.map((opt: string, optIndex: number) => {
                                                                            const isSel = selectedOpts.includes(opt) || dualState.choice === opt;
                                                                            return (
                                                                                <button
                                                                                    key={optIndex}
                                                                                    type="button"
                                                                                    onClick={() => {
                                                                                        let newSelected: string[];
                                                                                        let newChoice = '';
                                                                                        if (isMultiSelect) {
                                                                                            newSelected = selectedOpts.includes(opt)
                                                                                                ? selectedOpts.filter(o => o !== opt)
                                                                                                : [...selectedOpts, opt];
                                                                                            newChoice = newSelected[0] || '';
                                                                                        } else {
                                                                                            if (isSel) {
                                                                                                newSelected = [];
                                                                                                newChoice = '';
                                                                                            } else {
                                                                                                newSelected = [opt];
                                                                                                newChoice = opt;
                                                                                            }
                                                                                        }
                                                                                        const newInputs = [...taskInputs];
                                                                                        newInputs[i] = serializeDualInputState({
                                                                                            choice: newChoice,
                                                                                            selectedChoices: newSelected,
                                                                                            text: dualState.text || ''
                                                                                        });
                                                                                        setTaskInputs(newInputs);
                                                                                        triggerHaptic(hapticPatterns.light);
                                                                                    }}
                                                                                    className={`w-full text-left flex items-center justify-between gap-3 px-4 py-3 text-[15px] sm:text-base rounded-2xl font-bold tracking-normal transition-all border cursor-pointer ${isSel ? "bg-primary text-white border-primary shadow-sm ring-2 ring-primary/15" : "bg-white border-gray-200 text-gray-800 hover:bg-primary/5 hover:border-primary/40"}`}
                                                                                >
                                                                                    <span className="min-w-0 break-words flex-1">{opt}</span>
                                                                                    {isSel && <span className="shrink-0 text-white font-black">✓</span>}
                                                                                </button>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                </div>
                                                            )}

                                                            <div className="space-y-1.5">
                                                                <AutoGrowingTextarea
                                                                    value={dualState.text || ""}
                                                                    onChange={(val) => {
                                                                        const newInputs = [...taskInputs];
                                                                        newInputs[i] = serializeDualInputState({
                                                                            choice: dualState.choice,
                                                                            selectedChoices: dualState.selectedChoices,
                                                                            text: val
                                                                        });
                                                                        setTaskInputs(newInputs);
                                                                    }}
                                                                    placeholder="Add your note or reflection here..."
                                                                    className="w-full px-4 py-3 text-base rounded-xl bg-white border border-primary/10 font-medium focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all resize-none"
                                                                />
                                                            </div>
                                                        </div>
                                                    );
                                                })()}
                                            </div>
                                        ) : day1Content?.taskSpread?.[i] !== true && isLinkedTextStep(i) && getLinkedTagsForStep(i).length > 0 ? (
                                            <div className="space-y-4 animate-fade-in text-left">
                                                {(() => {
                                                    const tags = getLinkedTagsForStep(i);
                                                    const activeTagIdx = activeTextTagIndexMap[i] || 0;
                                                    const activeTag = tags[activeTagIdx] || tags[0];
                                                    let currentAnswers: Record<string, string> = {};
                                                    if (taskInputs[i]) {
                                                        try {
                                                            if (taskInputs[i].startsWith("{")) {
                                                                currentAnswers = JSON.parse(taskInputs[i]);
                                                            } else {
                                                                currentAnswers = { [tags[0] || "default"]: taskInputs[i] };
                                                            }
                                                        } catch (e) {
                                                            currentAnswers = {};
                                                        }
                                                    }
                                                    const tagVal = currentAnswers[activeTag] || "";
                                                    return (
                                                        <div className="space-y-4">
                                                            <div className="flex flex-wrap gap-2 items-center">
                                                                {tags.map((tag, tIdx) => {
                                                                    const isSel = activeTagIdx === tIdx;
                                                                    return (
                                                                        <button
                                                                            key={tIdx}
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setActiveTextTagIndexMap(prev => ({ ...prev, [i]: tIdx }));
                                                                            }}
                                                                            className={`px-3.5 py-2 text-xs sm:text-sm font-black rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${isSel ? "bg-primary text-white border-primary shadow-sm ring-2 ring-primary/25" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"}`}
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
                                                                <AutoGrowingTextarea
                                                                    value={tagVal}
                                                                    onChange={(val) => {
                                                                        const newAnswers = { ...currentAnswers, [activeTag]: val };
                                                                        const newInputs = [...taskInputs];
                                                                        newInputs[i] = JSON.stringify(newAnswers);
                                                                        setTaskInputs(newInputs);
                                                                    }}
                                                                    placeholder={`Your answer for ${activeTag}...`}
                                                                    className="w-full px-4 py-3 text-sm rounded-xl bg-white border border-primary/10 font-medium focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all resize-none"
                                                                />
                                                            </div>
                                                        </div>
                                                    );
                                                })()}
                                            </div>
                                        ) : isMultiTextStep(i) ? (
                                            <div className="space-y-4 animate-fade-in text-left">
                                                {getResolvedMultiTextFields(i).map((field) => {
                                                    let currentAnswers: Record<string, string> = {};
                                                    if (taskInputs && taskInputs[i]) {
                                                        try {
                                                            if (typeof taskInputs[i] === 'string' && taskInputs[i].startsWith("{")) {
                                                                currentAnswers = JSON.parse(taskInputs[i]);
                                                            } else if (typeof taskInputs[i] === 'string' && taskInputs[i].trim().length > 0) {
                                                                currentAnswers = { [field.label]: taskInputs[i] };
                                                            }
                                                        } catch (e) {
                                                            currentAnswers = {};
                                                        }
                                                    }
                                                    const labelVal = String(currentAnswers[field.label] || currentAnswers[field.rawLabel] || currentAnswers[field.id] || "");
                                                    const hasSignals = field.signals && field.signals.length > 0;
                                                    const hasTags = !hasSignals && field.tags && field.tags.length > 0;

                                                    return (
                                                        <div key={field.id} className="space-y-2.5 pl-3.5 border-l-2 border-primary/20 bg-primary/[0.02] py-2 pr-2 rounded-r-2xl">
                                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                                <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs sm:text-sm font-black uppercase tracking-wider bg-primary/10 text-primary rounded-xl">
                                                                    {field.label}
                                                                </span>
                                                            </div>

                                                            {hasSignals ? (
                                                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                                                    {field.signals.map((sig: string, sIdx: number) => {
                                                                        const cleanSig = String(sig).trim();
                                                                        const isSelected = labelVal ? (
                                                                            labelVal.trim().toLowerCase() === cleanSig.toLowerCase() ||
                                                                            labelVal.split(',').map((s: string) => s.trim().toLowerCase()).includes(cleanSig.toLowerCase())
                                                                        ) : false;

                                                                        return (
                                                                            <button
                                                                                key={sIdx}
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    const newLabelVal = isSelected ? '' : cleanSig;
                                                                                    const newAnswers = { ...currentAnswers, [field.label]: newLabelVal };
                                                                                    const newInputs = Array.isArray(taskInputs) ? [...taskInputs] : ["", "", ""];
                                                                                    newInputs[i] = JSON.stringify(newAnswers);
                                                                                    setTaskInputs(newInputs);
                                                                                    triggerHaptic(hapticPatterns.light);
                                                                                }}
                                                                                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm sm:text-base font-bold transition-all cursor-pointer border ${isSelected ? 'bg-purple-600 text-white border-purple-600 shadow-sm ring-2 ring-purple-600/30' : 'bg-purple-50/80 hover:bg-purple-100 text-purple-800 border-purple-200/80 hover:border-purple-300'}`}
                                                                            >
                                                                                <span className={`w-2 h-2 rounded-full transition-all ${isSelected ? 'bg-white' : 'bg-purple-500'}`} />
                                                                                <span>{cleanSig}</span>
                                                                                {isSelected && (
                                                                                    <svg className="w-4 h-4 ml-0.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                                                                    </svg>
                                                                                )}
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </div>
                                                            ) : hasTags ? (
                                                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                                                    {field.tags.map((tagItem: string, tIdx: number) => {
                                                                        const cleanTag = String(tagItem).trim();
                                                                        const isSelected = labelVal ? (
                                                                            labelVal.trim().toLowerCase() === cleanTag.toLowerCase() ||
                                                                            labelVal.split(',').map((s: string) => s.trim().toLowerCase()).includes(cleanTag.toLowerCase())
                                                                        ) : false;

                                                                        return (
                                                                            <button
                                                                                key={tIdx}
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    const newLabelVal = isSelected ? '' : cleanTag;
                                                                                    const newAnswers = { ...currentAnswers, [field.label]: newLabelVal };
                                                                                    const newInputs = Array.isArray(taskInputs) ? [...taskInputs] : ["", "", ""];
                                                                                    newInputs[i] = JSON.stringify(newAnswers);
                                                                                    setTaskInputs(newInputs);
                                                                                    triggerHaptic(hapticPatterns.light);
                                                                                }}
                                                                                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm sm:text-base font-bold transition-all cursor-pointer border ${isSelected ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm ring-2 ring-indigo-600/30' : 'bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 border-indigo-200 hover:border-indigo-300'}`}
                                                                            >
                                                                                <span>{cleanTag}</span>
                                                                                {isSelected && (
                                                                                    <svg className="w-4 h-4 ml-0.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                                                                    </svg>
                                                                                )}
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </div>
                                                            ) : (
                                                                <AutoGrowingTextarea
                                                                    value={labelVal}
                                                                    onChange={(val) => {
                                                                        const newAnswers = { ...currentAnswers, [field.label]: val };
                                                                        const newInputs = Array.isArray(taskInputs) ? [...taskInputs] : ["", "", ""];
                                                                        newInputs[i] = JSON.stringify(newAnswers);
                                                                        setTaskInputs(newInputs);
                                                                    }}
                                                                    placeholder={`Your answer for ${field.label}...`}
                                                                    className="w-full px-4 py-3 text-base rounded-xl bg-white border border-primary/10 font-medium focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all resize-none"
                                                                />
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <div className="space-y-2.5 animate-fade-in">
                                                {day1Content?.taskSpread?.[i] === true && (
                                                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                                                        <AlignLeft className="w-3.5 h-3.5 text-primary shrink-0" />
                                                        <span>Text Input · Edit or expand your response</span>
                                                    </div>
                                                )}
                                                <AutoGrowingTextarea
                                                    value={day1Content?.taskSpread?.[i] === true ? unwrapArrayToPlainText(taskInputs[i] || "") : (taskInputs[i] || "")}
                                                    onChange={(val) => {
                                                        const newInputs = [...taskInputs];
                                                        newInputs[i] = val;
                                                        setTaskInputs(newInputs);
                                                    }}
                                                    placeholder={day1Content?.taskFills?.[i]
                                                        ? formatInterpolatedText(day1Content.taskFills[i], day1Content, taskInputs, sprint?.dailyContent, undefined, user)
                                                        : "What's on your mind..."}
                                                    className="w-full px-4 py-3 text-base rounded-xl bg-white border border-primary/10 font-medium focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all resize-none"
                                                />
                                            </div>
                                        )
                                    )}

                                    {isDayCompleted && (
                                        <div className="px-4 py-3 bg-white/50 border border-primary/10 rounded-xl text-base font-bold text-primary italic flex gap-2 overflow-hidden flex-wrap w-full items-center">
                                            <svg className="w-4 h-4 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                                                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                            </svg>
                                            {day1Content?.taskPollArrange?.[i] && taskInputs[i]?.startsWith("[") ? (
                                                <div className="flex flex-col gap-1.5 w-full text-left">
                                                    {(() => {
                                                        try {
                                                            const arr = JSON.parse(taskInputs[i]);
                                                            return arr.map((item: string, rIdx: number) => (
                                                                <div key={rIdx} className="flex items-center gap-2">
                                                                    <span className={`w-5 h-5 rounded-md flex items-center justify-center font-black text-[10px] ${rIdx === 0 ? 'bg-primary text-white' : 'bg-gray-150 text-gray-700'}`}>
                                                                        #{rIdx + 1}
                                                                    </span>
                                                                    <span className="text-gray-800 font-semibold">{item}</span>
                                                                </div>
                                                            ));
                                                        } catch (e) {
                                                            return <span>{taskInputs[i]}</span>;
                                                        }
                                                    })()}
                                                </div>
                                            ) : isLinkedTagsObjectAnswer(taskInputs[i]) ? (
                                                <div className="space-y-2.5 w-full text-left font-medium not-italic">
                                                    {Object.entries(parseLinkedTagAnswers(taskInputs[i])).map(([tag, rawList], idx) => {
                                                        let subTags: string[] = [];
                                                        try {
                                                            const parsedList = JSON.parse(rawList);
                                                            if (Array.isArray(parsedList)) subTags = parsedList.map(String).filter(Boolean);
                                                            else if (rawList) subTags = [rawList];
                                                        } catch {
                                                            if (rawList) subTags = rawList.split(',').map((s) => s.trim()).filter(Boolean);
                                                        }
                                                        return (
                                                            <div key={idx} className="flex flex-col gap-1.5 border-b border-gray-100 pb-2 last:border-0 last:pb-0 text-left">
                                                                <span className="inline-flex items-center px-2.5 py-0.5 text-[10px] font-semibold bg-primary/10 text-primary self-start uppercase tracking-wider rounded-md">
                                                                    🏷️ {tag}
                                                                </span>
                                                                <div className="flex flex-wrap gap-1.5 pl-1">
                                                                    {subTags.length > 0 ? subTags.map((st, stIdx) => (
                                                                        <span
                                                                            key={stIdx}
                                                                            className="inline-flex items-center px-2 py-0.5 text-xs font-semibold bg-emerald-50 border border-emerald-200/80 text-emerald-800 rounded-md"
                                                                        >
                                                                            {st}
                                                                        </span>
                                                                    )) : (
                                                                        <span className="text-xs text-gray-400 italic">No tags added</span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            ) : effectiveInputType === "tags" || effectiveInputType === "poll" || (effectiveInputType !== "text" && effectiveInputType !== "" && effectiveInputType !== "undefined" && taskInputs[i] && taskInputs[i].trim().startsWith("[") && taskInputs[i].trim().endsWith("]")) ? (
                                                <PollAnswerSummary value={taskInputs[i] || ""} />
                                            ) : (isLinkedTextStep(i) || isMultiTextStep(i)) && taskInputs[i]?.startsWith("{") ? (
                                                <div className="space-y-2 w-full text-left font-medium">
                                                    {(() => {
                                                        try {
                                                            const parsed = JSON.parse(taskInputs[i]);
                                                            return Object.entries(parsed).map(([lbl, ans], idx) => (
                                                                <div key={idx} className="flex flex-col gap-1 border-b border-gray-100 pb-2 last:border-0 last:pb-0 text-left">
                                                                    <span className="inline-flex items-center px-2.5 py-0.5 text-[10px] font-semibold bg-primary/10 text-primary self-start uppercase tracking-wider rounded-md">
                                                                        {lbl}
                                                                    </span>
                                                                    <p className="text-gray-700 font-medium text-xs pl-1">
                                                                        {ans as string}
                                                                    </p>
                                                                </div>
                                                            ));
                                                        } catch (e) {
                                                            return taskInputs[i];
                                                        }
                                                    })()}
                                                </div>
                                            ) : (
                                                taskInputs[i] || "Completed"
                                            )}
                                        </div>
                                    )}

                                    {(() => {
                                        const configuredVideo = (day1Content as any)?.taskVideos?.[i];
                                        if (!configuredVideo || !configuredVideo.url) return null;
                                        const videoId = extractYouTubeId(configuredVideo.url);
                                        if (!videoId) return null;
                                        const hasInput = !!taskInputs[i] && taskInputs[i].trim() !== "" && taskInputs[i] !== "[]";
                                        if (hasInput || isCoachPreview) {
                                            const startSec = parseTimeToSeconds(configuredVideo.start);
                                            const endSec = parseTimeToSeconds(configuredVideo.end);
                                            const embedUrl = `https://www.youtube.com/embed/${videoId}?start=${startSec}${endSec ? `&end=${endSec}` : ""}&rel=0`;
                                            return (
                                                <div className="w-full mt-4 animate-fade-in space-y-2 text-left">
                                                    <p className="text-[10px] font-black text-red-600 uppercase tracking-widest flex items-center gap-1.5 pl-1">
                                                        <Youtube className="w-3.5 h-3.5 text-red-600" /> Attached Video Resource {configuredVideo.start || configuredVideo.end ? `(${configuredVideo.start || '0'}s - ${configuredVideo.end || 'end'})` : ''}
                                                    </p>
                                                    <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-gray-200 shadow-md bg-black">
                                                        <iframe
                                                            src={embedUrl}
                                                            title="YouTube video player"
                                                            frameBorder="0"
                                                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                                            allowFullScreen
                                                            className="absolute top-0 left-0 w-full h-full"
                                                            referrerPolicy="no-referrer"
                                                        ></iframe>
                                                    </div>
                                                </div>
                                            );
                                        }
                                        return (
                                            <div className="w-full mt-4 animate-fade-in p-6 bg-red-50/30 border border-red-100 rounded-2xl flex flex-col items-center justify-center text-center gap-2 border-dashed">
                                                <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center">
                                                    <Youtube className="w-5 h-5" />
                                                </div>
                                                <p className="text-xs font-black text-gray-800 uppercase tracking-widest">Resource Locked</p>
                                                <p className="text-xs text-gray-500 font-semibold max-w-sm">
                                                    Enter your action step input above to unlock and play the attached video resource!
                                                </p>
                                            </div>
                                        );
                                    })()}

                                    <div className="mt-6 flex flex-col gap-4 w-full">
                                        <div className="flex justify-between items-center gap-4 w-full">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const prevIdx = getPrevVisibleStepIndex(i);
                                                    if (prevIdx !== -1) {
                                                        setActiveTaskIndex(prevIdx);
                                                    } else {
                                                        setGuidedStage("insight");
                                                        window.scrollTo({ top: 0, behavior: "smooth" });
                                                    }
                                                }}
                                                className="px-6 py-2.5 rounded-xl text-xs font-bold transition-all bg-white border border-gray-200 text-gray-500 hover:text-primary hover:border-primary/30 active:scale-95 cursor-pointer"
                                            >
                                                Back
                                            </button>

                                            {getNextVisibleStepIndex(i) !== -1 ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setActiveTaskIndex(getNextVisibleStepIndex(i))}
                                                    disabled={!stepCompleted}
                                                    className={`px-6 py-2.5 rounded-xl text-xs font-bold transition-all ${stepCompleted ? "bg-primary text-white hover:shadow-lg hover:shadow-primary/20 cursor-pointer active:scale-95" : "bg-gray-100 text-gray-400 cursor-not-allowed"}`}
                                                >
                                                    Next
                                                </button>
                                            ) : isDayCompleted ? (
                                                previewDay < (sprint?.duration || 0) ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => switchDay(previewDay + 1)}
                                                        className="px-6 py-2.5 rounded-xl text-xs font-bold transition-all bg-[#0E7850] text-white hover:shadow-lg hover:shadow-[#0E7850]/20 cursor-pointer active:scale-95"
                                                    >
                                                        Continue to Move {previewDay + 1}
                                                    </button>
                                                ) : (
                                                    <div className="px-6 py-2.5 text-xs font-bold text-emerald-600">
                                                        Move Complete
                                                    </div>
                                                )
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={handleCompletePreviewDay}
                                                    disabled={!isPreviewProofMet}
                                                    className={`px-6 py-2.5 rounded-xl text-xs font-bold transition-all ${isPreviewProofMet ? "bg-[#159E5B] text-white hover:shadow-lg hover:shadow-emerald-500/20 cursor-pointer active:scale-95" : "bg-gray-100 text-gray-400 cursor-not-allowed"}`}
                                                >
                                                    Submit Task
                                                </button>
                                            )}
                                        </div>

                                        {day1Content?.taskPrompts && day1Content.taskPrompts.length > 1 && (
                                            <div className="flex justify-center items-center gap-2 mt-2 w-full">
                                                {day1Content.taskPrompts.map((_: string, idx: number) => {
                                                    if (!isStepVisible(idx)) return null;
                                                    return (
                                                        <button
                                                            type="button"
                                                            key={idx}
                                                            onClick={() => {
                                                                if (isDayCompleted || idx <= activeTaskIndex) {
                                                                    setActiveTaskIndex(idx);
                                                                }
                                                            }}
                                                            className={`h-1.5 rounded-full transition-all duration-300 ${isDayCompleted || idx < activeTaskIndex ? "cursor-pointer" : "cursor-not-allowed"} ${idx === activeTaskIndex ? "w-8 bg-primary" : idx < activeTaskIndex || isDayCompleted ? "w-2 bg-primary/40 hover:bg-primary/60" : "w-2 bg-gray-200"}`}
                                                        />
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    </div>,
                    document.body
                )}
            </div>

            {/* Persistent Move Progress Bar at bottom matching Guided Mode */}
            <div className="fixed bottom-0 left-0 right-0 h-1.5 bg-gray-100/90 backdrop-blur-sm z-50 select-none">
                <div
                    className="h-full bg-[#0E7850] transition-all duration-300 ease-out"
                    style={{
                        width: `${
                            guidedStage === "insight"
                                ? 15
                                : 15 + ((activeTaskIndex + 1) / (getTotalVisibleStepsCount() || 1)) * 85
                        }%`
                    }}
                ></div>
            </div>

            <style>{`
                .no-scrollbar::-webkit-scrollbar { display: none; }
                .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
                @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
                .animate-fade-in { animation: fadeIn 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
                @keyframes slideUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
                .animate-slide-up { animation: slideUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
            `}</style>
            
            {showLockModal && sprint && createPortal(
                <>
                    {/* Backdrop Overlay */}
                    <div 
                        onClick={() => setShowLockModal(false)}
                        className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm animate-fade-in" 
                    />
                    
                    {/* Bottom Modal Sheet Container */}
                    <div className="fixed inset-x-0 bottom-0 z-[105] bg-white rounded-t-[2.5rem] shadow-[0_-10px_40px_rgba(0,0,0,0.15)] px-6 pt-8 pb-10 max-w-md mx-auto animate-slide-up border-t border-gray-100 max-h-[92vh] overflow-y-auto no-scrollbar">
                        
                        {/* Drag Pull Indicator line */}
                        <div className="w-12 h-1 bg-gray-200 rounded-full mx-auto mb-6 shrink-0" />

                        {bottomModalStep === 1 && (
                            <div className="text-center animate-fade-in">
                                <div className="w-14 h-14 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-4 text-[#0E7850] border border-emerald-100/80 shadow-xs">
                                    <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                                    </svg>
                                </div>
                                <h3 className="text-xl md:text-2xl font-black text-gray-900 tracking-tight mb-2 leading-tight">
                                    You’ve completed this Move.
                                </h3>
                                <p className="text-gray-500 font-semibold text-sm leading-relaxed mb-6">
                                    Create an account to continue to the next.
                                </p>
                                
                                <div className="space-y-3.5">
                                    {/* Sign up with Google */}
                                    <button 
                                        type="button"
                                        onClick={handleGoogleSignIn}
                                        disabled={isSubmittingAuth}
                                        className="w-full flex items-center justify-center gap-3 py-3.5 px-4 bg-white hover:bg-gray-50 text-gray-800 rounded-2xl font-bold text-sm border border-gray-200 shadow-xs hover:shadow transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                                    >
                                        <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none">
                                            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                                            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                                            <path fill="#FBBC05" d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.08H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.92l2.85-2.22.81-.6z"/>
                                            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 6.16l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                                        </svg>
                                        <span>Sign up with Google</span>
                                    </button>

                                    {/* or --- divider */}
                                    <div className="relative flex py-1 items-center">
                                        <div className="flex-grow border-t border-gray-200"></div>
                                        <span className="flex-shrink mx-3 text-xs font-semibold text-gray-400 lowercase">or</span>
                                        <div className="flex-grow border-t border-gray-200"></div>
                                    </div>

                                    {/* Sign up with email */}
                                    <button 
                                        type="button"
                                        onClick={() => {
                                            setBottomModalStep(2);
                                            setAuthMode('signup');
                                            setAuthError('');
                                        }}
                                        className="w-full py-3.5 px-4 bg-[#0E7850] hover:bg-[#0b5d3e] text-white rounded-2xl font-bold text-sm shadow-md hover:shadow-lg transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                                    >
                                        <Mail className="w-4 h-4" />
                                        <span>Sign up with email</span>
                                    </button>

                                    {/* Already have an account? Log in */}
                                    <div className="pt-2">
                                        <button 
                                            type="button"
                                            onClick={() => {
                                                setBottomModalStep(2);
                                                setAuthMode('login');
                                                setAuthError('');
                                            }}
                                            className="text-xs font-semibold text-gray-600 hover:text-[#0E7850] transition-colors py-1 cursor-pointer"
                                        >
                                            Already have an account? <span className="text-[#0E7850] font-extrabold hover:underline">Log in</span>
                                        </button>
                                    </div>

                                    <button 
                                        type="button"
                                        onClick={() => setShowLockModal(false)}
                                        className="w-full py-2 text-gray-400 rounded-xl font-semibold text-xs hover:text-gray-600 transition-colors cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </div>
                        )}

                        {bottomModalStep === 2 && (
                            <div className="animate-fade-in text-center">
                                <div className="mb-4 text-left">
                                    <h4 className="text-lg font-black text-gray-900 tracking-tight">
                                        {authMode === 'signup' ? 'Sign up with email' : 'Log in to your account'}
                                    </h4>
                                    <p className="text-xs text-gray-500 font-medium mt-0.5">
                                        {authMode === 'signup' ? 'Enter your details to save your progress and continue.' : 'Welcome back! Enter your credentials to proceed.'}
                                    </p>
                                </div>

                                <form onSubmit={authMode === 'signup' ? handleSignUpSubmit : handleLoginSubmit} className="space-y-3.5 text-left">
                                    {authMode === 'signup' && (
                                        <>
                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="space-y-1">
                                                    <label className="block text-[8px] font-black text-gray-400 uppercase tracking-widest ml-1">First Name</label>
                                                    <input 
                                                        type="text" 
                                                        required 
                                                        value={authFirstName} 
                                                        onChange={(e) => setAuthFirstName(e.target.value)} 
                                                        className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-xl outline-none font-bold text-sm focus:bg-white focus:border-primary/20 transition-all text-gray-900" 
                                                        placeholder="First Name" 
                                                    />
                                                </div>
                                                <div className="space-y-1">
                                                    <label className="block text-[8px] font-black text-gray-400 uppercase tracking-widest ml-1">Last Name</label>
                                                    <input 
                                                        type="text" 
                                                        required 
                                                        value={authLastName} 
                                                        onChange={(e) => setAuthLastName(e.target.value)} 
                                                        className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-xl outline-none font-bold text-sm focus:bg-white focus:border-primary/20 transition-all text-gray-900" 
                                                        placeholder="Last Name" 
                                                    />
                                                </div>
                                            </div>

                                            <div className="space-y-1">
                                                <label className="block text-[8px] font-black text-gray-400 uppercase tracking-widest ml-1">
                                                    Mobile Number (preferably WhatsApp)
                                                </label>
                                                <input 
                                                    type="tel" 
                                                    required 
                                                    value={authPhone} 
                                                    onChange={(e) => setAuthPhone(e.target.value)} 
                                                    className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-xl outline-none font-bold text-sm focus:bg-white focus:border-primary/20 transition-all text-gray-900" 
                                                    placeholder="Mobile Number (preferably WhatsApp)" 
                                                />
                                            </div>
                                        </>
                                    )}
                                    
                                    <div className="space-y-1">
                                        <label className="block text-[8px] font-black text-gray-400 uppercase tracking-widest ml-1">Email Address</label>
                                        <input 
                                            type="email" 
                                            required 
                                            value={authEmail} 
                                            onChange={(e) => setAuthEmail(e.target.value)} 
                                            className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-xl outline-none font-bold text-sm focus:bg-white focus:border-primary/20 focus:ring-4 focus:ring-primary/5 transition-all text-gray-900" 
                                            placeholder="Email Address" 
                                        />
                                    </div>
                                    
                                    <div className="space-y-1">
                                        <label className="block text-[8px] font-black text-gray-400 uppercase tracking-widest ml-1">
                                            {authMode === 'signup' ? 'Set Password' : 'Password'}
                                        </label>
                                        <div className="relative">
                                            <input 
                                                type={showPassword ? "text" : "password"} 
                                                required 
                                                value={authPassword} 
                                                onChange={(e) => setAuthPassword(e.target.value)} 
                                                className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-xl outline-none font-bold text-sm focus:bg-white focus:border-primary/20 focus:ring-4 focus:ring-primary/5 transition-all text-gray-900 pr-10" 
                                                placeholder="Password" 
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowPassword(!showPassword)}
                                                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1 cursor-pointer"
                                                title={showPassword ? "Hide password" : "Reveal password"}
                                            >
                                                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                            </button>
                                        </div>
                                    </div>

                                    {authError && (
                                        <p className="text-[10px] text-red-600 font-black uppercase text-center mt-2 tracking-wide">
                                            {authError}
                                        </p>
                                    )}

                                    <button 
                                        type="submit" 
                                        disabled={isSubmittingAuth}
                                        className="w-full py-4 bg-primary hover:bg-[#0b5d3e] text-white rounded-2xl shadow-lg text-[10px] font-black uppercase tracking-[0.2em] mt-2 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                                    >
                                        {isSubmittingAuth ? (
                                            <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                                        ) : (
                                            <>
                                                {authMode === 'signup' ? 'Create Account' : 'Log In'} &rarr;
                                            </>
                                        )}
                                    </button>
                                </form>

                                <div className="relative flex py-3 items-center">
                                    <div className="flex-grow border-t border-gray-100"></div>
                                    <span className="flex-shrink mx-3 text-[8px] font-black text-gray-300 uppercase tracking-widest block">or continue with</span>
                                    <div className="flex-grow border-t border-gray-100"></div>
                                </div>

                                <button 
                                    type="button" 
                                    onClick={handleGoogleSignIn}
                                    disabled={isSubmittingAuth}
                                    className="w-full flex items-center justify-center gap-2.5 py-3 border border-gray-200 rounded-full hover:bg-gray-50 transition-all font-black text-[9px] uppercase tracking-[0.15em] text-gray-700 active:scale-95 disabled:opacity-50 cursor-pointer"
                                >
                                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none">
                                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                                        <path fill="#FBBC05" d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.08H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.92l2.85-2.22.81-.6z"/>
                                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 6.16l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                                    </svg>
                                    Google
                                </button>

                                <div className="mt-5 flex flex-col items-center gap-2.5">
                                    {authMode === 'signup' ? (
                                        <p className="text-[10px] font-bold text-gray-500">
                                            Already have an account?{" "}
                                            <button 
                                                onClick={() => { setAuthMode('login'); setAuthError(''); }} 
                                                className="text-primary hover:underline font-extrabold cursor-pointer"
                                            >
                                                Login instead.
                                            </button>
                                        </p>
                                    ) : (
                                        <p className="text-[10px] font-bold text-gray-500">
                                            Don't have an account?{" "}
                                            <button 
                                                onClick={() => { setAuthMode('signup'); setAuthError(''); }} 
                                                className="text-primary hover:underline font-extrabold cursor-pointer"
                                            >
                                                Sign up
                                            </button>
                                        </p>
                                    )}
                                    
                                    <button 
                                        type="button"
                                        onClick={() => {
                                            setBottomModalStep(1);
                                            setAuthError('');
                                        }}
                                        className="text-xs font-bold text-gray-400 hover:text-gray-600 transition-colors cursor-pointer py-1"
                                    >
                                        &larr; Back
                                    </button>
                                </div>
                            </div>
                        )}

                    </div>
                </>,
                document.body
            )}

            {showBottomCancelConfirm && createPortal(
                <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
                    <div className="bg-white rounded-[2.5rem] shadow-2xl p-8 sm:p-10 max-w-sm w-full text-center relative overflow-hidden border border-gray-100">
                        <div className="w-16 h-16 bg-amber-500/10 rounded-full flex items-center justify-center mx-auto mb-6 text-amber-500">
                            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                            </svg>
                        </div>
                        <h3 className="text-xl font-black text-gray-900 tracking-tight mb-2">Are you sure?</h3>
                        <p className="text-gray-500 font-medium mb-8 text-sm leading-relaxed">
                            Canceling email verification may limit what you can do. Are you sure you want to continue?
                        </p>
                        
                        <div className="flex gap-4">
                            <button 
                                onClick={() => {
                                    deferVerification();
                                    setShowLockModal(false);
                                    setShowBottomCancelConfirm(false);
                                    const d1Content = Array.isArray(sprint?.dailyContent) ? sprint.dailyContent.find(dc => dc.day === 1) : undefined;
                                    navigate('/participant/day-success', {
                                        state: {
                                            day: 1,
                                            coinsUnlocked: 10,
                                            bridgeNote: d1Content?.bridgeNote,
                                            sprintId: sprint?.id,
                                            enrollmentId: createdEnrollmentId
                                        },
                                        replace: true
                                    });
                                }}
                                className="flex-1 py-3 bg-primary text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-primary/90 transition-colors shadow-lg active:scale-95 cursor-pointer"
                            >
                                Yes
                            </button>
                            <button 
                                onClick={() => setShowBottomCancelConfirm(false)}
                                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-gray-200 transition-colors cursor-pointer"
                            >
                                No
                            </button>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* Sprint Description Sheet */}
            {createPortal(
                <AnimatePresence>
                    {isSprintOverviewOpen && sprint && (
                        <>
                            <motion.div
                                key="overview-preview-backdrop"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.2 }}
                                className="fixed inset-0 bg-black/60 z-[9999] backdrop-blur-sm cursor-pointer"
                                onClick={() => setIsSprintOverviewOpen(false)}
                            />
                            <motion.div
                                key="overview-preview-sheet"
                                initial={{ y: "100%" }}
                                animate={{ y: 0 }}
                                exit={{ y: "100%" }}
                                transition={{ type: "spring", damping: 25, stiffness: 300 }}
                                className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-white rounded-t-[2.5rem] shadow-[0_-15px_40px_rgba(0,0,0,0.2)] border-t border-gray-100 z-[10000] p-5 sm:p-6 overflow-y-auto max-h-[85vh] sm:max-h-[80vh] pb-8 text-left font-sans"
                            >
                                {/* Drag Handle indicator */}
                                <div className="w-12 h-1 bg-gray-200 rounded-full mx-auto mb-4"></div>

                                {/* Close button */}
                                <button
                                    type="button"
                                    onClick={() => setIsSprintOverviewOpen(false)}
                                    className="absolute top-5 right-5 p-1.5 rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
                                >
                                    <X className="w-5 h-5" />
                                </button>

                                {/* Category / Duration */}
                                <div className="flex items-center gap-2 mb-3">
                                    <span className="text-[9px] font-black uppercase tracking-[0.2em] text-[#0E7850] bg-[#0E7850]/5 px-2.5 py-1 rounded-lg">
                                        {sprint.category || "Growth"}
                                    </span>
                                    <span className="text-[9px] font-black uppercase tracking-[0.2em] text-rose-600 bg-rose-50 px-2.5 py-1 rounded-lg">
                                        {sprint.duration || 7} Moves
                                    </span>
                                </div>

                                {/* Sprint Title */}
                                <h3 className="text-xl font-black tracking-tight leading-tight text-gray-900 mb-3 uppercase">
                                    {sprint.title}
                                </h3>

                                {/* Description with Paged Slides */}
                                <div className="mb-4">
                                    <PagedSprintDescription text={sprint.description || sprint.subtitle || "Unlock consistency and start your rise."} />
                                </div>

                                {/* Action button */}
                                <button
                                    type="button"
                                    onClick={() => setIsSprintOverviewOpen(false)}
                                    className="w-full py-3.5 bg-gray-900 text-white rounded-2xl font-black uppercase tracking-[0.2em] text-[10px] sm:text-[11px] shadow-xl hover:scale-[1.01] active:scale-95 transition-all text-center flex items-center justify-center gap-2 cursor-pointer mt-2"
                                >
                                    Got It
                                </button>
                            </motion.div>
                        </>
                    )}
                </AnimatePresence>,
                document.body
            )}
            <FullBleedProgressNoteSlide
                isOpen={!!pendingProgressNoteSlide}
                day={pendingProgressNoteSlide?.day || previewDay}
                totalDays={sprint?.duration}
                sprintId={sprint?.id || sprintId}
                enrollmentId={previewEnrollment?.id}
                sprintTitle={sprint?.title}
                noteText={pendingProgressNoteSlide?.formattedNote || ''}
                moveNotes={pendingProgressNoteSlide?.moveNotes}
                isCoachPreview={isCoachPreview}
                sprint={sprint}
                enrollment={previewEnrollment}
                selectedTier={preselectedTier || previewEnrollment?.selectedTier || null}
                onDownloadUnlocked={() =>
                    setPreviewEnrollment((prev) =>
                        prev ? { ...prev, progressReportDownloadUnlocked: true } : prev
                    )
                }
                onContinue={() => {
                    const next = pendingProgressNoteSlide?.onContinue;
                    setPendingProgressNoteSlide(null);
                    if (next) next();
                }}
            />
            <ActionStepConfirmModal
                isOpen={confirmMarkStepIndex !== null}
                onConfirm={() => {
                    if (confirmMarkStepIndex !== null) {
                        const newInputs = [...taskInputs];
                        newInputs[confirmMarkStepIndex] = "Completed";
                        setTaskInputs(newInputs);
                        setConfirmMarkStepIndex(null);
                    }
                }}
                onSkip={() => {
                    if (confirmMarkStepIndex !== null) {
                        const idx = confirmMarkStepIndex;
                        const newInputs = [...taskInputs];
                        newInputs[idx] = "Skipped";
                        setTaskInputs(newInputs);
                        setConfirmMarkStepIndex(null);
                        if (getNextVisibleStepIndex(idx) !== -1) {
                            setActiveTaskIndex(getNextVisibleStepIndex(idx));
                        }
                    }
                }}
                onCancel={() => setConfirmMarkStepIndex(null)}
            />
        </div>
    );
};

export default SprintPreview;
