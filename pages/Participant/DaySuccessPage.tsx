import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { sprintService } from '../../services/sprintService';
import { sprintAnalyticsService } from '../../services/sprintAnalyticsService';
import { userService } from '../../services/userService';
import { db } from '../../services/firebase';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, Sparkles, Bell, Check, Award, Tag, Mail, X } from 'lucide-react';
import { toast } from 'sonner';
import { triggerHaptic, hapticPatterns } from '../../utils/haptics';
import { pushNotificationService } from '../../services/pushNotificationService';
import { formatInterpolatedText } from '../../src/utils/stepPlaceholderUtils';
import { ParticipantSprint, Sprint, UserRole } from '../../types';
import { doesPreviewEnrollmentRequirePayment } from '../../utils/sprintUtils';
import { PreviewPaymentBottomModal } from '../../components/PreviewPaymentBottomModal';
import WhatComingNextPreviewSlide, { resolveValidPreviewCards } from '../../components/WhatComingNextPreviewSlide';

const DaySuccessPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  // Retrieve parameters from state or use sensible fallbacks
  const completedDay = location.state?.day || 1;
  const initialBridgeNote = location.state?.bridgeNote;
  const initialCompletionNote = location.state?.completionNote || location.state?.dayContent?.completionNote;

  const [resolvedEnrollmentId, setResolvedEnrollmentId] = useState<string | null>(location.state?.enrollmentId || null);
  const [liveSprint, setLiveSprint] = useState<Sprint | null>(location.state?.sprint || null);
  const [liveEnrollment, setLiveEnrollment] = useState<ParticipantSprint | null>(location.state?.enrollment || null);
  const [showPaymentIntervention, setShowPaymentIntervention] = useState<boolean>(
    Boolean(location.state?.openPaymentIntervention)
  );
  const [showWhatsComingNext, setShowWhatsComingNext] = useState<boolean>(false);
  const [pendingPreviewTransition, setPendingPreviewTransition] = useState<{
    requiresPayment: boolean;
    enrollmentId: string | null;
    sprintId?: string;
    nextDay: number;
    resolvedSprint: Sprint | null;
    currentEnrollment: ParticipantSprint | null;
    isCoachPreviewMode?: boolean;
    returnToPreviewUrl?: string;
  } | null>(null);

  // No day success page at the completion of a sprint: redirect immediately to next sprint / completion
  useEffect(() => {
    const sprintDuration = location.state?.sprint?.duration || location.state?.enrollment?.progress?.length || 5;
    const isSprintLastDay = completedDay >= sprintDuration;
    if (isSprintLastDay) {
      const sId = location.state?.sprintId || location.state?.sprint?.id;
      const enrollmentId = location.state?.enrollmentId || resolvedEnrollmentId;
      const isCoach = ((user as any)?.role === 'coach' || (user as any)?.role === 'admin' || user?.role === UserRole.COACH || user?.role === UserRole.ADMIN) && Boolean(location.state?.isPreview || location.state?.returnToPreviewUrl);
      
      if (isCoach) {
        const returnToPreviewUrl = location.state?.returnToPreviewUrl || (sId ? `/coach/sprint/preview/${sId}` : '/coach-dashboard');
        navigate(returnToPreviewUrl, { replace: true, state: { resetPreview: true } });
        return;
      }

      if (enrollmentId) {
        sprintService.completeSprint(enrollmentId).catch(() => {});
      }
      navigate('/participant/next-sprint', {
        replace: true,
        state: { justCompletedSprintId: sId }
      });
    }
  }, [completedDay, location.state, resolvedEnrollmentId, user, navigate]);

  useEffect(() => {
    const sId = location.state?.sprintId || location.state?.sprint?.id;
    if (completedDay === 1 && sId) {
      sprintAnalyticsService.trackMove1Success(sId, user?.id);
    }
  }, [completedDay, location.state?.sprintId, location.state?.sprint?.id, user?.id]);

  // Guaranteed persistence for Move 1 inputs across all sign-up pathways
  useEffect(() => {
    if (!user || completedDay !== 1) return;
    const isCoachPreview = ((user as any)?.role === 'coach' || (user as any)?.role === 'admin' || user?.role === UserRole.COACH || user?.role === UserRole.ADMIN) && Boolean(location.state?.isPreview || location.state?.returnToPreviewUrl);
    if (isCoachPreview) return;

    const targetSprintId = location.state?.sprintId || location.state?.sprint?.id || (user as any)?.enrolledSprintIds?.[0];
    if (!targetSprintId) return;

    const ensureMove1Saved = async () => {
      try {
        let inputsToSave: string[] = [];
        if (Array.isArray(location.state?.taskInputs) && location.state.taskInputs.length > 0) {
          inputsToSave = location.state.taskInputs;
        } else if (Array.isArray(location.state?.answers) && location.state.answers.length > 0) {
          inputsToSave = location.state.answers;
        }

        if (inputsToSave.length === 0) {
          try {
            const rawPending = localStorage.getItem('pending_first_action');
            if (rawPending) {
              const parsed = JSON.parse(rawPending);
              if (parsed?.taskInputs && Array.isArray(parsed.taskInputs) && parsed.taskInputs.length > 0) {
                inputsToSave = parsed.taskInputs;
              } else if (parsed?.allDayInputs?.[1] && Array.isArray(parsed.allDayInputs[1])) {
                inputsToSave = parsed.allDayInputs[1];
              } else if (parsed?.firstActionInput) {
                inputsToSave = [parsed.firstActionInput];
              }
            }
          } catch (e) {}
        }

        if (inputsToSave.length === 0) {
          try {
            const rawStored = localStorage.getItem(`preview_all_inputs_${targetSprintId}`);
            if (rawStored) {
              const parsed = JSON.parse(rawStored);
              if (parsed?.[1] && Array.isArray(parsed[1])) {
                inputsToSave = parsed[1];
              }
            }
          } catch (e) {}
        }

        const enrollments = await sprintService.getUserEnrollments(user.id);
        let enrollment = enrollments.find(e => e.sprint_id === targetSprintId);

        const primarySubmission = inputsToSave.find(a => a && String(a).trim().length > 0) || inputsToSave[0] || "";
        const now = new Date().toISOString();

        let pendingSelectedTier: 'standard' | 'complete' | undefined =
          location.state?.selectedTier === 'standard' || location.state?.selectedTier === 'complete'
            ? location.state.selectedTier
            : undefined;
        try {
          const rawPending = localStorage.getItem('pending_first_action');
          if (rawPending) {
            const parsed = JSON.parse(rawPending);
            if (!pendingSelectedTier && (parsed?.selectedTier === 'standard' || parsed?.selectedTier === 'complete')) {
              pendingSelectedTier = parsed.selectedTier;
            }
          }
        } catch (e) {}

        const hadPendingPreview = Boolean(localStorage.getItem('pending_first_action'));

        if (!enrollment) {
          enrollment = await sprintService.enrollUser(user.id, targetSprintId, location.state?.sprint?.duration || 7, {
            firstActionInput: primarySubmission,
            taskInputs: inputsToSave,
            completed: true,
            ...(hadPendingPreview ? { startedFromPreview: true } : {}),
            ...(pendingSelectedTier ? { selectedTier: pendingSelectedTier } : {})
          });
        }

        if (enrollment) {
          setResolvedEnrollmentId(enrollment.id);
          setLiveEnrollment(enrollment);
          const enrollmentRef = doc(db, "users", user.id, "enrollments", enrollment.id);
          const snap = await getDoc(enrollmentRef);
          if (snap.exists()) {
            const data: any = snap.data();
            const currentProgress = Array.isArray(data?.progress) ? data.progress : [];
            const move1 = currentProgress[0] || { day: 1 };
            const existingAnswers = Array.isArray(move1.answers) ? move1.answers : [];
            const needsUpdate = !move1.completed || existingAnswers.length === 0 || existingAnswers.every((a: any) => !a || String(a).trim().length === 0);

            if (needsUpdate && inputsToSave.length > 0) {
              const updatedProgress = [...currentProgress];
              updatedProgress[0] = {
                ...move1,
                day: 1,
                completed: true,
                completedAt: move1.completedAt || now,
                answers: inputsToSave,
                taskInputs: inputsToSave,
                submission: primarySubmission || move1.submission || inputsToSave[0] || ""
              };
              await updateDoc(enrollmentRef, {
                progress: updatedProgress,
                last_activity_at: now
              });
              console.log("[DaySuccessPage] Successfully enforced Move 1 answers persistence to Firestore");
            }
          }
          await userService.addUserEnrollment(user.id, targetSprintId).catch(() => {});
          localStorage.removeItem('pending_first_action');
          localStorage.removeItem('vectorise_last_sprint');
        }
      } catch (err) {
        console.error("[DaySuccessPage] Error ensuring Move 1 saved:", err);
      }
    };

    ensureMove1Saved();
  }, [user, completedDay, location.state]);

  useEffect(() => {
    if (!user) return;
    const targetSprintId = location.state?.sprintId || location.state?.sprint?.id;

    if (resolvedEnrollmentId) {
      getDoc(doc(db, 'users', user.id, 'enrollments', resolvedEnrollmentId))
        .then((snap) => {
          if (snap.exists()) {
            setLiveEnrollment({ id: snap.id, ...(snap.data() as any) } as ParticipantSprint);
          }
        })
        .catch((err) => console.error("Error fetching live enrollment in DaySuccessPage:", err));
      return;
    }

    if (targetSprintId || !resolvedEnrollmentId) {
      sprintService.getUserEnrollments(user.id).then(enrollments => {
        const found = targetSprintId 
          ? enrollments.find(e => e.sprint_id === targetSprintId)
          : enrollments[0];
        if (found) {
          setResolvedEnrollmentId(found.id);
          setLiveEnrollment(found);
        }
      }).catch(err => console.error("Error resolving enrollment in DaySuccessPage:", err));
    }
  }, [resolvedEnrollmentId, user, location.state]);

  const isCoachPreview = ((user as any)?.role === 'coach' || (user as any)?.role === 'admin' || user?.role === UserRole.COACH || user?.role === UserRole.ADMIN) && Boolean(location.state?.isPreview || location.state?.returnToPreviewUrl);

  const handleExit = () => {
    const sprintId = location.state?.sprintId || location.state?.sprint?.id;
    const returnToPreviewUrl = location.state?.returnToPreviewUrl;
    const enrollmentId = location.state?.enrollmentId || resolvedEnrollmentId;
    const sprintDuration = location.state?.sprint?.duration || location.state?.enrollment?.progress?.length || 5;
    const isFinished = completedDay >= sprintDuration;
    const nextDay = isFinished ? sprintDuration : completedDay + 1;

    if (isCoachPreview) {
      if (sprintId) {
        try {
          sessionStorage.removeItem(`vectorise_preview_enrollment_${sprintId}`);
        } catch (e) {}
      }
      navigate(returnToPreviewUrl ? returnToPreviewUrl : '/coach-dashboard', { replace: true, state: { resetPreview: true } });
      return;
    }

    if (isFinished) {
      navigate('/participant/next-sprint', { replace: true, state: { justCompletedSprintId: sprintId } });
      return;
    }

    if (enrollmentId) {
      navigate(`/participant/sprint/${enrollmentId}?day=${nextDay}`, { 
        replace: true,
        state: { targetDay: nextDay }
      });
      return;
    }

    if (user) {
      navigate('/participant-dashboard', { replace: true });
    } else {
      navigate('/');
    }
  };

  const [liveBridgeNote, setLiveBridgeNote] = useState<string | null>(initialBridgeNote || null);
  const [liveCompletionNote, setLiveCompletionNote] = useState<string | null>(initialCompletionNote || null);

  // Subscribe to real-time updates for the sprint's metadata, bridge note, and completion note
  useEffect(() => {
    const targetSprintId = location.state?.sprintId || (user as any)?.enrolledSprintIds?.[0] || localStorage.getItem('vectorise_last_sprint');
    if (!targetSprintId) return;

    const unsubscribe = sprintService.subscribeToSprint(targetSprintId, (sprintData) => {
      if (sprintData) {
        setLiveSprint(sprintData);
        if (Array.isArray(sprintData.dailyContent)) {
          const dContent = sprintData.dailyContent.find((dc: any) => dc.day === completedDay);
          if (dContent) {
            if (typeof dContent.bridgeNote === 'string' && dContent.bridgeNote.trim()) {
              setLiveBridgeNote(dContent.bridgeNote);
            }
            if (typeof dContent.completionNote === 'string' && dContent.completionNote.trim()) {
              setLiveCompletionNote(dContent.completionNote);
            }
          }
        }
      }
    });

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [location.state?.sprintId, completedDay, user]);

  const sprintDuration = location.state?.sprint?.duration || 7;
  const isSprintLastDay = completedDay >= sprintDuration;

  const rawBridgeNote = isSprintLastDay ? '' : (liveBridgeNote || initialBridgeNote || '');
  const dayContent = location.state?.sprint?.dailyContent?.find((d: any) => Number(d?.day) === completedDay) || location.state?.dayContent;

  const formattedBridgeNote = rawBridgeNote
    ? formatInterpolatedText(
        rawBridgeNote,
        dayContent,
        location.state?.taskInputs,
        location.state?.sprint?.dailyContent || location.state?.allDaysContent,
        location.state?.enrollment?.progress || location.state?.allDaysInputs,
        user
      )
    : '';

  const displayBridgeNote = formattedBridgeNote
    ? formattedBridgeNote
    : (isSprintLastDay ? '' : '');

  const rawCompletionNote = isSprintLastDay ? (liveCompletionNote || initialCompletionNote || '') : '';
  const formattedCompletionNote = rawCompletionNote
    ? formatInterpolatedText(
        rawCompletionNote,
        dayContent,
        location.state?.taskInputs,
        location.state?.sprint?.dailyContent || location.state?.allDaysContent,
        location.state?.enrollment?.progress || location.state?.allDaysInputs,
        user
      )
    : '';

  const displayCompletionNote = formattedCompletionNote;

  // Push notification subscription states
  const [isSubscribed, setIsSubscribed] = useState<boolean>(true); // default true to prevent flicker
  const [isSubscribedChecked, setIsSubscribedChecked] = useState(false);
  const [isSetForTomorrow, setIsSetForTomorrow] = useState(false);
  const [isSubscribing, setIsSubscribing] = useState(false);

  useEffect(() => {
    // Check if user is already subscribed to push notifications
    const checkPushSubscription = async () => {
      try {
        const status = await pushNotificationService.getPushStatus();
        const hasFcmToken = !!((user as any)?.fcmToken || (user as any)?.pushSubscription);
        const subscribed = status.subscribed && hasFcmToken;
        setIsSubscribed(subscribed);
      } catch (err) {
        console.error('[DaySuccessPage] Error checking push status:', err);
      } finally {
        setIsSubscribedChecked(true);
      }
    };

    checkPushSubscription();
  }, [user]);

  useEffect(() => {
    // Play satisfying success haptic feedback on entry
    triggerHaptic(hapticPatterns.success);

    // Play completion sound on entry
    try {
      const audio = new Audio("https://assets.mixkit.co/active_storage/sfx/2013/2013-preview.mp3");
      audio.play().catch((e) => console.error("Sound playback deferred/failed:", e));
    } catch (e) {
      console.error("Audio initialization failed:", e);
    }
  }, []);

  const handleStepUp = async () => {
    triggerHaptic(hapticPatterns.light);
    const sprintId = location.state?.sprintId || liveSprint?.id || location.state?.sprint?.id;
    const returnToPreviewUrl = location.state?.returnToPreviewUrl;
    let enrollmentId = location.state?.enrollmentId || resolvedEnrollmentId;
    const effectiveSprint: Sprint | null = liveSprint || location.state?.sprint || null;
    const sprintDuration = effectiveSprint?.duration || liveEnrollment?.progress?.length || location.state?.enrollment?.progress?.length || 5;
    const isFinished = completedDay >= sprintDuration;
    const nextDay = isFinished ? sprintDuration : completedDay + 1;

    if (isCoachPreview) {
      if (completedDay >= sprintDuration) {
        if (sprintId) {
          try {
            sessionStorage.removeItem(`vectorise_preview_enrollment_${sprintId}`);
          } catch (e) {}
        }
        toast.success("Sprint Preview Completed!");
        navigate(returnToPreviewUrl ? returnToPreviewUrl : '/coach-dashboard', { replace: true, state: { resetPreview: true } });
        return;
      }

      const validPreviewCards =
        completedDay === 2
          ? resolveValidPreviewCards(effectiveSprint, effectiveSprint?.actionPreviewCards)
          : [];
      if (validPreviewCards.length > 0) {
        setPendingPreviewTransition({
          requiresPayment: false,
          enrollmentId: enrollmentId || null,
          sprintId,
          nextDay,
          resolvedSprint: effectiveSprint,
          currentEnrollment: liveEnrollment || location.state?.enrollment || null,
          isCoachPreviewMode: true,
          returnToPreviewUrl,
        });
        setShowWhatsComingNext(true);
        return;
      }

      const targetUrl = returnToPreviewUrl || (sprintId ? `/coach/sprint/preview/${sprintId}` : `/sprint/preview/${sprintId}`);
      navigate(`${targetUrl}?day=${nextDay}`, {
        replace: true,
        state: {
          sprint: effectiveSprint,
          enrollment: location.state?.enrollment,
          targetDay: nextDay,
          isPreview: true,
          returnToPreviewUrl: returnToPreviewUrl || targetUrl
        }
      });
      return;
    }

    if (isFinished) {
      if (enrollmentId) {
        sprintService.completeSprint(enrollmentId).catch(() => {});
      }
      navigate('/participant/next-sprint', { 
        replace: true, 
        state: { justCompletedSprintId: sprintId } 
      });
      return;
    }

    // After Move 2 Bridge Note display: show What's Coming Next preview cards if configured by admin,
    // then trigger the bottom nav bar payment intervention (or continue to Move 3 if unlocked/free).
    if (completedDay >= 2 && user) {
      let currentEnrollment: ParticipantSprint | null = liveEnrollment || location.state?.enrollment || null;
      let resolvedSprint: Sprint | null = effectiveSprint;

      if (!currentEnrollment && enrollmentId) {
        try {
          const snap = await getDoc(doc(db, 'users', user.id, 'enrollments', enrollmentId));
          if (snap.exists()) {
            currentEnrollment = { id: snap.id, ...(snap.data() as any) } as ParticipantSprint;
            setLiveEnrollment(currentEnrollment);
          }
        } catch (err) {
          console.error("[DaySuccessPage] Error loading enrollment before step up:", err);
        }
      } else if (!currentEnrollment && sprintId) {
        try {
          const enrollments = await sprintService.getUserEnrollments(user.id);
          const found = enrollments.find((e) => e.sprint_id === sprintId);
          if (found) {
            currentEnrollment = found;
            enrollmentId = found.id;
            setResolvedEnrollmentId(found.id);
            setLiveEnrollment(found);
          }
        } catch (err) {
          console.error("[DaySuccessPage] Error resolving enrollment before step up:", err);
        }
      }

      if (!resolvedSprint && sprintId) {
        try {
          resolvedSprint = await sprintService.getSprintById(sprintId);
          if (resolvedSprint) setLiveSprint(resolvedSprint);
        } catch (err) {
          console.error("[DaySuccessPage] Error resolving sprint before step up:", err);
        }
      }

      const requiresPayment = doesPreviewEnrollmentRequirePayment(currentEnrollment, resolvedSprint);
      const validPreviewCards =
        completedDay === 2
          ? resolveValidPreviewCards(resolvedSprint, resolvedSprint?.actionPreviewCards)
          : [];

      if (validPreviewCards.length > 0) {
        setPendingPreviewTransition({
          requiresPayment,
          enrollmentId: enrollmentId || null,
          sprintId: resolvedSprint?.id || sprintId,
          nextDay,
          resolvedSprint,
          currentEnrollment,
          isCoachPreviewMode: false,
        });
        setShowWhatsComingNext(true);
        return;
      }

      if (requiresPayment) {
        setShowPaymentIntervention(true);
        return;
      }
    }

    // For authenticated users: ALWAYS route to the real normal SprintView!
    if (enrollmentId) {
      navigate(`/participant/sprint/${enrollmentId}?day=${nextDay}`, { 
        replace: true,
        state: {
          targetDay: nextDay
        }
      });
      return;
    }

    if (user) {
      sprintService.getUserEnrollments(user.id).then(async (enrollments) => {
        const found = sprintId ? enrollments.find(e => e.sprint_id === sprintId) : enrollments[0];
        if (found) {
          let resolvedSprintForFound: Sprint | null = effectiveSprint;
          if (!resolvedSprintForFound && found.sprint_id) {
            try {
              resolvedSprintForFound = await sprintService.getSprintById(found.sprint_id);
              if (resolvedSprintForFound) setLiveSprint(resolvedSprintForFound);
            } catch (e) {}
          }
          const requiresPayment = doesPreviewEnrollmentRequirePayment(found, resolvedSprintForFound);
          const validPreviewCards =
            completedDay === 2
              ? resolveValidPreviewCards(resolvedSprintForFound, resolvedSprintForFound?.actionPreviewCards)
              : [];
          if (validPreviewCards.length > 0) {
            setResolvedEnrollmentId(found.id);
            setLiveEnrollment(found);
            setPendingPreviewTransition({
              requiresPayment,
              enrollmentId: found.id,
              sprintId: resolvedSprintForFound?.id || found.sprint_id || sprintId,
              nextDay,
              resolvedSprint: resolvedSprintForFound,
              currentEnrollment: found,
              isCoachPreviewMode: false,
            });
            setShowWhatsComingNext(true);
            return;
          }
          if (completedDay >= 2 && requiresPayment) {
            setResolvedEnrollmentId(found.id);
            setLiveEnrollment(found);
            setShowPaymentIntervention(true);
            return;
          }
          navigate(`/participant/sprint/${found.id}?day=${nextDay}`, { 
            replace: true,
            state: { 
              targetDay: nextDay 
            }
          });
        } else if (sprintId) {
          try {
            const newEnr = await sprintService.enrollUser(user.id, sprintId, sprintDuration);
            navigate(`/participant/sprint/${newEnr.id}?day=${nextDay}`, { 
              replace: true,
              state: { targetDay: nextDay }
            });
          } catch (e) {
            navigate('/participant-dashboard', { replace: true });
          }
        } else {
          navigate('/participant-dashboard', { replace: true });
        }
      }).catch(() => {
        navigate('/participant-dashboard', { replace: true });
      });
      return;
    }

    handleExit();
  };

  const handleRemindMeTomorrow = async () => {
    triggerHaptic(hapticPatterns.medium);
    setIsSubscribing(true);

    try {
      if (user?.id) {
        await pushNotificationService.subscribeUser(user.id);
      }
    } catch (err) {
      console.log('[DaySuccessPage] User permission or push subscription attempt result:', err);
    } finally {
      setIsSubscribing(false);
      setIsSetForTomorrow(true);
      triggerHaptic(hapticPatterns.success);
    }
  };

  const sprint = location.state?.sprint;
  const isFlowSprint = sprint?.previewMode === 'flow';

  const [emailInput, setEmailInput] = useState(user?.email || '');
  const [emailError, setEmailError] = useState('');

  const getCtaUrlWithEmail = (baseUrl: string, email: string) => {
    if (!baseUrl) return '';
    if (!email) return baseUrl;
    try {
      const separator = baseUrl.includes('?') ? '&' : '?';
      return `${baseUrl}${separator}email=${encodeURIComponent(email)}&prefilled_email=${encodeURIComponent(email)}&customer_email=${encodeURIComponent(email)}`;
    } catch (e) {
      return baseUrl;
    }
  };

  const handleCtaClick = (e: React.MouseEvent<HTMLAnchorElement, MouseEvent>) => {
    if (!emailInput || !emailInput.includes('@')) {
      e.preventDefault();
      setEmailError('Please enter a valid email address to track your payment.');
      return;
    }
    setEmailError('');
  };

  if (isFlowSprint && isSprintLastDay) {
    return (
      <div className="min-h-[100dvh] w-screen bg-[#FDFDFD] flex flex-col justify-between p-6 md:p-12 overflow-x-hidden relative text-gray-900 font-sans">
        {/* Background Ambience */}
        <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
          <div className="absolute -top-[20%] -left-[10%] w-[60%] h-[50%] bg-[#0E7850]/5 rounded-full blur-[120px]" />
          <div className="absolute -bottom-[10%] -right-[10%] w-[50%] h-[50%] bg-[#0E7850]/5 rounded-full blur-[120px]" />
        </div>

        {/* Top Header Bar */}
        <div className="relative z-10 w-full max-w-lg mx-auto flex flex-col items-center pt-4 pb-2 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-full text-amber-800">
            <Award className="w-3.5 h-3.5 text-amber-600" />
            <span className="text-xs font-black uppercase tracking-wider">
              Sprint Fully Completed!
            </span>
          </div>
        </div>

        {/* Main Content Landing Page */}
        <main className="relative z-10 max-w-lg w-full mx-auto flex-1 flex flex-col justify-center items-center py-8 text-center space-y-6">
          <motion.div 
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.1, duration: 0.5 }}
            className="space-y-4"
          >
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-gray-900 tracking-tight leading-tight uppercase">
              {sprint?.offerTitle || "Upgrade to the Premium Masterclass"}
            </h1>
            
            {sprint?.offerPrice ? (
              <div className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0E7850]/10 border border-[#0E7850]/20 rounded-full text-[#0E7850] text-sm font-black uppercase tracking-wider font-mono">
                <Tag className="w-4 h-4 text-[#0E7850]" />
                <span>Special Price: ${sprint?.offerPrice}</span>
              </div>
            ) : null}

            <p className="text-base text-gray-500 leading-relaxed pt-2 max-w-md mx-auto">
              {sprint?.offerDescription || "Unlock permanent access to all your results, download exclusive companion resources, and accelerate your development with personalized feedback from the coach."}
            </p>

            {displayCompletionNote ? (
              <p className="text-xs sm:text-sm md:text-base font-black text-gray-900 tracking-tight leading-tight py-4 max-w-md mx-auto italic">
                "{displayCompletionNote}"
              </p>
            ) : null}
          </motion.div>

          {/* Core Trust Pillars */}
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.5 }}
            className="w-full bg-gray-50/50 p-6 rounded-[2rem] border border-gray-100 text-left space-y-3 max-w-md"
          >
            <div className="flex items-start gap-3">
              <span className="text-[#0E7850] font-bold text-lg select-none">✓</span>
              <p className="text-xs font-semibold text-gray-600">Full lifetime access to this sprint and future iterations.</p>
            </div>
            <div className="flex items-start gap-3">
              <span className="text-[#0E7850] font-bold text-lg select-none">✓</span>
              <p className="text-xs font-semibold text-gray-600">Verified certification of completion to showcase your achievement.</p>
            </div>
            <div className="flex items-start gap-3">
              <span className="text-[#0E7850] font-bold text-lg select-none">✓</span>
              <p className="text-xs font-semibold text-gray-600">Downloadable interactive worksheets and summary notes.</p>
            </div>
          </motion.div>

          {/* Email Tracking Input Card */}
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35, duration: 0.5 }}
            className="w-full max-w-md bg-gray-50/80 p-6 rounded-[2rem] border border-gray-100 text-left space-y-3"
          >
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1">
              Your Payment Tracking Email
            </label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">
                <Mail className="w-4 h-4 text-gray-400" />
              </span>
              <input
                type="email"
                value={emailInput}
                onChange={(e) => {
                  setEmailInput(e.target.value);
                  if (emailError) setEmailError('');
                }}
                placeholder="name@example.com"
                className="w-full pl-11 pr-4 py-3 bg-white border border-gray-200 focus:border-[#0E7850] focus:ring-1 focus:ring-[#0E7850] rounded-2xl text-xs font-semibold outline-none transition-all shadow-sm text-gray-900"
              />
            </div>
            {emailError ? (
              <p className="text-[10px] font-bold text-red-500 tracking-wide uppercase">
                {emailError}
              </p>
            ) : (
              <p className="text-[9px] text-gray-400 font-medium leading-normal">
                Enter the email you intend to use at checkout. The coach uses this to automatically track and verify your payment to unlock permanent access.
              </p>
            )}
          </motion.div>
        </main>

        {/* CTA Button Footer */}
        <footer className="relative z-10 w-full max-w-md mx-auto py-4">
          <motion.div
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.4, duration: 0.5 }}
            className="space-y-3"
          >
            {sprint?.offerCtaUrl ? (
              <a
                href={getCtaUrlWithEmail(sprint.offerCtaUrl, emailInput)}
                onClick={handleCtaClick}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-4 bg-[#0E7850] hover:bg-[#0c6644] text-white rounded-3xl font-black uppercase tracking-[0.15em] text-xs transition-all shadow-lg active:scale-95 flex items-center justify-center gap-2 cursor-pointer text-center animate-pulse"
              >
                <span>{sprint?.offerCtaText || "Get Access Now"}</span>
                <ArrowRight className="w-4 h-4 text-white" />
              </a>
            ) : (
              <button
                disabled
                className="w-full py-4 bg-gray-300 text-gray-500 rounded-3xl font-black uppercase tracking-[0.15em] text-xs flex items-center justify-center gap-2"
              >
                <span>Offer link not set by coach</span>
              </button>
            )}
            <button
              onClick={() => navigate('/explore', { replace: true })}
              className="w-full py-3 bg-transparent text-gray-400 hover:text-gray-600 text-xs font-black uppercase tracking-widest transition-all cursor-pointer"
            >
              Back to Explore
            </button>
          </motion.div>
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-screen bg-[#FDFDFD] flex flex-col justify-between p-6 md:p-12 overflow-x-hidden relative">
      {/* Background Ambience */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
        <div className="absolute -top-[20%] -left-[10%] w-[60%] h-[50%] bg-[#0E7850]/5 rounded-full blur-[120px]" />
        <div className="absolute -bottom-[10%] -right-[10%] w-[50%] h-[50%] bg-[#0E7850]/5 rounded-full blur-[120px]" />
      </div>

      {/* Top Header Bar with Day complete badge */}
      <div className="relative z-10 w-full max-w-md mx-auto flex justify-between items-center pt-2 pb-2">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#0E7850]/10 border border-[#0E7850]/20 rounded-full text-[#0E7850]">
            <Sparkles className="w-3.5 h-3.5 text-[#0E7850] animate-pulse" />
            <span className="text-xs font-black uppercase tracking-wider">
              Move {completedDay} is complete!
            </span>
          </div>
        </div>
        {isCoachPreview && (
          <button
            type="button"
            onClick={handleExit}
            className="w-9 h-9 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-full transition-all cursor-pointer flex items-center justify-center shadow-xs active:scale-95 shrink-0"
            title="Exit Preview"
            aria-label="Exit Preview"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Main Content Container */}
      <main className="relative z-10 max-w-md w-full mx-auto flex-1 flex flex-col justify-center items-start py-4">
        
        {/* Bridge note headline */}
        <motion.div 
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.1, duration: 0.5 }}
          className="w-full text-left my-auto py-4"
        >
          {displayBridgeNote ? (
            <p className="text-3xl sm:text-4xl md:text-5xl font-black text-gray-900 tracking-tight leading-tight">
              {displayBridgeNote}
            </p>
          ) : (
            <p className="text-3xl sm:text-4xl md:text-5xl font-black text-gray-900 tracking-tight leading-tight">
              Great momentum today. Keep building your daily habit!
            </p>
          )}

          {/* Remind me tomorrow button for unsubscribed users (Day 2 onwards) */}
          {completedDay >= 2 && !isSubscribed && isSubscribedChecked && (
            <div className="mt-6">
              <AnimatePresence mode="wait">
                {!isSetForTomorrow ? (
                  <motion.button
                    key="remind-btn"
                    initial={{ opacity: 0, scale: 0.95, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={handleRemindMeTomorrow}
                    disabled={isSubscribing}
                    className="inline-flex items-center gap-2.5 px-5 py-3 bg-[#0E7850]/10 hover:bg-[#0E7850]/15 border border-[#0E7850]/20 text-[#0E7850] rounded-2xl text-xs sm:text-sm font-black uppercase tracking-wider transition-all cursor-pointer shadow-xs active:scale-95"
                  >
                    <Bell className="w-4 h-4 text-[#0E7850]" />
                    <span>{isSubscribing ? 'Setting reminder...' : 'Remind me for next move'}</span>
                  </motion.button>
                ) : (
                  <motion.div
                    key="success-badge"
                    initial={{ opacity: 0, scale: 0.8, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-50 border border-emerald-200/80 text-emerald-800 rounded-2xl text-xs sm:text-sm font-black tracking-wide shadow-xs"
                  >
                    <Check className="w-4 h-4 text-emerald-600 stroke-[3]" />
                    <span>You’re set for next move</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </motion.div>

      </main>

      {/* CTA Button Footer */}
      <footer className="relative z-10 w-full max-w-md mx-auto py-2">
        <motion.button
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.4, duration: 0.5 }}
          onClick={handleStepUp}
          className="w-full py-4 bg-gray-900 hover:bg-gray-800 text-white rounded-3xl font-black uppercase tracking-[0.15em] text-xs transition-all shadow-lg active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>{Boolean(location.state?.isPreview || location.state?.returnToPreviewUrl) && isSprintLastDay ? "Finish Sprint Preview" : "Continue to Next Move"}</span>
          <ArrowRight className="w-4 h-4 text-white" />
        </motion.button>
      </footer>

      {/* Full-Bleed What's Coming Next Action Step Preview Cards after Move 2 Bridge Note */}
      <WhatComingNextPreviewSlide
        isOpen={showWhatsComingNext}
        sprint={pendingPreviewTransition?.resolvedSprint || liveSprint || location.state?.sprint || null}
        cards={(pendingPreviewTransition?.resolvedSprint || liveSprint || location.state?.sprint)?.actionPreviewCards || []}
        enrollment={pendingPreviewTransition?.currentEnrollment || liveEnrollment || location.state?.enrollment || null}
        user={user}
        onClose={() => setShowWhatsComingNext(false)}
        onContinue={() => {
          const ctx = pendingPreviewTransition;
          if (ctx?.requiresPayment) {
            setShowPaymentIntervention(true);
            return;
          }
          setShowWhatsComingNext(false);
          if (ctx?.isCoachPreviewMode) {
            const sId = ctx.sprintId || liveSprint?.id || location.state?.sprintId;
            const targetUrl = ctx.returnToPreviewUrl || (sId ? `/coach/sprint/preview/${sId}` : `/sprint/preview/${sId}`);
            navigate(`${targetUrl}?day=${ctx.nextDay}`, {
              replace: true,
              state: {
                sprint: ctx.resolvedSprint,
                enrollment: ctx.currentEnrollment || location.state?.enrollment,
                targetDay: ctx.nextDay,
                isPreview: true,
                returnToPreviewUrl: ctx.returnToPreviewUrl || targetUrl
              }
            });
            return;
          }
          const targetId = ctx?.enrollmentId || location.state?.enrollmentId || resolvedEnrollmentId;
          const nextD = ctx?.nextDay || Math.min(sprintDuration, completedDay + 1);
          if (targetId) {
            navigate(`/participant/sprint/${targetId}?day=${nextD}`, {
              replace: true,
              state: { targetDay: nextD }
            });
          } else {
            navigate('/dashboard', { replace: true });
          }
        }}
      />

      {/* Bottom Payment Intervention Modal after Move 2 Bridge Note & Preview Cards for Paid Sprints */}
      <PreviewPaymentBottomModal
        isOpen={showPaymentIntervention}
        onClose={() => setShowPaymentIntervention(false)}
        sprint={pendingPreviewTransition?.resolvedSprint || liveSprint || location.state?.sprint || null}
        enrollment={pendingPreviewTransition?.currentEnrollment || liveEnrollment || location.state?.enrollment || null}
        preselectedTier={
          pendingPreviewTransition?.currentEnrollment?.selectedTier ||
          liveEnrollment?.selectedTier ||
          location.state?.enrollment?.selectedTier ||
          location.state?.selectedTier ||
          null
        }
        targetMoveDay={Math.min(sprintDuration, completedDay + 1)}
        onUnlocked={(patch) => {
          setShowPaymentIntervention(false);
          setShowWhatsComingNext(false);
          if (patch) {
            setLiveEnrollment((prev) => (prev ? { ...prev, ...patch } : prev));
          }
          const targetId = pendingPreviewTransition?.enrollmentId || location.state?.enrollmentId || resolvedEnrollmentId || (user && (liveSprint?.id || location.state?.sprintId) ? `enrollment_${user.id}_${liveSprint?.id || location.state?.sprintId}` : null);
          const nextDay = pendingPreviewTransition?.nextDay || Math.min(sprintDuration, completedDay + 1);
          if (targetId) {
            navigate(`/participant/sprint/${targetId}?day=${nextDay}`, {
              replace: true,
              state: { targetDay: nextDay }
            });
          } else {
            navigate('/dashboard', { replace: true });
          }
        }}
      />
    </div>
  );
};

export default DaySuccessPage;
