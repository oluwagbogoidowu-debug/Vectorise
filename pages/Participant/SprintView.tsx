import React, { useState, useEffect, useMemo, useRef } from "react";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import {
  ParticipantSprint,
  Sprint,
  DailyContent,
  GlobalOrchestrationSettings,
  MicroSelector,
  MicroSelectorStep,
  CoachingComment,
  Coach,
  UserRole,
} from "../../types";
import { useAuth } from "../../contexts/AuthContext";
import { sprintService, normalizeMultiTextDailyContent } from "../../services/sprintService";
import { userService, safeJSONStringify, sanitizeData } from "../../services/userService";
import { userIdentificationService } from "../../services/userIdentificationService";
import { analyticsService } from "../../services/analyticsService";
import { analyticsTracker } from "../../services/analyticsTracker";
import { sprintAnalyticsService } from "../../services/sprintAnalyticsService";
import { chatService } from "../../services/chatService";
import { pushNotificationService } from "../../services/pushNotificationService";
import { doc, updateDoc, onSnapshot } from "firebase/firestore";
import { toast } from "sonner";
import { db } from "../../services/firebase";
import FormattedText from "../../components/FormattedText";
import ExploreFurtherPrompt from "../../components/ExploreFurtherPrompt";
import PagedSprintDescription from "../../components/PagedSprintDescription";
import { formatInterpolatedText, compileCumulativeProgressReportNote, compileProgressReportMoveEntries, ProgressReportMoveEntry, resolveTaskHintForUser, resolveStepVersionIndex, getStepVersionValue, getStepInputType, getStepPollOptions, getAllStepPollOptions, getStepPollLabelOptions, isStepOrSubStepPoll, parsePollLinkInfo, resolveProgressiveStepSelections, StepPlaceholderMode, parsePlaceholderMode, getExplicitLinkedSteps, isMainActiveForStep, parseDualInputState, serializeDualInputState, replaceOptionInLinkedSourceAnswer, isStepVisibleForSprint, findMetadataSourceStepAcrossSprints, MetadataInterventionStepConfig, extractRequiredReceiveMetadataFromStep, resolveUserMetadataValue } from "../../src/utils/stepPlaceholderUtils";
import CustomSelect from "../../components/CustomSelect";
import LocalLogo from "../../components/LocalLogo";
import SprintCompletionModal from "../../components/SprintCompletionModal";
import TagInput from "../../components/TagInput";
import PushPermissionModal from "../../components/PushPermissionModal";
import ConfirmModal from "../../components/ConfirmModal";
import ActionStepConfirmModal from "../../components/ActionStepConfirmModal";
import { ArrangePollOptions } from "../../src/components/ArrangePollOptions";
import { PollStepInput, PollAnswerSummary } from "../../src/components/PollStepInput";
import { Participant } from "../../types";
import { triggerHaptic, hapticPatterns, getHapticSettings, setHapticSettings, getSoundSettings, setSoundSettings } from "../../utils/haptics";
import { getEffectiveSprintPricing, doesPreviewEnrollmentRequirePayment, getSprintPaymentMode } from "../../utils/sprintUtils";
import { paymentService } from "../../services/paymentService";
import BottomModalCoinCards from "../../components/BottomModalCoinCards";
import PreviewPaymentBottomModal from "../../components/PreviewPaymentBottomModal";
import { ClaimCoinQuickDrawer } from "../../components/ClaimCoinQuickDrawer";
import { FullBleedProgressNoteSlide } from "../../components/FullBleedProgressNoteSlide";

import SprintCard from "../../components/SprintCard";
import { PushToggle } from "../../components/PushToggle";
import { BookOpen, Maximize2, Minimize2, Clock, Trash2, Plus, Check, Bell, X, MessageCircle, Menu, MoreVertical, Share2, RotateCcw, Sparkles, Layers, ArrowLeft, ArrowRight, CheckCircle2, Youtube, StickyNote, Save, Loader2, Lightbulb, ChevronRight, Trophy, Copy, AlignLeft, Tag } from "lucide-react";
import ParticipantDrawerMenu from "../../components/ParticipantDrawerMenu";
import AiResearchModal from "../../components/AiResearchModal";
import { localNotificationScheduler, SprintReminderConfig } from "../../services/localNotificationScheduler";
import { offlineSyncService } from "../../services/offlineSyncService";
import {
  buildSprintReferralUrl,
  composeReferralShareMessage,
  getAdminSprintSettings,
  getCachedAdminSprintSettings,
} from "../../utils/referralShare";
import { motion, AnimatePresence } from "motion/react";
import { createPortal } from "react-dom";

const DayCompletionModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  day: number;
  bridgeNote?: string;
  dayContent?: any;
  taskInputs?: any;
  sprint?: any;
  enrollment?: any;
}> = ({ isOpen, onClose, day, bridgeNote, dayContent, taskInputs, sprint, enrollment }) => {
  if (!isOpen) return null;
  const isLastDay = day >= (sprint?.duration || 7);
  const formattedBridgeNote = (!isLastDay && bridgeNote)
    ? formatInterpolatedText(bridgeNote, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress)
    : null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-[2.5rem] shadow-2xl p-10 max-w-sm w-full text-center relative overflow-hidden animate-slide-up border border-gray-100">
        <div className="w-24 h-24 bg-green-50 rounded-full flex items-center justify-center mx-auto mb-6 text-green-500 relative">
          <div className="absolute inset-0 bg-green-400 rounded-full animate-ping opacity-20"></div>
          <svg
            className="w-12 h-12 relative z-10"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={3}
              d="M5 13l4 4L19 7"
            />
          </svg>
        </div>
        <h3 className="text-3xl font-black text-gray-900 tracking-tight mb-2">
          Great Job!
        </h3>
        <p className="text-gray-500 font-medium mb-4">
          You've successfully completed Day {day} of the sprint. Keep up the
          momentum!
        </p>
        {formattedBridgeNote && (
          <div className="mb-6 p-4 bg-purple-50/70 border border-purple-100 rounded-2xl text-left">
            <p className="text-[10px] font-black text-purple-700 uppercase tracking-widest mb-1.5">
              Bridge Note
            </p>
            <p className="text-xs text-gray-700 font-bold italic leading-relaxed">
              "{formattedBridgeNote}"
            </p>
          </div>
        )}
        <button
          onClick={onClose}
          className="w-full py-4 bg-gray-900 text-white rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-gray-800 transition-colors shadow-lg active:scale-95"
        >
          Continue
        </button>
      </div>
    </div>,
    document.body
  );
};

interface MirrorReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  day: number;
  dayContent: any;
  answers: string[];
  totalDays?: number;
}

const MirrorReportModal: React.FC<MirrorReportModalProps> = ({ isOpen, onClose, day, dayContent, answers, totalDays }) => {
  if (!isOpen) return null;

  const introText = dayContent?.mirrorIntro || "Here is a mirror of your reflections and alignments from today's sprint action steps:";
  const prompts = dayContent?.taskPrompts || [dayContent?.taskPrompt];

  const renderSubmittedAnswer = (answer: string) => {
    if (!answer) return <span className="text-gray-400 italic">No response submitted</span>;
    
    const trimmed = answer.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const tags = JSON.parse(trimmed);
        if (Array.isArray(tags)) {
          return (
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag, i) => (
                <span key={i} className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 uppercase tracking-wider">
                  {tag}
                </span>
              ))}
            </div>
          );
        }
      } catch(e) {}
    }
    
    return <p className="text-gray-800 text-sm font-black leading-relaxed">{answer}</p>;
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-md animate-fade-in">
      <div className="bg-white rounded-[2.5rem] shadow-2xl p-8 max-w-2xl w-full max-h-[85vh] overflow-y-auto border border-gray-100 flex flex-col animate-slide-up">
        {/* Header */}
        <div className="flex items-start gap-4 mb-6 pb-4 border-b border-gray-100">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-lg shadow-emerald-500/10">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
          </div>
          <div>
            <h2 className="text-2xl font-black text-gray-900 tracking-tight">Rise Report</h2>
            <p className="text-[10px] font-semibold text-gray-400 tracking-wide mt-1 normal-case">
              Revise on day {day} of {totalDays || 5} sprint for intentional progress
            </p>
          </div>
        </div>



        {/* Steps and responses */}
        <div className="space-y-6 flex-1 pr-1 overflow-y-auto">
          {prompts.map((prompt: string, index: number) => {
            if (!prompt || !prompt.trim()) return null;
            if (dayContent?.mirrorDisabledSteps?.[index]) return null;
            const framing = dayContent?.mirrorFraming?.[index];
            const answer = answers[index] || "";

            return (
              <div key={index} className="space-y-2 border-l-2 border-gray-100 pl-4 py-1.5 animate-fade-in">
                {/* Framing just above the participant's response */}
                {framing ? (
                  <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">{framing}</p>
                ) : (
                  <p className="text-xs font-bold text-gray-300 uppercase tracking-widest italic">[Framing Statement]</p>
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
        <div className="mt-8 pt-4 border-t border-gray-100 flex justify-end">
          <button
            onClick={onClose}
            className="px-6 py-3 bg-gray-900 text-white rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-gray-800 transition-colors shadow-lg active:scale-95"
          >
            Got it, Let's Continue
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

const SprintSettingsModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  notificationsEnabled: boolean;
  onToggleNotifications: (state: boolean) => void;
  hapticsEnabled: boolean;
  onToggleHaptics: () => void;
  sprint?: Sprint | null;
}> = ({
  isOpen,
  onClose,
  soundEnabled,
  onToggleSound,
  notificationsEnabled,
  onToggleNotifications,
  hapticsEnabled,
  onToggleHaptics,
  sprint,
}) => {
  const { user } = useAuth();

  // Local notification scheduler state
  const [reminderConfig, setReminderConfig] = useState<SprintReminderConfig & { id?: string }>({
    sprintId: sprint?.id || '',
    sprintTitle: sprint?.title || '',
    enabled: false,
    dailyTime: '09:00',
    taskReminders: {}
  });

  const [selectedOverrideDay, setSelectedOverrideDay] = useState<number>(1);
  const [selectedOverrideTime, setSelectedOverrideTime] = useState<string>('12:00');
  const [permissionGranted, setPermissionGranted] = useState<boolean>(false);
  const isSystemAuthorized = permissionGranted && (user ? !(user as any).notificationsDisabled : true);

  // Sync state on mount / open
  useEffect(() => {
    if (isOpen && sprint) {
      const saved = localNotificationScheduler.getConfig(sprint.id) || {
        sprintId: sprint.id,
        sprintTitle: sprint.title,
        enabled: false,
        dailyTime: '09:00',
        taskReminders: {}
      };
      setReminderConfig(saved);
      setPermissionGranted(localNotificationScheduler.hasNotificationPermission());
    }
  }, [isOpen, sprint]);

  if (!isOpen) return null;

  const handleToggleReminders = () => {
    if (!sprint) return;
    const nextState = !reminderConfig.enabled;
    const updated = { ...reminderConfig, sprintId: sprint.id, sprintTitle: sprint.title, enabled: nextState };
    setReminderConfig(updated);
    localNotificationScheduler.saveConfig(updated, user?.id);
    toast.success(nextState ? 'Task reminders enabled!' : 'Task reminders disabled.');
  };

  const handleUpdateDailyTime = (newTime: string) => {
    if (!sprint) return;
    const updated = { ...reminderConfig, sprintId: sprint.id, sprintTitle: sprint.title, dailyTime: newTime };
    setReminderConfig(updated);
    localNotificationScheduler.saveConfig(updated, user?.id);
  };

  const handleAddOverride = () => {
    if (!sprint) return;
    const updatedTasks = { ...reminderConfig.taskReminders };
    updatedTasks[selectedOverrideDay] = selectedOverrideTime;

    const updated = { ...reminderConfig, sprintId: sprint.id, sprintTitle: sprint.title, taskReminders: updatedTasks };
    setReminderConfig(updated);
    localNotificationScheduler.saveConfig(updated, user?.id);
    toast.success(`Custom reminder set to ${selectedOverrideTime} for Day ${selectedOverrideDay}!`);
  };

  const handleRemoveOverride = (dayNum: number) => {
    if (!sprint) return;
    const updatedTasks = { ...reminderConfig.taskReminders };
    delete updatedTasks[dayNum];

    const updated = { ...reminderConfig, sprintId: sprint.id, sprintTitle: sprint.title, taskReminders: updatedTasks };
    setReminderConfig(updated);
    localNotificationScheduler.saveConfig(updated, user?.id);
    toast.info(`Removed custom reminder for Day ${dayNum}.`);
  };

  const handleRequestPermission = async () => {
    const granted = await localNotificationScheduler.requestNotificationPermission();
    setPermissionGranted(granted);
    if (user && user.id) {
      try {
        const userRef = doc(db, "users", user.id);
        await updateDoc(userRef, { notificationsDisabled: false });
      } catch (err) {
        console.error("Failed to update user notificationsDisabled state in DB:", err);
      }
    }
    if (granted) {
      toast.success('System reminders unlocked successfully!');
    } else {
      toast.error('Could not request permission. Ensure browser redirects or blocks are cleared.');
    }
  };

  const Toggle = ({
    enabled,
    onToggle,
    label,
  }: {
    enabled: boolean;
    onToggle: () => void;
    label: string;
  }) => (
    <div className="flex items-center justify-between py-4 border-b border-gray-50 last:border-0">
      <span className="text-xs font-black text-gray-700 uppercase tracking-widest">
        {label}
      </span>
      <button
        onClick={onToggle}
        className={`w-12 h-6 rounded-full transition-all duration-300 relative ${enabled ? "bg-primary" : "bg-gray-200"}`}
      >
        <div
          className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all duration-300 ${enabled ? "right-1" : "left-1"}`}
        />
      </button>
    </div>
  );

  const durationDays = sprint?.duration || 7;

  return (
    <div className="modal-overlay animate-fade-in" onClick={onClose}>
      <div className="modal-content-wrapper" onClick={onClose}>
        <div
          className="modal-content w-full max-w-sm bg-white rounded-[2.5rem] overflow-hidden animate-slide-up flex flex-col max-h-[85vh] border border-gray-100"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="p-8 pb-4 flex justify-between items-center flex-shrink-0">
            <h3 className="text-xl font-black text-gray-900 tracking-tight">
              Sprint Settings
            </h3>
            <button
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-dark transition-colors"
            >
              <svg
                className="w-6 h-6"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={3}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-8 py-2 min-h-0 custom-scrollbar space-y-4">
            <div className="border-b border-gray-50 pb-2">
              <Toggle
                enabled={soundEnabled}
                onToggle={onToggleSound}
                label="Completion Sound"
              />
              <Toggle
                enabled={hapticsEnabled}
                onToggle={onToggleHaptics}
                label="Vibration Feedback"
              />
              <div className="py-2.5">
                <PushToggle
                  label="Unlock Notifications"
                  showSubLabel={false}
                  labelClassName="text-xs font-black text-gray-700 uppercase tracking-widest"
                  onToggleSuccess={(state) => onToggleNotifications(state)}
                />
              </div>
            </div>

            {sprint && (
              <div className="pt-2 flex flex-col gap-4">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#0E7850]" />
                  <span className="text-[11px] font-black text-gray-800 uppercase tracking-[0.15em]">Local Task Scheduler</span>
                </div>

                <div className="bg-gray-50/50 p-4 rounded-3xl border border-gray-100 flex flex-col gap-3">
                  {/* Enabled Toggle */}
                  <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                    <span className="text-[10px] font-bold text-gray-600 uppercase tracking-wider">Enable Task Reminders</span>
                    <button
                      onClick={handleToggleReminders}
                      className={`w-10 h-5 rounded-full transition-all duration-305 relative ${reminderConfig.enabled ? "bg-[#0E7850]" : "bg-gray-200"}`}
                    >
                      <div
                        className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all duration-305 ${reminderConfig.enabled ? "right-0.5" : "left-0.5"}`}
                      />
                    </button>
                  </div>

                  {reminderConfig.enabled && (
                    <div className="flex flex-col gap-4 animate-fade-in">
                      {/* Permission Check */}
                      <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                        <span className="text-[10px] font-bold text-gray-650 uppercase tracking-wider">System Reminders</span>
                        {isSystemAuthorized ? (
                          <span className="text-[8px] font-black uppercase text-green-600 bg-green-50 border border-green-100 px-2 py-0.5 rounded-full flex items-center gap-1">
                            <Check className="w-2.5 h-2.5" /> Authorized
                          </span>
                        ) : (
                          <button
                            onClick={handleRequestPermission}
                            className="text-[9px] font-black uppercase text-[#0E7850] hover:text-[#0b5d3e] hover:bg-[#0E7850]/5 p-1 px-2.5 rounded-lg border border-emerald-100 transition-all"
                          >
                            Authorize
                          </button>
                        )}
                      </div>

                      {/* Daily Time Input */}
                      <div className="flex items-center justify-between pb-2">
                        <span className="text-[10px] font-bold text-gray-700 uppercase tracking-wider">Daily Time</span>
                        <input
                          type="time"
                          value={reminderConfig.dailyTime}
                          onChange={(e) => handleUpdateDailyTime(e.target.value)}
                          className="bg-white border border-gray-200 rounded-xl px-2.5 py-1 text-xs font-bold text-gray-800 outline-none w-24 text-center focus:border-[#0E7850]"
                        />
                      </div>

                      {/* Day Overrides Add Form */}
                      <div className="pt-2 border-t border-gray-100 flex flex-col gap-2">
                        <span className="text-[9px] font-black text-gray-450 uppercase tracking-widest block mb-1">Set Custom Time Per Day</span>
                        
                        <div className="flex items-center gap-2">
                          <CustomSelect
                            value={selectedOverrideDay}
                            onChange={(val) => setSelectedOverrideDay(Number(val))}
                            options={Array.from({ length: durationDays }).map((_, i) => ({ value: i + 1, label: `Day ${i + 1}` }))}
                            className="flex-1 min-w-[90px]"
                          />

                          <input
                            type="time"
                            value={selectedOverrideTime}
                            onChange={(e) => setSelectedOverrideTime(e.target.value)}
                            className="bg-white border border-gray-200 rounded-xl px-2 py-1 text-[10px] font-bold text-gray-800 outline-none w-20 text-center"
                          />

                          <button
                            onClick={handleAddOverride}
                            className="p-1.5 bg-[#0E7850] hover:bg-[#0b5d3e] text-white rounded-xl shadow-sm hover:scale-105 active:scale-95 transition-all"
                            title="Add Daily Override"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Existing Overrides List */}
                      {Object.keys(reminderConfig.taskReminders).length > 0 && (
                        <div className="pt-2 border-t border-gray-100 flex flex-col gap-1.5 max-h-32 overflow-y-auto custom-scrollbar">
                          <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">Configured Day Reminders</span>
                          {Object.entries(reminderConfig.taskReminders)
                            .sort((a, b) => Number(a[0]) - Number(b[0]))
                            .map(([dayNum, time]) => (
                              <div key={dayNum} className="flex items-center justify-between bg-white px-3 py-1.5 rounded-xl border border-gray-100">
                                <span className="text-[10px] font-bold text-gray-650">Day {dayNum} task</span>
                                <div className="flex items-center gap-2">
                                  <span className="text-[9px] font-black text-[#0E7850] bg-emerald-50 px-2 py-0.5 rounded-md">{time}</span>
                                  <button
                                    onClick={() => handleRemoveOverride(Number(dayNum))}
                                    className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                                    title="Delete reminder settings"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="p-8 pt-4 flex-shrink-0">
            <button
              onClick={onClose}
              className="w-full bg-dark text-white py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-xl active:scale-95"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const CoachingChatModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  sprintId: string;
  participantId: string;
  currentUserId?: string;
  day: number;
  sprintTitle: string;
}> = ({ isOpen, onClose, sprintId, participantId, currentUserId, day, sprintTitle }) => {
  const [messages, setMessages] = useState<CoachingComment[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeSenderId = currentUserId || participantId;
  const isCoachViewing = Boolean(currentUserId && participantId && currentUserId !== participantId);

  useEffect(() => {
    if (isOpen && sprintId && participantId) {
      const fetchMessages = async () => {
        const conversation = await chatService.getConversation(
          sprintId,
          participantId,
          day,
        );
        setMessages(conversation);
        // Mark as read
        await chatService.markMessagesAsRead(
          sprintId,
          participantId,
          day,
          activeSenderId,
        );
      };
      fetchMessages();
    }
  }, [isOpen, sprintId, participantId, activeSenderId, day]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async () => {
    if (!newMessage.trim() || isSending || !sprintId || !participantId) return;
    setIsSending(true);
    try {
      const msg = await chatService.sendMessage({
        sprintId,
        participantId,
        authorId: activeSenderId,
        content: newMessage.trim(),
        day,
        timestamp: new Date().toISOString(),
        read: false,
      });
      setMessages((prev) => [...prev, msg]);
      setNewMessage("");
    } catch (error) {
      console.error("Failed to send message", error);
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-overlay animate-fade-in" onClick={onClose}>
      <div className="modal-content-wrapper" onClick={onClose}>
        <div
          className="modal-content w-full max-w-md bg-white rounded-[2.5rem] overflow-hidden flex flex-col animate-slide-up h-[70vh] max-h-[80vh] border border-gray-100"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="p-6 border-b border-gray-50 flex justify-between items-center bg-white flex-shrink-0">
            <div>
              <h3 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-1">
                Private Coaching Chat
              </h3>
              <p className="text-sm font-black text-gray-900 truncate max-w-[200px]">
                {sprintTitle}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="bg-gray-50 px-3 py-1.5 rounded-full">
                <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                  Day {day}
                </span>
              </div>
              <button
                onClick={onClose}
                className="p-2 text-gray-400 hover:text-dark transition-colors"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={3}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
          </div>

          {/* Messages */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-6 space-y-4 bg-[#FAFAFA] min-h-0 custom-scrollbar"
          >
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 opacity-40">
                <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mb-4">
                  <svg
                    className="w-6 h-6 text-gray-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
                    />
                  </svg>
                </div>
                <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                  No messages yet
                </p>
                <p className="text-[9px] font-medium text-gray-400 mt-2">
                  {isCoachViewing ? "Start the conversation with your participant." : "Start the conversation with your coach."}
                </p>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isMe = msg.authorId === activeSenderId;
                return (
                  <div
                    key={msg.id || idx}
                    className={`flex ${isMe ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] p-4 rounded-2xl text-sm ${
                        isMe
                          ? "bg-primary text-white rounded-tr-none shadow-lg shadow-primary/10"
                          : "bg-white text-gray-800 rounded-tl-none border border-gray-100 shadow-sm"
                      }`}
                    >
                      <p className="font-medium leading-relaxed">
                        {msg.content}
                      </p>
                      <p
                        className={`text-[8px] mt-2 font-black uppercase tracking-widest opacity-40 ${isMe ? "text-white text-right" : "text-gray-400"}`}
                      >
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Input */}
          <div className="p-6 bg-white border-t border-gray-50 flex-shrink-0">
            <div className="relative flex items-center gap-2">
              <textarea
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Type your message..."
                className="flex-1 bg-gray-50 border border-gray-100 rounded-2xl px-5 py-3.5 text-sm font-medium focus:bg-white focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all resize-none max-h-32"
                rows={1}
              />
              <button
                onClick={handleSend}
                disabled={!newMessage.trim() || isSending}
                className="w-12 h-12 bg-primary text-white rounded-2xl flex items-center justify-center shadow-lg shadow-primary/20 active:scale-95 disabled:opacity-50 disabled:grayscale transition-all"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={3}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M5 10l7-7m0 0l7 7m-7-7v18"
                  />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SectionHeadingProps {
  children: React.ReactNode;
  color?: string;
  showDot?: boolean;
  className?: string;
}

const SectionHeading: React.FC<SectionHeadingProps> = ({
  children,
  color = "primary",
  showDot = false,
  className = "",
}) => (
  <h2
    className={`font-black text-${color} uppercase tracking-[0.4em] mb-4 flex items-center gap-2 ${className || "text-[8px]"}`}
  >
    {showDot && (
      <span className={`rounded-full bg-emerald-500 animate-pulse shrink-0 ${className ? "w-2 h-2" : "w-1.5 h-1.5"}`}></span>
    )}
    <span>{children}</span>
  </h2>
);

const AutoGrowingTextarea: React.FC<{
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  isFullBleed?: boolean;
}> = ({ value, onChange, placeholder = "What's on your mind...", className = "", isFullBleed = false }) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  const adjustHeight = () => {
    const el = ref.current;
    if (el) {
      el.style.height = "auto";
      const maxHeight = isFullBleed ? 360 : 180;
      el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
    }
  };

  useEffect(() => {
    adjustHeight();
  }, [value, isFullBleed]);

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={`text-gray-950 ${className} overflow-y-auto ${isFullBleed ? "min-h-[140px] sm:min-h-[180px]" : "min-h-[80px]"}`}
      style={{ maxHeight: isFullBleed ? "360px" : "180px" }}
    />
  );
};

const SprintCardModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  sprint: Sprint | null;
  coach: Coach | null;
}> = ({ isOpen, onClose, sprint, coach }) => {
  if (!isOpen || !sprint) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-[2rem] max-w-sm w-full p-6 shadow-2xl relative overflow-hidden flex flex-col max-h-[90vh] animate-slide-up">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-gray-100 mb-4">
          <h3 className="text-xs font-black text-gray-500 uppercase tracking-widest">
            Sprint Card Preview
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto flex-1 py-2 custom-scrollbar">
          <SprintCard sprint={sprint} coach={coach || ({} as Coach)} isStatic={true} />
        </div>
      </div>
    </div>
  );
};

const SprintOverviewSheet: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  sprint: Sprint | null;
  coach: Coach | null;
  runNumber?: number;
}> = ({ isOpen, onClose, sprint, runNumber }) => {
  return createPortal(
    <AnimatePresence>
      {isOpen && sprint && (
        <>
          <motion.div
            key="overview-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-black/60 z-[9999] backdrop-blur-sm cursor-pointer"
            onClick={onClose}
          />
          <motion.div
            key="overview-sheet"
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
              onClick={onClose}
              type="button"
              className="absolute top-5 right-5 p-1.5 rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Category / Duration / Run */}
            <div className="flex items-center gap-2 mb-3">
              <span className="text-[9px] font-black uppercase tracking-[0.2em] text-[#0E7850] bg-[#0E7850]/5 px-2.5 py-1 rounded-lg">
                {sprint.category || "Growth"}
              </span>
              <span className="text-[9px] font-black uppercase tracking-[0.2em] text-rose-600 bg-rose-50 px-2.5 py-1 rounded-lg">
                {sprint.duration || 7} Days
              </span>
              {(runNumber || 1) > 1 && (
                <span className="text-[9px] font-black uppercase tracking-[0.2em] text-purple-700 bg-purple-50 px-2.5 py-1 rounded-lg border border-purple-100">
                  Run {runNumber}
                </span>
              )}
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
              onClick={onClose}
              className="w-full py-3.5 bg-gray-900 text-white rounded-2xl font-black uppercase tracking-[0.2em] text-[10px] sm:text-[11px] shadow-xl hover:scale-[1.01] active:scale-95 transition-all text-center flex items-center justify-center gap-2 cursor-pointer mt-2"
            >
              Got It
            </button>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body
  );
};

interface SprintViewProps {
  isPreview?: boolean;
  previewSprintId?: string;
}

const SprintView: React.FC<SprintViewProps> = ({ isPreview = false, previewSprintId }) => {
  const { user } = useAuth();
  const { enrollmentId: routeEnrollmentId } = useParams();
  const enrollmentId = isPreview ? undefined : routeEnrollmentId;
  const navigate = useNavigate();
  const location = useLocation();

  const isCoachRole = Boolean(
    user?.role === UserRole.COACH ||
    user?.role === UserRole.ADMIN ||
    (user as any)?.role === "COACH" ||
    (user as any)?.role === "ADMIN" ||
    (user as any)?.role === "coach" ||
    (user as any)?.role === "admin" ||
    (user as any)?.isCoach ||
    (user as any)?.accountType === "coach"
  );
  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const isCoachReviewFlag = Boolean((location.state as any)?.coachReview || searchParams.get("coachReview") === "true");

  const [enrollment, setEnrollment] = useState<ParticipantSprint | null>(() => {
    if (isPreview) {
      const stateSprint = location.state?.sprint;
      const targetSprintId = previewSprintId || stateSprint?.id || "preview-sprint";

      if (location.state?.enrollment) {
        return location.state.enrollment;
      }

      try {
        const saved = sessionStorage.getItem(`vectorise_preview_enrollment_${targetSprintId}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && Array.isArray(parsed.progress)) {
            return parsed;
          }
        }
      } catch (e) {}

      const duration = stateSprint?.duration || stateSprint?.pendingChanges?.duration || 5;
      const progress = Array.from({ length: duration }, (_, i) => ({
        day: i + 1,
        completed: false,
        answers: [],
        submission: "",
      }));
      return {
        id: "preview-enrollment",
        sprint_id: targetSprintId,
        user_id: user?.id || "preview-user",
        status: "active",
        progress,
      } as any;
    }
    if (isCoachReviewFlag && (location.state as any)?.enrollment) {
      return (location.state as any).enrollment;
    }
    return null;
  });
  const [sprint, setSprint] = useState<Sprint | null>(() => {
    const stateSprint = (location.state as any)?.sprint;
    if ((isPreview || isCoachReviewFlag) && stateSprint) {
      const approvedDailyContent = (Array.isArray(stateSprint.dailyContent) && stateSprint.dailyContent.length > 0)
        ? stateSprint.dailyContent
        : (Array.isArray(stateSprint.pendingChanges?.dailyContent) ? stateSprint.pendingChanges.dailyContent : []);
      return {
        ...stateSprint,
        dailyContent: approvedDailyContent.map((c: any) => ({
          ...c,
          taskPrompts: (c as any).taskPrompts || [c.taskPrompt || '']
        })),
        duration: stateSprint.duration || stateSprint.pendingChanges?.duration || 0,
        outcomes: Array.isArray(stateSprint.outcomes) ? stateSprint.outcomes : (Array.isArray(stateSprint.pendingChanges?.outcomes) ? stateSprint.pendingChanges.outcomes : []),
        forWho: Array.isArray(stateSprint.forWho) ? stateSprint.forWho : (Array.isArray(stateSprint.pendingChanges?.forWho) ? stateSprint.pendingChanges.forWho : []),
        notForWho: Array.isArray(stateSprint.notForWho) ? stateSprint.notForWho : (Array.isArray(stateSprint.pendingChanges?.notForWho) ? stateSprint.pendingChanges.notForWho : []),
        methodSnapshot: Array.isArray(stateSprint.methodSnapshot) ? stateSprint.methodSnapshot : (Array.isArray(stateSprint.pendingChanges?.methodSnapshot) ? stateSprint.pendingChanges.methodSnapshot : []),
        dynamicSections: Array.isArray(stateSprint.dynamicSections) ? stateSprint.dynamicSections : (Array.isArray(stateSprint.pendingChanges?.dynamicSections) ? stateSprint.pendingChanges.dynamicSections : [])
      };
    }
    return null;
  });
  const [reviewStudent, setReviewStudent] = useState<Participant | null>(() => (location.state as any)?.student || null);
  const isCoachReview = useMemo(() => {
    if (isPreview) return false;
    if (isCoachReviewFlag) return true;
    if (enrollment && user && enrollment.user_id && enrollment.user_id !== user.id && isCoachRole) {
      return true;
    }
    return false;
  }, [isPreview, isCoachReviewFlag, enrollment, user, isCoachRole]);
  const participantSubject = useMemo(() => {
    return isCoachReview ? (reviewStudent || user) : user;
  }, [isCoachReview, reviewStudent, user]);
  const [viewingDay, setViewingDay] = useState<number>(() => {
    const params = new URLSearchParams(location.search);
    const dayParam = params.get("day");
    if (dayParam) {
      const parsed = parseInt(dayParam, 10);
      if (!isNaN(parsed) && parsed >= 1) return parsed;
    }
    if (location.state?.targetDay) {
      return Number(location.state.targetDay) || 1;
    }
    return 1;
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReflectionModalOpen, setIsReflectionModalOpen] = useState(false);
  const [pendingProgressNoteSlide, setPendingProgressNoteSlide] = useState<{
    day: number;
    formattedNote: string;
    moveNotes?: ProgressReportMoveEntry[];
    onContinue: () => void;
  } | null>(null);
  const [isDayCompletionModalOpen, setIsDayCompletionModalOpen] =
    useState(false);
  const [isMirrorReportModalOpen, setIsMirrorReportModalOpen] = useState(false);
  const mirrorTimerRef = useRef<any>(null);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [coach, setCoach] = useState<Coach | null>(null);
  const [isSprintCardModalOpen, setIsSprintCardModalOpen] = useState(false);
  const [isSprintOverviewOpen, setIsSprintOverviewOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isKebabMenuOpen, setIsKebabMenuOpen] = useState(false);
  const [isRestartModalOpen, setIsRestartModalOpen] = useState(false);
  const [isRestarting, setIsRestarting] = useState(false);
  const [isRerunModalOpen, setIsRerunModalOpen] = useState(false);
  const [isPreviewPaymentModalOpen, setIsPreviewPaymentModalOpen] = useState(false);
  const [isProcessingRerun, setIsProcessingRerun] = useState(false);
  const [isRerunActivePromptOpen, setIsRerunActivePromptOpen] = useState(false);
  const [isActivateModalOpen, setIsActivateModalOpen] = useState(false);
  const [isActivatingSprint, setIsActivatingSprint] = useState(false);
  const [activeOtherSprint, setActiveOtherSprint] = useState<{ enrollment: ParticipantSprint; sprintTitle?: string } | null>(null);
  const [rerunPaymentMethod, setRerunPaymentMethod] = useState<string>("coins");
  const kebabMenuRef = useRef<HTMLDivElement>(null);

  const currentRunNumber = useMemo(() => {
    if (!enrollment) return 1;
    if (enrollment.currentRun && enrollment.currentRun >= 1) return enrollment.currentRun;
    if (enrollment.runNumber && enrollment.runNumber >= 1) return enrollment.runNumber;
    if (Array.isArray(enrollment.pastRuns) && enrollment.pastRuns.length > 0) {
      return enrollment.pastRuns.length + 1;
    }
    return 1;
  }, [enrollment]);

  // Track if any other sprint is currently active for this user
  useEffect(() => {
    if (!user || isCoachReview) {
      setActiveOtherSprint(null);
      return;
    }
    const unsub = sprintService.subscribeToUserEnrollments(user.id, async (allEnrols) => {
      const otherActive = allEnrols.find((e) => {
        if (e.id === enrollmentId || e.sprint_id === (sprint?.id || '')) return false;
        if (e.status !== 'active') return false;
        if (e.completed_at) return false;
        const allDone = Array.isArray(e.progress) && e.progress.length > 0 && e.progress.every((p) => p.completed);
        return !allDone;
      });

      if (otherActive) {
        try {
          const otherSprintData = await sprintService.getSprintById(otherActive.sprint_id);
          setActiveOtherSprint({
            enrollment: otherActive,
            sprintTitle: otherSprintData?.title || 'Active Sprint'
          });
        } catch {
          setActiveOtherSprint({ enrollment: otherActive, sprintTitle: 'Active Sprint' });
        }
      } else {
        setActiveOtherSprint(null);
      }
    });

    return () => unsub();
  }, [user?.id, enrollmentId, sprint?.id]);

  const [allCatalogSprints, setAllCatalogSprints] = useState<Sprint[]>([]);
  const [localCompletedPrereqs, setLocalCompletedPrereqs] = useState<Record<string, string>>({});
  const [prereqInput, setPrereqInput] = useState<Record<string, string>>({});
  const [prereqPollMulti, setPrereqPollMulti] = useState<Record<string, string[]>>({});
  const [prereqAddInput, setPrereqAddInput] = useState<Record<string, string>>({});
  const [prereqMultiText, setPrereqMultiText] = useState<Record<string, Record<string, string>>>({});
  const [isSavingPrereq, setIsSavingPrereq] = useState(false);
  const [revealedPrereqHints, setRevealedPrereqHints] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let isMounted = true;
    sprintService.getAdminSprints().then((sprints) => {
      if (isMounted && Array.isArray(sprints)) {
        setAllCatalogSprints(sprints);
      }
    }).catch(err => {
      console.warn("Failed to load catalog sprints for metadata cross-referencing:", err);
    });
    getAdminSprintSettings().catch(() => {});
    return () => { isMounted = false; };
  }, []);

  const handleCompletePrerequisiteStep = async (
    prereqConfig: MetadataInterventionStepConfig,
    value: string
  ) => {
    if (!value || !value.trim() || !user || isCoachReview) return;
    setIsSavingPrereq(true);
    try {
      const fKey = prereqConfig.fieldKey;
      const cleanVal = value.trim();

      await userIdentificationService.applyUserIdentificationTracking(
        user.id,
        prereqConfig.sourceSprintId ? { id: prereqConfig.sourceSprintId, title: prereqConfig.sourceSprintTitle || '' } : (sprint || { id: 'manual', title: 'User Profile' }),
        prereqConfig.sourceDay || 1,
        [cleanVal]
      );

      const userRef = doc(db, 'users', user.id);
      const updates: Record<string, any> = {
        [`metadata.${fKey}`]: cleanVal,
        [`userMetadata.${fKey}`]: cleanVal,
        [`identificationData.${fKey}`]: {
          field: fKey,
          value: cleanVal,
          sourceSprintId: prereqConfig.sourceSprintId || sprint?.id || '',
          sourceSprintTitle: prereqConfig.sourceSprintTitle || sprint?.title || '',
          capturedAt: new Date().toISOString()
        },
        [fKey]: cleanVal,
        lastIdentificationUpdate: new Date().toISOString()
      };
      await updateDoc(userRef, sanitizeData(updates));

      try {
        const cached = localStorage.getItem('vectorise_user') || localStorage.getItem('user');
        if (cached) {
          const parsed = JSON.parse(cached);
          const merged = {
            ...parsed,
            ...updates,
            metadata: { ...(parsed.metadata || {}), [fKey]: cleanVal },
            userMetadata: { ...(parsed.userMetadata || {}), [fKey]: cleanVal }
          };
          localStorage.setItem('vectorise_user', JSON.stringify(merged));
          localStorage.setItem('vectorise_cached_user', JSON.stringify(merged));
        }
      } catch (e) {}

      setLocalCompletedPrereqs(prev => ({ ...prev, [fKey]: cleanVal }));
      toast.success(`Completed prerequisite step!`);
      triggerHaptic(hapticPatterns.success);
    } catch (err) {
      console.error("Failed to save prerequisite step:", err);
      toast.error("Failed to save. Please try again.");
    } finally {
      setIsSavingPrereq(false);
    }
  };

  const renderPrerequisiteStep = (
    config: MetadataInterventionStepConfig,
    isFullBleedMode: boolean,
    stepIdx: number
  ) => {
    const fKey = config.fieldKey;
    const currentText = prereqInput[fKey] || '';
    const currentChoices = prereqPollMulti[fKey] || [];
    const currentSingleChoice = prereqInput[fKey] || '';
    const currentAddText = prereqAddInput[fKey] || '';

    let pollOptions: string[] = [];
    if (Array.isArray(config.pollOptions)) {
      pollOptions = config.pollOptions.filter(Boolean);
    } else if (typeof config.pollOptions === 'string' && config.pollOptions) {
      try {
        const parsed = JSON.parse(config.pollOptions);
        if (Array.isArray(parsed)) pollOptions = parsed.filter(Boolean);
        else pollOptions = config.pollOptions.split(',').map(s => s.trim()).filter(Boolean);
      } catch (e) {
        pollOptions = config.pollOptions.split(',').map(s => s.trim()).filter(Boolean);
      }
    }

    const inputType = String(config.inputType || 'text').toLowerCase().trim();
    const isPoll = inputType === 'poll' || pollOptions.length > 0;
    const isTags = inputType === 'tags';
    const isMultiText = inputType === 'multitext' && Array.isArray(config.multiTextLabels) && config.multiTextLabels.length > 0;

    const handleFinishPrereq = async () => {
      let finalVal = '';
      if (isTags) {
        finalVal = currentText;
      } else if (isPoll) {
        if (config.pollMultiSelect) {
          let combined = [...currentChoices];
          if (currentAddText.trim() && !combined.includes(currentAddText.trim())) {
            combined.push(currentAddText.trim());
          }
          finalVal = JSON.stringify(combined);
        } else {
          finalVal = currentSingleChoice || currentAddText.trim();
        }
      } else if (isMultiText) {
        finalVal = JSON.stringify(prereqMultiText[fKey] || {});
      } else {
        finalVal = currentText.trim();
      }

      if (!finalVal || !finalVal.trim()) {
        toast.error('Please complete this step to continue.');
        return;
      }

      await handleCompletePrerequisiteStep(config, finalVal);
    };

    return (
      <motion.div
        key={`prereq-${stepIdx}-${fKey}`}
        initial={{ opacity: 0, x: 12 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -12 }}
        transition={{ duration: 0.2, ease: "easeInOut" }}
        className={
          isFullBleedMode
            ? "w-full min-h-full bg-white dark:bg-zinc-900 px-6 sm:px-16 md:px-24 lg:px-32 py-12 md:py-20 text-left flex flex-col relative !transition-none"
            : "p-6 bg-primary/5 rounded-2xl border border-primary/10 relative group text-left !transition-none"
        }
      >
        {/* Source Badge below navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 dark:border-amber-800/40 text-[10px] font-black uppercase tracking-widest rounded-full flex items-center gap-1.5 shadow-xs">
              <Sparkles className="w-3.5 h-3.5 text-amber-500 animate-pulse shrink-0" />
              <span>{config.sourceSprintTitle} • M{config.sourceDay || 1} Step {(config.sourceStepIndex ?? 0) + 1}</span>
            </span>
          </div>

          <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 rounded-md">
            Prerequisite Step Required
          </span>
        </div>

        {/* Prompt */}
        <div
          className={`text-gray-950 dark:text-white leading-tight ${
            isFullBleedMode
              ? "text-xl sm:text-2xl md:text-3xl font-black"
              : "text-lg sm:text-xl md:text-2xl leading-relaxed font-black"
          } ${config.footnote ? "mb-3" : "mb-6"}`}
        >
          <FormattedText boldQuestions text={config.prompt || config.cleanPrompt || `What is your ${config.fieldLabel}?`} />
        </div>

        {/* Footnote */}
        {config.footnote && (
          <div className="mb-6 flex flex-col gap-4">
            <div className="text-left text-emerald-600 dark:text-emerald-400 font-bold leading-relaxed text-xs">
              <FormattedText className="text-xs font-bold text-emerald-600" text={config.footnote} />
            </div>
          </div>
        )}

        {/* Hint & Ask AI */}
        {(config.hint || config.askAi) && (
          <div className="mb-4">
            <div className="flex items-center justify-between gap-3 w-full">
              {config.hint && (
                <button
                  type="button"
                  onClick={() =>
                    setRevealedPrereqHints((prev) => ({
                      ...prev,
                      [fKey]: !prev[fKey],
                    }))
                  }
                  className={`flex items-center gap-1.5 ${
                    isFullBleedMode
                      ? "px-3 py-1.5 rounded-lg text-xs font-black"
                      : "px-1.5 py-0.5 rounded text-[8px] font-extrabold"
                  } uppercase tracking-widest transition-all ${
                    revealedPrereqHints[fKey]
                      ? "bg-amber-100 text-amber-700"
                      : "bg-gray-100 text-gray-400 hover:text-primary hover:bg-primary/5"
                  }`}
                >
                  <span>Hint</span>
                </button>
              )}
            </div>

            {config.hint && revealedPrereqHints[fKey] && (
              <div
                className={`mt-3 ${
                  isFullBleedMode ? "p-4 rounded-xl text-xs font-medium" : "p-2.5 rounded-lg text-xs font-medium"
                } bg-amber-50/50 border border-amber-100/70 text-amber-900/90 animate-fade-in leading-relaxed italic`}
              >
                <FormattedText className="text-xs font-medium italic text-amber-900/90" text={config.hint} />
              </div>
            )}
          </div>
        )}

        {/* Action input based on original step inputType */}
        {isTags ? (
          <TagInput
            value={currentText}
            onChange={(newVal) => setPrereqInput((prev) => ({ ...prev, [fKey]: newVal }))}
            onNext={handleFinishPrereq}
            placeholder="One answer at a time, press Enter."
            isFullBleed={isFullBleedMode}
          />
        ) : isPoll ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5">
              {pollOptions.map((opt, optIndex) => {
                const isSelected = config.pollMultiSelect
                  ? currentChoices.includes(opt)
                  : currentSingleChoice === opt;
                const isLast = optIndex === pollOptions.length - 1;

                return (
                  <div key={optIndex} className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (config.pollMultiSelect) {
                          const exists = currentChoices.includes(opt);
                          const nextChoices = exists
                            ? currentChoices.filter((c) => c !== opt)
                            : [...currentChoices, opt];
                          setPrereqPollMulti((prev) => ({ ...prev, [fKey]: nextChoices }));
                        } else {
                          setPrereqInput((prev) => ({ ...prev, [fKey]: opt }));
                        }
                      }}
                      className={`w-full p-4 rounded-2xl text-left font-bold tracking-normal text-[15px] sm:text-base transition-all border flex items-center justify-between cursor-pointer ${
                        isSelected
                          ? "bg-[#0E7850] text-white border-[#0E7850] shadow-md scale-[1.01]"
                          : "bg-white dark:bg-zinc-800 border-gray-200 dark:border-zinc-700 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-zinc-750"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="w-6 h-6 rounded-lg bg-black/5 dark:bg-white/10 flex items-center justify-center text-xs font-mono font-black">
                          {String.fromCharCode(65 + optIndex)}
                        </span>
                        <span>{opt}</span>
                        {config.pollAdd && isLast && (
                          <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" title="Add Option Active" />
                        )}
                      </div>
                      <div
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                          isSelected ? "border-white bg-white/20" : "border-gray-300 dark:border-zinc-600"
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                      </div>
                    </button>

                    {/* Inline add input if Add is enabled and last option is selected */}
                    {config.pollAdd && isLast && isSelected && (
                      <div className="pl-4 pt-1">
                        <input
                          type="text"
                          value={currentAddText}
                          onChange={(e) => setPrereqAddInput((prev) => ({ ...prev, [fKey]: e.target.value }))}
                          placeholder="Type your custom answer here..."
                          className="w-full p-3 rounded-xl border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm focus:ring-2 focus:ring-[#0E7850]"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : isMultiText ? (
          <div className="space-y-4">
            {config.multiTextLabels?.map((lbl, lIdx) => (
              <div key={lIdx} className="space-y-1.5">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
                  {lbl}
                </label>
                <input
                  type="text"
                  value={prereqMultiText[fKey]?.[lbl] || ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPrereqMultiText((prev) => ({
                      ...prev,
                      [fKey]: {
                        ...(prev[fKey] || {}),
                        [lbl]: val,
                      },
                    }));
                  }}
                  className="w-full p-3.5 rounded-xl border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm focus:ring-2 focus:ring-[#0E7850]"
                  placeholder={`Enter ${lbl}...`}
                />
              </div>
            ))}
          </div>
        ) : (
          <textarea
            value={currentText}
            onChange={(e) => setPrereqInput((prev) => ({ ...prev, [fKey]: e.target.value }))}
            rows={4}
            className="w-full p-4 rounded-2xl border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm focus:ring-2 focus:ring-[#0E7850]"
            placeholder="Type your answer here..."
          />
        )}

        {/* Complete Step & Proceed button */}
        <div className="mt-8 pt-4 border-t border-gray-100 dark:border-zinc-800 flex justify-end">
          <button
            type="button"
            disabled={isSavingPrereq}
            onClick={handleFinishPrereq}
            className="px-6 py-3 bg-[#0E7850] hover:bg-[#0c6342] text-white font-extrabold rounded-2xl text-sm shadow-md transition-all cursor-pointer flex items-center gap-2 active:scale-95 disabled:opacity-50"
          >
            {isSavingPrereq ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <span>Complete Step & Proceed</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </motion.div>
    );
  };

  const handleOpenRerun = () => {
    setIsKebabMenuOpen(false);
    if (activeOtherSprint) {
      setIsRerunActivePromptOpen(true);
    } else {
      setIsRerunModalOpen(true);
    }
  };

  const handleGoAheadWithRerun = async () => {
    setIsRerunActivePromptOpen(false);
    setIsRerunModalOpen(true);
  };

  const handleContinueActiveSprint = () => {
    setIsRerunActivePromptOpen(false);
    if (activeOtherSprint?.enrollment?.id) {
      navigate(`/participant/sprint/${activeOtherSprint.enrollment.id}`);
    }
  };

  const handleActivateSprint = async () => {
    if (!enrollment || !user || isActivatingSprint) return;
    setIsActivatingSprint(true);
    try {
      if (isPreview) {
        setEnrollment(prev => prev ? { ...prev, status: 'active' } : null);
        setActiveOtherSprint(null);
        setIsActivateModalOpen(false);
        toast.success(`"${sprint?.title || 'Sprint'}" is now active!`);
        triggerHaptic(hapticPatterns.success);
        const firstIncomplete = enrollment.progress?.find(p => !p.completed)?.day || 1;
        setViewingDay(firstIncomplete);
        return;
      }

      await sprintService.updateEnrollment(enrollment.id, {
        status: 'active'
      });
      setEnrollment(prev => prev ? { ...prev, status: 'active' } : null);
      setActiveOtherSprint(null);
      setIsActivateModalOpen(false);
      toast.success(`"${sprint?.title || 'Sprint'}" is now your active focus!`);
      triggerHaptic(hapticPatterns.success);
      const firstIncomplete = enrollment.progress?.find(p => !p.completed)?.day || 1;
      setViewingDay(firstIncomplete);
    } catch (err) {
      console.error("Failed to activate sprint:", err);
      toast.error("Failed to activate sprint. Please try again.");
    } finally {
      setIsActivatingSprint(false);
    }
  };

  const isQueuedOrInactive = useMemo(() => {
    if (!enrollment) return false;
    if (enrollment.status === 'queued' || (enrollment as any).status === 'paused') return true;
    if (activeOtherSprint && enrollment.status !== 'active') return true;
    return false;
  }, [enrollment, activeOtherSprint]);

  const isSprintCompleted = useMemo(() => {
    if (!enrollment) return false;
    if (enrollment.status === "completed" || Boolean(enrollment.completed_at)) return true;
    const progress = enrollment.progress || [];
    const duration = sprint?.duration || progress.length;
    if (duration > 0 && progress.length >= duration && progress.every((p) => p.completed)) {
      return true;
    }
    return false;
  }, [enrollment, sprint]);

  const rerunPricing = useMemo(() => {
    return getEffectiveSprintPricing(sprint, true);
  }, [sprint]);

  const { isCoinSprint, isCashSprint, isFreeSprint } = useMemo(() => {
    if (!sprint) return { isCoinSprint: true, isCashSprint: false, isFreeSprint: false, coinCost: 0, cashCost: 0, isPaidSprint: false };
    return getSprintPaymentMode(sprint);
  }, [sprint]);

  const userBalance = (user as Participant)?.walletBalance ?? 0;
  const rerunCost = rerunPricing.pointCost;
  const rerunPrice = rerunPricing.price;

  useEffect(() => {
    if (isRerunModalOpen && user && isCoinSprint) {
      if (userBalance >= rerunCost) {
        setRerunPaymentMethod("coins");
      } else {
        setRerunPaymentMethod("pkg_100");
      }
    }
  }, [isRerunModalOpen, user, isCoinSprint, userBalance, rerunCost]);

  const [sprintMode, setSprintMode] = useState<"scroll" | "guided">(() => {
    try {
      return (localStorage.getItem("rise_sprint_mode") as "scroll" | "guided") || "guided";
    } catch {
      return "guided";
    }
  });
  const [guidedStage, setGuidedStage] = useState<"insight" | "action">("insight");
  const [isFullBleed, setIsFullBleed] = useState(false);

  // Set Guided Mode to start from the current incomplete move (or last progress day) when active
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const hasDayParam = Boolean(params.get("day") || location.state?.targetDay);
    if (sprintMode === "guided" && enrollment?.progress && !hasDayParam && !isPreview && !isCoachReview) {
      const firstIncomplete = enrollment.progress.find((p) => !p.completed)?.day || 1;
      setViewingDay(firstIncomplete);
    }
  }, [sprintMode, enrollment?.progress, isPreview, isCoachReview, location.search, location.state]);

  // Close kebab menu when clicking outside
  useEffect(() => {
    if (!isKebabMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (kebabMenuRef.current && !kebabMenuRef.current.contains(event.target as Node)) {
        setIsKebabMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isKebabMenuOpen]);

  const handleShareSprint = async () => {
    setIsKebabMenuOpen(false);
    const sprintTitle = sprint?.title || "Sprint";
    const shareUrl = buildSprintReferralUrl({
      sprintId: sprint?.id || previewSprintId || "",
      referralCode: (user as any)?.referralCode,
      userId: user?.id,
    });
    const templateText =
      sprint?.referralText?.trim() ||
      getCachedAdminSprintSettings().referralShareText?.trim();
    const { textWithLink } = composeReferralShareMessage({
      templateText,
      sprintTitle,
      shareUrl,
    });

    if (navigator.share) {
      try {
        await navigator.share({
          title: sprintTitle,
          text: textWithLink,
        });
        return;
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          try {
            await navigator.clipboard.writeText(textWithLink);
            toast.success("Referral message & link copied to clipboard!");
          } catch (e) {}
        }
      }
    } else {
      try {
        await navigator.clipboard.writeText(textWithLink);
        toast.success("Referral message & link copied to clipboard!");
      } catch (e) {
        toast.error("Could not copy link");
      }
    }
  };

  const handleRestartSprint = async () => {
    setIsRestarting(true);
    try {
      const duration = sprint?.duration || enrollment?.progress?.length || 5;
      const freshProgress = Array.from({ length: duration }, (_, i) => ({
        day: i + 1,
        completed: false,
        answers: [],
        submission: "",
      }));

      if (isPreview) {
        const targetSprintId = previewSprintId || sprint?.id || location.state?.sprint?.id || "preview-sprint";
        try {
          sessionStorage.removeItem(`vectorise_preview_enrollment_${targetSprintId}`);
        } catch (e) {}
        setEnrollment((prev) =>
          prev
            ? {
                ...prev,
                status: "active",
                progress: freshProgress,
              }
            : ({
                id: "preview-enrollment",
                sprint_id: targetSprintId,
                user_id: user?.id || "preview-user",
                status: "active",
                progress: freshProgress,
              } as any),
        );
      } else if (enrollment && user) {
        try {
          localStorage.removeItem(`draft_task_${enrollment.id}`);
        } catch (e) {}

        // Restarting an active sprint clears progress at no cost and keeps the current run
        await sprintService.updateEnrollment(enrollment.id, {
          status: "active",
          started_at: new Date().toISOString(),
          completed_at: null as any,
          progress: freshProgress,
        });

        setEnrollment((prev) =>
          prev
            ? {
                ...prev,
                status: "active",
                completed_at: undefined,
                progress: freshProgress,
              }
            : null,
        );
      }

      setTaskInputs(["", "", ""]);
      setActiveTaskIndex(0);
      setViewingDay(1);
      setIsRestartModalOpen(false);
      toast.success("Sprint restarted from Day 1!");
      triggerHaptic(hapticPatterns.success);
    } catch (error) {
      console.error("Error restarting sprint:", error);
      toast.error("Failed to restart sprint. Please try again.");
    } finally {
      setIsRestarting(false);
    }
  };

  const handleConfirmRerun = async () => {
    if (!user || !sprint || isProcessingRerun) return;

    setIsProcessingRerun(true);
    try {
      const duration = sprint.duration || 7;
      const freshProgress = Array.from({ length: duration }, (_, i) => ({
        day: i + 1,
        completed: false,
        answers: [],
        submission: "",
      }));

      if (isCashSprint || isFreeSprint) {
        if (rerunPrice === 0) {
          let nextRunNum = 2;
          if (isPreview) {
            nextRunNum = (enrollment?.currentRun || enrollment?.runNumber || 1) + 1;
            setEnrollment({
              id: "preview-enrollment",
              sprint_id: sprint.id,
              user_id: user?.id || "preview-user",
              status: "active",
              currentRun: nextRunNum,
              runNumber: nextRunNum,
              progress: freshProgress,
            } as any);
          } else if (enrollment) {
            const previousRuns = enrollment.pastRuns || [];
            const currentRunNum = enrollment.currentRun || enrollment.runNumber || (previousRuns.length + 1) || 1;
            const completedRun = {
              runNumber: currentRunNum,
              started_at: enrollment.started_at,
              completed_at: enrollment.completed_at || new Date().toISOString(),
              status: "completed" as const,
              progress: enrollment.progress || [],
            };
            const newPastRuns = [...previousRuns, completedRun];
            nextRunNum = newPastRuns.length + 1;

            await sprintService.updateEnrollment(enrollment.id, {
              status: "active",
              currentRun: nextRunNum,
              runNumber: nextRunNum,
              pastRuns: newPastRuns,
              started_at: new Date().toISOString(),
              completed_at: null as any,
              progress: freshProgress,
            });

            setEnrollment((prev) =>
              prev
                ? {
                    ...prev,
                    status: "active",
                    currentRun: nextRunNum,
                    runNumber: nextRunNum,
                    pastRuns: newPastRuns,
                    completed_at: undefined,
                    progress: freshProgress,
                  }
                : null,
            );
          }

          try {
            if (enrollment?.id) localStorage.removeItem(`draft_task_${enrollment.id}`);
          } catch (e) {}
          setTaskInputs(["", "", ""]);
          setActiveTaskIndex(0);
          setViewingDay(1);
          setIsRerunModalOpen(false);
          toast.success(`Rerun unlocked! Starting Day 1.`);
          triggerHaptic(hapticPatterns.success);
          return;
        } else {
          const checkoutUrl = await paymentService.initializeFlutterwave({
            userId: user.id,
            email: user.email,
            name: user.name,
            amount: rerunPrice,
            currency: sprint.currency || "NGN",
            sprintId: sprint.id,
            trackId: sprint.trackId,
          });
          window.location.href = checkoutUrl;
          return;
        }
      }

      // Coin-Based Rerun
      if (rerunPaymentMethod === "coins") {
        if (userBalance < rerunCost) {
          toast.error("Insufficient Growth Coins. Please select a package or instant top-up.");
          setIsProcessingRerun(false);
          return;
        }

        // Deduct coins via processWalletTransaction
        await userService.processWalletTransaction(user.id, {
          amount: -rerunCost,
          type: "purchase",
          description: `Rerun ${sprint.title} (50% Rate)`,
          auditId: sprint.id,
        });

        let nextRunNum = 2;
        if (isPreview) {
          nextRunNum = (enrollment?.currentRun || enrollment?.runNumber || 1) + 1;
          setEnrollment({
            id: "preview-enrollment",
            sprint_id: sprint.id,
            user_id: user?.id || "preview-user",
            status: "active",
            currentRun: nextRunNum,
            runNumber: nextRunNum,
            progress: freshProgress,
          } as any);
        } else if (enrollment) {
          const previousRuns = enrollment.pastRuns || [];
          const currentRunNum = enrollment.currentRun || enrollment.runNumber || (previousRuns.length + 1) || 1;
          const completedRun = {
            runNumber: currentRunNum,
            started_at: enrollment.started_at,
            completed_at: enrollment.completed_at || new Date().toISOString(),
            status: "completed" as const,
            progress: enrollment.progress || [],
          };
          const newPastRuns = [...previousRuns, completedRun];
          nextRunNum = newPastRuns.length + 1;

          await sprintService.updateEnrollment(enrollment.id, {
            status: "active",
            currentRun: nextRunNum,
            runNumber: nextRunNum,
            pastRuns: newPastRuns,
            started_at: new Date().toISOString(),
            completed_at: null as any,
            progress: freshProgress,
          });

          setEnrollment((prev) =>
            prev
              ? {
                  ...prev,
                  status: "active",
                  currentRun: nextRunNum,
                  runNumber: nextRunNum,
                  pastRuns: newPastRuns,
                  completed_at: undefined,
                  progress: freshProgress,
                }
              : null,
          );
        }

        try {
          if (enrollment?.id) localStorage.removeItem(`draft_task_${enrollment.id}`);
        } catch (e) {}
        setTaskInputs(["", "", ""]);
        setActiveTaskIndex(0);
        setViewingDay(1);
        setIsRerunModalOpen(false);
        toast.success(`Rerun unlocked! Welcome to Run ${nextRunNum}.`);
        triggerHaptic(hapticPatterns.success);
      } else if (rerunPaymentMethod === "card") {
        const coinsRem = Math.max(0, rerunCost - userBalance);
        const topupPrice = coinsRem > 0 ? coinsRem * 20 : rerunPrice;

        const checkoutUrl = await paymentService.initializeFlutterwave({
          userId: user.id,
          email: user.email,
          name: user.name,
          amount: topupPrice,
          currency: sprint.currency || "NGN",
          sprintId: sprint.id,
          trackId: sprint.trackId,
        });

        window.location.href = checkoutUrl;
      } else if (rerunPaymentMethod.startsWith("pkg_")) {
        const pkgPrices: Record<string, { price: number; coins: number }> = {
          pkg_30: { price: 500, coins: 30 },
          pkg_100: { price: 1300, coins: 100 },
          pkg_300: { price: 3600, coins: 300 },
        };
        const selectedPkg = pkgPrices[rerunPaymentMethod] || { price: 1300, coins: 100 };

        const checkoutUrl = await paymentService.initializeFlutterwave({
          userId: user.id,
          email: user.email,
          name: user.name,
          amount: selectedPkg.price,
          currency: "NGN",
          coinPackageId: rerunPaymentMethod,
          coins: selectedPkg.coins,
          sprintId: sprint.id,
          trackId: sprint.trackId,
        });

        window.location.href = checkoutUrl;
      }
    } catch (err) {
      console.error("Failed to unlock rerun sprint:", err);
      toast.error("Failed to unlock rerun sprint. Please try again.");
    } finally {
      setIsProcessingRerun(false);
    }
  };

  useEffect(() => {
    if (sprint?.coachId) {
      userService.getCoaches().then((allCoaches) => {
        const foundCoach = allCoaches.find(c => c.id === sprint.coachId);
        if (foundCoach) {
          setCoach(foundCoach);
        }
      }).catch(err => {
        console.error("Error fetching coaches:", err);
      });
    }
  }, [sprint?.coachId]);
  const [isChatModalOpen, setIsChatModalOpen] = useState(false);
  const [isCompletionModalOpen, setIsCompletionModalOpen] = useState(false);
  const [isPushPermissionModalOpen, setIsPushPermissionModalOpen] =
    useState(false);
  const [confirmCheckInDay, setConfirmCheckInDay] = useState<number | null>(
    null,
  );
  const [isSubmittingPush, setIsSubmittingPush] = useState(false);
  const [hasUnreadMessages, setHasUnreadMessages] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [timeToUnlock, setTimeToUnlock] = useState<string>("00:00:00");
  const [hasTriggeredAutoClaim, setHasTriggeredAutoClaim] = useState(false);
  const pendingPushRequestTrigger = useRef(false);

  // Day Completion State (Task Inputs)
  const [taskInputs, setTaskInputs] = useState<string[]>(["", "", ""]);
  const [activeTaskIndex, setActiveTaskIndex] = useState(0);
  const [activeTagIndexMap, setActiveTagIndexMap] = useState<Record<number, number>>({});
  const [activeTextTagIndexMap, setActiveTextTagIndexMap] = useState<Record<number, number>>({});
  const [confirmMarkStepIndex, setConfirmMarkStepIndex] = useState<number | null>(null);

  // Express Note State - available for every user in action step card
  const [isExpressNoteOpen, setIsExpressNoteOpen] = useState(false);
  const [expressNoteStepIndex, setExpressNoteStepIndex] = useState(0);
  const [expressNoteText, setExpressNoteText] = useState("");
  const [expressNoteSaved, setExpressNoteSaved] = useState(false);

  // AI / Research State - full bleed research using Gemini AI
  const [isAiResearchOpen, setIsAiResearchOpen] = useState(false);
  const [aiResearchStepIndex, setAiResearchStepIndex] = useState(0);
  const [isAiResearchLoading, setIsAiResearchLoading] = useState(false);
  const isCoachConnected = Boolean(
    sprint?.coachId || 
    (sprint as any)?.coach_id || 
    coach || 
    (enrollment as any)?.coachId || 
    (enrollment as any)?.coach_id || 
    (enrollment as any)?.coach
  );
  const [isSprintViewNoteEnabled, setIsSprintViewNoteEnabled] = useState<boolean>(true);
  // Action step card with note icon controlled by Admin System Participant Dashboard Card Control
  const canAccessExpressNote = isSprintViewNoteEnabled;

  const handleOpenAiResearch = (stepIdx: number) => {
    setAiResearchStepIndex(stepIdx);
    setIsAiResearchOpen(true);
  };

  const handleCloseAiResearch = () => {
    setIsAiResearchOpen(false);
  };

  const handleOpenExpressNote = (stepIdx: number) => {
    setExpressNoteStepIndex(stepIdx);
    const sprintKey = sprint?.id || previewSprintId || 'default';
    const storageKey = `express_note_${sprintKey}_day_${viewingDay}_step_${stepIdx}`;
    const saved = localStorage.getItem(storageKey) || "";
    setExpressNoteText(saved);
    setExpressNoteSaved(false);
    setIsExpressNoteOpen(true);
  };

  const handleSaveExpressNote = () => {
    const sprintKey = sprint?.id || previewSprintId || 'default';
    const storageKey = `express_note_${sprintKey}_day_${viewingDay}_step_${expressNoteStepIndex}`;
    localStorage.setItem(storageKey, expressNoteText);
    setExpressNoteSaved(true);
    triggerHaptic(hapticPatterns.success);
    setTimeout(() => {
      setExpressNoteSaved(false);
    }, 2000);
  };

  const handleCloseExpressNote = () => {
    setIsExpressNoteOpen(false);
    setExpressNoteSaved(false);
  };

  // YouTube Embed State & Helpers
  interface YoutubeConfig {
    url: string;
    start: string;
    end: string;
    added: boolean;
  }

  const [ytConfigs, setYtConfigs] = useState<Record<number, YoutubeConfig>>({});
  const [ytInputs, setYtInputs] = useState<Record<number, { url: string; start: string; end: string }>>({});
  const [openYtConfigIndex, setOpenYtConfigIndex] = useState<number | null>(null);

  useEffect(() => {
    const key = `sprint_yt_configs_${enrollment?.id || sprint?.id || 'default'}_${viewingDay}`;
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        setYtConfigs(parsed);
        setYtInputs(parsed);
      } else {
        setYtConfigs({});
        setYtInputs({});
      }
    } catch (e) {
      setYtConfigs({});
      setYtInputs({});
    }
  }, [viewingDay, enrollment?.id, sprint?.id]);

  const handleSaveYtVideo = (index: number) => {
    const currentInput = ytInputs[index] || { url: "", start: "", end: "" };
    if (!currentInput.url.trim()) return;

    const updatedConfigs = {
      ...ytConfigs,
      [index]: {
        url: currentInput.url.trim(),
        start: currentInput.start || "0",
        end: currentInput.end || "",
        added: true,
      }
    };

    setYtConfigs(updatedConfigs);
    
    const key = `sprint_yt_configs_${enrollment?.id || sprint?.id || 'default'}_${viewingDay}`;
    localStorage.setItem(key, JSON.stringify(updatedConfigs));
    setOpenYtConfigIndex(null);
  };

  const handleRemoveYtVideo = (index: number) => {
    const updatedConfigs = { ...ytConfigs };
    delete updatedConfigs[index];
    setYtConfigs(updatedConfigs);

    const updatedInputs = { ...ytInputs };
    delete updatedInputs[index];
    setYtInputs(updatedInputs);

    const key = `sprint_yt_configs_${enrollment?.id || sprint?.id || 'default'}_${viewingDay}`;
    localStorage.setItem(key, JSON.stringify(updatedConfigs));
    setOpenYtConfigIndex(null);
  };

  const handleYtInputChange = (index: number, field: 'url' | 'start' | 'end', value: string) => {
    setYtInputs(prev => ({
      ...prev,
      [index]: {
        ...(prev[index] || { url: "", start: "", end: "" }),
        [field]: value
      }
    }));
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

  const handleExitCoachReview = () => {
    const returnToUrl = (location.state as any)?.returnToUrl;
    if (returnToUrl) {
      navigate(returnToUrl);
      return;
    }
    if (enrollment?.user_id && enrollment?.sprint_id) {
      navigate(`/coach/participants?studentId=${encodeURIComponent(enrollment.user_id)}&sprintId=${encodeURIComponent(enrollment.sprint_id)}&day=${viewingDay}`);
      return;
    }
    navigate('/coach/participants');
  };

  const handleExitPreview = () => {
    const targetSprintId = previewSprintId || sprint?.id || location.state?.sprint?.id;
    if (targetSprintId) {
      try {
        sessionStorage.removeItem(`vectorise_preview_enrollment_${targetSprintId}`);
      } catch (e) {}
    }
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/coach-dashboard');
    }
  };

  const handleResetPreview = () => {
    const targetSprintId = previewSprintId || sprint?.id || location.state?.sprint?.id;
    if (targetSprintId) {
      try {
        sessionStorage.removeItem(`vectorise_preview_enrollment_${targetSprintId}`);
      } catch (e) {}
    }
    const duration = sprint?.duration || 5;
    const freshProgress = Array.from({ length: duration }, (_, i) => ({
      day: i + 1,
      completed: false,
      answers: [],
      submission: "",
    }));
    setEnrollment((prev) => prev ? {
      ...prev,
      status: "active",
      progress: freshProgress
    } as any : null);
    setViewingDay(1);
    setActiveTaskIndex(0);
    setTaskInputs(["", "", ""]);
    toast.success("Preview reset to Move 1");
  };

  useEffect(() => {
    if (location.state?.resetPreview) {
      const targetSprintId = previewSprintId || sprint?.id || location.state?.sprint?.id;
      if (targetSprintId) {
        try {
          sessionStorage.removeItem(`vectorise_preview_enrollment_${targetSprintId}`);
        } catch (e) {}
      }
      const duration = sprint?.duration || enrollment?.progress?.length || 5;
      const freshProgress = Array.from({ length: duration }, (_, i) => ({
        day: i + 1,
        completed: false,
        answers: [],
        submission: "",
      }));
      setEnrollment((prev) => prev ? {
        ...prev,
        status: "active",
        progress: freshProgress
      } as any : null);

      setViewingDay(1);
      setActiveTaskIndex(0);
      setTaskInputs(["", "", ""]);
      setIsReflectionModalOpen(false);
      setIsDayCompletionModalOpen(false);
      setIsCompletionModalOpen(false);
    } else {
      const params = new URLSearchParams(location.search);
      const dayParam = params.get("day");
      if (dayParam) {
        const parsedDay = parseInt(dayParam, 10);
        if (!isNaN(parsedDay) && parsedDay >= 1) {
          const maxDay = sprint?.duration || enrollment?.progress?.length || 1;
          const destDay = Math.min(Math.max(1, parsedDay), maxDay);
          setViewingDay(destDay);
          setActiveTaskIndex(0);
          setIsReflectionModalOpen(false);
          setIsDayCompletionModalOpen(false);
          setIsCompletionModalOpen(false);
        }
      } else if (location.state?.targetDay) {
        const maxDay = sprint?.duration || enrollment?.progress?.length || 1;
        const destDay = Math.min(Math.max(1, Number(location.state.targetDay)), maxDay);
        setViewingDay(destDay);
        setActiveTaskIndex(0);
        setIsReflectionModalOpen(false);
        setIsDayCompletionModalOpen(false);
        setIsCompletionModalOpen(false);
      }
    }
  }, [location.state, location.search, sprint?.duration, previewSprintId, sprint?.id, enrollment?.progress?.length]);

  const isStepVisible = (stepIndex: number): boolean => {
    return isStepVisibleForSprint(
      stepIndex,
      dayContent,
      taskInputs,
      Array.isArray(sprint?.dailyContent) ? sprint.dailyContent : undefined,
      enrollment?.progress,
      previewSprintId || sprint?.id
    );
  };

  const getNextVisibleStepIndex = (currentIndex: number): number => {
    if (!dayContent || !dayContent.taskPrompts) return currentIndex;
    for (let i = currentIndex + 1; i < dayContent.taskPrompts.length; i++) {
      if (isStepVisible(i)) {
        return i;
      }
    }
    return -1;
  };

  const getPrevVisibleStepIndex = (currentIndex: number): number => {
    if (!dayContent || !dayContent.taskPrompts) return currentIndex;
    for (let i = currentIndex - 1; i >= 0; i--) {
      if (isStepVisible(i)) {
        return i;
      }
    }
    return -1;
  };

  const getTotalVisibleStepsCount = (): number => {
    if (!dayContent || !dayContent.taskPrompts) return 1;
    return dayContent.taskPrompts.filter((_: string, idx: number) => isStepVisible(idx)).length;
  };

  const getFirstVisibleStepIndex = (): number => {
    if (!dayContent || !dayContent.taskPrompts || dayContent.taskPrompts.length === 0) return 0;
    for (let i = 0; i < dayContent.taskPrompts.length; i++) {
      if (isStepVisible(i)) return i;
    }
    return 0;
  };

  const getVisibleStepIndexOrder = (currentIndex: number): number => {
    if (!dayContent || !dayContent.taskPrompts) return 0;
    let order = 0;
    for (let i = 0; i <= currentIndex; i++) {
      if (isStepVisible(i)) {
        order++;
      }
    }
    return order;
  };

  const getRemainingVisibleStepsCount = (currentIndex: number): number => {
    if (!dayContent || !dayContent.taskPrompts) return 0;
    let count = 0;
    for (let i = currentIndex + 1; i < dayContent.taskPrompts.length; i++) {
      if (isStepVisible(i)) {
        count++;
      }
    }
    return count;
  };

  // Refs to prevent loaders from overriding active page indices when database saves trigger subscription updates
  const loadedDayRef = useRef<number | null>(null);
  const loadedEnrollmentIdRef = useRef<string | null>(null);
  const lastSavedInputsRef = useRef<string>("");
  const lastSpreadStepKeyRef = useRef<string>("");

  const normalizeStepAnswerForStorage = (
  rawAnswer: any,
  stepIndex: number,
  dayContent: any,
  allInputs?: string[]
): string => {
  if (rawAnswer === undefined || rawAnswer === null) return "";
  const resolvedType = dayContent
    ? getStepInputType(dayContent, stepIndex, allInputs, sprint?.dailyContent, enrollment?.progress)
    : "text";
  const rawType = String(resolvedType || "text").trim().toLowerCase();

  // If input type is none/informational/note: strictly empty string
  if (rawType === "none" || rawType === "note" || rawType === "informational") {
    return "";
  }

  // If input type is mark/marked: strictly "Completed" or ""
  if (rawType === "mark" || rawType === "marked") {
    const s = String(rawAnswer).trim();
    return s === "Completed" || s === "true" ? "Completed" : "";
  }

  // If input type is tags: strictly tags array JSON or per-label JSON map or ""
  if (rawType === "tags") {
    if (typeof rawAnswer === "string") {
      const trimmed = rawAnswer.trim();
      if (!trimmed || trimmed === "[]" || trimmed === "{}") return "";
      return trimmed;
    }
    if (Array.isArray(rawAnswer)) {
      const filtered = rawAnswer.filter(Boolean);
      return filtered.length > 0 ? JSON.stringify(filtered) : "";
    }
    if (typeof rawAnswer === "object" && rawAnswer !== null) {
      const keys = Object.keys(rawAnswer);
      const hasAny = keys.some(k => rawAnswer[k] && String(rawAnswer[k]).trim().length > 0 && String(rawAnswer[k]).trim() !== "[]");
      return hasAny ? JSON.stringify(rawAnswer) : "";
    }
    return "";
  }

  // If input type is poll/multichoice/arrange: strictly selected poll option(s) or ""
  if (rawType === "poll" || rawType === "multichoice" || rawType === "arrange") {
    if (typeof rawAnswer === "string") {
      const trimmed = rawAnswer.trim();
      if (!trimmed || trimmed === "[]") return "";
      return trimmed;
    }
    if (Array.isArray(rawAnswer)) {
      const filtered = rawAnswer.filter(Boolean);
      return filtered.length > 0 ? JSON.stringify(filtered) : "";
    }
    return String(rawAnswer);
  }

  // If input type is multitext: strictly JSON map or ""
  if (rawType === "multitext") {
    if (typeof rawAnswer === "string") {
      const trimmed = rawAnswer.trim();
      if (!trimmed || trimmed === "{}") return "";
      return trimmed;
    }
    if (typeof rawAnswer === "object" && rawAnswer !== null) {
      const keys = Object.keys(rawAnswer);
      const hasAny = keys.some(k => rawAnswer[k] && String(rawAnswer[k]).trim().length > 0);
      return hasAny ? JSON.stringify(rawAnswer) : "";
    }
    return "";
  }

  // Standard text / reflection: strictly what user typed
  if (typeof rawAnswer === "string") {
    return rawAnswer;
  }
  return String(rawAnswer);
};

  const cleanAllStepAnswersForStorage = (
  inputs: string[],
  dayContent: any
): string[] => {
  if (!inputs || !Array.isArray(inputs)) return [];
  const promptsCount = Math.max(
    dayContent?.taskPrompts?.length || 0,
    dayContent?.taskInputTypes?.length || 0,
    inputs.length
  );
  const result: string[] = [];
  for (let i = 0; i < promptsCount; i++) {
    result.push(normalizeStepAnswerForStorage(inputs[i], i, dayContent, inputs));
  }
  return result;
};

  const saveParticipantInputImmediately = async (inputsToSave: string[]) => {
    if (!enrollment || !inputsToSave || isCoachReview) return;
    if (!isPreview && dayProgress?.completed) return;
    const sanitizedInputs = cleanAllStepAnswersForStorage(inputsToSave, dayContent);
    const currentInputsStr = JSON.stringify(sanitizedInputs);
    if (currentInputsStr === lastSavedInputsRef.current) return;

    if (isPreview) {
      setEnrollment((prev) => {
        if (!prev) return null;
        const updatedProgress = prev.progress.map((p) => {
          if (p.day === viewingDay) {
            return {
              ...p,
              answers: sanitizedInputs,
              submission: sanitizedInputs.map((ti) => ti || "").join(" | "),
            };
          }
          return p;
        });
        const updatedEnrollment = {
          ...prev,
          progress: updatedProgress,
        };
        try {
          sessionStorage.setItem(`vectorise_preview_enrollment_${previewSprintId || sprint?.id}`, safeJSONStringify(updatedEnrollment));
        } catch (e) {}
        return updatedEnrollment;
      });
      lastSavedInputsRef.current = currentInputsStr;
      return;
    }

    if (!user) return;

    try {
      const timestamp = new Date().toISOString();
      let foundDay = false;
      const updatedProgress = enrollment.progress.map((p) => {
        if (p.day === viewingDay) {
          foundDay = true;
          return {
            ...p,
            answers: sanitizedInputs,
            submission: sanitizedInputs.map((ti) => ti || "").join(" | "),
          };
        }
        return p;
      });

      if (!foundDay) {
        updatedProgress.push({
          day: viewingDay,
          completed: false,
          answers: sanitizedInputs,
          submission: sanitizedInputs.map((ti) => ti || "").join(" | "),
        });
      }

      const enrollmentRef = doc(db, "users", enrollment.user_id, "enrollments", enrollment.id);
      await updateDoc(enrollmentRef, {
        progress: updatedProgress,
        last_activity_at: timestamp,
      });
      lastSavedInputsRef.current = currentInputsStr;
      console.log("Immediately autosaved participant responses on navigation.");

      // Automatically extract and persist user identification data from sprint responses
      if (enrollment.user_id && sprint) {
        userIdentificationService
          .applyUserIdentificationTracking(enrollment.user_id, sprint, viewingDay, sanitizedInputs)
          .catch((e) => console.error("Auto user identification tracking failed on nav:", e));

        // Persist metadata attributes for steps configured with Metadata send
        if (dayContent) {
          const metaUpdates: Record<string, any> = {};
          dayContent.taskPrompts?.forEach((_: any, stepIdx: number) => {
            if (dayContent.taskMetadataEnabled?.[stepIdx]) {
              const cfg = dayContent.taskMetadataConfigs?.[stepIdx];
              if (cfg && cfg.mode === 'send' && cfg.attribute) {
                const rawVal = sanitizedInputs[stepIdx];
                if (rawVal && typeof rawVal === 'string' && rawVal.trim().length > 0) {
                  let clean = rawVal.trim();
                  if (clean.startsWith('{') && clean.endsWith('}')) {
                    const parsed = parseDualInputState(clean);
                    clean = parsed.choice || (parsed.selectedChoices && parsed.selectedChoices[0]) || parsed.text || clean;
                  }
                  metaUpdates[`metadata.${cfg.attribute}`] = clean;
                  metaUpdates[cfg.attribute] = clean;
                }
              }
            }
          });
          if (Object.keys(metaUpdates).length > 0) {
            const userRef = doc(db, "users", enrollment.user_id);
            updateDoc(userRef, { ...metaUpdates, updated_at: timestamp }).catch((e) => console.error("Auto metadata send update failed on nav:", e));
          }
        }
      }
    } catch (err) {
      console.error("Immediately autosave failed on navigation:", err);
    }
  };

  const [revealedHints, setRevealedHints] = useState<Record<number, boolean>>(
    {},
  );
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
    if (copyResearchTimerRef.current) {
      window.clearTimeout(copyResearchTimerRef.current);
    }
    copyResearchTimerRef.current = window.setTimeout(() => {
      setCopiedResearchStepIndex(null);
    }, 2000);
  };

  const [soundEnabled, setSoundEnabled] = useState(() => getSoundSettings());
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [hapticsEnabled, setHapticsEnabled] = useState(() => getHapticSettings());
  const [globalSettings, setGlobalSettings] =
    useState<GlobalOrchestrationSettings | null>(null);

  const isFirstRenderTask = useRef(true);
  const prevTaskIndexRef = useRef(0);
  useEffect(() => {
    if (isFirstRenderTask.current) {
      isFirstRenderTask.current = false;
      prevTaskIndexRef.current = activeTaskIndex;
      return;
    }
    
    // Play a delightful crisp mint/click sound if they advanced to the next step and sound is enabled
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

  const dayContent = useMemo(() => {
    const raw = Array.isArray(sprint?.dailyContent)
      ? sprint?.dailyContent.find((dc) => dc.day === viewingDay)
      : undefined;
    return raw ? normalizeMultiTextDailyContent(raw) : undefined;
  }, [sprint?.dailyContent, viewingDay]);

  useEffect(() => {
    if (dayContent?.taskPrompts && dayContent.taskPrompts.length > 0) {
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
  }, [taskInputs, activeTaskIndex, dayContent]);

  const getLinkedTagsForStep = (
    stepIndex: number,
    overrideInputs?: string[],
    visited?: Set<string>,
    overrideDayContent?: any
  ): string[] => {
    const dc = overrideDayContent || dayContent;
    if (!dc) return [];

    const dcDay = Number(dc.day || viewingDay || 1);
    const visitKey = `${dcDay}:${stepIndex}`;
    const nextVisited = visited ? new Set(visited) : new Set<string>();
    if (nextVisited.has(visitKey)) return [];
    nextVisited.add(visitKey);

    const activeInputs =
      overrideDayContent && dcDay !== Number(dayContent?.day || viewingDay || 1)
        ? (enrollment?.progress?.find((p) => Number(p.day) === dcDay)?.answers || [])
        : (overrideInputs || taskInputs);
    const targetStepType = getStepInputType(dc, stepIndex, activeInputs, sprint?.dailyContent, enrollment?.progress);
    if (!overrideDayContent && (targetStepType === "none" || targetStepType === "mark" || targetStepType === "note")) {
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
                  const configured = getAllStepPollOptions(srcDc, srcStepIdx, activeInputs, sprint?.dailyContent, enrollment?.progress);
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

    // 1. Check if taskLinkedSources has explicit links
    if (Array.isArray(dc.taskLinkedSources?.[stepIndex]) && dc.taskLinkedSources[stepIndex].length > 0) {
      const sources = dc.taskLinkedSources[stepIndex];
      sources.forEach((srcIndex: number) => {
        if (typeof srcIndex !== 'number') return;
        if (srcIndex >= 0) {
          const rawSrcType = dc.taskInputTypes?.[srcIndex];
          const srcType = getStepInputType(dc, srcIndex, activeInputs, sprint?.dailyContent, enrollment?.progress);
          if (isStepOrSubStepPoll(rawSrcType) || srcType === "poll" || srcType === "tags" || srcType.includes("tags") || srcType === "dual") {
            const val = (activeInputs && activeInputs[srcIndex]) || enrollment?.progress?.find((p: any) => Number(p.day) === dcDay)?.answers?.[srcIndex];
            if (val) {
              allTags.push(...parseAnswerValues(val, srcType, dc, srcIndex));
            } else {
              const configuredOpts = getAllStepPollOptions(dc, srcIndex, activeInputs, sprint?.dailyContent, enrollment?.progress);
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

          const targetProgress = enrollment?.progress?.find((p) => Number(p.day) === targetDay);
          const targetDayContent = Array.isArray(sprint?.dailyContent)
            ? sprint.dailyContent.find((ddc) => Number(ddc.day) === targetDay)
            : undefined;

          if (targetDayContent) {
            const rawTargetType = targetDayContent.taskInputTypes?.[targetStepIdx];
            const targetType = getStepInputType(targetDayContent, targetStepIdx, activeInputs, sprint?.dailyContent, enrollment?.progress);
            if (isStepOrSubStepPoll(rawTargetType) || targetType === "poll" || targetType === "tags" || targetType.includes("tags") || targetType === "dual") {
              const val = targetProgress?.answers?.[targetStepIdx];
              if (val) {
                allTags.push(...parseAnswerValues(val, targetType, targetDayContent, targetStepIdx));
              } else {
                const configuredOpts = getAllStepPollOptions(targetDayContent, targetStepIdx, activeInputs, sprint?.dailyContent, enrollment?.progress);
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
        const srcType = getStepInputType(dc, tIdx, activeInputs, sprint?.dailyContent, enrollment?.progress);
        const val = (activeInputs && activeInputs[tIdx]) || enrollment?.progress?.find((p: any) => Number(p.day) === dcDay)?.answers?.[tIdx];
        if (val) {
          allTags.push(...parseAnswerValues(val, srcType, dc, tIdx));
        } else {
          const configuredOpts = getAllStepPollOptions(dc, tIdx, activeInputs, sprint?.dailyContent, enrollment?.progress);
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
      const srcType = getStepInputType(dc, prevIdx, activeInputs, sprint?.dailyContent, enrollment?.progress);
      if (isStepOrSubStepPoll(rawSrcType) || srcType === "poll" || srcType === "tags" || srcType.includes("tags") || srcType === "dual") {
        const val = (activeInputs && activeInputs[prevIdx]) || enrollment?.progress?.find((p: any) => Number(p.day) === dcDay)?.answers?.[prevIdx];
        if (val) {
          allTags.push(...parseAnswerValues(val, srcType, dc, prevIdx));
        } else {
          const configuredOpts = getAllStepPollOptions(dc, prevIdx, activeInputs, sprint?.dailyContent, enrollment?.progress);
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
          const srcType = getStepInputType(dc, targetStepIdx, activeInputs, sprint?.dailyContent, enrollment?.progress);
          const val = (activeInputs && activeInputs[targetStepIdx]) || enrollment?.progress?.find((p: any) => Number(p.day) === dNum)?.answers?.[targetStepIdx];
          if (val) {
            allTags.push(...parseAnswerValues(val, srcType, dc, targetStepIdx));
          } else {
            const configuredOpts = getAllStepPollOptions(dc, targetStepIdx, activeInputs, sprint?.dailyContent, enrollment?.progress);
            if (configuredOpts.length > 0) {
              allTags.push(...configuredOpts);
            }
          }
        } else {
          const targetProgress = enrollment?.progress?.find((p: any) => Number(p.day) === dNum);
          const targetDayContent = Array.isArray(sprint?.dailyContent)
            ? sprint.dailyContent.find((ddc: any) => Number(ddc.day) === dNum)
            : undefined;
          if (targetDayContent) {
            const targetType = getStepInputType(targetDayContent, targetStepIdx, activeInputs, sprint?.dailyContent, enrollment?.progress);
            const val = targetProgress?.answers?.[targetStepIdx];
            if (val) {
              allTags.push(...parseAnswerValues(val, targetType, targetDayContent, targetStepIdx));
            } else {
              const configuredOpts = getAllStepPollOptions(targetDayContent, targetStepIdx, activeInputs, sprint?.dailyContent, enrollment?.progress);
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
    if (!dayContent) return;
    const currentDayNum = Number(dayContent.day || viewingDay || 1);

    const getDayDc = (dayNum: number) =>
      dayNum === currentDayNum
        ? dayContent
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

    // BFS upstream through all linked sources (supports chained tag -> edit poll -> edit poll)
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

    // Also keep any same-day steps that link to the edited poll or updated source steps in sync
    const stepCount = Math.max(
      dayContent.taskPrompts?.length || 0,
      dayContent.taskInputTypes?.length || 0,
      taskInputs.length
    );
    for (let k = 0; k < stepCount; k++) {
      if (k === pollStepIndex || sameDayIndices.has(k)) continue;
      const srcs = getDirectSources(dayContent, k);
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

    // Update cross-day linked source answers in enrollment.progress and persist immediately
    const crossDayByDay = new Map<number, Set<number>>();
    upstreamTargets.forEach((t) => {
      if (t.day !== currentDayNum) {
        if (!crossDayByDay.has(t.day)) crossDayByDay.set(t.day, new Set());
        crossDayByDay.get(t.day)!.add(t.stepIdx);
      }
    });

    if (crossDayByDay.size > 0 && enrollment) {
      let didCrossDayChange = false;
      const nextProgress = (enrollment.progress || []).map((p: any) => {
        const pDay = Number(p.day);
        const stepSet = crossDayByDay.get(pDay);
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
        didCrossDayChange = true;
        return {
          ...p,
          answers: nextAnswers,
          submission: nextAnswers.map((a: any) => a || "").join(" | "),
        };
      });

      if (didCrossDayChange) {
        const updatedEnrollment = {
          ...enrollment,
          progress: nextProgress,
        };
        setEnrollment(updatedEnrollment);
        if (isPreview) {
          try {
            sessionStorage.setItem(
              `vectorise_preview_enrollment_${previewSprintId || sprint?.id}`,
              safeJSONStringify(updatedEnrollment)
            );
          } catch (e) {}
        } else if (!isCoachReview && user) {
          const enrollmentRef = doc(db, "users", enrollment.user_id, "enrollments", enrollment.id);
          updateDoc(enrollmentRef, {
            progress: nextProgress,
            last_activity_at: new Date().toISOString(),
          }).catch((err) => {
            console.error("Failed to sync edited tag to cross-day source:", err);
          });
        }
      }
    }
  };

  const getPreviousDayTags = (): string[] => {
    if (viewingDay <= 1 || !sprint || !enrollment) return [];
    
    const prevDay = viewingDay - 1;
    const prevDayContent = Array.isArray(sprint.dailyContent)
      ? sprint.dailyContent.find((dc) => dc.day === prevDay)
      : undefined;
      
    if (!prevDayContent) return [];
    
    const prevDayProgress = enrollment.progress?.find((p) => p.day === prevDay);
    if (!prevDayProgress) return [];
    const prevAnswers = prevDayProgress.answers;
    if (!prevAnswers || !Array.isArray(prevAnswers)) return [];
    
    const tags: string[] = [];
    prevDayContent.taskInputTypes?.forEach((type, idx) => {
      if (type === "tags" || type === "poll") {
        const ans = prevAnswers[idx];
        if (ans) {
          try {
            if (ans.startsWith("[")) {
              const parsed = JSON.parse(ans);
              if (Array.isArray(parsed)) {
                tags.push(...parsed);
              }
            } else if (type === "poll") {
              tags.push(ans);
            } else {
              const split = ans.split(",").map(t => t.trim()).filter(Boolean);
              tags.push(...split);
            }
          } catch (e) {
            tags.push(ans);
          }
        }
      }
    });
    
    return Array.from(new Set(tags)).filter(Boolean);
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
    if (!dayContent) return false;
    const stepType = getStepInputType(dayContent, stepIndex, taskInputs, sprint?.dailyContent, enrollment?.progress);
    const isTextType = !stepType || stepType === "text" || stepType === "undefined";
    if (!isTextType || isMultiTextStep(stepIndex)) return false;
    if (dayContent?.taskSpread?.[stepIndex] === true) return false;
    const tags = getLinkedTagsForStep(stepIndex);
    return tags.length > 0;
  };

  const isLinkedTagsStep = (stepIndex: number): boolean => {
    if (!dayContent) return false;
    const stepType = getStepInputType(dayContent, stepIndex, taskInputs, sprint?.dailyContent, enrollment?.progress);
    if (stepType !== "tags") return false;
    // When Tag Spread is explicitly ON, spread all linked tags directly into TagInput as editable chips
    if (dayContent?.taskSpread?.[stepIndex] === true) return false;
    const tags = getLinkedTagsForStep(stepIndex);
    return tags.length >= 2;
  };

  const getLinkedItemsForTarget = (linkId: string | null | undefined): string[] => {
    if (!linkId || typeof linkId !== 'string') return [];
    try {
      if (linkId.startsWith('step')) {
        if (linkId.includes(':poll')) {
          const parts = linkId.split(':');
          const stepIdx = parseInt(parts[0].replace('step', ''), 10);
          const optNum = parseInt(parts[1].replace('poll ', ''), 10);
          const options = getAllStepPollOptions(dayContent, stepIdx, taskInputs, sprint?.dailyContent, enrollment?.progress);
          const chosenOpt = options[optNum - 1];
          return chosenOpt ? [chosenOpt] : [`Option ${optNum}`];
        }
        if (linkId.includes(':tag')) {
          const parts = linkId.split(':');
          const stepIdx = parseInt(parts[0].replace('step', ''), 10);
          const tagNum = parseInt(parts[1].replace('tag ', ''), 10);
          const tagOpts = (dayContent as any)?.taskTags?.[stepIdx] || (dayContent as any)?.taskInputCustomTags?.[stepIdx] || [];
          if (Array.isArray(tagOpts) && tagOpts[tagNum - 1]) return [tagOpts[tagNum - 1]];
          return [`Tag ${tagNum}`];
        }
        const stepIdx = parseInt(linkId.replace('step', ''), 10);
        if (!isNaN(stepIdx)) {
          const val = (taskInputs && taskInputs[stepIdx]) || enrollment?.progress?.find((p: any) => Number(p.day) === Number(dayContent?.day || 1))?.answers?.[stepIdx];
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
                    const vals = Object.values(parsed).flatMap((v: any) => {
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
                    if (vals.length > 0) return vals;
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
          const configuredOpts = getAllStepPollOptions(dayContent, stepIdx, taskInputs, sprint?.dailyContent, enrollment?.progress);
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
        const targetProgress = enrollment?.progress?.find((p: any) => Number(p.day) === prevDay);
        const val = targetProgress?.answers?.[prevStepIdx];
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
                  if (!('optionLabels' in parsed) && !('optionEdits' in parsed) && !('addTagActive' in parsed)) {
                    const vals = Object.values(parsed).flatMap((v: any) => {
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
                    if (vals.length > 0) return vals;
                  }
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
          const configuredOpts = getAllStepPollOptions(prevDC, prevStepIdx, taskInputs, sprint?.dailyContent, enrollment?.progress);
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
    if (!dayContent) return [];
    const type = getStepInputType(dayContent, stepIndex, taskInputs, sprint?.dailyContent, enrollment?.progress);
    const isText = type === "text" || type === "" || type === "undefined";
    if (!isText) return [];

    const rawLabels = dayContent.taskMultiTextLabels?.[stepIndex] || [];
    const links = dayContent.taskMultiTextLinks?.[stepIndex] || [];
    const signalsList = dayContent.taskMultiTextSignals?.[stepIndex] || [];
    const tagsList = dayContent.taskMultiTextTags?.[stepIndex] || [];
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
      const rawSigs = signalsList[idx];
      let sigs: string[] = [];
      if (Array.isArray(rawSigs)) {
        sigs = rawSigs.filter((s: any) => s && String(s).trim().length > 0).map(String);
      } else if (typeof rawSigs === 'string' && rawSigs.trim().length > 0) {
        try {
          const parsed = JSON.parse(rawSigs);
          sigs = Array.isArray(parsed) ? parsed.filter((s: any) => s && String(s).trim().length > 0).map(String) : [rawSigs.trim()];
        } catch {
          sigs = rawSigs.split(',').map(s => s.trim()).filter(Boolean);
        }
      }

      const rawTgs = tagsList[idx];
      let tgs: string[] = [];
      if (Array.isArray(rawTgs)) {
        tgs = rawTgs.filter((t: any) => t && String(t).trim().length > 0).map(String);
      } else if (typeof rawTgs === 'string' && rawTgs.trim().length > 0) {
        try {
          const parsed = JSON.parse(rawTgs);
          tgs = Array.isArray(parsed) ? parsed.filter((t: any) => t && String(t).trim().length > 0).map(String) : [rawTgs.trim()];
        } catch {
          tgs = rawTgs.split(',').map(t => t.trim()).filter(Boolean);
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

  const getMultiTextFieldCount = (stepIndex: number): number => {
    return getResolvedMultiTextFields(stepIndex).length;
  };

  const isMultiTextStep = (stepIndex: number): boolean => {
    return getResolvedMultiTextFields(stepIndex).length > 0;
  };

  const resolveLinkedMultiTextLabel = (linkId: string | null | undefined, fallbackLabel: string): string => {
    if (!linkId) return fallbackLabel || "Field";
    try {
      if (typeof linkId === 'string' && linkId.startsWith('step')) {
        if (linkId.includes(':poll')) {
          const parts = linkId.split(':');
          const stepIdx = parseInt(parts[0].replace('step', ''), 10);
          const optNum = parseInt(parts[1].replace('poll ', ''), 10);
          const options = getAllStepPollOptions(dayContent, stepIdx, taskInputs, sprint?.dailyContent);
          const chosenOpt = options[optNum - 1];
          if (chosenOpt) return chosenOpt;
          return `Option ${optNum}`;
        }
        if (linkId.includes(':tag')) {
          const parts = linkId.split(':');
          const stepIdx = parseInt(parts[0].replace('step', ''), 10);
          const tagNum = parseInt(parts[1].replace('tag ', ''), 10);
          const tagOpts = (dayContent as any)?.taskTags?.[stepIdx] || (dayContent as any)?.taskInputCustomTags?.[stepIdx] || [];
          if (Array.isArray(tagOpts) && tagOpts[tagNum - 1]) return tagOpts[tagNum - 1];
          return `Tag ${tagNum}`;
        }
        const stepIdx = parseInt(linkId.replace('step', ''), 10);
        if (!isNaN(stepIdx) && Array.isArray(taskInputs)) {
          const val = taskInputs[stepIdx];
          if (val && typeof val === 'string') {
            if (val.startsWith('{')) {
              try {
                const parsed = JSON.parse(val);
                if (parsed && typeof parsed === 'object') {
                  if (Array.isArray(parsed.selectedChoices) && parsed.selectedChoices.length > 0) return parsed.selectedChoices.join(', ');
                  if (typeof parsed.choice === 'string' && parsed.choice.trim()) return parsed.choice.trim();
                  if (typeof parsed.text === 'string' && parsed.text.trim()) return parsed.text.trim();
                  if (!('optionLabels' in parsed) && !('optionEdits' in parsed) && !('choice' in parsed) && !('selectedChoices' in parsed)) {
                    const vals = Object.values(parsed).filter((v) => v && typeof v !== 'object');
                    if (vals.length > 0) return String(vals[0]);
                  }
                }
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
        }
        return fallbackLabel || `Step ${stepIdx + 1}`;
      }
      if (typeof linkId === 'string' && linkId.startsWith('prev-')) {
        const parts = linkId.split('-');
        const prevDay = parseInt(parts[1], 10);
        const prevStepIdx = parseInt(parts[2], 10);
        const prevDC = Array.isArray(sprint?.dailyContent) ? sprint.dailyContent.find(c => c && Number(c.day) === prevDay) : null;
        if (prevDC) {
          const opt = prevDC.taskPrompts?.[prevStepIdx];
          if (opt) return opt;
        }
        return `Move ${prevDay} Step ${prevStepIdx + 1}`;
      }
    } catch (e) {
      console.warn('Error resolving linked multi-text label:', e);
    }
    return fallbackLabel || "Field";
  };

  const getSpreadTextForLoadedInputs = (stepIndex: number, currentInputs: string[]): string => {
    if (!dayContent) return "";

    const targetStepType = getStepInputType(dayContent, stepIndex, currentInputs, sprint?.dailyContent, enrollment?.progress);
    const isStrictText = !targetStepType || targetStepType === "text" || targetStepType === "undefined";
    if (!isStrictText) return "";

    const isSpreadEnabled = dayContent.taskSpread?.[stepIndex] === true;
    if (!isSpreadEnabled) return "";

    let sources: number[] = [];
    if (Array.isArray(dayContent.taskLinkedSources?.[stepIndex]) && dayContent.taskLinkedSources[stepIndex].length > 0) {
      sources = dayContent.taskLinkedSources[stepIndex];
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
              if ('optionLabels' in parsed || 'optionEdits' in parsed || 'choice' in parsed || 'selectedChoices' in parsed) {
                return [];
              }
              return Object.values(parsed).filter((v) => v && typeof v !== 'object').map(v => String(v).trim()).filter(Boolean);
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
        val = currentInputs[srcRef] || dayProgress?.answers?.[srcRef];
      } else {
        const absVal = Math.abs(srcRef);
        const targetDay = Math.floor(absVal / 100);
        const targetStepIdx = absVal % 100;
        const targetProgress = enrollment?.progress?.find((p) => Number(p.day) === targetDay);
        val = targetProgress?.answers?.[targetStepIdx];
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
    if (!dayContent) return "";
    const targetStepType = getStepInputType(dayContent, stepIndex, currentInputs, sprint?.dailyContent, enrollment?.progress);
    if (targetStepType !== "tags") return "";
    const rawSpread = dayContent.taskSpread?.[stepIndex];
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

  const dayProgress = enrollment?.progress?.find((p) => p.day === viewingDay);
  const completedDaysCount = useMemo(
    () => enrollment?.progress?.filter((p) => p.completed).length || 0,
    [enrollment]
  );

  useEffect(() => {
    if (isPreview && previewSprintId) {
      let unsubSprint: (() => void) | undefined;

      const handleSprintLoaded = (targetSource: any) => {
        if (!targetSource) return;
        const approvedDailyContent = (Array.isArray(targetSource.dailyContent) && targetSource.dailyContent.length > 0)
          ? targetSource.dailyContent
          : (Array.isArray(targetSource.pendingChanges?.dailyContent) ? targetSource.pendingChanges.dailyContent : []);

        const processed = {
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

        setSprint(processed);
        setEnrollment((prevMock) => {
          if (location.state?.enrollment && Array.isArray(location.state.enrollment.progress)) {
            return location.state.enrollment;
          }
          if (prevMock && (prevMock.sprint_id === previewSprintId || prevMock.sprint_id === targetSource.id) && Array.isArray(prevMock.progress) && prevMock.progress.length === processed.duration) {
            return prevMock;
          }
          try {
            const saved = sessionStorage.getItem(`vectorise_preview_enrollment_${previewSprintId || targetSource.id}`);
            if (saved) {
              const parsed = JSON.parse(saved);
              if (parsed && Array.isArray(parsed.progress) && parsed.progress.length === processed.duration) {
                return parsed;
              }
            }
          } catch (e) {}
          const progress = Array.from({ length: processed.duration || 5 }, (_, i) => ({
            day: i + 1,
            completed: false,
            answers: [],
            submission: "",
          }));
          return {
            id: "preview-enrollment",
            sprint_id: previewSprintId || targetSource.id,
            user_id: user?.id || "preview-user",
            status: "active",
            progress,
          } as any;
        });
      };

      try {
        unsubSprint = sprintService.subscribeToSprint(previewSprintId, (found) => {
          const target = found || (location.state?.sprint?.id === previewSprintId ? location.state.sprint : location.state?.sprint);
          if (target) {
            handleSprintLoaded(target);
          } else {
            sprintService.getSprintById(previewSprintId).then((data) => {
              const fallbackTarget = data || location.state?.sprint;
              if (fallbackTarget) handleSprintLoaded(fallbackTarget);
            }).catch(() => {
              if (location.state?.sprint) handleSprintLoaded(location.state.sprint);
            });
          }
        });
      } catch (err) {
        sprintService.getSprintById(previewSprintId).then((data) => {
          const fallbackTarget = data || location.state?.sprint;
          if (fallbackTarget) handleSprintLoaded(fallbackTarget);
        }).catch(() => {
          if (location.state?.sprint) handleSprintLoaded(location.state.sprint);
        });
      }

      return () => {
        if (unsubSprint) unsubSprint();
      };
    }

    if (!enrollmentId) return;
    let isCancelled = false;
    let unsubSprint: (() => void) | undefined;
    let deepLinkApplied = false;
    const isPastRunView = Boolean((location.state as any)?.isPastRunView);
    const requestedVersionNumber = (location.state as any)?.requestedVersionNumber as number | undefined;
    const stateEnrollment = (location.state as any)?.enrollment as ParticipantSprint | undefined;
    const stateUserId = stateEnrollment?.user_id;
    let latestEnrollment: ParticipantSprint | null = isCoachReviewFlag && stateEnrollment ? stateEnrollment : null;
    let latestCanonicalSprint: Sprint | null = null;
    const versionCache: Record<string, Sprint> = {};

    const processSprintForState = (s: Sprint): Sprint => {
      const approvedDailyContent = (Array.isArray(s.dailyContent) && s.dailyContent.length > 0)
        ? s.dailyContent
        : (Array.isArray(s.pendingChanges?.dailyContent) ? s.pendingChanges.dailyContent : []);

      return {
        ...s,
        dailyContent: approvedDailyContent.map((c: any) => ({
          ...c,
          taskPrompts: (c as any).taskPrompts || [c.taskPrompt || '']
        })),
        duration: s.duration || s.pendingChanges?.duration || 0,
        outcomes: Array.isArray(s.outcomes) && s.outcomes.length > 0 ? s.outcomes : (Array.isArray(s.pendingChanges?.outcomes) ? s.pendingChanges.outcomes : []),
        forWho: Array.isArray(s.forWho) && s.forWho.length > 0 ? s.forWho : (Array.isArray(s.pendingChanges?.forWho) ? s.pendingChanges.forWho : []),
        notForWho: Array.isArray(s.notForWho) && s.notForWho.length > 0 ? s.notForWho : (Array.isArray(s.pendingChanges?.notForWho) ? s.pendingChanges.notForWho : []),
        methodSnapshot: Array.isArray(s.methodSnapshot) && s.methodSnapshot.length > 0 ? s.methodSnapshot : (Array.isArray(s.pendingChanges?.methodSnapshot) ? s.pendingChanges.methodSnapshot : []),
        dynamicSections: Array.isArray(s.dynamicSections) && s.dynamicSections.length > 0 ? s.dynamicSections : (Array.isArray(s.pendingChanges?.dynamicSections) ? s.pendingChanges.dynamicSections : [])
      };
    };

    const syncResolvedSprint = async (enr: ParticipantSprint | null, canonical: Sprint | null) => {
      if (!canonical || isCancelled) return;
      const effectiveEnrollment = enr
        ? (requestedVersionNumber ? { ...enr, sprintVersionNumber: requestedVersionNumber } : enr)
        : (requestedVersionNumber ? ({ sprintVersionNumber: requestedVersionNumber } as Partial<ParticipantSprint>) : null);

      const cacheKey = `${canonical.id}_v${effectiveEnrollment?.sprintVersionNumber || 'auto'}_curr${canonical.versionNumber || 1}_${canonical.updatedAt || ''}`;
      if (versionCache[cacheKey]) {
        if (!isCancelled) setSprint(versionCache[cacheKey]);
        return;
      }

      const resolved = await sprintService.resolveSprintForEnrollment(canonical, effectiveEnrollment);
      if (isCancelled) return;
      const processed = processSprintForState(resolved || canonical);
      versionCache[cacheKey] = processed;
      setSprint(processed);
    };

    const handleLoadedEnrollment = (data: ParticipantSprint) => {
      latestEnrollment = data;
      setEnrollment(data);
      if (data.soundDisabled !== undefined) {
        setSoundEnabled(!data.soundDisabled);
      }
      if (data.notificationsDisabled !== undefined) {
        setNotificationsEnabled(!data.notificationsDisabled);
      }
      if (latestCanonicalSprint) {
        syncResolvedSprint(latestEnrollment, latestCanonicalSprint);
      }
      if (!unsubSprint) {
        unsubSprint = sprintService.subscribeToSprint(data.sprint_id, (found) => {
          if (found) {
            latestCanonicalSprint = found;
            syncResolvedSprint(latestEnrollment, found);
          }
        });
      }

      if (!deepLinkApplied) {
        deepLinkApplied = true;
        const params = new URLSearchParams(location.search);
        const dayParam = params.get("day");
        const openChatParam = params.get("openChat");

        if (dayParam) {
          setViewingDay(parseInt(dayParam));
          if (openChatParam === "true") {
            setIsChatModalOpen(true);
          }
        } else if (location.state?.targetDay) {
          const maxDay = data.progress?.length || 1;
          setViewingDay(Math.min(location.state.targetDay, maxDay));
        } else {
          const firstIncomplete = data.progress?.find((p) => !p.completed);
          setViewingDay(
            firstIncomplete
              ? firstIncomplete.day
              : data.progress?.length || 1,
          );
        }
      }
    };

    let unsubscribe: () => void = () => {};
    if (isCoachReviewFlag && stateUserId) {
      if (stateEnrollment) {
        handleLoadedEnrollment(stateEnrollment);
      }
      if (!isPastRunView) {
        const directRef = doc(db, "users", stateUserId, "enrollments", enrollmentId);
        unsubscribe = onSnapshot(directRef, (snap) => {
          if (snap.exists()) {
            handleLoadedEnrollment({ id: snap.id, ...snap.data() } as ParticipantSprint);
          }
        });
      }
    } else {
      unsubscribe = sprintService.subscribeToEnrollment(
        enrollmentId,
        async (data) => {
          if (data) {
            handleLoadedEnrollment(data);
          }
        },
      );
    }

    return () => {
      isCancelled = true;
      unsubscribe();
      if (unsubSprint) unsubSprint();
    };
  }, [enrollmentId, location.search, isPreview, isCoachReviewFlag, previewSprintId, user?.id, location.state]);

  // Load participant profile during Coach Review for accurate personalized text/metadata
  useEffect(() => {
    if (!isCoachReview || !enrollment?.user_id) return;
    if (reviewStudent?.id === enrollment.user_id) return;
    userService.getUsersByIds([enrollment.user_id]).then((users) => {
      if (users && users.length > 0 && users[0]) {
        setReviewStudent(users[0]);
      }
    }).catch(() => {});
  }, [isCoachReview, enrollment?.user_id, reviewStudent?.id]);

  // Clean viewport body scroll locking for full-bleed focus mode
  useEffect(() => {
    if (isFullBleed) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isFullBleed]);

  // Check for unread messages
  useEffect(() => {
    if (!enrollment || !user || isChatModalOpen) return;
    const targetParticipantId = isCoachReview ? (enrollment.user_id || user.id) : user.id;

    const checkUnread = async () => {
      const hasUnread = await chatService.hasUnreadMessages(
        enrollment.sprint_id,
        targetParticipantId,
        viewingDay,
        user.id,
      );
      setHasUnreadMessages(hasUnread);
    };

    checkUnread();
    const interval = setInterval(checkUnread, 10000); // Check every 10s
    return () => clearInterval(interval);
  }, [enrollment, user, viewingDay, isChatModalOpen, isCoachReview]);

  useEffect(() => {
    const loadSettings = async () => {
      const settings = await sprintService.getGlobalOrchestrationSettings();
      setGlobalSettings(settings);
    };
    loadSettings();
  }, []);

  useEffect(() => {
    const docRef = doc(db, 'settings', 'participant_dashboard');
    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        const enabled = data.sprintViewNote !== false;
        setIsSprintViewNoteEnabled(enabled);
        if (!enabled) {
          setIsExpressNoteOpen(false);
        }
      } else {
        setIsSprintViewNoteEnabled(true);
      }
    }, (err) => {
      console.error("Error subscribing to sprintViewNote setting:", err);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!enrollment || !sprint) return;

    const existingAnswersCount = Array.isArray(dayProgress?.answers)
      ? dayProgress.answers.length
      : dayProgress?.submission
      ? dayProgress.submission.split(" | ").length
      : 0;
    const promptsCount = dayContent?.taskPrompts?.length || 0;
    const promptsLength = Math.max(promptsCount, existingAnswersCount, 1);

    // Check if we have already loaded the inputs for this specific day and enrollment
    if (loadedDayRef.current === viewingDay && loadedEnrollmentIdRef.current === enrollment.id) {
      // If taskInputs is shorter than the loaded dayContent steps, expand it without resetting
      if (taskInputs.length < promptsLength) {
        setTaskInputs(prev => {
          const next = [...prev];
          while (next.length < promptsLength) {
            next.push(dayProgress?.answers?.[next.length] || "");
          }
          return next;
        });
      }
      return;
    }

    let loaded: string[] = Array(promptsLength).fill("");

    if (dayProgress?.answers && Array.isArray(dayProgress.answers) && dayProgress.answers.some(a => a && String(a).trim().length > 0)) {
      loaded = Array.from({ length: promptsLength }, (_, idx) => dayProgress.answers?.[idx] || "");
    } else if (dayProgress?.submission && String(dayProgress.submission).trim().length > 0) {
      const parts = dayProgress.submission.split(" | ");
      loaded = Array.from({ length: promptsLength }, (_, idx) => parts[idx] || "");
    } else {
      let candidateInputs: string[] = [];
      if (viewingDay === 1) {
        if (Array.isArray(location.state?.taskInputs) && location.state.taskInputs.length > 0) {
          candidateInputs = location.state.taskInputs;
        } else if (Array.isArray(location.state?.answers) && location.state.answers.length > 0) {
          candidateInputs = location.state.answers;
        }

        if (candidateInputs.length === 0) {
          const pendingRaw = localStorage.getItem('pending_first_action');
          if (pendingRaw) {
            try {
              const pending = JSON.parse(pendingRaw);
              if (pending && (pending.sprintId === sprint.id || !pending.sprintId)) {
                if (Array.isArray(pending.taskInputs) && pending.taskInputs.length > 0) {
                  candidateInputs = pending.taskInputs;
                } else if (Array.isArray(pending.allDayInputs?.[1]) && pending.allDayInputs[1].length > 0) {
                  candidateInputs = pending.allDayInputs[1];
                } else if (pending.firstActionInput) {
                  candidateInputs = [pending.firstActionInput];
                }
              }
            } catch (err) {}
          }
        }

        if (candidateInputs.length === 0) {
          try {
            const rawStored = localStorage.getItem(`preview_all_inputs_${sprint.id}`);
            if (rawStored) {
              const parsed = JSON.parse(rawStored);
              if (Array.isArray(parsed?.[1]) && parsed[1].length > 0) {
                candidateInputs = parsed[1];
              }
            }
          } catch (e) {}
        }
      }

      if (candidateInputs.length > 0) {
        loaded = Array.from({ length: promptsLength }, (_, idx) => candidateInputs[idx] || "");
      }
    }

    for (let idx = 0; idx < promptsLength; idx++) {
      const inputType = getStepInputType(dayContent, idx, loaded, sprint?.dailyContent, enrollment?.progress);
      const isTags = inputType === "tags";
      const isStrictText = !inputType || inputType === "text" || inputType === "undefined";
      if (!isTags && !isStrictText) continue;

      // Never leave raw JSON array text inside a text-spread input
      if (isStrictText && dayContent?.taskSpread?.[idx] === true && typeof loaded[idx] === "string" && loaded[idx].trim().startsWith("[")) {
        loaded[idx] = unwrapArrayToPlainText(loaded[idx]);
      }

      if (!loaded[idx] || loaded[idx].trim() === "" || loaded[idx] === "[]") {
        if (isTags) {
          const isTagSpreadActive = dayContent?.taskSpread?.[idx] !== false;
          if (isTagSpreadActive) {
            const spreadTags = getSpreadTagsForLoadedInputs(idx, loaded);
            if (spreadTags) loaded[idx] = spreadTags;
          }
        } else {
          const isTextSpreadActive = dayContent?.taskSpread?.[idx] === true;
          const fillText = dayContent?.taskFills?.[idx] ? formatInterpolatedText(dayContent.taskFills[idx], dayContent, loaded, sprint?.dailyContent, enrollment?.progress, user) : "";
          const spreadText = isTextSpreadActive ? getSpreadTextForLoadedInputs(idx, loaded) : "";
          if (fillText) {
            loaded[idx] = fillText;
          } else if (spreadText) {
            loaded[idx] = spreadText;
          }
        }
      }
    }

    lastSpreadStepKeyRef.current = "";
    setTaskInputs(loaded);
    setActiveTaskIndex(0);
    setIsFullBleed(false);
    setRevealedHints({});

    // Record that we have loaded for this day/enrollment only if dayContent or answers are resolved
    if (dayContent || existingAnswersCount > 0) {
      loadedDayRef.current = viewingDay;
      loadedEnrollmentIdRef.current = enrollment.id;
    }
    lastSavedInputsRef.current = JSON.stringify(loaded);
  }, [viewingDay, enrollment, sprint, dayProgress, dayContent]);

  // Reactive Spread / Fill prefill when navigating onto a step within the day
  useEffect(() => {
    if (!dayContent || !taskInputs || dayProgress?.completed) return;
    if (loadedDayRef.current !== viewingDay) return;

    const visitKey = `${viewingDay}-${activeTaskIndex}`;
    if (lastSpreadStepKeyRef.current === visitKey) return;
    lastSpreadStepKeyRef.current = visitKey;

    const type = getStepInputType(dayContent, activeTaskIndex, taskInputs, sprint?.dailyContent, enrollment?.progress);
    const isText = type === "text" || type === "" || type === "undefined";
    const isTags = type === "tags";
    const isSpreadActive = isTags
      ? dayContent.taskSpread?.[activeTaskIndex] !== false
      : (isText && dayContent.taskSpread?.[activeTaskIndex] === true);

    if ((isText || isTags) && !isMultiTextStep(activeTaskIndex)) {
      const currentValue = taskInputs[activeTaskIndex];
      if (!currentValue || currentValue.trim() === "" || currentValue === "[]") {
        let prefillVal = "";
        if (isTags) {
          if (isSpreadActive) {
            prefillVal = getSpreadTagsForLoadedInputs(activeTaskIndex, taskInputs);
          }
        } else {
          const rawFill = dayContent.taskFills?.[activeTaskIndex];
          const fillValue = rawFill ? formatInterpolatedText(rawFill, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress, user) : "";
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
  }, [activeTaskIndex, viewingDay, dayContent, taskInputs, enrollment?.progress, dayProgress?.completed, sprint?.dailyContent, user]);

  // Debounced autosave hook for participant inputs
  useEffect(() => {
    if (!enrollment || !taskInputs || !dayContent || isCoachReview) return;
    if (!isPreview && dayProgress?.completed) return;

    const sanitizedInputs = cleanAllStepAnswersForStorage(taskInputs, dayContent);
    const currentInputsStr = JSON.stringify(sanitizedInputs);
    // If the inputs haven't actually changed from what is in the database or what we last saved, don't trigger save
    if (currentInputsStr === lastSavedInputsRef.current) return;
    
    // Also compare with progress answers in DB to make sure we don't overwrite if DB is identical
    const dbAnswersStr = JSON.stringify(dayProgress?.answers || []);
    if (currentInputsStr === dbAnswersStr) {
      lastSavedInputsRef.current = currentInputsStr;
      return;
    }

    if (isPreview) {
      const timer = setTimeout(() => {
        setEnrollment((prev) => {
          if (!prev) return null;
          const updatedProgress = prev.progress.map((p) => {
            if (p.day === viewingDay) {
              return {
                ...p,
                answers: sanitizedInputs,
                submission: sanitizedInputs.map((ti) => ti || "").join(" | "),
              };
            }
            return p;
          });
          const updatedEnrollment = {
            ...prev,
            progress: updatedProgress,
          };
          try {
            sessionStorage.setItem(`vectorise_preview_enrollment_${previewSprintId || sprint?.id}`, safeJSONStringify(updatedEnrollment));
          } catch (e) {}
          return updatedEnrollment;
        });
        lastSavedInputsRef.current = currentInputsStr;
      }, 500);
      return () => clearTimeout(timer);
    }

    if (!user) return;

    const timer = setTimeout(async () => {
      try {
        const timestamp = new Date().toISOString();
        let foundDay = false;
        const updatedProgress = enrollment.progress.map((p) => {
          if (p.day === viewingDay) {
            foundDay = true;
            return {
              ...p,
              answers: sanitizedInputs,
              submission: sanitizedInputs.map((ti) => ti || "").join(" | "),
            };
          }
          return p;
        });

        if (!foundDay) {
          updatedProgress.push({
            day: viewingDay,
            completed: false,
            answers: sanitizedInputs,
            submission: sanitizedInputs.map((ti) => ti || "").join(" | "),
          });
        }

        const enrollmentRef = doc(db, "users", enrollment.user_id, "enrollments", enrollment.id);
        const updatePayload: any = {
          progress: updatedProgress,
          last_activity_at: timestamp,
        };

        await updateDoc(enrollmentRef, updatePayload);
        lastSavedInputsRef.current = currentInputsStr;
        console.log("Autosaved intermediate participant responses.");

        // Automatically extract and persist user identification data from sprint responses
        if (enrollment.user_id && sprint) {
          userIdentificationService
            .applyUserIdentificationTracking(enrollment.user_id, sprint, viewingDay, sanitizedInputs)
            .catch((e) => console.error("Auto user identification tracking failed on autosave:", e));
        }
      } catch (err) {
        console.error("Failed intermediate autosave:", err);
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [taskInputs, enrollment, user, viewingDay, dayProgress, dayContent]);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!enrollment || !user || hasTriggeredAutoClaim) return;
    
    if (location.state?.showCompletion) {
      setHasTriggeredAutoClaim(true);
      const isAllCompleted = enrollment?.progress && enrollment.progress.length > 0 && enrollment.progress.every((p: any) => p.completed);
      if (isAllCompleted) {
        if (sprint?.previewMode === 'flow') {
          navigate('/participant/day-success', {
            state: {
              day: enrollment.progress.length,
              sprintId: sprint?.id,
              sprint: sprint,
              enrollment: enrollment
            }
          });
        } else {
          setIsCompletionModalOpen(true);
        }
      }
    }
  }, [enrollment, user, location.state, hasTriggeredAutoClaim]);

  useEffect(() => {
    if (isPreview || isCoachReview) return;
    if (!notificationsEnabled || !enrollment || !sprint || !enrollment.progress)
      return;

    // Check if the next day is unlocked
    const firstIncomplete = enrollment.progress.find((p) => !p.completed);
    if (firstIncomplete && firstIncomplete.day > 1) {
      const prevDay = enrollment.progress.find(
        (p) => p.day === firstIncomplete.day - 1,
      );
      if (prevDay?.completedAt) {
        const completedDate = new Date(prevDay.completedAt);
        const nextMidnight = new Date(
          completedDate.getFullYear(),
          completedDate.getMonth(),
          completedDate.getDate() + 1,
          0,
          0,
          0,
        ).getTime();

        // If it's exactly midnight or just passed it, show a notification
        // We'll use a ref to prevent multiple notifications for the same day
        const lastNotifiedDay = localStorage.getItem(
          `last_notified_day_${enrollment.id}`,
        );
        if (
          now >= nextMidnight &&
          lastNotifiedDay !== firstIncomplete.day.toString()
        ) {
          toast.success(`Day ${firstIncomplete.day} is now unlocked!`, {
            description: "Time to take action.",
            icon: (
              <svg
                className="w-5 h-5 text-primary"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                />
              </svg>
            ),
          });
          localStorage.setItem(
            `last_notified_day_${enrollment.id}`,
            firstIncomplete.day.toString(),
          );
        }
      }
    }
  }, [now, notificationsEnabled, enrollment, sprint]);

  const dayLockDetails = useMemo(() => {
    if (isPreview) return { isLocked: false, unlockTime: 0, requiresPayment: false };
    if (!enrollment || !sprint || !enrollment.progress)
      return { isLocked: false, unlockTime: 0, requiresPayment: false };

    if (viewingDay === 1) return { isLocked: false, unlockTime: 0, requiresPayment: false };

    const prevDay = enrollment.progress.find((p) => p.day === viewingDay - 1);

    if (!prevDay?.completed)
      return {
        isLocked: true,
        unlockTime: 0,
        requiresPayment: false,
        reason: "Complete previous move first.",
      };

    if (viewingDay >= 3 && doesPreviewEnrollmentRequirePayment(enrollment, sprint)) {
      return {
        isLocked: true,
        unlockTime: 0,
        requiresPayment: true,
        reason: `You've completed Moves 1 & 2! Complete payment to unlock Move ${viewingDay} through Move ${sprint.duration || 7}.`,
      };
    }

    return { isLocked: false, unlockTime: 0, requiresPayment: false };
  }, [isPreview, enrollment, sprint, viewingDay]);

  useEffect(() => {
    if (dayLockDetails.requiresPayment && !isCoachReview) {
      setIsPreviewPaymentModalOpen(true);
    }
  }, [dayLockDetails.requiresPayment, isCoachReview]);

  useEffect(() => {
    if (dayLockDetails.isLocked && dayLockDetails.unlockTime) {
      const diff = dayLockDetails.unlockTime - now;
      if (diff > 0) {
        const h = Math.floor(diff / (1000 * 60 * 60));
        const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const s = Math.floor((diff % (1000 * 60)) / 1000);
        setTimeToUnlock(
          `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`,
        );
      } else {
        setTimeToUnlock("00:00:00");
      }
    }
  }, [dayLockDetails, now]);

  const toggleSoundState = async () => {
    triggerHaptic(hapticPatterns.light);
    const newState = !soundEnabled;
    setSoundEnabled(newState);
    setSoundSettings(newState);
    if (!enrollment || isCoachReview) return;
    try {
      const enrollmentRef = doc(db, "users", enrollment.user_id, "enrollments", enrollment.id);
      await updateDoc(enrollmentRef, { soundDisabled: !newState });
    } catch (err) {
      console.error("Toggle sound state failed", err);
    }
  };

  const toggleNotificationsState = async (forcedState?: boolean) => {
    if (!enrollment || !user || isCoachReview) return;
    triggerHaptic(hapticPatterns.light);
    const newState =
      forcedState !== undefined ? forcedState : !notificationsEnabled;
    setNotificationsEnabled(newState);
    try {
      const enrollmentRef = doc(db, "users", enrollment.user_id, "enrollments", enrollment.id);
      await updateDoc(enrollmentRef, { notificationsDisabled: !newState });

      if (
        newState &&
        pushNotificationService.shouldShowPermissionRequest(user as Participant)
      ) {
        window.dispatchEvent(new Event('trigger_push_prompt'));
      }
    } catch (err) {
      console.error("Toggle notifications state failed", err);
    }
  };

  const toggleHapticsState = () => {
    const newState = !hapticsEnabled;
    setHapticsEnabled(newState);
    setHapticSettings(newState);
    triggerHaptic(hapticPatterns.light);
  };

  const handleAcceptPush = async () => {
    if (!user) return;
    setIsSubmittingPush(true);
    const toastId = toast.loading("Setting up notifications...");
    try {
      console.log("Attempting push subscription for user:", user.id);
      const sub = await pushNotificationService.subscribeUser(user.id);
      console.log("Subscription result:", sub);

      await pushNotificationService.recordPermissionResponse(
        user.id,
        user as Participant,
        "accepted",
      );
      setNotificationsEnabled(true);

      const enrollmentRef = doc(db, "users", enrollment!.user_id, "enrollments", enrollment!.id);
      await updateDoc(enrollmentRef, { notificationsDisabled: false });

      toast.success("Notifications activated!", { id: toastId });

      // Trigger a test notification immediately
      await pushNotificationService.sendPush(
        user.id,
        "Notifications Active!",
        "You'll now receive timely reminders for your sprint.",
        "/participant/sprint",
        "test-notification",
      );

      setIsPushPermissionModalOpen(false);
    } catch (err: any) {
      console.error("Push subscription failed", err);
      toast.error(`Failed to activate: ${err.message || "Unknown error"}`, {
        id: toastId,
      });
    } finally {
      setIsSubmittingPush(false);
    }
  };

  const handleDeclinePush = async () => {
    if (!user) return;
    await pushNotificationService.recordPermissionResponse(
      user.id,
      user as Participant,
      "denied",
    );
    setIsPushPermissionModalOpen(false);
  };

  const handleIgnorePush = async () => {
    if (!user) return;
    await pushNotificationService.recordPermissionResponse(
      user.id,
      user as Participant,
      "ignored",
    );
    setIsPushPermissionModalOpen(false);
  };

  const handleFinishDay = async () => {
    if (!enrollment || isSubmitting || !enrollment.progress || isCoachReview) return;
    setIsSubmitting(true);
    try {
      const timestamp = new Date().toISOString();
      const sanitizedInputs = cleanAllStepAnswersForStorage(taskInputs, dayContent);

      if (isPreview) {
        const isLastDay = viewingDay === enrollment.progress.length;
        const updatedProgress = enrollment.progress.map((p) =>
          p.day === viewingDay
            ? {
                ...p,
                completed: true,
                completedAt: timestamp,
                submission: sanitizedInputs.map((ti) => ti || "").join(" | "),
                answers: sanitizedInputs,
                questions: dayContent?.taskPrompts || (dayContent?.taskPrompt ? [dayContent.taskPrompt] : []),
              }
            : p,
        );

        const updatedEnrollment = {
          ...enrollment,
          progress: updatedProgress,
          ...(isLastDay && updatedProgress.every((p) => p.completed) ? { completed_at: timestamp, status: 'completed' } : {})
        };

        setEnrollment(updatedEnrollment as any);
        try {
          sessionStorage.setItem(`vectorise_preview_enrollment_${previewSprintId || sprint?.id}`, safeJSONStringify(updatedEnrollment));
        } catch (e) {}

        if (soundEnabled) {
          try {
            const audio = new Audio(
              "https://assets.mixkit.co/active_storage/sfx/2013/2013-preview.mp3",
            );
            audio.play().catch((e) => console.error("Sound playback failed:", e));
          } catch (e) {
            console.error("Audio initialization failed:", e);
          }
        }

        triggerHaptic(hapticPatterns.success);

        const currentSprintId = sprint?.id || previewSprintId;
        if (viewingDay === 1 && currentSprintId) {
          sprintAnalyticsService.trackMove1Success(currentSprintId, user?.id);
        }

        const previewMoveEntries = compileProgressReportMoveEntries({
          upToDay: viewingDay,
          allDaysContent: sprint?.dailyContent,
          currentDayContent: dayContent,
          currentInputs: sanitizedInputs,
          allDaysInputs: updatedProgress,
          userOrMetadata: user,
        });
        const formattedPreviewProgressNote = previewMoveEntries.map((e) => e.noteText).join('\n\n');

        const proceedPreviewTransition = () => {
          if (isLastDay) {
            if (currentSprintId) {
              sprintAnalyticsService.trackSprintCompletion(currentSprintId, user?.id);
            }
            setIsCompletionModalOpen(true);
          } else {
            navigate('/participant/day-success', { 
              state: { 
                day: viewingDay, 
                coinsUnlocked: viewingDay === 1 ? 10 : 0, 
                bridgeNote: dayContent?.bridgeNote,
                sprintId: sprint?.id || previewSprintId,
                sprint: sprint,
                enrollment: updatedEnrollment,
                taskInputs: taskInputs,
                isPreview: true,
                returnToPreviewUrl: `/coach/sprint/preview/${sprint?.id || previewSprintId}`
              } 
            });
          }

          if (dayContent?.mirrorActive) {
            if (mirrorTimerRef.current) clearTimeout(mirrorTimerRef.current);
            mirrorTimerRef.current = setTimeout(() => {
              setIsDayCompletionModalOpen(false);
              setIsMirrorReportModalOpen(true);
            }, 7000);
          }
        };

        if (formattedPreviewProgressNote && formattedPreviewProgressNote.trim()) {
          setPendingProgressNoteSlide({
            day: viewingDay,
            formattedNote: formattedPreviewProgressNote,
            moveNotes: previewMoveEntries,
            onContinue: proceedPreviewTransition,
          });
        } else {
          proceedPreviewTransition();
        }

        setIsSubmitting(false);
        return;
      }

      if (!user) {
        setIsSubmitting(false);
        return;
      }

      const isLastDay = viewingDay === enrollment.progress.length;
      const updatedProgress = enrollment.progress.map((p) =>
        p.day === viewingDay
          ? {
              ...p,
              completed: true,
              completedAt: timestamp,
              submission: sanitizedInputs.map((ti) => ti || "").join(" | "),
              answers: sanitizedInputs,
              questions: dayContent?.taskPrompts || (dayContent?.taskPrompt ? [dayContent.taskPrompt] : []),
            }
          : p,
      );

      const enrollmentRef = doc(db, "users", enrollment.user_id, "enrollments", enrollment.id);
      const updatePayload: any = {
        progress: updatedProgress,
        last_activity_at: timestamp,
      };

      if (isLastDay && updatedProgress.every((p) => p.completed)) {
        updatePayload.completed_at = timestamp;
        updatePayload.status = "completed";
      }

      if (!window.navigator.onLine) {
        offlineSyncService.addPendingCompletion({
          userId: enrollment.user_id,
          enrollmentId: enrollment.id,
          sprint_id: enrollment.sprint_id,
          viewingDay,
          taskInputs,
          timestamp,
          isLastDay
        });

        setEnrollment({
          ...enrollment,
          progress: updatedProgress,
          last_activity_at: timestamp,
          ...(isLastDay && updatedProgress.every((p) => p.completed) ? { completed_at: timestamp, status: 'completed' } : {})
        });

        toast.warning("Task completed offline! Progress saved locally. We will auto-sync once you're back online.");
        setIsReflectionModalOpen(false);

        if (soundEnabled) {
          try {
            const audio = new Audio(
              "https://assets.mixkit.co/active_storage/sfx/2013/2013-preview.mp3",
            );
            audio.play().catch((e) => console.error("Sound playback failed:", e));
          } catch (e) {
            console.error("Audio initialization failed:", e);
          }
        }

        triggerHaptic(hapticPatterns.success);

        const offlineMoveEntries = compileProgressReportMoveEntries({
          upToDay: viewingDay,
          allDaysContent: sprint?.dailyContent,
          currentDayContent: dayContent,
          currentInputs: sanitizedInputs,
          allDaysInputs: updatedProgress,
          userOrMetadata: user,
        });
        const formattedOfflineProgressNote = offlineMoveEntries.map((e) => e.noteText).join('\n\n');

        const proceedOfflineTransition = () => {
          if (isLastDay && updatedProgress.every((p) => p.completed)) {
            setIsCompletionModalOpen(true);
          } else {
            navigate('/participant/day-success', { 
              state: { 
                day: viewingDay, 
                coinsUnlocked: viewingDay === 1 ? 10 : 0, 
                bridgeNote: dayContent?.bridgeNote,
                completionNote: dayContent?.completionNote,
                taskInputs: sanitizedInputs,
                enrollmentId: enrollment.id,
                sprintId: enrollment.sprint_id,
                sprint: sprint,
                enrollment: { ...enrollment, progress: updatedProgress, last_activity_at: timestamp }
              } 
            });
          }
        };

        if (formattedOfflineProgressNote && formattedOfflineProgressNote.trim()) {
          setPendingProgressNoteSlide({
            day: viewingDay,
            formattedNote: formattedOfflineProgressNote,
            moveNotes: offlineMoveEntries,
            onContinue: proceedOfflineTransition,
          });
        } else {
          proceedOfflineTransition();
        }

        setIsSubmitting(false);
        return;
      }

      await updateDoc(enrollmentRef, updatePayload);
      setIsReflectionModalOpen(false);

      // Automatically extract and persist user identification data from sprint responses
      if (enrollment.user_id && sprint) {
        userIdentificationService
          .applyUserIdentificationTracking(enrollment.user_id, sprint, viewingDay, sanitizedInputs)
          .catch((e) => console.error("Auto user identification tracking failed on completion:", e));

        // Persist metadata attributes for steps configured with Metadata send
        if (dayContent) {
          const metaUpdates: Record<string, any> = {};
          dayContent.taskPrompts?.forEach((_: any, stepIdx: number) => {
            if (dayContent.taskMetadataEnabled?.[stepIdx]) {
              const cfg = dayContent.taskMetadataConfigs?.[stepIdx];
              if (cfg && cfg.mode === 'send' && cfg.attribute) {
                const rawVal = sanitizedInputs[stepIdx];
                if (rawVal && typeof rawVal === 'string' && rawVal.trim().length > 0) {
                  let clean = rawVal.trim();
                  if (clean.startsWith('{') && clean.endsWith('}')) {
                    const parsed = parseDualInputState(clean);
                    clean = parsed.choice || (parsed.selectedChoices && parsed.selectedChoices[0]) || parsed.text || clean;
                  }
                  metaUpdates[`metadata.${cfg.attribute}`] = clean;
                  metaUpdates[cfg.attribute] = clean;
                }
              }
            }
          });
          if (Object.keys(metaUpdates).length > 0) {
            const userRef = doc(db, "users", enrollment.user_id);
            updateDoc(userRef, { ...metaUpdates, updated_at: timestamp }).catch((e) => console.error("Auto metadata send update failed on completion:", e));
          }
        }
      }

      // Track user participation in core & activity tables
      if (user?.id) {
        analyticsService
          .logUserActivity(user.id, enrollment.sprint_id, 'task_submission')
          .catch((e) => console.error("Streak tracking failed:", e));

        analyticsTracker.trackEvent('sprint_submission', {
          sprint_id: enrollment.sprint_id,
          day: viewingDay
        }, user.id, user.email);
      }

      // Trigger push notification for task completion
      if (user?.id) {
        pushNotificationService
          .triggerCompletedTask(user.id)
          .catch((e) => console.error("Push trigger failed:", e));
      }

      // Play completion sound if enabled
      if (soundEnabled) {
        try {
          const audio = new Audio(
            "https://assets.mixkit.co/active_storage/sfx/2013/2013-preview.mp3",
          );
          audio.play().catch((e) => console.error("Sound playback failed:", e));
        } catch (e) {
          console.error("Audio initialization failed:", e);
        }
      }

      // Provide haptic feedback for satisfying task completion
      triggerHaptic(hapticPatterns.success);

      if (viewingDay === 1) {
        sprintAnalyticsService.trackMove1Success(enrollment.sprint_id, user.id);
      }

      const onlineMoveEntries = compileProgressReportMoveEntries({
        upToDay: viewingDay,
        allDaysContent: sprint?.dailyContent,
        currentDayContent: dayContent,
        currentInputs: sanitizedInputs,
        allDaysInputs: updatedProgress,
        userOrMetadata: user,
      });
      const formattedOnlineProgressNote = onlineMoveEntries.map((e) => e.noteText).join('\n\n');

      const proceedOnlineTransition = () => {
        if (isLastDay && updatedProgress.every((p) => p.completed)) {
          sprintAnalyticsService.trackSprintCompletion(enrollment.sprint_id, user.id);
          setIsCompletionModalOpen(true);
        } else {
          navigate('/participant/day-success', { 
            state: { 
              day: viewingDay, 
              coinsUnlocked: viewingDay === 1 ? 10 : 0, 
              bridgeNote: dayContent?.bridgeNote,
              completionNote: dayContent?.completionNote,
              taskInputs: sanitizedInputs,
              enrollmentId: enrollment.id,
              sprintId: enrollment.sprint_id,
              sprint: sprint,
              enrollment: { ...enrollment, progress: updatedProgress, last_activity_at: timestamp }
            } 
          });
        }
      };

      if (formattedOnlineProgressNote && formattedOnlineProgressNote.trim()) {
        setPendingProgressNoteSlide({
          day: viewingDay,
          formattedNote: formattedOnlineProgressNote,
          moveNotes: onlineMoveEntries,
          onContinue: proceedOnlineTransition,
        });
      } else {
        proceedOnlineTransition();
      }

      // Trigger push permission request if it's the first submission or based on logic
      if (
        user &&
        pushNotificationService.shouldShowPermissionRequest(user as Participant)
      ) {
        window.dispatchEvent(new Event('trigger_push_prompt'));
      }
    } catch (err) {
      console.error("Completion failed", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCompletionModalAction = async (rating: number) => {
    if (!user) return;

    try {
      const userEnrollments = await sprintService.getUserEnrollments(user.id);
      const queuedList = userEnrollments.filter(e => e.status === 'queued');

      if (queuedList.length > 0) {
        navigate("/dashboard", {
          replace: true,
          state: {
            showNextSprintPopup: true,
            completedSprintId: sprint?.id,
            rating
          }
        });
        return;
      }

      navigate("/participant/next-sprint", { 
        replace: true,
        state: { 
          completedSprintId: sprint?.id,
          rating 
        } 
      });
    } catch (err) {
      console.error("Navigation after completion failed", err);
      navigate("/participant/next-sprint", { replace: true });
    }
  };

  const handleToggleReminder = async () => {
    if (!enrollment || isCoachReview) return;
    const newState = !enrollment.checkInReminderEnabled;
    try {
      const enrollmentRef = doc(db, "users", enrollment.user_id, "enrollments", enrollment.id);
      await updateDoc(enrollmentRef, { checkInReminderEnabled: newState });
      toast.success(
        newState ? "Daily reminders enabled" : "Daily reminders disabled",
      );
    } catch (err) {
      console.error("Toggle reminder failed", err);
      toast.error("Failed to update reminder setting");
    }
  };

  const handleCheckIn = async (day: number) => {
    if (!enrollment || !user || isCoachReview) return;

    setConfirmCheckInDay(day);
  };

  const executeCheckIn = async (day: number) => {
    if (!enrollment || !user || isCoachReview) return;
    console.log("[SprintView] executing check-in for day:", day);

    // Check if already checked in for this day
    if (enrollment.checkInHistory?.some((h) => h.day === day)) return;

    const newCheckIn = {
      day,
      timestamp: new Date().toISOString(),
    };

    const updatedHistory = [...(enrollment.checkInHistory || []), newCheckIn];

    try {
      const enrollmentRef = doc(db, "users", enrollment.user_id, "enrollments", enrollment.id);
      await updateDoc(enrollmentRef, { checkInHistory: updatedHistory });
      toast.success(`Checked in for Move ${day}!`);
      if (user?.id) {
        pushNotificationService
          .triggerUpdate(user.id)
          .catch((e) => console.error("Push trigger failed:", e));
      }
    } catch (err) {
      console.error("Check-in failed", err);
      toast.error("Failed to check in");
    }
  };

  const isProofMet = useMemo(() => {
    if (!dayContent) return false;

    const activePrompts =
      dayContent.taskPrompts?.filter((p: string) => p && p.trim()) || [];
    if (activePrompts.length === 0) return true;

    return activePrompts.every((_: string, i: number) => {
      if (!isStepVisible(i)) return true;

      const type = getStepInputType(dayContent, i, taskInputs, sprint?.dailyContent, enrollment?.progress);
      if (type === "note" || type === "none") return true;

      const val = taskInputs[i];
      if (!val) return false;

      if (type === "mark") {
        return val === "Completed" || val === "Skipped";
      }

      if (type === "dual") {
        const parsed = parseDualInputState(val);
        return (parsed.selectedChoices && parsed.selectedChoices.length > 0) || Boolean(parsed.choice) || parsed.text.trim().length > 0;
      }

      if (type === "tags" || type === "poll") {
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
            const hasClassification = Boolean(
              dayContent?.taskPollLabelEnabled?.[i] &&
              parsed.optionLabels &&
              Object.values(parsed.optionLabels).some(Boolean)
            );
            const hasEdits = Boolean(
              dayContent?.taskPollEditable?.[i] &&
              parsed.optionEdits &&
              Object.values(parsed.optionEdits).some(Boolean)
            );
            return Boolean(
              (!dayContent?.taskPollEditable?.[i] && ((parsed.selectedChoices && parsed.selectedChoices.length > 0) || parsed.choice)) ||
              hasClassification ||
              hasEdits
            );
          }
        } catch (e) {}
        return val.trim().length > 0;
      }
      
      if (dayContent?.taskSpread?.[i] !== true && isLinkedTextStep(i)) {
        const tags = getLinkedTagsForStep(i);
        if (tags.length > 0) {
          try {
            if (!val.startsWith("{")) return false;
            const parsed = JSON.parse(val);
            return tags.every(t => parsed[t] && parsed[t].trim().length > 0);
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
            for (const field of fields) {
              const answer = parsed[field.label] || parsed[field.rawLabel] || parsed[field.id];
              if (!answer || String(answer).trim().length === 0) return false;
            }
            return true;
          } catch (e) {
            return false;
          }
        }
      }
      
      return val.trim().length > 0;
    });
  }, [dayContent, taskInputs, sprint]);

  const renderKebabMenuContent = () => (
    <>
      {sprint?.title && (
        <div className="px-3 pt-2 pb-2 border-b border-gray-100/70 mb-1 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
              Sprint Menu
            </p>
            <p className="text-xs font-bold text-gray-800 truncate">
              {sprint.title}
            </p>
          </div>
          {currentRunNumber > 1 && (
            <span className="text-[8px] font-black bg-purple-50 text-purple-700 px-2 py-0.5 rounded uppercase tracking-widest border border-purple-100 shrink-0">
              Run {currentRunNumber}
            </span>
          )}
        </div>
      )}

      {/* Sprint Mode Switcher */}
      <div className="p-1.5 border-b border-gray-100/70 mb-1 bg-gray-50/70 rounded-2xl">
        <p className="text-[9px] font-black uppercase tracking-widest text-gray-400 px-2 pt-1 pb-1.5">
          Sprint Mode
        </p>
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              setSprintMode("scroll");
              try {
                localStorage.setItem("rise_sprint_mode", "scroll");
              } catch {}
              setIsKebabMenuOpen(false);
            }}
            className={`w-full flex items-start gap-2.5 p-2 rounded-xl text-left transition-all cursor-pointer ${
              sprintMode === "scroll"
                ? "bg-white text-gray-950 shadow-sm border border-[#0E7850]/20"
                : "hover:bg-white/60 text-gray-600 border border-transparent"
            }`}
          >
            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
              sprintMode === "scroll" ? "bg-[#0E7850] text-white" : "bg-gray-200/70 text-gray-500"
            }`}>
              <Layers className="w-3.5 h-3.5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black">Scroll Mode</span>
                {sprintMode === "scroll" && (
                  <span className="text-[8px] font-black uppercase tracking-widest text-[#0E7850] bg-[#0E7850]/10 px-1.5 py-0.5 rounded-full">Active</span>
                )}
              </div>
              <p className="text-[10px] text-gray-400 font-medium leading-tight mt-0.5">
                Move through the sprint at your own pace.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setSprintMode("guided");
              setGuidedStage("insight");
              try {
                localStorage.setItem("rise_sprint_mode", "guided");
              } catch {}
              setIsKebabMenuOpen(false);
            }}
            className={`w-full flex items-start gap-2.5 p-2 rounded-xl text-left transition-all cursor-pointer ${
              sprintMode === "guided"
                ? "bg-white text-gray-950 shadow-sm border border-[#0E7850]/20"
                : "hover:bg-white/60 text-gray-600 border border-transparent"
            }`}
          >
            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
              sprintMode === "guided" ? "bg-[#0E7850] text-white" : "bg-gray-200/70 text-gray-500"
            }`}>
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black">Guided Mode</span>
                {sprintMode === "guided" && (
                  <span className="text-[8px] font-black uppercase tracking-widest text-[#0E7850] bg-[#0E7850]/10 px-1.5 py-0.5 rounded-full">Active</span>
                )}
              </div>
              <p className="text-[10px] text-gray-400 font-medium leading-tight mt-0.5">
                Full-bleed step-by-step guided focus.
              </p>
            </div>
          </button>
        </div>
      </div>

      <div className="space-y-0.5">
        {isQueuedOrInactive && !isCoachReview && (
          <button
            type="button"
            onClick={() => {
              setIsKebabMenuOpen(false);
              setIsActivateModalOpen(true);
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-xs font-bold text-[#0E7850] bg-[#0E7850]/5 hover:bg-[#0E7850]/10 active:bg-[#0E7850]/15 transition-all text-left cursor-pointer border border-[#0E7850]/15 mb-1"
          >
            <div className="w-8 h-8 rounded-xl bg-[#0E7850] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <span className="truncate font-black block text-gray-950">Activate Sprint</span>
              <span className="text-[10px] text-gray-500 font-medium block leading-none mt-0.5">Set as your active focus</span>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setIsKebabMenuOpen(false);
            setIsSprintOverviewOpen(true);
          }}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-xs font-bold text-gray-800 hover:text-gray-950 hover:bg-gray-50 active:bg-gray-100 transition-all text-left cursor-pointer"
        >
          <div className="w-8 h-8 rounded-xl bg-gray-50 text-gray-700 flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4" />
          </div>
          <span className="truncate">View Sprint Overview</span>
        </button>

        {!isCoachReview && (
          <>
            <button
              type="button"
              onClick={handleShareSprint}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-xs font-bold text-gray-800 hover:text-gray-950 hover:bg-gray-50 active:bg-gray-100 transition-all text-left cursor-pointer"
            >
              <div className="w-8 h-8 rounded-xl bg-gray-50 text-gray-700 flex items-center justify-center shrink-0">
                <Share2 className="w-4 h-4" />
              </div>
              <span className="truncate">Share Sprint</span>
            </button>

            {isSprintCompleted ? (
              <button
                type="button"
                onClick={handleOpenRerun}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-2xl text-xs font-bold text-gray-800 hover:text-gray-950 hover:bg-gray-50 active:bg-gray-100 transition-all text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#0E7850]/10 text-[#0E7850] flex items-center justify-center shrink-0">
                    <RotateCcw className="w-4 h-4" />
                  </div>
                  <span className="truncate">Rerun Sprint</span>
                </div>
                <span className="text-[9px] font-black text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded uppercase tracking-wider shrink-0">
                  50% Off
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setIsKebabMenuOpen(false);
                  setIsRestartModalOpen(true);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-xs font-bold text-gray-800 hover:text-gray-950 hover:bg-gray-50 active:bg-gray-100 transition-all text-left cursor-pointer"
              >
                <div className="w-8 h-8 rounded-xl bg-gray-50 text-gray-700 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <span className="truncate">Restart Sprint</span>
              </button>
            )}
          </>
        )}

        {isPreview && (
          <>
            <button
              type="button"
              onClick={() => {
                setIsKebabMenuOpen(false);
                setIsCompletionModalOpen(true);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-xs font-bold text-gray-800 hover:text-gray-950 hover:bg-gray-50 active:bg-gray-100 transition-all text-left cursor-pointer"
            >
              <div className="w-8 h-8 rounded-xl bg-[#0E7850]/10 text-[#0E7850] flex items-center justify-center shrink-0">
                <Trophy className="w-4 h-4" />
              </div>
              <span className="truncate">Preview Completion Modal</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsKebabMenuOpen(false);
                handleResetPreview();
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-xs font-bold text-gray-800 hover:text-gray-950 hover:bg-gray-50 active:bg-gray-100 transition-all text-left cursor-pointer"
            >
              <div className="w-8 h-8 rounded-xl bg-gray-50 text-gray-700 flex items-center justify-center shrink-0">
                <RotateCcw className="w-4 h-4" />
              </div>
              <span className="truncate">Reset Preview (Move 1)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsKebabMenuOpen(false);
                handleExitPreview();
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-xs font-bold text-red-600 hover:text-red-700 hover:bg-red-50 active:bg-red-100 transition-all text-left cursor-pointer"
            >
              <div className="w-8 h-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <X className="w-4 h-4" />
              </div>
              <span className="truncate">Exit Preview</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => {
            setIsKebabMenuOpen(false);
            setIsChatModalOpen(true);
          }}
          className="w-full flex items-center justify-between px-3 py-2.5 rounded-2xl text-xs font-bold text-gray-800 hover:text-gray-950 hover:bg-gray-50 active:bg-gray-100 transition-all text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gray-50 text-gray-700 flex items-center justify-center shrink-0">
              <MessageCircle className="w-4 h-4" />
            </div>
            <span className="truncate">{isCoachReview ? "Coaching Chat" : "Request Guidance"}</span>
          </div>
          {hasUnreadMessages && (
            <span className="w-2 h-2 rounded-full bg-red-500 shrink-0 animate-pulse"></span>
          )}
        </button>

        {isCoachReview && (
          <button
            type="button"
            onClick={() => {
              setIsKebabMenuOpen(false);
              handleExitCoachReview();
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-xs font-bold text-gray-700 hover:text-gray-950 hover:bg-gray-50 active:bg-gray-100 transition-all text-left cursor-pointer border-t border-gray-100 mt-1 pt-2.5"
          >
            <div className="w-8 h-8 rounded-xl bg-gray-50 text-gray-700 flex items-center justify-center shrink-0">
              <ArrowLeft className="w-4 h-4" />
            </div>
            <span className="truncate">Back to Review</span>
          </button>
        )}
      </div>
    </>
  );

  const renderAllModals = () => (
    <>
      <SprintSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        soundEnabled={soundEnabled}
        onToggleSound={toggleSoundState}
        notificationsEnabled={notificationsEnabled}
        onToggleNotifications={toggleNotificationsState}
        hapticsEnabled={hapticsEnabled}
        onToggleHaptics={toggleHapticsState}
        sprint={sprint}
      />
      <CoachingChatModal
        isOpen={isChatModalOpen}
        onClose={() => setIsChatModalOpen(false)}
        sprintId={sprint?.id || ""}
        participantId={isCoachReview ? (enrollment?.user_id || "") : (user?.id || "")}
        currentUserId={user?.id}
        day={viewingDay}
        sprintTitle={sprint?.title || ""}
      />
      <DayCompletionModal
        isOpen={isDayCompletionModalOpen}
        onClose={() => {
          setIsDayCompletionModalOpen(false);
          if (dayContent?.mirrorActive) {
            if (mirrorTimerRef.current) clearTimeout(mirrorTimerRef.current);
            mirrorTimerRef.current = setTimeout(() => {
              setIsMirrorReportModalOpen(true);
            }, 3000);
          }
        }}
        day={viewingDay}
        bridgeNote={dayContent?.bridgeNote}
        dayContent={dayContent}
        taskInputs={taskInputs}
        sprint={sprint}
        enrollment={enrollment}
      />
      <MirrorReportModal
        isOpen={isMirrorReportModalOpen}
        onClose={() => setIsMirrorReportModalOpen(false)}
        day={viewingDay}
        dayContent={dayContent}
        answers={taskInputs}
        totalDays={sprint?.duration}
      />
      <SprintCompletionModal
        isOpen={isCompletionModalOpen}
        sprintId={sprint?.id || previewSprintId}
        enrollmentId={enrollment?.id}
        isPreview={isPreview}
        onClose={() => {
          if (location.state?.showCompletion) {
            localStorage.setItem("show_bonus_toast", "true");
          }
          if (isPreview) {
            setIsCompletionModalOpen(false);
          } else {
            navigate("/dashboard", { 
              replace: true,
              state: { showNextSprintPopup: true }
            });
          }
        }}
        onStartNext={(rating) => {
          if (isPreview) {
            setIsCompletionModalOpen(false);
          } else {
            handleCompletionModalAction(rating);
          }
        }}
        sprintTitle={sprint?.title}
        referralText={sprint?.referralText}
        streakCount={(user as any)?.impactStats?.streak || (user as any)?.streakCount || 0}
        totalDays={sprint?.duration || enrollment?.progress?.length || 5}
        completedDay={viewingDay}
        completionNote={dayContent?.completionNote}
        soundEnabled={soundEnabled}
      />
      <ConfirmModal
        isOpen={confirmCheckInDay !== null}
        onClose={() => setConfirmCheckInDay(null)}
        onConfirm={() => {
          if (confirmCheckInDay !== null) {
            executeCheckIn(confirmCheckInDay);
          }
        }}
        title="Check-in Confirmation"
        message={`Ready to log your consistency for Move ${confirmCheckInDay || ""}? Tracking your progress is a key part of your growth journey.`}
        confirmText="Confirm Check-in"
        cancelText="Wait, not yet"
        variant="success"
      />
      <SprintCardModal
        isOpen={isSprintCardModalOpen}
        onClose={() => setIsSprintCardModalOpen(false)}
        sprint={sprint}
        coach={coach}
      />
      <SprintOverviewSheet
        isOpen={isSprintOverviewOpen}
        onClose={() => setIsSprintOverviewOpen(false)}
        sprint={sprint}
        coach={coach}
        runNumber={currentRunNumber}
      />
      <FullBleedProgressNoteSlide
        isOpen={!!pendingProgressNoteSlide}
        day={pendingProgressNoteSlide?.day || viewingDay}
        totalDays={sprint?.duration}
        sprintId={sprint?.id || enrollment?.sprint_id || previewSprintId}
        enrollmentId={enrollment?.id}
        sprintTitle={sprint?.title}
        noteText={pendingProgressNoteSlide?.formattedNote || ''}
        moveNotes={pendingProgressNoteSlide?.moveNotes}
        isCoachPreview={isPreview}
        onExitPreview={isPreview ? handleExitPreview : undefined}
        sprint={sprint}
        enrollment={enrollment}
        selectedTier={enrollment?.selectedTier || null}
        onDownloadUnlocked={() =>
          setEnrollment((prev) =>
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
      <ConfirmModal
        isOpen={isRestartModalOpen}
        onClose={() => !isRestarting && setIsRestartModalOpen(false)}
        onConfirm={handleRestartSprint}
        title="Are you sure you want to restart the sprint?"
        message="This will clear your active progress at no cost and start all over again from Day 1."
        confirmText={isRestarting ? "Restarting..." : "Yes, Restart"}
        cancelText="Cancel"
        variant="danger"
      />

      {/* Active Sprint Conflict Prompt for Rerun */}
      <AnimatePresence>
        {isRerunActivePromptOpen && activeOtherSprint && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-xs text-center animate-fade-in">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="bg-white dark:bg-[#1c1c1e] rounded-[2.5rem] p-6 sm:p-8 max-w-sm w-full text-gray-900 dark:text-gray-100 shadow-2xl border border-gray-100 dark:border-zinc-800 text-center"
            >
              <div className="w-14 h-14 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto mb-4">
                <RotateCcw className="w-7 h-7" />
              </div>

              <h3 className="text-lg sm:text-xl font-black text-gray-950 dark:text-white tracking-tight leading-snug mb-2">
                Are you sure you want start a new run as a sprint is active.
              </h3>

              <p className="text-xs text-gray-500 dark:text-zinc-400 font-medium mb-6 leading-relaxed">
                <span className="font-bold text-gray-800 dark:text-zinc-200">"{activeOtherSprint.sprintTitle}"</span> is currently running. You can only have one active sprint at a time. Starting this run will place your current sprint in the waitlist.
              </p>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={handleGoAheadWithRerun}
                  className="w-full py-3.5 bg-gray-950 hover:bg-black text-white rounded-2xl font-black uppercase tracking-[0.2em] text-[11px] shadow-lg active:scale-95 transition-all cursor-pointer"
                >
                  Go ahead
                </button>

                <button
                  type="button"
                  onClick={handleContinueActiveSprint}
                  className="w-full py-3.5 bg-gray-100 hover:bg-gray-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-gray-800 dark:text-zinc-200 rounded-2xl font-black uppercase tracking-[0.2em] text-[11px] transition-all active:scale-95 cursor-pointer"
                >
                  Continue active
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Activate Sprint Confirmation Modal */}
      <AnimatePresence>
        {isActivateModalOpen && (
          <div className="fixed inset-0 z-[350] flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-xs text-center animate-fade-in">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="bg-white dark:bg-[#1c1c1e] rounded-[2.5rem] p-6 sm:p-8 max-w-sm w-full text-gray-900 dark:text-gray-100 shadow-2xl border border-gray-100 dark:border-zinc-800 text-center"
            >
              <div className="w-14 h-14 rounded-2xl bg-[#0E7850]/10 text-[#0E7850] dark:text-emerald-400 flex items-center justify-center mx-auto mb-4 shadow-inner">
                <Sparkles className="w-7 h-7 animate-pulse text-[#0E7850]" />
              </div>

              <h3 className="text-lg sm:text-xl font-black text-gray-950 dark:text-white tracking-tight leading-snug mb-2">
                Activate this Sprint?
              </h3>

              <p className="text-xs text-gray-600 dark:text-zinc-300 font-medium mb-6 leading-relaxed">
                Are you sure you want to continue this sprint? It will pause the current sprint{" "}
                <span className="font-bold text-gray-900 dark:text-white">
                  "{activeOtherSprint?.sprintTitle || 'Active Sprint'}"
                </span>{" "}
                you are running.
              </p>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={isActivatingSprint}
                  onClick={handleActivateSprint}
                  className="w-full py-3.5 bg-[#0E7850] hover:bg-[#0b5d3e] text-white rounded-2xl font-black uppercase tracking-[0.2em] text-[11px] shadow-lg shadow-[#0E7850]/20 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  {isActivatingSprint ? "Activating..." : "Yes, Activate"}
                </button>

                <button
                  type="button"
                  disabled={isActivatingSprint}
                  onClick={() => setIsActivateModalOpen(false)}
                  className="w-full py-3.5 bg-gray-100 hover:bg-gray-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-gray-800 dark:text-zinc-200 rounded-2xl font-black uppercase tracking-[0.2em] text-[11px] transition-all active:scale-95 cursor-pointer"
                >
                  No, Keep Current
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Rerun Sprint Bottom Modal Bar */}
      <AnimatePresence>
        {isRerunModalOpen && sprint && (
          <div className="fixed inset-0 z-[250] flex items-end justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4 text-left">
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className="bg-white dark:bg-[#1c1c1e] rounded-t-[2.5rem] sm:rounded-[2.5rem] p-6 sm:p-7 max-w-md w-full text-gray-900 dark:text-gray-100 relative shadow-2xl max-h-[90vh] overflow-y-auto border border-transparent dark:border-zinc-800"
            >
              {/* Close Button */}
              <button
                type="button"
                onClick={() => !isProcessingRerun && setIsRerunModalOpen(false)}
                className="absolute top-5 right-5 p-2 rounded-full hover:bg-gray-100 dark:hover:bg-zinc-800 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              {/* Header */}
              <div className="text-left mb-4">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 dark:bg-amber-950/40 rounded-lg border border-amber-200/60 dark:border-amber-800/40 mb-2">
                  <RotateCcw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span className="text-xs font-black uppercase text-amber-600 dark:text-amber-400 tracking-wider">
                    Rerun Sprint • 50% Off
                  </span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-gray-950 dark:text-white tracking-tight leading-snug">
                  {sprint.title}
                </h3>
                {(sprint.subtitle || sprint.description) && (
                  <p className="text-xs sm:text-sm font-semibold text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
                    {sprint.subtitle || sprint.description}
                  </p>
                )}
              </div>

              {(isCashSprint || isFreeSprint) ? (
                /* Cash-Based Sprint Payment Layout */
                <div className="space-y-4 text-left">
                  {/* Cost Summary Card */}
                  <div className="bg-gray-50/90 dark:bg-zinc-800/80 rounded-2xl p-4 sm:p-5 border border-gray-200/80 dark:border-zinc-700 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-0.5">
                          Sprint Program
                        </div>
                        <div className="text-sm font-bold text-gray-900 dark:text-white">
                          {sprint.duration || 7} Days Guided Action
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-0.5">
                          Rerun Cost
                        </div>
                        <div className="flex flex-col items-end">
                          <div className="flex items-center gap-1.5">
                            {rerunPricing.originalPrice > 0 && (
                              <span className="text-xs text-gray-400 line-through">
                                ₦{rerunPricing.originalPrice.toLocaleString()}
                              </span>
                            )}
                            <span className="text-lg sm:text-xl font-black text-[#0E7850] dark:text-emerald-400">
                              {rerunPrice === 0 ? 'FREE' : `₦${rerunPrice.toLocaleString()}`}
                            </span>
                          </div>
                          <span className="text-[8px] font-black text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-1.5 py-0.5 rounded uppercase tracking-wider mt-0.5">
                            50% Rerun Discount
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Action Button */}
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleConfirmRerun}
                      disabled={isProcessingRerun}
                      className={`w-full py-4.5 rounded-2xl shadow-xl transition-all text-sm sm:text-base font-black tracking-wider uppercase border-none flex items-center justify-center gap-2 cursor-pointer ${
                        !isProcessingRerun
                          ? 'bg-[#0E7850] hover:bg-[#085C3D] text-white active:scale-95 shadow-[#0E7850]/20'
                          : 'bg-gray-200 dark:bg-zinc-800 text-gray-400 dark:text-zinc-500 cursor-not-allowed shadow-none'
                      }`}
                    >
                      {isProcessingRerun ? (
                        <div className="flex items-center gap-2">
                          <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                          <span>Processing Payment...</span>
                        </div>
                      ) : rerunPrice === 0 ? (
                        <span>Start Free Rerun</span>
                      ) : (
                        <span>Payment for Rerun • ₦{rerunPrice.toLocaleString()}</span>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                /* Coin-Based Sprint Payment Layout */
                <>
                  {/* Wallet Balance Card */}
                  <div className="bg-gray-50/90 dark:bg-zinc-800/80 rounded-2xl p-4 sm:p-5 border border-gray-200/80 dark:border-zinc-700 mb-4 text-left space-y-3.5">
                    {/* Balance and Cost Row */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-0.5">
                          Your Balance
                        </div>
                        <div className="text-base sm:text-lg font-black text-gray-950 dark:text-white flex items-center gap-1.5">
                          <span>🪙 {userBalance}</span>
                          <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">Coins</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-0.5">
                          Rerun Cost
                        </div>
                        <div className="flex flex-col items-end">
                          <div className="flex items-center gap-1.5">
                            {rerunPricing.originalPointCost > 0 && (
                              <span className="text-xs text-gray-400 line-through">
                                {rerunPricing.originalPointCost}
                              </span>
                            )}
                            <span className="text-base sm:text-lg font-black text-[#0E7850] dark:text-emerald-400 flex items-center justify-end gap-1">
                              <span>{rerunCost}</span>
                              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 uppercase">Coins</span>
                            </span>
                          </div>
                          <span className="text-[8px] font-black text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-1.5 py-0.5 rounded uppercase tracking-wider mt-0.5">
                            50% Rerun Discount
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Option: Use Coins (Only shown when coins are enough) */}
                    {userBalance >= rerunCost && (
                      <div className="pt-3 border-t border-gray-200 dark:border-zinc-700">
                        <div className="p-3.5 sm:p-4 rounded-xl border-2 border-[#0E7850] bg-emerald-50/40 dark:bg-emerald-950/20 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-5 h-5 rounded-full border-2 border-[#0E7850] bg-[#0E7850] flex items-center justify-center text-white shrink-0">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </div>
                            <span className="text-sm sm:text-base font-black text-gray-900 dark:text-white">
                              Use {rerunCost} coins of your balance to rerun
                            </span>
                          </div>
                          <span className="text-xs font-black text-[#0E7850] bg-emerald-100 dark:bg-emerald-900/60 dark:text-emerald-300 px-2.5 py-1 rounded-md uppercase tracking-wider shrink-0">
                            Available
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Outside the card on plain ground: Coin Packages & Direct remaining coin pay */}
                  {userBalance < rerunCost && (
                    <div className="space-y-3.5 mb-4 text-left">
                      {/* Horizontal Coin Packages on plain ground */}
                      <BottomModalCoinCards
                        userBalance={userBalance}
                        sprintCost={rerunCost}
                        sprintId={sprint.id}
                        trackId={sprint.trackId}
                        selectedPaymentMethod={rerunPaymentMethod}
                        onSelectPaymentMethod={(method) => setRerunPaymentMethod(method)}
                        isProcessing={isProcessingRerun}
                      />

                      {/* Pay for remaining coins directly */}
                      <div
                        onClick={() => !isProcessingRerun && setRerunPaymentMethod('card')}
                        className={`flex items-center justify-between p-3.5 sm:p-4 rounded-xl border transition-all cursor-pointer ${
                          rerunPaymentMethod === 'card'
                            ? 'bg-emerald-50/50 dark:bg-emerald-950/30 border-[#0E7850] text-gray-900 dark:text-white shadow-xs ring-1 ring-[#0E7850]/30'
                            : 'bg-white dark:bg-zinc-800/80 border-gray-200 dark:border-zinc-700 hover:border-gray-300 dark:hover:border-zinc-600 text-gray-700 dark:text-gray-200'
                        }`}
                      >
                        <span className="text-sm sm:text-base font-bold">
                          Pay for remaining coins directly
                        </span>
                        {(() => {
                          const coinsRem = Math.max(0, rerunCost - userBalance);
                          const topupPrice = coinsRem > 0 ? coinsRem * 20 : rerunPrice;
                          return (
                            <span className="text-sm sm:text-base font-black text-[#0E7850] dark:text-emerald-400 shrink-0 ml-2">
                              ₦{topupPrice.toLocaleString()}
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                  )}

                  <ClaimCoinQuickDrawer
                    isCoinSprint={!isCashSprint}
                    onClaimed={(m) => {
                      if (userBalance + m.points >= rerunCost) {
                        setRerunPaymentMethod('coins');
                      }
                    }}
                  />

                  {/* Unlock Action Button */}
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleConfirmRerun}
                      disabled={isProcessingRerun || (rerunPaymentMethod === 'coins' && userBalance < rerunCost)}
                      className={`w-full py-4.5 rounded-2xl shadow-xl transition-all text-sm sm:text-base font-black tracking-wider uppercase border-none flex items-center justify-center gap-2 cursor-pointer ${
                        !isProcessingRerun && !(rerunPaymentMethod === 'coins' && userBalance < rerunCost)
                          ? 'bg-[#0E7850] hover:bg-[#085C3D] text-white active:scale-95 shadow-[#0E7850]/20'
                          : 'bg-gray-200 dark:bg-zinc-800 text-gray-400 dark:text-zinc-500 cursor-not-allowed shadow-none'
                      }`}
                    >
                      {isProcessingRerun ? (
                        <div className="flex items-center gap-2">
                          <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                          <span>Unlocking Day 1...</span>
                        </div>
                      ) : userBalance >= rerunCost ? (
                        <span>Start Day 1 Now • Use {rerunCost} Coins</span>
                      ) : rerunPaymentMethod === 'card' ? (
                        (() => {
                          const coinsRem = Math.max(0, rerunCost - userBalance);
                          const topupPrice = coinsRem > 0 ? coinsRem * 20 : rerunPrice;
                          return <span>Instant Pay ₦{topupPrice.toLocaleString()} & Unlock</span>;
                        })()
                      ) : rerunPaymentMethod.startsWith('pkg_') ? (
                        <span>Purchase Package & Unlock</span>
                      ) : (
                        <span>Select Payment Method</span>
                      )}
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      <PreviewPaymentBottomModal
        isOpen={isPreviewPaymentModalOpen}
        onClose={() => setIsPreviewPaymentModalOpen(false)}
        sprint={sprint}
        enrollment={enrollment}
        targetMoveDay={viewingDay >= 3 ? viewingDay : 3}
        onUnlocked={(patch) => {
          setIsPreviewPaymentModalOpen(false);
          if (patch) {
            setEnrollment((prev) => (prev ? { ...prev, ...patch } : prev));
          }
        }}
      />
      <ParticipantDrawerMenu
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
      />

      {/* Express Note Full Bleed Modal */}
      {isExpressNoteOpen && isSprintViewNoteEnabled && (
        <div className="fixed inset-0 z-[250] bg-white dark:bg-zinc-950 flex flex-col p-6 sm:p-12 md:p-16 animate-fade-in text-left">
          {/* Top Bar */}
          <div className="flex items-center justify-between border-b border-gray-100 dark:border-zinc-800 pb-4 mb-4">
            <div className="flex flex-col">
              <span className="text-xs sm:text-sm font-black uppercase tracking-[0.25em] text-gray-400 dark:text-gray-500">
                Express Note
              </span>
              <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400 mt-0.5">
                {sprint?.title || "Sprint"} • Move {viewingDay} • Step {expressNoteStepIndex + 1}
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
        sprintTitle={sprint?.title || "Sprint"}
        sprintKey={sprint?.id || previewSprintId || 'default'}
        sprintDescription={sprint?.description || sprint?.subtitle}
        sprintOutcomes={sprint?.outcomes}
        category={sprint?.category}
        totalMoves={sprint?.duration || sprint?.dailyContent?.length || 1}
        dailyContent={(() => {
          if (!sprint?.dailyContent || !Array.isArray(sprint.dailyContent)) return sprint?.dailyContent;
          return sprint.dailyContent.map((dc) => {
            if (!dc) return dc;
            const isCurrentDay = Number(dc.day) === viewingDay;
            const inputsForDay = isCurrentDay
              ? taskInputs
              : enrollment?.progress?.find((p) => Number(p.day) === Number(dc.day))?.answers;

            const prompts = Array.isArray(dc.taskPrompts)
              ? dc.taskPrompts.map((p: string, idx: number) => {
                  try {
                    const stepVerIdx = resolveStepVersionIndex(idx, dc, inputsForDay, sprint?.dailyContent, enrollment?.progress);
                    const effectiveP = getStepVersionValue(p, stepVerIdx);
                    return formatInterpolatedText(effectiveP, dc, inputsForDay, sprint?.dailyContent, enrollment?.progress, user);
                  } catch (e) {
                    return p;
                  }
                })
              : dc.taskPrompts;

            const footnotes = Array.isArray(dc.taskFootnotes)
              ? dc.taskFootnotes.map((fn: string, idx: number) => {
                  try {
                    const stepVerIdx = resolveStepVersionIndex(idx, dc, inputsForDay, sprint?.dailyContent, enrollment?.progress);
                    const effectiveFn = getStepVersionValue(fn, stepVerIdx, '');
                    return effectiveFn ? formatInterpolatedText(effectiveFn, dc, inputsForDay, sprint?.dailyContent, enrollment?.progress, user) : effectiveFn;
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
                      return formatInterpolatedText(dc.taskPrompt, dc, inputsForDay, sprint?.dailyContent, enrollment?.progress, user);
                    } catch {
                      return dc.taskPrompt;
                    }
                  })()
                : dc.taskPrompt,
            };
          });
        })()}
        moveDay={viewingDay}
        stepIndex={aiResearchStepIndex}
        stepPrompt={(() => {
          if (!dayContent) return "";
          const stepVerIdx = resolveStepVersionIndex(aiResearchStepIndex, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress);
          const rawPrompt = Array.isArray(dayContent?.taskPrompts) && dayContent.taskPrompts.length > 1
            ? (dayContent.taskPrompts[aiResearchStepIndex] || "")
            : (dayContent?.taskPrompt || dayContent?.taskPrompts?.[0] || "");
          const effectivePrompt = getStepVersionValue(rawPrompt, stepVerIdx);
          try {
            return formatInterpolatedText(
              effectivePrompt,
              dayContent,
              taskInputs,
              sprint?.dailyContent,
              enrollment?.progress,
              user
            );
          } catch {
            return effectivePrompt;
          }
        })()}
        footnote={(() => {
          if (!dayContent) return undefined;
          const stepVerIdx = resolveStepVersionIndex(aiResearchStepIndex, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress);
          const rawFootnote = dayContent?.taskFootnotes?.[aiResearchStepIndex];
          const effectiveFootnote = getStepVersionValue(rawFootnote, stepVerIdx, '');
          if (!effectiveFootnote) return undefined;
          try {
            return formatInterpolatedText(
              effectiveFootnote,
              dayContent,
              taskInputs,
              sprint?.dailyContent,
              enrollment?.progress,
              user
            );
          } catch {
            return effectiveFootnote;
          }
        })()}
        askAiGuidance={(() => {
          if (!dayContent) return undefined;
          const rawAskAi = typeof dayContent?.taskAskAis?.[aiResearchStepIndex] === 'string'
            ? dayContent?.taskAskAis?.[aiResearchStepIndex]
            : typeof dayContent?.taskAskAi?.[aiResearchStepIndex] === 'string'
            ? dayContent?.taskAskAi?.[aiResearchStepIndex]
            : undefined;
          if (!rawAskAi) return undefined;
          try {
            return formatInterpolatedText(
              rawAskAi,
              dayContent,
              taskInputs,
              sprint?.dailyContent,
              enrollment?.progress,
              user
            );
          } catch {
            return rawAskAi;
          }
        })()}
        userAnswer={
          typeof (taskInputs as any)?.[aiResearchStepIndex] === 'string'
            ? (taskInputs as any)[aiResearchStepIndex]
            : Array.isArray((taskInputs as any)?.[aiResearchStepIndex])
            ? ((taskInputs as any)[aiResearchStepIndex] as any[]).join(', ')
            : JSON.stringify((taskInputs as any)?.[aiResearchStepIndex] || '')
        }
        stepInputType={(() => {
          if (!dayContent) return 'text';
          return getStepInputType(
            dayContent,
            aiResearchStepIndex,
            taskInputs,
            sprint?.dailyContent,
            enrollment?.progress
          );
        })()}
        pollOptions={(() => {
          if (!dayContent) return [];
          const stepVerIdx = resolveStepVersionIndex(
            aiResearchStepIndex,
            dayContent,
            taskInputs,
            sprint?.dailyContent,
            enrollment?.progress
          );
          const rawOpts = dayContent?.taskPollOptions?.[aiResearchStepIndex];
          const effectiveOpts = getStepVersionValue(rawOpts, stepVerIdx);
          try {
            const parsed = JSON.parse(effectiveOpts || rawOpts || '[]');
            return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
          } catch {
            return [];
          }
        })()}
        isMultiSelect={!!dayContent?.taskPollMultiSelect?.[aiResearchStepIndex]}
        onPickOption={(picked) => {
          const stepIdx = aiResearchStepIndex;
          const newInputs = [...taskInputs];
          const isMulti = !!dayContent?.taskPollMultiSelect?.[stepIdx];

          if (Array.isArray(picked)) {
            newInputs[stepIdx] = JSON.stringify(picked);
          } else if (isMulti) {
            let existing: string[] = [];
            const curVal = newInputs[stepIdx];
            try {
              if (typeof curVal === 'string' && curVal.trim().startsWith('[')) {
                existing = JSON.parse(curVal);
              } else if (curVal) {
                existing = [String(curVal)];
              }
            } catch {
              existing = [];
            }
            if (!Array.isArray(existing)) existing = [];
            if (existing.includes(picked)) {
              existing = existing.filter((o) => o !== picked);
            } else {
              existing = [...existing, picked];
            }
            newInputs[stepIdx] = JSON.stringify(existing);
          } else {
            newInputs[stepIdx] = picked;
          }

          setTaskInputs(newInputs);
        }}
        onSaveToNote={
          isSprintViewNoteEnabled
            ? (noteText) => {
                if (aiResearchStepIndex === expressNoteStepIndex) {
                  setExpressNoteText(noteText);
                }
              }
            : undefined
        }
        onLoadingChange={setIsAiResearchLoading}
      />
    </>
  );

  const handleQuickComplete = () => {
    handleFinishDay();
  };

  if (!enrollment || !sprint || !enrollment.progress) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-[#FAFAFA] p-6 text-center">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-xs text-gray-400 font-bold uppercase tracking-widest">
          {isPreview ? "Loading Sprint Preview..." : "Loading Sprint..."}
        </p>
      </div>
    );
  }

  // GUIDED MODE - INSIGHT VIEW (Full Bleed)
  if (sprintMode === "guided" && guidedStage === "insight") {
    return (
      <>
        <div className="page-content w-full min-h-screen bg-white flex flex-col font-sans text-dark animate-fade-in pb-8">
          <header className="px-6 sm:px-12 md:px-16 pt-8 pb-4 max-w-5xl mx-auto w-full sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-gray-100/80">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setIsMenuOpen(true)}
                className="p-2.5 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer"
                title="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2">
                <span className="px-3.5 py-1.5 bg-[#0E7850]/10 text-[#0E7850] rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 border border-[#0E7850]/20">
                  <Sparkles className="w-3.5 h-3.5" />
                  Guided Mode
                </span>
              </div>
              <div className="flex items-center gap-2">
                {isPreview && (
                  <button
                    type="button"
                    onClick={handleExitPreview}
                    className="w-10 h-10 bg-white border border-gray-100 hover:bg-gray-50 text-gray-700 hover:text-gray-950 rounded-2xl shadow-sm active:scale-95 transition-all cursor-pointer flex items-center justify-center shrink-0"
                    title="Exit Preview"
                    aria-label="Exit Preview"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                {isCoachReview && (
                  <button
                    type="button"
                    onClick={handleExitCoachReview}
                    className="h-10 px-3 bg-white border border-gray-100 hover:bg-gray-50 text-gray-700 hover:text-gray-950 rounded-2xl shadow-sm active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5 text-xs font-black uppercase tracking-wider whitespace-nowrap shrink-0"
                    title="Back to Participant Review"
                    aria-label="Back to Participant Review"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Back</span>
                  </button>
                )}
                <div className="h-10 px-3.5 rounded-2xl bg-[#0E7850] text-white flex items-center justify-center shadow-md shrink-0 select-none whitespace-nowrap">
                  <span className="text-xs font-black tracking-tight leading-none tabular-nums">Move {viewingDay}</span>
                </div>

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
          </header>

          <div className="px-6 sm:px-12 md:px-16 max-w-5xl mx-auto w-full flex-1 flex flex-col pt-8">
            {/* Header row: Small and Centered Sprint title with Run label */}
            <div className="pb-6 border-b border-gray-100 mb-8 text-center">
              {currentRunNumber > 1 && (
                <div className="flex items-center justify-center mb-2">
                  <span className="text-[9px] font-black bg-purple-50 text-purple-700 px-2.5 py-1 rounded-full uppercase tracking-widest border border-purple-100 shadow-xs">
                    Run {currentRunNumber}
                  </span>
                </div>
              )}
              <h1 className="text-xl sm:text-2xl font-black text-gray-950 tracking-tight leading-tight max-w-xl mx-auto">
                {sprint.title}
              </h1>
            </div>

            {/* Locked or Queued check */}
            {enrollment.status === "queued" ? (
              <div className="flex flex-col items-center justify-center text-center p-8 animate-fade-in min-h-[50vh] w-full">
                <h2 className="text-3xl font-black text-gray-900 tracking-tighter mb-4">
                  In the Queue.
                </h2>
                <p className="text-sm text-gray-500 font-medium mb-12 max-w-sm leading-relaxed">
                  You have an active sprint running. This journey will automatically unlock once your current focus is complete.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 w-full max-w-md">
                  <button
                    onClick={() => (isCoachReview ? handleExitCoachReview() : navigate("/dashboard"))}
                    className="w-full sm:w-auto px-8 py-4 bg-primary text-white rounded-[2rem] text-[10px] font-black uppercase tracking-[0.3em] shadow-2xl shadow-primary/20 active:scale-95 transition-all hover:scale-[1.02] cursor-pointer"
                  >
                    {isCoachReview ? "Back to Review" : "Return to Active Focus"}
                  </button>
                  {!isCoachReview && (
                    <button
                      type="button"
                      onClick={() => setIsActivateModalOpen(true)}
                      className="w-full sm:w-auto px-8 py-4 bg-emerald-50 text-[#0E7850] hover:bg-emerald-100 border border-emerald-200 rounded-[2rem] text-[10px] font-black uppercase tracking-[0.2em] shadow-sm active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#0E7850]" />
                      <span>Activate this Sprint</span>
                    </button>
                  )}
                </div>
              </div>
            ) : dayLockDetails.isLocked ? (
              <div className="flex flex-col items-center justify-center text-center p-8 animate-fade-in min-h-[50vh] w-full">
                <div className="p-10 bg-gray-50 rounded-[3rem] border border-gray-100 shadow-xl shadow-gray-200/50 w-full max-w-sm flex flex-col items-center">
                  <div className="w-14 h-14 bg-[#0E7850]/10 text-[#0E7850] rounded-2xl flex items-center justify-center mb-5">
                    <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </div>
                  <h2 className="text-2xl font-black text-gray-900 tracking-tight mb-2">
                    Access Locked
                  </h2>
                  <p className="text-sm text-gray-500 font-medium mb-8 leading-relaxed">
                    {dayLockDetails.reason || "Complete previous move first."}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (dayLockDetails.requiresPayment) {
                        setIsPreviewPaymentModalOpen(true);
                        return;
                      }
                      const firstIncomplete = enrollment.progress?.find((p) => !p.completed)?.day || 1;
                      setViewingDay(firstIncomplete);
                    }}
                    className="w-full py-4 bg-[#0E7850] text-white rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-[#0b5d3e] transition-all shadow-lg shadow-[#0E7850]/20 active:scale-95 cursor-pointer"
                  >
                    {dayLockDetails.requiresPayment ? `Unlock Move ${viewingDay} & Continue` : "Go to Active Move"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col">
                {/* Move's Insight */}
                <div className="space-y-3 text-left mt-2 mb-0 animate-slide-up">
                  <SectionHeading>Move's Insight</SectionHeading>
                  <div className="text-gray-800 font-normal text-lg sm:text-xl md:text-2xl leading-[1.8] tracking-normal max-w-3xl">
                    <FormattedText text={dayContent?.lessonText || ""} />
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
            )}
          </div>

          {/* Move Progress Bar consistent throughout the Move and renews in new Move */}
          <div className="fixed bottom-0 left-0 right-0 h-1.5 bg-gray-200/90 dark:bg-zinc-700/80 backdrop-blur-sm z-50 select-none">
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
        </div>

      {renderAllModals()}
      </>
    );
  }

  return (
    <>
      <div className="page-content w-full bg-[#FAFAFA] flex flex-col font-sans text-dark animate-fade-in pb-24">
        <header className="px-4 sm:px-5 pt-10 pb-4 max-w-[45rem] mx-auto w-full sticky top-0 z-50 bg-[#FAFAFA]/90 backdrop-blur-md">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setIsMenuOpen(true)}
              className="p-2.5 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer"
              title="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-center flex-1 mx-4 min-w-0">
              <div className="flex items-center justify-center gap-2">
                <h1 className="text-lg font-black text-gray-900 truncate">
                  {sprint.title}
                </h1>
                {currentRunNumber > 1 && (
                  <span className="text-[8px] font-black bg-purple-50 text-purple-700 px-2 py-0.5 rounded uppercase tracking-widest border border-purple-100 shrink-0">
                    Run {currentRunNumber}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isPreview && (
                <button
                  type="button"
                  onClick={handleExitPreview}
                  className="w-10 h-10 bg-white border border-gray-100 hover:bg-gray-50 text-gray-700 hover:text-gray-950 rounded-2xl shadow-sm active:scale-95 transition-all cursor-pointer flex items-center justify-center shrink-0"
                  title="Exit Preview"
                  aria-label="Exit Preview"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              {isCoachReview && (
                <button
                  type="button"
                  onClick={handleExitCoachReview}
                  className="h-10 px-3 bg-white border border-gray-100 hover:bg-gray-50 text-gray-700 hover:text-gray-950 rounded-2xl shadow-sm active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5 text-xs font-black uppercase tracking-wider whitespace-nowrap shrink-0"
                  title="Back to Participant Review"
                  aria-label="Back to Participant Review"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Back</span>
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
        </header>

        <div className="px-4 sm:px-5 max-w-[45rem] mx-auto w-full space-y-6 mt-4">
          <div className="flex overflow-x-auto gap-4 pb-4 no-scrollbar scroll-smooth px-1">
            {Array.from({ length: sprint.duration }, (_, i) => i + 1).map(
              (day) => {
                const isActive = viewingDay === day;
                const prog = enrollment.progress?.find((p) => p.day === day);
                const isCompleted = prog?.completed;

                const firstIncomplete =
                  enrollment.progress?.find((p) => !p.completed)?.day ||
                  sprint.duration;
                const isDisabled = isPreview
                  ? false
                  : enrollment.status === "completed"
                  ? false
                  : isCoachReview
                  ? (day > firstIncomplete && !isCompleted)
                  : (day > firstIncomplete);

                return (
                  <button
                    key={day}
                    disabled={isDisabled}
                    onClick={() => {
                      saveParticipantInputImmediately(taskInputs);
                      setViewingDay(day);
                    }}
                    className={`flex-shrink-0 w-20 h-20 rounded-[1.5rem] flex flex-col items-center justify-center relative transition-all duration-300 active:scale-95 ${
                      isActive
                        ? "bg-[#0E7850] text-white shadow-xl shadow-primary/20 scale-105"
                        : isDisabled
                          ? "bg-[#F3F4F6] text-gray-200 cursor-not-allowed opacity-50"
                          : "bg-[#F3F4F6] text-gray-400"
                    }`}
                  >
                    {isCompleted && (
                      <div
                        className={`absolute top-3 right-3 w-2 h-2 rounded-full ${isActive ? "bg-white" : "bg-[#0E7850]"}`}
                      ></div>
                    )}
                    <span
                      className={`text-[8px] font-black uppercase tracking-widest ${isActive ? "text-white/60" : "text-gray-300"}`}
                    >
                      Move
                    </span>
                    <span className="text-3xl font-black leading-none">
                      {day}
                    </span>
                  </button>
                );
              },
            )}
          </div>

          <div
            className={`rounded-3xl transition-all duration-500 ${dayLockDetails.isLocked || enrollment.status === "queued" ? "bg-transparent border-none shadow-none min-h-[70vh] animate-slide-up relative overflow-hidden" : "space-y-6 w-full"}`}
          >
            {enrollment.status === "queued" ? (
              <div className="flex flex-col items-center justify-center text-center p-8 animate-fade-in min-h-[60vh] w-full">
                <h2 className="text-3xl font-black text-gray-900 tracking-tighter mb-4">
                  In the Queue.
                </h2>
                <p className="text-base text-gray-600 font-medium mb-12 max-w-md leading-relaxed">
                  You have an active sprint running. This journey will
                  automatically unlock once your current focus is complete.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 w-full max-w-md">
                  <button
                    onClick={() => (isCoachReview ? handleExitCoachReview() : navigate("/dashboard"))}
                    className="w-full sm:w-auto px-8 py-4 bg-primary text-white rounded-[2rem] text-[10px] font-black uppercase tracking-[0.3em] shadow-2xl shadow-primary/20 active:scale-95 transition-all hover:scale-[1.02] cursor-pointer"
                  >
                    {isCoachReview ? "Back to Review" : "Return to Active Focus"}
                  </button>
                  {!isCoachReview && (
                    <button
                      type="button"
                      onClick={() => setIsActivateModalOpen(true)}
                      className="w-full sm:w-auto px-8 py-4 bg-emerald-50 text-[#0E7850] hover:bg-emerald-100 border border-emerald-200 rounded-[2rem] text-[10px] font-black uppercase tracking-[0.2em] shadow-sm active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#0E7850]" />
                      <span>Activate this Sprint</span>
                    </button>
                  )}
                </div>
              </div>
            ) : dayLockDetails.isLocked ? (
              <div className="flex flex-col items-center justify-center text-center p-8 animate-fade-in min-h-[60vh] w-full">
                <div className="p-10 bg-white rounded-[3rem] border border-gray-100 shadow-xl shadow-gray-200/50 w-full max-w-sm flex flex-col items-center">
                  <div className="w-14 h-14 bg-[#0E7850]/10 text-[#0E7850] rounded-2xl flex items-center justify-center mb-5">
                    <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </div>
                  <h2 className="text-2xl font-black text-gray-900 tracking-tight mb-2">
                    Access Locked
                  </h2>
                  <p className="text-base text-gray-600 font-medium mb-8 leading-relaxed">
                    {dayLockDetails.reason || "Complete previous move first."}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (dayLockDetails.requiresPayment) {
                        setIsPreviewPaymentModalOpen(true);
                        return;
                      }
                      const firstIncomplete = enrollment.progress?.find((p) => !p.completed)?.day || 1;
                      setViewingDay(firstIncomplete);
                    }}
                    className="w-full py-4 bg-[#0E7850] text-white rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-[#0b5d3e] transition-all shadow-lg shadow-[#0E7850]/20 active:scale-95 cursor-pointer"
                  >
                    {dayLockDetails.requiresPayment ? `Unlock Move ${viewingDay} & Continue` : "Go to Active Move"}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="animate-fade-in space-y-6 w-full">
                  <div className="space-y-2 text-left animate-slide-up">
                    <SectionHeading>Move's Insight</SectionHeading>
                    <div className="text-gray-700 font-medium text-lg leading-[1.6] max-w-[60ch]">
                      <FormattedText text={dayContent?.lessonText || ""} />
                    </div>
                  </div>

                  <div className="space-y-6 w-full animate-slide-up relative overflow-hidden">
                    <div className="space-y-6">
                    {(() => {
                      const activeFullBleed = isFullBleed || (sprintMode === 'guided' && guidedStage === 'action');
                      const taskUI = (
                        <>
                          {dayContent?.taskPrompts &&
                          dayContent.taskPrompts.length > 1 ? (
                            <AnimatePresence mode="wait">
                              {dayContent.taskPrompts.map((prompt: string, i: number) => {
                                if (i !== activeTaskIndex) return null;

                                const isPrereqEnabled = !!dayContent?.taskPrerequisiteEnabled?.[i];
                                let prereqConfig = dayContent?.taskPrerequisiteConfigs?.[i];
                                if (isPrereqEnabled && !prereqConfig) {
                                  const receiveTokens = extractRequiredReceiveMetadataFromStep(dayContent, i, user, taskInputs, sprint?.dailyContent, enrollment?.progress);
                                  if (receiveTokens.length > 0) {
                                    prereqConfig = findMetadataSourceStepAcrossSprints(receiveTokens[0].fieldKey, [sprint, ...allCatalogSprints].filter(Boolean));
                                  }
                                }
                                const hasPrereq = isPrereqEnabled && prereqConfig && prereqConfig.fieldKey;
                                const existingVal = hasPrereq ? (localCompletedPrereqs[prereqConfig.fieldKey] || resolveUserMetadataValue(prereqConfig.fieldKey, user, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress)) : '';
                                const needsPrereq = hasPrereq && (!existingVal || !existingVal.trim()) && !dayProgress?.completed;

                                if (needsPrereq && prereqConfig) {
                                  return renderPrerequisiteStep(prereqConfig, activeFullBleed, i);
                                }

                                const baseVerIdx = resolveStepVersionIndex(i, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress);
                                const effectiveInputType = getStepInputType(dayContent, i, taskInputs, sprint?.dailyContent, enrollment?.progress);
                                const isLinkedTextOnly = dayContent?.taskSpread?.[i] !== true && (!effectiveInputType || effectiveInputType === "text") && !isMultiTextStep(i) && getLinkedTagsForStep(i).length > 0;
                                const isLinkedTagsMulti = isLinkedTagsStep(i);
                                const stepVerIdx = (isLinkedTextOnly || isLinkedTagsMulti) ? (activeTextTagIndexMap[i] || 0) : baseVerIdx;
                                const effectivePrompt = getStepVersionValue(prompt, stepVerIdx);
                                const effectivePollOptions = getStepPollOptions(dayContent, i, taskInputs, sprint?.dailyContent, enrollment?.progress);
                                const rawFootnote = dayContent?.taskFootnotes?.[i];
                                const effectiveFootnote = getStepVersionValue(rawFootnote, stepVerIdx, '');

                                return (
                                  <motion.div
                              key={i}
                              initial={{ opacity: 0, x: 12 }}
                              animate={{ opacity: 1, x: 0 }}
                              exit={{ opacity: 0, x: -12 }}
                              transition={{ duration: 0.2, ease: "easeInOut" }}
                              className={activeFullBleed 
                                ? "w-full min-h-full bg-white dark:bg-zinc-900 px-4 sm:px-12 md:px-20 lg:px-24 py-12 md:py-20 text-left flex flex-col relative !transition-none" 
                                : "px-4 sm:px-6 py-5 sm:py-6 bg-primary/5 rounded-2xl border border-primary/10 relative group text-left !transition-none"
                              }
                            >
                              {/* Header & Back/Focus Bar in Top */}
                              <div className="absolute top-6 left-6 sm:left-12 right-6 sm:right-12 z-55 flex items-center justify-between pointer-events-none">
                                <div></div>

                                <div className="pointer-events-auto flex items-center gap-2">
                                  {sprintMode === "guided" ? (
                                    <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0E7850]/10 text-[#0E7850] rounded-full text-[10px] font-black uppercase tracking-widest border border-[#0E7850]/20">
                                      <Sparkles className="w-3 h-3" />
                                      Guided Mode
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setIsFullBleed(!isFullBleed);
                                      }}
                                      className="p-1.5 rounded-lg bg-white hover:bg-gray-50 text-gray-500 hover:text-primary border border-gray-200 shadow-sm !transition-all !duration-75 cursor-pointer flex items-center justify-center active:scale-95"
                                      title={isFullBleed ? "Exit Full-bleed" : "Full-bleed Focus"}
                                    >
                                      {isFullBleed ? (
                                        <Minimize2 className="h-3 w-3" />
                                      ) : (
                                        <Maximize2 className="h-2.5 w-2.5" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className={activeFullBleed ? "w-full max-w-7xl mx-auto space-y-8 flex flex-col relative text-lg sm:text-xl" : "relative z-10"}>
                                <SectionHeading 
                                  showDot={!dayProgress?.completed}
                                  className={activeFullBleed ? "text-xs sm:text-sm tracking-[0.3em]" : "text-[8px]"}
                                >
                                  Action Step {getVisibleStepIndexOrder(i)}
                                </SectionHeading>

                              <ExploreFurtherPrompt
                                rawPrompt={effectivePrompt}
                                formatText={(seg) => formatInterpolatedText(seg, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress, participantSubject)}
                                boldQuestions
                                isFullBleed={activeFullBleed}
                                resetKey={`${dayContent?.day ?? 0}-${i}-${stepVerIdx}`}
                                wrapperClassName={`text-gray-950 leading-tight ${effectiveInputType === "none" ? (activeFullBleed ? 'text-xl sm:text-2xl md:text-3xl leading-[1.5]' : 'text-lg sm:text-xl md:text-2xl leading-relaxed') : (activeFullBleed ? 'text-[18px]' : 'text-[18px] leading-relaxed')} ${dayContent?.taskFootnotes?.[i] ? 'mb-3' : 'mb-6'}`}
                                className={effectiveInputType === "none" ? (activeFullBleed ? "text-xl sm:text-2xl md:text-3xl leading-[1.5] text-gray-950" : "text-lg sm:text-xl md:text-2xl leading-relaxed text-gray-950") : "text-[18px] leading-relaxed text-gray-950"}
                              />

                              {effectiveFootnote && (
                                <div className="mb-6 flex flex-col gap-4">
                                  <div className={`text-left text-emerald-600 font-bold leading-relaxed animate-fade-in text-xs`}>
                                    <FormattedText className="text-xs font-bold text-emerald-600" text={formatInterpolatedText(effectiveFootnote, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress, participantSubject)} />
                                  </div>
                                </div>
                              )}
                              {(() => {
                                const resolvedHint = resolveTaskHintForUser(dayContent?.taskHints?.[i], i, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress);
                                const isAskAiEnabled = Boolean(
                                  (dayContent?.taskAskAis?.[i] !== undefined && dayContent?.taskAskAis?.[i] !== null) ||
                                  (dayContent?.taskAskAi?.[i] !== undefined && dayContent?.taskAskAi?.[i] !== null)
                                );
                                const rawResearchPrompt = dayContent?.taskResearchPrompts?.[i];
                                const isResearchEnabled = rawResearchPrompt !== undefined && rawResearchPrompt !== null;
                                const researchVersionIdx = resolveStepVersionIndex(i, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress);
                                const versionedResearchPrompt = isResearchEnabled
                                  ? getStepVersionValue(String(rawResearchPrompt), researchVersionIdx, "")
                                  : "";
                                const resolvedResearchPrompt = versionedResearchPrompt
                                  ? formatInterpolatedText(versionedResearchPrompt, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress, participantSubject)
                                  : "";
                                const hasCopyableResearchPrompt = isResearchEnabled && resolvedResearchPrompt.trim().length > 0;
                                if (!resolvedHint && !isAskAiEnabled && !hasCopyableResearchPrompt) return null;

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
                                          className={`flex items-center gap-1.5 ${isFullBleed ? 'px-3 py-1.5 rounded-lg text-xs font-black' : 'px-2 py-1 rounded-md text-[10px] font-extrabold'} uppercase tracking-widest transition-all ${revealedHints[i] ? "bg-amber-100 text-amber-700" : "bg-gray-100 text-gray-400 hover:text-primary hover:bg-primary/5"}`}
                                        >
                                          <svg
                                            className={`${isFullBleed ? 'w-3.5 h-3.5' : 'w-3 h-3'} transition-transform duration-300 ${revealedHints[i] ? "rotate-180" : ""}`}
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

                                      <div className="flex items-center gap-2 ml-auto flex-wrap justify-end">
                                        {hasCopyableResearchPrompt && (
                                          <button
                                            type="button"
                                            onClick={() => handleCopyResearchPrompt(i, resolvedResearchPrompt)}
                                            className={`inline-flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer active:scale-95 px-2.5 py-1 rounded-lg border shadow-xs ${
                                              copiedResearchStepIndex === i
                                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50"
                                                : "text-sky-700 dark:text-sky-300 hover:text-sky-800 dark:hover:text-sky-200 hover:bg-sky-50 dark:hover:bg-sky-950/40 border-sky-200/70 dark:border-sky-800/50 bg-white/80 dark:bg-zinc-900/80"
                                            }`}
                                            title="Copy Research Prompt"
                                          >
                                            {copiedResearchStepIndex === i ? (
                                              <>
                                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                                <span>Copied</span>
                                              </>
                                            ) : (
                                              <>
                                                <Copy className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                                                <span>Copy Research Prompt</span>
                                              </>
                                            )}
                                          </button>
                                        )}

                                        {/* Ask AI Text Button - Only if coach configured Ask AI for this step */}
                                        {isAskAiEnabled && (
                                          <button
                                            type="button"
                                            onClick={() => handleOpenAiResearch(i)}
                                            className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 transition-all cursor-pointer active:scale-95 px-2.5 py-1 rounded-lg hover:bg-purple-50 dark:hover:bg-purple-950/40 border border-purple-200/60 dark:border-purple-800/50 bg-white/80 dark:bg-zinc-900/80 shadow-xs"
                                            title="Ask AI"
                                          >
                                            <Sparkles className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                                            <span>Ask AI</span>
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {resolvedHint && revealedHints[i] && (
                                      <div className={`mt-3 ${isFullBleed ? 'p-4 rounded-xl text-xs font-medium' : 'p-3 rounded-lg text-xs font-medium'} bg-amber-50/50 border border-amber-100/70 text-amber-900/90 animate-fade-in leading-relaxed italic`}>
                                        <FormattedText
                                          className="text-xs font-medium italic text-amber-900/90"
                                          text={resolvedHint}
                                        />
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                              {!dayProgress?.completed &&
                                (effectiveInputType === "tags" ? (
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
                                            {/* Straight line of tags */}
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
                                                    className={`px-3.5 py-2 text-xs sm:text-sm font-black rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                                                      isSel
                                                        ? "bg-primary text-white border-primary shadow-sm ring-2 ring-primary/25"
                                                        : "bg-white dark:bg-zinc-800 text-gray-700 dark:text-zinc-300 border-gray-200 dark:border-zinc-700 hover:bg-gray-50"
                                                    }`}
                                                  >
                                                    <span>{tag}</span>
                                                    {!isSel && hasEntry && (
                                                      <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                                    )}
                                                  </button>
                                                );
                                              })}
                                            </div>

                                            {/* Unique tag input for the clicked tag */}
                                            <div className="space-y-2 pt-2 border-t border-gray-100">
                                              <div className="flex items-center gap-1.5 text-xs font-black text-gray-500 uppercase tracking-wider">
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
                                                    saveParticipantInputImmediately(taskInputs);
                                                    setActiveTaskIndex(getNextVisibleStepIndex(i));
                                                  } else if (isProofMet) {
                                                    handleFinishDay();
                                                  }
                                                }}
                                                placeholder="One answer at a time, press Enter."
                                                isFullBleed={isFullBleed}
                                              />
                                            </div>
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  ) : (
                                    <div className="space-y-2.5">
                                      {dayContent?.taskSpread?.[i] === true && (
                                        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                          <Tag className="w-3.5 h-3.5 shrink-0" />
                                          <span>Tag Input · Add, edit, or remove tags</span>
                                        </div>
                                      )}
                                      <TagInput
                                        value={taskInputs[i]}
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
                                              saveParticipantInputImmediately(taskInputs);
                                              setActiveTaskIndex(getNextVisibleStepIndex(i));
                                            } else if (isProofMet) {
                                              handleFinishDay();
                                            }
                                          }
                                        }}
                                        placeholder="One answer at a time, press Enter."
                                        isFullBleed={isFullBleed}
                                      />
                                    </div>
                                  )
                                ) : effectiveInputType === "note" ? (
                                  <div className="space-y-4 animate-fade-in text-left">
                                    <div className={`${isFullBleed ? 'p-6 rounded-2xl gap-4' : 'p-4 rounded-2xl gap-3'} bg-emerald-500/10 border border-emerald-500/15 flex items-center`}>
                                      <div className={`${isFullBleed ? 'w-12 h-12' : 'w-10 h-10'} rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0`}>
                                        <svg className={isFullBleed ? "w-6 h-6" : "w-5 h-5"} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                                      </div>
                                      <div>
                                        <p className={`${isFullBleed ? 'text-sm sm:text-base' : 'text-xs'} font-black text-emerald-800 uppercase tracking-widest`}>Informational Step Completed</p>
                                        <p className={`${isFullBleed ? 'text-sm sm:text-base' : 'text-xs'} text-emerald-700 font-semibold`}>Review the notes above and click Next to continue.</p>
                                      </div>
                                    </div>
                                  </div>
                                ) : effectiveInputType ===
                                  "poll" ? (
                                  <div className="space-y-3">
                                    {/* AI Think & Suggest Options Banner - shown when Ask AI is configured for this step */}
                                    {Boolean(
                                      (dayContent?.taskAskAis?.[i] !== undefined && dayContent?.taskAskAis?.[i] !== null) ||
                                      (dayContent?.taskAskAi?.[i] !== undefined && dayContent?.taskAskAi?.[i] !== null)
                                    ) && (
                                      <div className="flex items-center justify-between p-3 sm:p-3.5 bg-gradient-to-r from-purple-50 via-indigo-50/60 to-purple-50 dark:from-purple-950/40 dark:via-indigo-950/30 dark:to-purple-950/40 rounded-2xl border border-purple-200/70 dark:border-purple-800/50 mb-3 text-left shadow-xs">
                                        <div className="flex items-center gap-2.5 min-w-0 pr-2">
                                          <div className="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                                            <Sparkles className="w-4 h-4" />
                                          </div>
                                          <div className="min-w-0">
                                            <p className="text-xs sm:text-sm font-black text-purple-950 dark:text-purple-100 truncate">
                                              Let AI think through this question
                                            </p>
                                            <p className="text-[11px] text-purple-700 dark:text-purple-300 font-medium line-clamp-1">
                                              Deep strategic thinking & up to 10 options you can pick from
                                            </p>
                                          </div>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => handleOpenAiResearch(i)}
                                          className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black shrink-0 transition-all active:scale-95 cursor-pointer shadow-xs flex items-center gap-1.5"
                                        >
                                          <Lightbulb className="w-3.5 h-3.5 text-yellow-300" />
                                          <span>Think & Options</span>
                                        </button>
                                      </div>
                                    )}
                                    {(() => {
                                      let pollOptions: string[] = [];
                                      let customOptions: string[] = [];
                                      const optsStr = effectivePollOptions || dayContent?.taskPollOptions?.[i] || "[]";
                                      try {
                                        customOptions = JSON.parse(optsStr);
                                      } catch (e) {
                                        try {
                                          customOptions = JSON.parse(dayContent?.taskPollOptions?.[i] || "[]");
                                        } catch (err) {}
                                      }
                                      if (!Array.isArray(customOptions)) customOptions = [];
                                      customOptions = customOptions.filter(Boolean);

                                      // Metadata Setting: If enabled and set to receive, display participant's saved metadata value as a poll option
                                      const isMetadataEnabled = !!dayContent?.taskMetadataEnabled?.[i];
                                      const metadataConfig = dayContent?.taskMetadataConfigs?.[i];
                                      let receivedMetadataOpt: string | null = null;
                                      if (isMetadataEnabled && (metadataConfig?.mode === 'receive' || !metadataConfig?.mode)) {
                                        const attrKey = metadataConfig?.attribute || 'primary_goal';
                                        const val = resolveUserMetadataValue(
                                          attrKey,
                                          user,
                                          dayContent,
                                          taskInputs,
                                          sprint?.dailyContent,
                                          enrollment?.progress
                                        );
                                        if (val && typeof val === 'string' && val.trim().length > 0) {
                                          receivedMetadataOpt = val.trim();
                                        }
                                      }

                                      // If Tag Note is ON, it does NOT receive tags. The poll acts like standard default.
                                      // Always merge the dynamic tags from previous steps as choices, regardless of Tag Note active state
                                      const linkedTags = getLinkedTagsForStep(i);
                                      let mergedPollOptions = [...linkedTags, ...customOptions];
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
                                          isMultiSelect={!!dayContent.taskPollMultiSelect?.[i]}
                                          isArrange={!!dayContent.taskPollArrange?.[i]}
                                          isEditable={!!dayContent.taskPollEditable?.[i]}
                                          isAddTagEnabled={!!dayContent.taskPollAddTag?.[i]}
                                          isLabelEnabled={!!dayContent.taskPollLabelEnabled?.[i]}
                                          labelOptions={getStepPollLabelOptions(dayContent, i, true)}
                                          isFullBleed={isFullBleed}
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
                                        className={`w-full ${isFullBleed ? 'p-5 sm:p-6 rounded-2xl' : 'p-4 rounded-2xl'} border flex items-center justify-between transition-all duration-200 shadow-sm cursor-pointer ${taskInputs[i] === "Completed" ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-950" : "bg-white border-primary/10 hover:border-primary/20 text-gray-700 hover:bg-gray-50/50"}`}
                                      >
                                        <div className="flex items-center gap-3.5">
                                          <div className={`${isFullBleed ? 'w-7 h-7 rounded-xl border-2' : 'w-5 h-5 rounded-lg border-2'} flex items-center justify-center shrink-0 transition-all ${taskInputs[i] === "Completed" ? "border-emerald-500 bg-emerald-500 text-white" : "border-gray-300 bg-white"}`}>
                                            {taskInputs[i] === "Completed" && (
                                              <svg className={isFullBleed ? "w-4 h-4" : "w-3 h-3"} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3.5}>
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                              </svg>
                                            )}
                                          </div>
                                          <span className={`${isFullBleed ? 'text-base sm:text-lg md:text-xl font-bold' : 'text-sm font-bold'} tracking-wide`}>
                                            {taskInputs[i] === "Completed" ? "Completed & Verified!" : "Mark as Completed"}
                                          </span>
                                        </div>
                                        {taskInputs[i] === "Completed" && (
                                          <span className={`${isFullBleed ? 'text-xs px-3.5 py-1 font-black' : 'text-[9px] px-2.5 py-0.5 font-black'} text-emerald-600 bg-emerald-100 rounded-full uppercase tracking-widest shrink-0`}>
                                            DONE
                                          </span>
                                        )}
                                      </button>
                                    </div>
                                  ) : effectiveInputType === "none" ? null : effectiveInputType === "dual" ? (
                                    <div className="space-y-4 animate-fade-in text-left">
                                      {(() => {
                                        let pollOptions: string[] = [];
                                        let customOptions: string[] = [];
                                        const optsStr = effectivePollOptions || dayContent?.taskPollOptions?.[i] || "[]";
                                        try {
                                          customOptions = JSON.parse(optsStr);
                                        } catch (e) {
                                          try {
                                            customOptions = JSON.parse(dayContent?.taskPollOptions?.[i] || "[]");
                                          } catch (err) {}
                                        }
                                        if (!Array.isArray(customOptions)) customOptions = [];
                                        customOptions = customOptions.filter(Boolean);

                                        const linkedTags = getLinkedTagsForStep(i);
                                        pollOptions = Array.from(new Set([...linkedTags, ...customOptions])).filter(Boolean);

                                        const isMultiSelect = !!dayContent.taskPollMultiSelect?.[i];
                                        const dualState = parseDualInputState(taskInputs[i]);
                                        const selectedOpts = dualState.selectedChoices && dualState.selectedChoices.length > 0 
                                          ? dualState.selectedChoices 
                                          : (dualState.choice ? [dualState.choice] : []);

                                        return (
                                          <div className="space-y-4">
                                            {pollOptions.length > 0 && (
                                              <div className="space-y-2">
                                                <p className={`${isFullBleed ? 'text-xs sm:text-sm font-black' : 'text-[10px] font-black'} uppercase text-primary tracking-widest pl-1 flex items-center gap-2`}>
                                                  <span>{isMultiSelect ? '☑️ Select Option(s):' : '🔘 Select an Option:'}</span>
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
                                                            if (selectedOpts.includes(opt)) {
                                                              newSelected = selectedOpts.filter(o => o !== opt);
                                                            } else {
                                                              newSelected = [...selectedOpts, opt];
                                                            }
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
                                                        className={`w-full text-left flex items-center justify-between gap-3 ${isFullBleed ? 'px-5 py-3.5 text-[17px] sm:text-lg' : 'px-4 py-3 text-[15px] sm:text-base'} rounded-2xl font-bold tracking-normal transition-all border cursor-pointer ${
                                                          isSel 
                                                            ? "bg-primary text-white border-primary shadow-sm ring-2 ring-primary/15" 
                                                            : "bg-white border-gray-200 text-gray-800 hover:bg-primary/5 hover:border-primary/40"
                                                        }`}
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
                                                isFullBleed={isFullBleed}
                                                className={`w-full ${isFullBleed ? 'px-5 sm:px-6 py-4 sm:py-5 text-base sm:text-lg md:text-xl rounded-2xl' : 'px-4 py-3 text-base rounded-xl'} bg-white border border-primary/10 font-medium focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all resize-none`}
                                              />
                                            </div>
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  ) : dayContent?.taskSpread?.[i] !== true && isLinkedTextStep(i) && getLinkedTagsForStep(i).length > 0 ? (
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
                                            {/* Straight line of tags */}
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
                                                    className={`px-3.5 py-2 text-xs sm:text-sm font-black rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                                                      isSel
                                                        ? "bg-primary text-white border-primary shadow-sm ring-2 ring-primary/25"
                                                        : "bg-white dark:bg-zinc-800 text-gray-700 dark:text-zinc-300 border-gray-200 dark:border-zinc-700 hover:bg-gray-50"
                                                    }`}
                                                  >
                                                    <span>{tag}</span>
                                                  </button>
                                                );
                                              })}
                                            </div>

                                            {/* Unique text input for the clicked tag */}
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
                                                isFullBleed={isFullBleed}
                                                className={`w-full ${isFullBleed ? "px-5 py-4 text-base sm:text-lg md:text-xl rounded-2xl" : "px-4 py-3 text-sm rounded-xl"} bg-white border border-primary/10 font-medium focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all resize-none`}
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
                                              <span className={`inline-flex items-center gap-1.5 ${isFullBleed ? 'px-3.5 py-1.5 text-sm sm:text-base font-black' : 'px-3 py-1 text-xs sm:text-sm font-black'} uppercase tracking-wider bg-primary/10 text-primary rounded-xl`}>
                                                {field.isLinked ? '🔗' : '📝'} {field.label}
                                              </span>
                                            </div>

                                            {/* S: Signal Tags - Selectable horizontal input (replaces text input) */}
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
                                                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm sm:text-base font-bold transition-all cursor-pointer border ${
                                                        isSelected
                                                          ? 'bg-purple-600 text-white border-purple-600 shadow-sm ring-2 ring-purple-600/30'
                                                          : 'bg-purple-50/80 hover:bg-purple-100 text-purple-800 border-purple-200/80 hover:border-purple-300'
                                                      }`}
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
                                                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm sm:text-base font-bold transition-all cursor-pointer border ${
                                                        isSelected
                                                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm ring-2 ring-indigo-600/30'
                                                          : 'bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 border-indigo-200 hover:border-indigo-300'
                                                      }`}
                                                    >
                                                      🏷️ <span>{cleanTag}</span>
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
                                                isFullBleed={isFullBleed}
                                                className={`w-full ${isFullBleed ? 'px-5 py-4 text-base sm:text-lg md:text-xl rounded-2xl' : 'px-4 py-3 text-base rounded-xl'} bg-white border border-primary/10 font-medium focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all resize-none`}
                                              />
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <div className="space-y-2.5 animate-fade-in">
                                      {dayContent?.taskSpread?.[i] === true && (
                                        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-zinc-400">
                                          <AlignLeft className="w-3.5 h-3.5 text-primary shrink-0" />
                                          <span>Text Input · Edit or expand your response</span>
                                        </div>
                                      )}
                                      <AutoGrowingTextarea
                                        value={dayContent?.taskSpread?.[i] === true ? unwrapArrayToPlainText(taskInputs[i] || "") : (taskInputs[i] || "")}
                                        onChange={(val) => {
                                          const newInputs = [...taskInputs];
                                          newInputs[i] = val;
                                          setTaskInputs(newInputs);
                                        }}
                                        placeholder={dayContent?.taskFills?.[i] 
                                          ? formatInterpolatedText(dayContent.taskFills[i], dayContent, taskInputs, sprint?.dailyContent, undefined, user) 
                                          : "What's on your mind..."}
                                        isFullBleed={isFullBleed}
                                        className={`w-full ${isFullBleed ? 'px-5 sm:px-6 py-4 sm:py-5 text-base sm:text-lg md:text-xl rounded-2xl' : 'px-4 py-3 text-base rounded-xl'} bg-white border border-primary/10 font-medium focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all resize-none`}
                                      />
                                    </div>
                                  ))}
                              {dayProgress?.completed && (
                                <div className={`px-4 py-3 bg-white/50 border border-primary/10 rounded-xl text-base font-bold text-primary italic flex gap-2 overflow-hidden flex-wrap w-full items-center`}>
                                  <svg
                                    className={`${isFullBleed ? 'w-5 h-5' : 'w-4 h-4'} shrink-0`}
                                    fill="currentColor"
                                    viewBox="0 0 20 20"
                                  >
                                    <path
                                      fillRule="evenodd"
                                      d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                      clipRule="evenodd"
                                    />
                                  </svg>
                                  {dayContent.taskPollArrange?.[i] && taskInputs[i]?.startsWith("[") ? (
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
                                          <div key={idx} className="flex flex-col gap-1.5 border-b border-gray-100 pb-2 last:border-0 last:pb-0">
                                            <span className={`inline-flex items-center ${isFullBleed ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[10px]'} font-semibold bg-primary/10 text-primary self-start uppercase tracking-wider rounded-md`}>
                                              🏷️ {tag}
                                            </span>
                                            <div className="flex flex-wrap gap-1.5 pl-1">
                                              {subTags.length > 0 ? subTags.map((st, stIdx) => (
                                                <span
                                                  key={stIdx}
                                                  className={`inline-flex items-center ${isFullBleed ? 'px-3 py-1 text-xs sm:text-sm' : 'px-2 py-0.5 text-xs'} font-semibold bg-emerald-50 border border-emerald-200/80 text-emerald-800 rounded-md`}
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
                                  ) : effectiveInputType === "tags" || effectiveInputType === "poll" || (effectiveInputType !== "text" && effectiveInputType !== "" && effectiveInputType !== "undefined" && taskInputs[i] && taskInputs[i].trim().startsWith("[") && taskInputs[i].trim().endsWith("]"))
                                    ? <PollAnswerSummary value={taskInputs[i] || ""} isFullBleed={isFullBleed} />
                                    : isLinkedTextStep(i) && taskInputs[i]?.startsWith("{") ? (
                                      <div className="space-y-2 w-full text-left font-medium">
                                        {(() => {
                                          try {
                                            const parsed = JSON.parse(taskInputs[i]);
                                            return Object.entries(parsed).map(([tag, ans], idx) => (
                                              <div key={idx} className="flex flex-col gap-1 border-b border-gray-100 pb-2 last:border-0 last:pb-0">
                                                <span className={`inline-flex items-center ${isFullBleed ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[10px]'} font-semibold bg-primary/10 text-primary self-start uppercase tracking-wider rounded-md`}>
                                                  🏷️ {tag}
                                                </span>
                                                <p className={`text-gray-700 font-medium ${isFullBleed ? 'text-base sm:text-lg' : 'text-xs'} pl-1`}>
                                                  {ans as string}
                                                </p>
                                              </div>
                                            ));
                                          } catch (e) {
                                            return taskInputs[i];
                                          }
                                        })()}
                                      </div>
                                    ) : isMultiTextStep(i) && taskInputs[i]?.startsWith("{") ? (
                                      <div className="space-y-2 w-full text-left font-medium animate-fade-in text-left">
                                        {(() => {
                                          try {
                                            const parsed = JSON.parse(taskInputs[i]);
                                            return Object.entries(parsed).map(([lbl, ans], idx) => (
                                              <div key={idx} className="flex flex-col gap-1 border-b border-gray-100 pb-2 last:border-0 last:pb-0 text-left">
                                                <span className={`inline-flex items-center ${isFullBleed ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[10px]'} font-semibold bg-primary/10 text-primary self-start uppercase tracking-wider rounded-md`}>
                                                  📝 {lbl}
                                                </span>
                                                <p className={`text-gray-700 font-medium ${isFullBleed ? 'text-base sm:text-lg' : 'text-xs'} pl-1`}>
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

                              {/* Attached YouTube video after action step input */}
                              {(() => {
                                const configuredVideo = dayContent?.taskVideos?.[i] || (ytConfigs[i]?.added ? ytConfigs[i] : null);
                                if (!configuredVideo || !configuredVideo.url) return null;
                                const hasInput = !!taskInputs[i] && taskInputs[i].trim() !== "" && taskInputs[i] !== "[]";
                                const videoId = extractYouTubeId(configuredVideo.url);

                                if (!videoId) return null;

                                if (hasInput || isPreview) {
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
                                } else {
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
                                }
                              })()}

                              {i === activeTaskIndex && (
                                <div className="mt-6 flex flex-col gap-4 w-full">
                                  <div className="flex justify-between items-center gap-4 w-full">
                                    {getPrevVisibleStepIndex(i) !== -1 ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          saveParticipantInputImmediately(taskInputs);
                                          setActiveTaskIndex(getPrevVisibleStepIndex(i));
                                        }}
                                        className={`${activeFullBleed ? 'px-8 sm:px-10 py-3.5 sm:py-4 rounded-2xl text-sm sm:text-base font-black' : 'px-6 py-2.5 rounded-xl text-xs font-bold'} transition-all bg-white border border-gray-200 text-gray-500 hover:text-primary hover:border-primary/30 active:scale-95`}
                                      >
                                        Back
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          saveParticipantInputImmediately(taskInputs);
                                          if (sprintMode === "guided") {
                                            setGuidedStage("insight");
                                          } else {
                                            setIsFullBleed(false);
                                          }
                                          window.scrollTo({ top: 0, behavior: "smooth" });
                                        }}
                                        className={`${activeFullBleed ? 'px-8 sm:px-10 py-3.5 sm:py-4 rounded-2xl text-sm sm:text-base font-black' : 'px-6 py-2.5 rounded-xl text-xs font-bold'} transition-all bg-white border border-gray-200 text-gray-500 hover:text-primary hover:border-primary/30 active:scale-95`}
                                      >
                                        Back
                                      </button>
                                    )}

                                    {getNextVisibleStepIndex(i) !== -1 ? (
                                      (() => {
                                        const val = taskInputs[i];
                                        const isTags =
                                          effectiveInputType ===
                                          "tags";
                                        const isNote =
                                          effectiveInputType ===
                                          "note";
                                        const isMark =
                                          effectiveInputType ===
                                          "mark";
                                        
                                        const isNone = effectiveInputType === "none";
                                        let stepCompleted = isNote || isNone;
                                        if (isNone || isNote) {
                                          stepCompleted = true;
                                        } else if (isMainActiveForStep(i, dayContent, sprint?.dailyContent)) {
                                          const parsed = parseDualInputState(val);
                                          stepCompleted = Boolean(parsed.choice || (parsed.selectedChoices && parsed.selectedChoices.length > 0) || (parsed.text && parsed.text.trim().length > 0) || (val && val.trim().length > 0));
                                        } else if (isMark) {
                                          stepCompleted = val === "Completed" || val === "Skipped";
                                        } else if (!isNote && !isNone && !!val) {
                                          if (isTags || effectiveInputType === "poll") {
                                            if (isLinkedTagsStep(i)) {
                                              const linkedTags = getLinkedTagsForStep(i);
                                              const parsedAnswers = parseLinkedTagAnswers(val);
                                              stepCompleted = linkedTags.every((t) => hasValidTagList(parsedAnswers[t]));
                                            } else {
                                              const trimmedVal = val.trim();
                                              if (!trimmedVal || trimmedVal === "[]") {
                                                stepCompleted = false;
                                              } else if (trimmedVal.startsWith("{")) {
                                                const parsed = parseDualInputState(trimmedVal);
                                                const hasClassif = Boolean(
                                                  dayContent?.taskPollLabelEnabled?.[i] &&
                                                  parsed.optionLabels &&
                                                  Object.values(parsed.optionLabels).some(Boolean)
                                                );
                                                const hasEdits = Boolean(
                                                  dayContent?.taskPollEditable?.[i] &&
                                                  parsed.optionEdits &&
                                                  Object.values(parsed.optionEdits).some(Boolean)
                                                );
                                                stepCompleted = Boolean(
                                                  (!dayContent?.taskPollEditable?.[i] && ((parsed.selectedChoices && parsed.selectedChoices.length > 0) || parsed.choice)) ||
                                                  hasClassif ||
                                                  hasEdits
                                                );
                                              } else {
                                                stepCompleted = true;
                                              }
                                            }
                                          } else if (dayContent?.taskSpread?.[i] !== true && isLinkedTextStep(i)) {
                                            const tags = getLinkedTagsForStep(i);
                                            if (tags.length > 0) {
                                              try {
                                                if (val.startsWith("{")) {
                                                  const parsed = JSON.parse(val);
                                                  stepCompleted = tags.every(t => parsed[t] && parsed[t].trim().length > 0);
                                                } else {
                                                  stepCompleted = false;
                                                }
                                              } catch (e) {
                                                stepCompleted = false;
                                              }
                                            } else {
                                              stepCompleted = val.trim().length > 0;
                                            }
                                          } else {
                                            stepCompleted = val.trim().length > 0;
                                          }
                                        }

                                        const isValid =
                                          !!dayProgress?.completed || stepCompleted;
                                        return (
                                            <div className="flex items-center gap-2">
                                              {isSprintViewNoteEnabled && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleOpenExpressNote(i)}
                                                  className={`${activeFullBleed ? "p-3.5 sm:p-4 rounded-2xl" : "p-2.5 rounded-xl"} transition-all bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 cursor-pointer active:scale-95 shadow-xs flex items-center justify-center shrink-0`}
                                                  title="Note"
                                                  aria-label="Note"
                                                >
                                                  <StickyNote className={activeFullBleed ? "w-5 h-5" : "w-4 h-4"} />
                                                </button>
                                              )}
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  { saveParticipantInputImmediately(taskInputs); setActiveTaskIndex(getNextVisibleStepIndex(i)); }
                                                }
                                                disabled={!isValid}
                                                className={`${activeFullBleed ? 'px-8 sm:px-10 py-3.5 sm:py-4 rounded-2xl text-sm sm:text-base font-black' : 'px-6 py-2.5 rounded-xl text-xs font-bold'} transition-all ${isValid ? "bg-primary text-white hover:shadow-lg hover:shadow-primary/20 cursor-pointer active:scale-95" : "bg-gray-100 text-gray-400 cursor-not-allowed"}`}
                                              >
                                                Next
                                              </button>
                                            </div>
                                        );
                                      })()
                                    ) : (
                                      (() => {
                                        if (dayProgress?.completed || enrollment?.status === "completed") {
                                          if (viewingDay < (sprint?.duration || 0)) {
                                            return (
                                              <div className="flex items-center gap-2">
                                                {isSprintViewNoteEnabled && (
                                                  <button
                                                    type="button"
                                                    onClick={() => handleOpenExpressNote(i)}
                                                    className={`${activeFullBleed ? "p-3.5 sm:p-4 rounded-2xl" : "p-2.5 rounded-xl"} transition-all bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 cursor-pointer active:scale-95 shadow-xs flex items-center justify-center shrink-0`}
                                                    title="Note"
                                                    aria-label="Note"
                                                  >
                                                    <StickyNote className={activeFullBleed ? "w-5 h-5" : "w-4 h-4"} />
                                                  </button>
                                                )}

                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    saveParticipantInputImmediately(taskInputs);
                                                    setViewingDay(viewingDay + 1);
                                                    setActiveTaskIndex(0);
                                                    setGuidedStage("insight");
                                                  }}
                                                  className={`${activeFullBleed ? 'px-8 sm:px-10 py-3.5 sm:py-4 rounded-2xl text-sm sm:text-base font-black' : 'px-6 py-2.5 rounded-xl text-xs font-bold'} transition-all bg-[#0E7850] text-white hover:shadow-lg hover:shadow-[#0E7850]/20 cursor-pointer active:scale-95`}
                                                >
                                                  Continue to Move {viewingDay + 1}
                                                </button>
                                              </div>
                                            );
                                          } else {
                                            return (
                                              <div className="flex items-center gap-2">
                                                {isSprintViewNoteEnabled && (
                                                  <button
                                                    type="button"
                                                    onClick={() => handleOpenExpressNote(i)}
                                                    className={`${activeFullBleed ? "p-3.5 sm:p-4 rounded-2xl" : "p-2.5 rounded-xl"} transition-all bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 cursor-pointer active:scale-95 shadow-xs flex items-center justify-center shrink-0`}
                                                    title="Note"
                                                    aria-label="Note"
                                                  >
                                                    <StickyNote className={activeFullBleed ? "w-5 h-5" : "w-4 h-4"} />
                                                  </button>
                                                )}
                                                <div className={`${activeFullBleed ? 'px-8 sm:px-10 py-3.5 sm:py-4 text-sm sm:text-base font-black' : 'px-6 py-2.5 text-xs font-bold'} text-emerald-600 dark:text-emerald-400 font-bold`}>
                                                  Move Complete
                                                </div>
                                              </div>
                                            );
                                          }
                                        } else {
                                          return (
                                            <div className="flex items-center gap-2">
                                              {isSprintViewNoteEnabled && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleOpenExpressNote(i)}
                                                  className={`${activeFullBleed ? "p-3.5 sm:p-4 rounded-2xl" : "p-2.5 rounded-xl"} transition-all bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 cursor-pointer active:scale-95 shadow-xs flex items-center justify-center shrink-0`}
                                                  title="Note"
                                                  aria-label="Note"
                                                >
                                                  <StickyNote className={activeFullBleed ? "w-5 h-5" : "w-4 h-4"} />
                                                </button>
                                              )}
                                              <button
                                                type="button"
                                                onClick={handleFinishDay}
                                                disabled={isSubmitting || !isProofMet}
                                                className={`${activeFullBleed ? 'px-8 sm:px-10 py-3.5 sm:py-4 rounded-2xl text-sm sm:text-base font-black' : 'px-6 py-2.5 rounded-xl text-xs font-bold'} transition-all ${isProofMet ? "bg-[#159E5B] text-white hover:shadow-lg hover:shadow-emerald-500/20 cursor-pointer active:scale-95" : "bg-gray-100 text-gray-400 cursor-not-allowed"}`}
                                              >
                                                {isSubmitting ? "Submitting..." : "Submit Task"}
                                              </button>
                                            </div>
                                          );
                                        }
                                      })()
                                    )}
                                  </div>

                                  {/* Pagination indicator below Back and Next, flowing with the page */}
                                  {dayContent?.taskPrompts &&
                                    dayContent.taskPrompts.length > 1 && (
                                      <div className="flex justify-center items-center gap-2 mt-2 w-full">
                                        {dayContent.taskPrompts.map((_: string, idx: number) => {
                                          if (!isStepVisible(idx)) return null;
                                          return (
                                            <button
                                              type="button"
                                              key={idx}
                                              onClick={() => {
                                                if (
                                                  dayProgress?.completed ||
                                                  idx < activeTaskIndex ||
                                                  idx === activeTaskIndex
                                                ) {
                                                  saveParticipantInputImmediately(taskInputs);
                                                  setActiveTaskIndex(idx);
                                                }
                                              }}
                                              className={`h-1.5 rounded-full transition-all duration-300 ${dayProgress?.completed || idx < activeTaskIndex ? "cursor-pointer" : "cursor-not-allowed"} ${idx === activeTaskIndex ? "w-10 bg-primary" : idx < activeTaskIndex ? "w-2.5 bg-primary/55 hover:bg-primary/75" : dayProgress?.completed ? "w-2.5 bg-primary/55 hover:bg-primary/75" : "w-2.5 bg-gray-300 dark:bg-zinc-600"}`}
                                            />
                                          );
                                        })}
                                      </div>
                                    )}


                                </div>
                              )}
                            </div>
                          </motion.div>
                        );
                      })}
                      </AnimatePresence>
                    ) : (() => {
                      const isPrereqEnabled = !!dayContent?.taskPrerequisiteEnabled?.[0];
                      let prereqConfig = dayContent?.taskPrerequisiteConfigs?.[0];
                      if (isPrereqEnabled && !prereqConfig) {
                        const receiveTokens = extractRequiredReceiveMetadataFromStep(dayContent, 0, user, taskInputs, sprint?.dailyContent, enrollment?.progress);
                        if (receiveTokens.length > 0) {
                          prereqConfig = findMetadataSourceStepAcrossSprints(receiveTokens[0].fieldKey, [sprint, ...allCatalogSprints].filter(Boolean));
                        }
                      }
                      const hasPrereq = isPrereqEnabled && prereqConfig && prereqConfig.fieldKey;
                      const existingVal = hasPrereq ? (localCompletedPrereqs[prereqConfig.fieldKey] || resolveUserMetadataValue(prereqConfig.fieldKey, user, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress)) : '';
                      const needsPrereq = hasPrereq && (!existingVal || !existingVal.trim()) && !dayProgress?.completed;

                      if (needsPrereq && prereqConfig) {
                        return renderPrerequisiteStep(prereqConfig, activeFullBleed, 0);
                      }

                      return (
                        <div 
                          className={activeFullBleed 
                            ? "w-full min-h-full bg-white dark:bg-zinc-900 px-4 sm:px-12 md:px-20 lg:px-24 py-12 md:py-20 text-left flex flex-col relative !transition-none" 
                            : "px-4 sm:px-6 py-5 sm:py-6 bg-primary/5 rounded-2xl border border-primary/10 relative group text-left !transition-none"
                          }
                        >
                        {/* Header & Back/Focus Bar in Top */}
                        <div className="absolute top-4 sm:top-6 left-4 sm:left-12 right-4 sm:right-12 z-55 flex items-center justify-between pointer-events-none">
                          <div></div>

                          <div className="pointer-events-auto flex items-center gap-2">
                            {sprintMode === "guided" && (
                              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0E7850]/10 text-[#0E7850] rounded-full text-[10px] font-black uppercase tracking-widest border border-[#0E7850]/20">
                                <Sparkles className="w-3 h-3" />
                                Guided Mode
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                if (sprintMode === "guided") {
                                  setGuidedStage("insight");
                                } else {
                                  setIsFullBleed(!isFullBleed);
                                }
                              }}
                              className="p-1.5 rounded-lg bg-white hover:bg-gray-50 text-gray-500 hover:text-primary border border-gray-200 shadow-sm !transition-all !duration-75 cursor-pointer flex items-center justify-center active:scale-95"
                              title={isFullBleed ? "Exit Full-bleed" : "Full-bleed Focus"}
                            >
                              {isFullBleed ? (
                                <Minimize2 className="h-3 w-3" />
                              ) : (
                                <Maximize2 className="h-2.5 w-2.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className={activeFullBleed ? "w-full max-w-7xl mx-auto space-y-8 flex flex-col relative text-lg sm:text-xl" : "relative z-10"}>
                          <SectionHeading 
                            showDot={!dayProgress?.completed}
                            className={activeFullBleed ? "text-xs sm:text-sm tracking-[0.3em]" : "text-[8px]"}
                          >
                            {activeFullBleed ? (
                              <>Action Step 1</>
                            ) : (
                              "Today's Action Steps"
                            )}
                          </SectionHeading>

                        {(() => {
                          const baseVerIdx = resolveStepVersionIndex(0, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress);
                          const effectiveInputType = getStepInputType(dayContent, 0, taskInputs, sprint?.dailyContent, enrollment?.progress);
                          const isLinkedTextOnly = dayContent?.taskSpread?.[0] !== true && (!effectiveInputType || effectiveInputType === "text") && !isMultiTextStep(0) && getLinkedTagsForStep(0).length > 0;
                          const stepVerIdx = (isLinkedTextOnly || isLinkedTagsStep(0)) ? (activeTextTagIndexMap[0] || 0) : baseVerIdx;
                          const rawPrompt = dayContent?.taskPrompt || dayContent?.taskPrompts?.[0] || "";
                          const effectivePrompt = getStepVersionValue(rawPrompt, stepVerIdx);
                          const rawFootnote = dayContent?.taskFootnotes?.[0];
                          const effectiveFootnote = getStepVersionValue(rawFootnote, stepVerIdx, '');
                          const effectivePollOptions = getStepPollOptions(dayContent, 0, taskInputs, sprint?.dailyContent, enrollment?.progress);

                          return (
                            <>
                              <ExploreFurtherPrompt
                                rawPrompt={effectivePrompt}
                                formatText={(seg) => formatInterpolatedText(seg, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress, participantSubject)}
                                boldQuestions
                                isFullBleed={activeFullBleed}
                                resetKey={`${dayContent?.day ?? 0}-single-${stepVerIdx}`}
                                wrapperClassName={`text-gray-950 leading-tight ${activeFullBleed ? 'text-xl sm:text-2xl md:text-3xl' : 'text-lg sm:text-xl md:text-2xl leading-relaxed'} ${effectiveFootnote ? 'mb-3' : 'mb-6'}`}
                                className={effectiveInputType === "none" ? (activeFullBleed ? "text-xl sm:text-2xl md:text-3xl leading-[1.5] text-gray-950" : "text-lg sm:text-xl md:text-2xl leading-relaxed text-gray-950") : "text-[18px] leading-relaxed text-gray-950"}
                              />
                              {effectiveFootnote && (
                                <div className="mb-6 flex flex-col gap-4">
                                  <div className={`text-left text-emerald-600 font-bold leading-relaxed animate-fade-in text-xs`}>
                                    <FormattedText className="text-xs font-bold text-emerald-600" text={formatInterpolatedText(effectiveFootnote, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress, participantSubject)} />
                                  </div>
                                </div>
                              )}
                            </>
                          );
                        })()}
                        {(() => {
                          const resolvedHint = resolveTaskHintForUser(dayContent?.taskHints?.[0], 0, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress);
                          const isAskAiEnabled = Boolean(
                            (dayContent?.taskAskAis?.[0] !== undefined && dayContent?.taskAskAis?.[0] !== null) ||
                            (dayContent?.taskAskAi?.[0] !== undefined && dayContent?.taskAskAi?.[0] !== null)
                          );
                          const rawResearchPrompt = dayContent?.taskResearchPrompts?.[0];
                          const isResearchEnabled = rawResearchPrompt !== undefined && rawResearchPrompt !== null;
                          const researchVersionIdx = resolveStepVersionIndex(0, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress);
                          const versionedResearchPrompt = isResearchEnabled
                            ? getStepVersionValue(String(rawResearchPrompt), researchVersionIdx, "")
                            : "";
                          const resolvedResearchPrompt = versionedResearchPrompt
                            ? formatInterpolatedText(versionedResearchPrompt, dayContent, taskInputs, sprint?.dailyContent, enrollment?.progress, participantSubject)
                            : "";
                          const hasCopyableResearchPrompt = isResearchEnabled && resolvedResearchPrompt.trim().length > 0;
                          if (!resolvedHint && !isAskAiEnabled && !hasCopyableResearchPrompt) return null;

                          return (
                            <div className="mb-4">
                              <div className="flex items-center justify-between gap-3 w-full">
                                {resolvedHint ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedHints((prev) => ({
                                        ...prev,
                                        0: !prev[0],
                                      }))
                                    }
                                    className={`flex items-center gap-1.5 ${isFullBleed ? 'px-3 py-1.5 rounded-lg text-xs font-black' : 'px-1.5 py-0.5 rounded text-[8px] font-extrabold'} uppercase tracking-widest transition-all ${revealedHints[0] ? "bg-amber-100 text-amber-700" : "bg-gray-100 text-gray-400 hover:text-primary hover:bg-primary/5"}`}
                                  >
                                    <svg
                                      className={`${isFullBleed ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5'} transition-transform duration-300 ${revealedHints[0] ? "rotate-180" : ""}`}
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

                                <div className="flex items-center gap-2 ml-auto flex-wrap justify-end">
                                  {hasCopyableResearchPrompt && (
                                    <button
                                      type="button"
                                      onClick={() => handleCopyResearchPrompt(0, resolvedResearchPrompt)}
                                      className={`inline-flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer active:scale-95 px-2.5 py-1 rounded-lg border shadow-xs ${
                                        copiedResearchStepIndex === 0
                                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50"
                                          : "text-sky-700 dark:text-sky-300 hover:text-sky-800 dark:hover:text-sky-200 hover:bg-sky-50 dark:hover:bg-sky-950/40 border-sky-200/70 dark:border-sky-800/50 bg-white/80 dark:bg-zinc-900/80"
                                      }`}
                                      title="Copy Research Prompt"
                                    >
                                      {copiedResearchStepIndex === 0 ? (
                                        <>
                                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                          <span>Copied</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                                          <span>Copy Research Prompt</span>
                                        </>
                                      )}
                                    </button>
                                  )}

                                  {/* Ask AI Text Button - Only if coach configured Ask AI for this step */}
                                  {isAskAiEnabled && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenAiResearch(0)}
                                      className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 transition-all cursor-pointer active:scale-95 px-2.5 py-1 rounded-lg hover:bg-purple-50 dark:hover:bg-purple-950/40 border border-purple-200/60 dark:border-purple-800/50 bg-white/80 dark:bg-zinc-900/80 shadow-xs"
                                      title="Ask AI"
                                    >
                                      <Sparkles className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                                      <span>Ask AI</span>
                                    </button>
                                  )}
                                </div>
                              </div>

                              {resolvedHint && revealedHints[0] && (
                                <div className={`mt-3 ${isFullBleed ? 'p-4 rounded-xl text-xs font-medium' : 'p-2.5 rounded-lg text-xs font-medium'} bg-amber-50/50 border border-amber-100/70 text-amber-900/90 animate-fade-in leading-relaxed italic`}>
                                  <FormattedText className="text-xs font-medium italic text-amber-900/90" text={resolvedHint} />
                                </div>
                              )}
                            </div>
                          );
                        })()}
                        {!dayProgress?.completed &&
                          (getStepInputType(dayContent, 0, taskInputs, sprint?.dailyContent, enrollment?.progress) === "tags" ? (
                            isLinkedTagsStep(0) ? (
                              <div className="space-y-4 animate-fade-in text-left">
                                {(() => {
                                  const tags = getLinkedTagsForStep(0);
                                  const rawActiveIdx = activeTextTagIndexMap[0] || 0;
                                  const activeTagIdx = rawActiveIdx < tags.length ? rawActiveIdx : 0;
                                  const activeTag = tags[activeTagIdx] || tags[0];
                                  const currentAnswers = parseLinkedTagAnswers(taskInputs[0]);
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
                                                setActiveTextTagIndexMap(prev => ({ ...prev, 0: tIdx }));
                                              }}
                                              className={`px-3.5 py-2 text-xs sm:text-sm font-black rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                                                isSel
                                                  ? "bg-primary text-white border-primary shadow-sm ring-2 ring-primary/25"
                                                  : "bg-white dark:bg-zinc-800 text-gray-700 dark:text-zinc-300 border-gray-200 dark:border-zinc-700 hover:bg-gray-50"
                                              }`}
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
                                            newInputs[0] = Object.keys(newAnswers).length > 0 ? JSON.stringify(newAnswers) : "";
                                            setTaskInputs(newInputs);
                                          }}
                                          onNext={() => {
                                            if (!hasValidTagList(tagVal)) return;
                                            const latestAnswers: Record<string, string> = { ...currentAnswers, [activeTag]: tagVal };
                                            const allDone = tags.every((t) => hasValidTagList(latestAnswers[t]));
                                            if (!allDone) {
                                              const nextUnfilledIdx = tags.findIndex((t, idx) => idx !== activeTagIdx && !hasValidTagList(latestAnswers[t]));
                                              if (nextUnfilledIdx !== -1) {
                                                setActiveTextTagIndexMap(prev => ({ ...prev, 0: nextUnfilledIdx }));
                                              }
                                              return;
                                            }
                                            if (isProofMet) {
                                              handleFinishDay();
                                            }
                                          }}
                                          placeholder="One answer at a time, press Enter."
                                          isFullBleed={isFullBleed}
                                        />
                                      </div>
                                    </div>
                                  );
                                })()}
                              </div>
                            ) : (
                              <div className="space-y-2.5">
                                {dayContent?.taskSpread?.[0] === true && (
                                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                    <Tag className="w-3.5 h-3.5 shrink-0" />
                                    <span>Tag Input · Add, edit, or remove tags</span>
                                  </div>
                                )}
                                <TagInput
                                  value={taskInputs[0]}
                                  onChange={(newVal) => {
                                    const newInputs = [...taskInputs];
                                    newInputs[0] = newVal;
                                    setTaskInputs(newInputs);
                                  }}
                                  onNext={() => {
                                    const tagsVal = taskInputs[0];
                                    const isValid = !!tagsVal && tagsVal !== "[]" && tagsVal !== "";
                                    if (isValid && isProofMet) {
                                      handleFinishDay();
                                    }
                                  }}
                                  placeholder="One answer at a time, press Enter."
                                  isFullBleed={isFullBleed}
                                />
                              </div>
                            )
                          ) : getStepInputType(dayContent, 0, taskInputs, sprint?.dailyContent, enrollment?.progress) === "poll" ? (
                            <div className="space-y-3">
                              {/* AI Think & Suggest Options Banner - single-step mode */}
                              {Boolean(
                                (dayContent?.taskAskAis?.[0] !== undefined && dayContent?.taskAskAis?.[0] !== null) ||
                                (dayContent?.taskAskAi?.[0] !== undefined && dayContent?.taskAskAi?.[0] !== null)
                              ) && (
                                <div className="flex items-center justify-between p-3 sm:p-3.5 bg-gradient-to-r from-purple-50 via-indigo-50/60 to-purple-50 dark:from-purple-950/40 dark:via-indigo-950/30 dark:to-purple-950/40 rounded-2xl border border-purple-200/70 dark:border-purple-800/50 mb-3 text-left shadow-xs">
                                  <div className="flex items-center gap-2.5 min-w-0 pr-2">
                                    <div className="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                                      <Sparkles className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-xs sm:text-sm font-black text-purple-950 dark:text-purple-100 truncate">
                                        Let AI think through this question
                                      </p>
                                      <p className="text-[11px] text-purple-700 dark:text-purple-300 font-medium line-clamp-1">
                                        Deep strategic thinking & up to 10 options you can pick from
                                      </p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenAiResearch(0)}
                                    className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black shrink-0 transition-all active:scale-95 cursor-pointer shadow-xs flex items-center gap-1.5"
                                  >
                                    <Lightbulb className="w-3.5 h-3.5 text-yellow-300" />
                                    <span>Think & Options</span>
                                  </button>
                                </div>
                              )}
                              {(() => {
                                let pollOpts: string[] = [];
                                try {
                                  pollOpts = JSON.parse(
                                    dayContent.taskPollOptions?.[0] || "[]",
                                  );
                                } catch (e) {}

                                const isMetadataEnabled = !!dayContent?.taskMetadataEnabled?.[0];
                                const metadataConfig = dayContent?.taskMetadataConfigs?.[0];
                                let receivedMetadataOpt: string | null = null;
                                if (isMetadataEnabled && (metadataConfig?.mode === 'receive' || !metadataConfig?.mode)) {
                                  const attrKey = metadataConfig?.attribute || 'primary_goal';
                                  const val = resolveUserMetadataValue(
                                    attrKey,
                                    user,
                                    dayContent,
                                    taskInputs,
                                    sprint?.dailyContent,
                                    enrollment?.progress
                                  );
                                  if (val && typeof val === 'string' && val.trim().length > 0) {
                                    receivedMetadataOpt = val.trim();
                                  }
                                }
                                const linkedTags = getLinkedTagsForStep(0);
                                let mergedPollOpts = [...linkedTags, ...pollOpts];
                                if (receivedMetadataOpt && !mergedPollOpts.includes(receivedMetadataOpt)) {
                                  mergedPollOpts.push(receivedMetadataOpt);
                                }
                                pollOpts = Array.from(new Set(mergedPollOpts)).filter(Boolean);

                                return (
                                  <PollStepInput
                                    pollOptions={pollOpts}
                                    value={taskInputs[0] || ""}
                                    onChange={(newVal) => {
                                      setTaskInputs((prev) => {
                                        const next = [...prev];
                                        next[0] = newVal;
                                        return next;
                                      });
                                    }}
                                    onOptionEdit={(oldText, newText, origKey) => {
                                      propagatePollEditToLinkedSources(0, oldText, newText, origKey);
                                    }}
                                    isMultiSelect={!!dayContent?.taskPollMultiSelect?.[0]}
                                    isArrange={!!dayContent?.taskPollArrange?.[0]}
                                    isEditable={!!dayContent?.taskPollEditable?.[0]}
                                    isAddTagEnabled={!!dayContent?.taskPollAddTag?.[0]}
                                    isLabelEnabled={!!dayContent?.taskPollLabelEnabled?.[0]}
                                    labelOptions={getStepPollLabelOptions(dayContent, 0, true)}
                                    isFullBleed={isFullBleed}
                                  />
                                );
                              })()}
                            </div>
                          ) : getStepInputType(dayContent, 0, taskInputs, sprint?.dailyContent, enrollment?.progress) === "mark" ? (
                            <div className="space-y-4 animate-fade-in text-left">
                              <button
                                type="button"
                                onClick={() => {
                                  if (taskInputs[0] === "Completed") {
                                    const newInputs = [...taskInputs];
                                    newInputs[0] = "";
                                    setTaskInputs(newInputs);
                                  } else {
                                    setConfirmMarkStepIndex(0);
                                  }
                                }}
                                className={`w-full ${isFullBleed ? 'p-5 sm:p-6 rounded-2xl' : 'p-4 rounded-2xl'} border flex items-center justify-between transition-all duration-200 shadow-sm cursor-pointer ${taskInputs[0] === "Completed" ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-950" : "bg-white border-primary/10 hover:border-primary/20 text-gray-700 hover:bg-gray-50/50"}`}
                              >
                                <div className="flex items-center gap-3.5">
                                  <div className={`${isFullBleed ? 'w-7 h-7 rounded-xl border-2' : 'w-5 h-5 rounded-lg border-2'} flex items-center justify-center shrink-0 transition-all ${taskInputs[0] === "Completed" ? "border-emerald-500 bg-emerald-500 text-white" : "border-gray-300 bg-white"}`}>
                                    {taskInputs[0] === "Completed" && (
                                      <svg className={isFullBleed ? "w-4 h-4" : "w-3 h-3"} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3.5}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                      </svg>
                                    )}
                                  </div>
                                  <span className={`${isFullBleed ? 'text-base sm:text-lg md:text-xl font-bold' : 'text-sm font-bold'} tracking-wide`}>
                                    {taskInputs[0] === "Completed" ? "Completed & Verified!" : "Mark as Completed"}
                                  </span>
                                </div>
                                {taskInputs[0] === "Completed" && (
                                  <span className={`${isFullBleed ? 'text-xs px-3.5 py-1 font-black' : 'text-[9px] px-2.5 py-0.5 font-black'} text-emerald-600 bg-emerald-100 rounded-full uppercase tracking-widest shrink-0`}>
                                    DONE
                                  </span>
                                )}
                              </button>
                            </div>
                          ) : getStepInputType(dayContent, 0, taskInputs, sprint?.dailyContent, enrollment?.progress) === "none" ? null : isMultiTextStep(0) ? (
                            <div className="space-y-4 animate-fade-in text-left">
                              {getResolvedMultiTextFields(0).map((field) => {
                                let currentAnswers: Record<string, string> = {};
                                if (taskInputs && taskInputs[0]) {
                                  try {
                                    if (typeof taskInputs[0] === 'string' && taskInputs[0].startsWith("{")) {
                                      currentAnswers = JSON.parse(taskInputs[0]);
                                    } else if (typeof taskInputs[0] === 'string' && taskInputs[0].trim().length > 0) {
                                      currentAnswers = { [field.label]: taskInputs[0] };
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
                                      <span className={`inline-flex items-center gap-1.5 ${isFullBleed ? 'px-3.5 py-1.5 text-sm sm:text-base font-black' : 'px-3 py-1 text-xs sm:text-sm font-black'} uppercase tracking-wider bg-primary/10 text-primary rounded-xl`}>
                                        {field.isLinked ? '🔗' : '📝'} {field.label}
                                      </span>
                                    </div>

                                    {/* S: Signal Tags - Selectable horizontal input (replaces text input) */}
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
                                                newInputs[0] = JSON.stringify(newAnswers);
                                                setTaskInputs(newInputs);
                                                triggerHaptic(hapticPatterns.light);
                                              }}
                                              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm sm:text-base font-bold transition-all cursor-pointer border ${
                                                isSelected
                                                  ? 'bg-purple-600 text-white border-purple-600 shadow-sm ring-2 ring-purple-600/30'
                                                  : 'bg-purple-50/80 hover:bg-purple-100 text-purple-800 border-purple-200/80 hover:border-purple-300'
                                              }`}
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
                                                newInputs[0] = JSON.stringify(newAnswers);
                                                setTaskInputs(newInputs);
                                                triggerHaptic(hapticPatterns.light);
                                              }}
                                              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm sm:text-base font-bold transition-all cursor-pointer border ${
                                                isSelected
                                                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm ring-2 ring-indigo-600/30'
                                                  : 'bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 border-indigo-200 hover:border-indigo-300'
                                              }`}
                                            >
                                              🏷️ <span>{cleanTag}</span>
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
                                          newInputs[0] = JSON.stringify(newAnswers);
                                          setTaskInputs(newInputs);
                                        }}
                                        placeholder={`Your answer for ${field.label}...`}
                                        isFullBleed={isFullBleed}
                                        className={`w-full ${isFullBleed ? 'px-5 py-4 text-base sm:text-lg md:text-xl rounded-2xl' : 'px-4 py-3 text-base rounded-xl'} bg-white border border-primary/10 font-medium focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all resize-none`}
                                      />
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : dayContent?.taskSpread?.[0] !== true && isLinkedTextStep(0) && getLinkedTagsForStep(0).length > 0 ? (
                            <div className="space-y-4 animate-fade-in text-left">
                              {(() => {
                                const tags = getLinkedTagsForStep(0);
                                const activeTagIdx = activeTextTagIndexMap[0] || 0;
                                const activeTag = tags[activeTagIdx] || tags[0];
                                let currentAnswers: Record<string, string> = {};
                                if (taskInputs[0]) {
                                  try {
                                    if (taskInputs[0].startsWith("{")) {
                                      currentAnswers = JSON.parse(taskInputs[0]);
                                    } else {
                                      currentAnswers = { [tags[0] || "default"]: taskInputs[0] };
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
                                              setActiveTextTagIndexMap(prev => ({ ...prev, 0: tIdx }));
                                            }}
                                            className={`px-3.5 py-2 text-xs sm:text-sm font-black rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                                              isSel
                                                ? "bg-primary text-white border-primary shadow-sm ring-2 ring-primary/25"
                                                : "bg-white dark:bg-zinc-800 text-gray-700 dark:text-zinc-300 border-gray-200 dark:border-zinc-700 hover:bg-gray-50"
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
                                      <AutoGrowingTextarea
                                        value={tagVal}
                                        onChange={(val) => {
                                          const newAnswers = { ...currentAnswers, [activeTag]: val };
                                          const newInputs = [...taskInputs];
                                          newInputs[0] = JSON.stringify(newAnswers);
                                          setTaskInputs(newInputs);
                                        }}
                                        placeholder={`Your answer for ${activeTag}...`}
                                        isFullBleed={isFullBleed}
                                        className={`w-full ${isFullBleed ? "px-5 py-4 text-base sm:text-lg md:text-xl rounded-2xl" : "px-4 py-3 text-sm rounded-xl"} bg-white border border-primary/10 font-medium focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all resize-none`}
                                      />
                                    </div>
                                  </div>
                                );
                              })()}
                            </div>
                          ) : (
                            <div className="space-y-2.5 animate-fade-in">
                              {dayContent?.taskSpread?.[0] === true && (
                                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-zinc-400">
                                  <AlignLeft className="w-3.5 h-3.5 text-primary shrink-0" />
                                  <span>Text Input · Edit or expand your response</span>
                                </div>
                              )}
                              <AutoGrowingTextarea
                                value={dayContent?.taskSpread?.[0] === true ? unwrapArrayToPlainText(taskInputs[0] || "") : (taskInputs[0] || "")}
                                onChange={(val) => {
                                  const newInputs = [...taskInputs];
                                  newInputs[0] = val;
                                  setTaskInputs(newInputs);
                                }}
                                placeholder={dayContent?.taskFills?.[0] 
                                  ? formatInterpolatedText(dayContent.taskFills[0], dayContent, taskInputs, sprint?.dailyContent, undefined, user) 
                                  : "What's on your mind..."}
                                isFullBleed={isFullBleed}
                                className={`w-full ${isFullBleed ? 'px-5 sm:px-6 py-4 sm:py-5 text-base sm:text-lg md:text-xl rounded-2xl' : 'px-4 py-3 text-base rounded-xl'} bg-white border border-primary/10 font-medium focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all resize-none`}
                              />
                            </div>
                          ))}
                        {dayProgress?.completed && (
                          <div className={`px-4 py-3 bg-white/50 border border-primary/10 rounded-xl text-base font-bold text-primary italic flex gap-2 overflow-hidden flex-wrap w-full items-center`}>
                            <svg
                              className={`${isFullBleed ? 'w-5 h-5' : 'w-4 h-4'} shrink-0`}
                              fill="currentColor"
                              viewBox="0 0 20 20"
                            >
                              <path
                                fillRule="evenodd"
                                d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                clipRule="evenodd"
                              />
                            </svg>
                            {isLinkedTagsObjectAnswer(taskInputs[0]) ? (
                              <div className="space-y-2.5 w-full text-left font-medium not-italic">
                                {Object.entries(parseLinkedTagAnswers(taskInputs[0])).map(([tag, rawList], idx) => {
                                  let subTags: string[] = [];
                                  try {
                                    const parsedList = JSON.parse(rawList);
                                    if (Array.isArray(parsedList)) subTags = parsedList.map(String).filter(Boolean);
                                    else if (rawList) subTags = [rawList];
                                  } catch {
                                    if (rawList) subTags = rawList.split(',').map((s) => s.trim()).filter(Boolean);
                                  }
                                  return (
                                    <div key={idx} className="flex flex-col gap-1.5 border-b border-gray-100 pb-2 last:border-0 last:pb-0">
                                      <span className={`inline-flex items-center ${isFullBleed ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[10px]'} font-semibold bg-primary/10 text-primary self-start uppercase tracking-wider rounded-md`}>
                                        🏷️ {tag}
                                      </span>
                                      <div className="flex flex-wrap gap-1.5 pl-1">
                                        {subTags.length > 0 ? subTags.map((st, stIdx) => (
                                          <span
                                            key={stIdx}
                                            className={`inline-flex items-center ${isFullBleed ? 'px-3 py-1 text-xs sm:text-sm' : 'px-2 py-0.5 text-xs'} font-semibold bg-emerald-50 border border-emerald-200/80 text-emerald-800 rounded-md`}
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
                            ) : (() => {
                              const resolvedType = getStepInputType(dayContent, 0, taskInputs, sprint?.dailyContent, enrollment?.progress);
                              const isStrictText0 = !resolvedType || resolvedType === "text" || resolvedType === "undefined";
                              return resolvedType === "tags" || resolvedType === "poll" || (!isStrictText0 && taskInputs[0] && taskInputs[0].trim().startsWith("[") && taskInputs[0].trim().endsWith("]"));
                            })()
                              ? <PollAnswerSummary value={taskInputs[0] || ""} isFullBleed={isFullBleed} />
                              : isMultiTextStep(0) && taskInputs[0]?.startsWith("{") ? (
                                <div className="space-y-2 w-full text-left font-medium animate-fade-in">
                                  {(() => {
                                    try {
                                      const parsed = JSON.parse(taskInputs[0]);
                                      return Object.entries(parsed).map(([lbl, ans], idx) => (
                                        <div key={idx} className="flex flex-col gap-1 border-b border-gray-100 pb-2 last:border-0 last:pb-0 text-left">
                                          <span className={`inline-flex items-center ${isFullBleed ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[10px]'} font-semibold bg-primary/10 text-primary self-start uppercase tracking-wider rounded-md`}>
                                            📝 {lbl}
                                          </span>
                                          <p className={`text-gray-700 font-medium ${isFullBleed ? 'text-base sm:text-lg' : 'text-xs'} pl-1`}>
                                            {ans as string}
                                          </p>
                                        </div>
                                      ));
                                    } catch (e) {
                                      return taskInputs[0];
                                    }
                                  })()}
                                </div>
                               ) : taskInputs[0] || "Completed"}
                          </div>
                        )}

                        {/* Attached YouTube video after action step input */}
                        {(() => {
                          const configuredVideo = dayContent?.taskVideos?.[0] || (ytConfigs[0]?.added ? ytConfigs[0] : null);
                          if (!configuredVideo || !configuredVideo.url) return null;
                          const hasInput = !!taskInputs[0] && taskInputs[0].trim() !== "" && taskInputs[0] !== "[]";
                          const videoId = extractYouTubeId(configuredVideo.url);

                          if (!videoId) return null;

                          if (hasInput || isPreview) {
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
                          } else {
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
                          }
                        })()}

                        {/* Removed absolute green dot and old bottom progress bar */}
                        {activeFullBleed && (
                          <div className="mt-8 pt-6 border-t border-gray-100/50 flex flex-col sm:flex-row gap-4 w-full">
                            <button
                              type="button"
                              onClick={() => {
                                saveParticipantInputImmediately(taskInputs);
                                if (sprintMode === "guided") {
                                  setGuidedStage("insight");
                                } else {
                                  setIsFullBleed(false);
                                }
                                window.scrollTo({ top: 0, behavior: "smooth" });
                              }}
                              className={`${activeFullBleed ? 'px-8 sm:px-10 py-3.5 sm:py-4 rounded-2xl text-sm sm:text-base font-black' : 'px-6 py-2.5 rounded-xl text-xs font-bold'} transition-all bg-white border border-gray-200 text-gray-500 hover:text-primary hover:border-primary/30 active:scale-95`}
                            >
                              Back
                            </button>

                            <div className="flex-1 flex items-center gap-2">
                              {isSprintViewNoteEnabled && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenExpressNote(0)}
                                  className={`${activeFullBleed ? 'p-3.5 sm:p-4 rounded-2xl' : 'p-2.5 rounded-xl'} transition-all bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 cursor-pointer active:scale-95 shadow-xs flex items-center justify-center shrink-0`}
                                  title="Note"
                                  aria-label="Note"
                                >
                                  <StickyNote className={activeFullBleed ? "w-5 h-5" : "w-4 h-4"} />
                                </button>
                              )}
                              {!dayProgress?.completed ? (
                                <button
                                  type="button"
                                  onClick={handleFinishDay}
                                  disabled={isSubmitting || !isProofMet}
                                  className={`flex-1 ${activeFullBleed ? 'py-3.5 sm:py-4 text-sm sm:text-base font-black' : 'py-2.5 text-xs font-bold'} rounded-2xl font-black uppercase tracking-[0.2em] shadow-md transition-all ${isProofMet ? "bg-[#159E5B] text-white active:scale-95 cursor-pointer hover:shadow-lg" : "bg-gray-100 text-gray-400 cursor-not-allowed"}`}
                                >
                                  {isSubmitting ? "Submitting..." : "Submit Task"}
                                </button>
                              ) : (
                                <div className="flex-1 py-3.5 bg-gray-50 text-gray-400 rounded-2xl text-xs sm:text-sm font-black uppercase tracking-[0.2em] text-center border border-gray-100 flex items-center justify-center">
                                  Move Complete
                                </div>
                              )}
                            </div>
                          </div>
                        )}


                        </div>
                      </div>
                      );
                    })()}

                        </>
                      );
                      return activeFullBleed ? createPortal(
                        <div className="fixed inset-0 z-50 bg-white dark:bg-zinc-950 w-screen h-screen overflow-y-auto">
                          {taskUI}

                          {/* Move Progress Bar consistent throughout the Move and renews in new Move */}
                          {sprintMode === "guided" && (
                            <div className="fixed bottom-0 left-0 right-0 h-1.5 bg-gray-200/90 dark:bg-zinc-700/80 backdrop-blur-sm z-55 select-none">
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
                          )}
                        </div>,
                        document.body
                      ) : taskUI;
                    })()}
                  </div>

                  {dayProgress?.completed && (
                    <div className="mt-12 space-y-6">
                      <div className="w-full py-5 bg-gray-50 text-gray-400 rounded-2xl text-[11px] font-black uppercase tracking-[0.25em] text-center border border-gray-100">
                        Mission Complete
                      </div>

                      {/* No Rise Report button here */}
                      
                      {/* {dayContent?.mirrorActive && (
                        <button
                          type="button"
                          onClick={() => setIsMirrorReportModalOpen(true)}
                          className="w-full py-4.5 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 rounded-2xl text-[11px] font-black uppercase tracking-[0.25em] text-center border border-emerald-100 transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                        >
                          <BookOpen className="w-4 h-4 text-emerald-650 shrink-0" size={16} />
                          Rise Report
                        </button>
                      )} */}

                      {dayProgress.proofSelection && (
                        <div className="animate-fade-in pt-4 border-t border-gray-50">
                          <p className="text-[7px] font-black text-gray-400 uppercase tracking-[0.2em] mb-4">
                            Confirmed Outcome
                          </p>
                          <div className="bg-gray-50 rounded-[1.5rem] p-4 border border-gray-100 flex items-center gap-3">
                            <div className="w-2 h-2 rounded-full bg-primary"></div>
                            <p className="text-xs font-black uppercase text-gray-700">
                              {dayProgress.proofSelection}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {sprint.checkInReminder && viewingDay === sprint.duration && (
                    <div className="flex items-center justify-between py-6 border-t border-gray-50 mt-12 animate-fade-in">
                      <div>
                        <span className="text-[10px] font-black text-gray-900 uppercase tracking-widest block mb-1">
                          Daily Check-in Reminder
                        </span>
                        <p className="text-[8px] font-bold text-gray-400 uppercase tracking-widest">
                          Enable to stay consistent after the sprint
                        </p>
                      </div>
                      <button
                        onClick={handleToggleReminder}
                        className={`w-12 h-6 rounded-full transition-all duration-300 relative ${enrollment.checkInReminderEnabled ? "bg-primary shadow-lg shadow-primary/20" : "bg-gray-200"}`}
                      >
                        <div
                          className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all duration-300 shadow-sm ${enrollment.checkInReminderEnabled ? "right-1" : "left-1"}`}
                        />
                      </button>
                    </div>
                  )}
                </div>
              </div>

                {sprint.checkInReminder && enrollment.checkInReminderEnabled &&
                  viewingDay === sprint.duration && (
                    <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-sm animate-fade-in mt-6">
                      <div className="flex justify-between items-start mb-6">
                        <div>
                          <button
                            onClick={() => setViewingDay(sprint.duration)}
                            className="group/title block text-left"
                          >
                            <h3 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-1 group-hover/title:text-primary/70 transition-colors">
                              Daily Check-in
                            </h3>
                          </button>
                          <p className="text-sm font-black text-gray-900">
                            Active for {sprint.checkInReminderDays || 0} days
                          </p>
                        </div>
                        <div className="text-right max-w-[150px]">
                          <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest mb-1">
                            Last Sprint Submission
                          </p>
                          <p className="text-[10px] font-bold text-gray-600 line-clamp-2 italic">
                            "
                            {(() => {
                              const lastDayProg = enrollment.progress.find(
                                (p) => p.day === sprint.duration,
                              );
                              return (
                                lastDayProg?.submission ||
                                "No submission recorded"
                              );
                            })()}
                            "
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {Array.from(
                          { length: sprint.checkInReminderDays || 0 },
                          (_, i) => i + 1,
                        ).map((day) => {
                          const isCheckedIn = enrollment.checkInHistory?.some(
                            (h) => h.day === day,
                          );
                          return (
                            <button
                              key={day}
                              onClick={() => handleCheckIn(day)}
                              disabled={isCheckedIn}
                              className={`px-3 py-2 rounded-xl text-[10px] font-black transition-all active:scale-95 ${
                                isCheckedIn
                                  ? "bg-primary/10 text-primary border border-primary/20"
                                  : "bg-gray-50 text-gray-400 border border-gray-100 hover:border-primary/30"
                              }`}
                            >
                              Day {day} {isCheckedIn ? "✓" : ""}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[9px] text-gray-400 mt-4 font-medium">
                        Click a move to confirm your daily check-in.
                      </p>
                    </div>
                  )}
              </>
            )}
          </div>
        </div>

        <style>{`
                .modal-overlay {
                  position: fixed;
                  top: 0;
                  left: 0;
                  width: 100%;
                  height: 100vh;
                  display: flex;
                  align-items: center;
                  justify-content: center;
                  z-index: 100;
                  background-color: transparent;
                  pointer-events: auto;
                }
                .modal-content-wrapper {
                  width: 90%;
                  height: 90vh;
                  display: flex;
                  align-items: center;
                  justify-content: center;
                  background-color: transparent;
                  border-radius: 3rem;
                  pointer-events: auto;
                }
                .modal-content {
                  box-shadow: 0 0 60px rgba(0, 0, 0, 0.15), 0 20px 40px rgba(0, 0, 0, 0.1);
                  border: 1px solid rgba(0, 0, 0, 0.05);
                }
                @media (min-width: 768px) {
                  .modal-content-wrapper {
                    width: 60%;
                    height: 80vh;
                  }
                }
                .no-scrollbar::-webkit-scrollbar { display: none; }
                .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
                .custom-scrollbar::-webkit-scrollbar { width: 4px; }
                .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
                .custom-scrollbar::-webkit-scrollbar-thumb { background: #E5E7EB; border-radius: 10px; }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #D1D5DB; }
                @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
                .animate-fade-in { animation: fadeIn 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
                @keyframes slideUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
                .animate-slide-up { animation: slideUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
            `}</style>
      </div>

      {renderAllModals()}
    </>
  );
};

export default SprintView;
