import {
  DailyContent,
  ParticipantSprint,
  Sprint,
  SprintVersionSnapshot,
  SprintVersionSummary,
} from '../../types';

export interface SprintActionStepSummary {
  totalSteps: number;
  perMoveSteps: number[];
}

/**
 * Determines whether a step slot at `index` inside a `DailyContent` is an active/configured action step.
 * Empty padding slots (e.g. blank `['', '', '']` slots initialized by the editor) do NOT count until
 * configured with prompt text, video URL, multi-text labels, or poll options.
 */
export const isConfiguredActionStep = (
  dayContent: DailyContent | null | undefined,
  index: number
): boolean => {
  if (!dayContent) return false;

  const prompts = Array.isArray(dayContent.taskPrompts) && dayContent.taskPrompts.length > 0
    ? dayContent.taskPrompts
    : dayContent.taskPrompt
      ? [dayContent.taskPrompt]
      : [];

  const promptVal = prompts[index];
  if (typeof promptVal === 'string' && promptVal.trim().length > 0) {
    return true;
  }

  const video = dayContent.taskVideos?.[index];
  if (video && typeof video.url === 'string' && video.url.trim().length > 0) {
    return true;
  }

  const multiLabels = dayContent.taskMultiTextLabels?.[index];
  if (
    Array.isArray(multiLabels) &&
    multiLabels.some((lbl) => typeof lbl === 'string' && lbl.trim().length > 0)
  ) {
    return true;
  }

  const pollRaw = dayContent.taskPollOptions?.[index];
  if (typeof pollRaw === 'string' && pollRaw.trim().length > 0 && pollRaw.trim() !== '[]') {
    try {
      const parsed = JSON.parse(pollRaw);
      if (Array.isArray(parsed)) {
        if (parsed.some((item) => typeof item === 'string' && item.trim().length > 0)) {
          return true;
        }
      } else if (parsed) {
        return true;
      }
    } catch {
      return true;
    }
  }

  return false;
};

/**
 * Counts active/configured action steps inside a single Move day.
 */
export const countDayActionSteps = (dayContent: DailyContent | null | undefined): number => {
  if (!dayContent) return 0;

  const prompts = Array.isArray(dayContent.taskPrompts) && dayContent.taskPrompts.length > 0
    ? dayContent.taskPrompts
    : dayContent.taskPrompt
      ? [dayContent.taskPrompt]
      : [];

  const maxLen = Math.max(
    prompts.length,
    Array.isArray(dayContent.taskVideos) ? dayContent.taskVideos.length : 0,
    Array.isArray(dayContent.taskMultiTextLabels) ? dayContent.taskMultiTextLabels.length : 0,
    Array.isArray(dayContent.taskPollOptions) ? dayContent.taskPollOptions.length : 0
  );

  let count = 0;
  for (let i = 0; i < maxLen; i++) {
    if (isConfiguredActionStep(dayContent, i)) {
      count++;
    }
  }
  return count;
};

/**
 * Summarizes the total and per-Move configured action step counts for a sprint.
 */
export const getSprintActionStepSummary = (
  sprint: Partial<Sprint> | null | undefined
): SprintActionStepSummary => {
  if (!sprint) {
    return { totalSteps: 0, perMoveSteps: [] };
  }

  const dcList = Array.isArray(sprint.dailyContent) ? sprint.dailyContent : [];
  const totalDays = Math.max(
    Number(sprint.duration || 0),
    dcList.reduce((max, dc) => Math.max(max, Number(dc?.day || 0)), 0)
  );

  if (totalDays <= 0) {
    return { totalSteps: 0, perMoveSteps: [] };
  }

  const perMoveSteps: number[] = [];
  let totalSteps = 0;

  for (let d = 1; d <= totalDays; d++) {
    const dc = dcList.find((item) => Number(item?.day) === d);
    const dayCount = countDayActionSteps(dc);
    perMoveSteps.push(dayCount);
    totalSteps += dayCount;
  }

  return { totalSteps, perMoveSteps };
};

/**
 * Returns true if the sprint's configured action step count increased or decreased
 * (globally or in any Move day).
 */
export const hasActionStepCountChanged = (
  prevSummary: SprintActionStepSummary,
  nextSummary: SprintActionStepSummary
): boolean => {
  if (prevSummary.totalSteps <= 0) {
    // Initial authoring from zero steps should not auto-bump versions
    return false;
  }
  if (prevSummary.totalSteps !== nextSummary.totalSteps) {
    return true;
  }
  if (prevSummary.perMoveSteps.length !== nextSummary.perMoveSteps.length) {
    return true;
  }
  for (let i = 0; i < prevSummary.perMoveSteps.length; i++) {
    if (prevSummary.perMoveSteps[i] !== nextSummary.perMoveSteps[i]) {
      return true;
    }
  }
  return false;
};

/**
 * Extracts a participant's maximum step count across any completed/saved day in their progress,
 * used as a secondary tiebreaker for legacy enrollments without `sprintVersionNumber`.
 */
const getEnrollmentObservedDayStepCounts = (
  enrollment: Partial<ParticipantSprint> | null | undefined
): Record<number, number> => {
  const counts: Record<number, number> = {};
  const progress = Array.isArray(enrollment?.progress) ? enrollment.progress : [];
  for (const p of progress) {
    if (!p || !p.day) continue;
    const ansLen = Array.isArray(p.answers)
      ? p.answers.filter((a) => a !== undefined && a !== null && String(a).trim() !== '').length
      : 0;
    const rawLen = Array.isArray(p.answers) ? p.answers.length : 0;
    counts[Number(p.day)] = Math.max(ansLen, rawLen);
  }
  return counts;
};

/**
 * Deterministically resolves which sprint version number a participant enrollment belongs to.
 * Priority:
 * 1. Explicit `enrollment.sprintVersionNumber` recorded when the user started/ran the sprint.
 * 2. Timeline matching using `enrollment.started_at` against recorded `versionTimeline` / `versionsList`.
 * 3. Action step count matching for legacy records with ambiguous timestamps.
 * 4. Defaults to Version 1 when prior versions exist (`versionNumber > 1`) for pre-versioning enrollments,
 *    or current sprint version when only 1 version exists.
 */
export const resolveVersionNumberForEnrollment = (
  enrollment: Partial<ParticipantSprint> | null | undefined,
  sprint: Partial<Sprint> | null | undefined,
  versionsList?: SprintVersionSnapshot[]
): number => {
  if (!sprint) {
    return Math.max(1, Number(enrollment?.sprintVersionNumber || 1));
  }

  const currentVersion = Math.max(1, Number(sprint.versionNumber || 1));

  if (enrollment?.sprintVersionNumber && enrollment.sprintVersionNumber >= 1) {
    return Math.min(currentVersion, Number(enrollment.sprintVersionNumber));
  }

  const timeline: SprintVersionSummary[] =
    Array.isArray(sprint.versionTimeline) && sprint.versionTimeline.length > 0
      ? [...sprint.versionTimeline].sort((a, b) => a.versionNumber - b.versionNumber)
      : Array.isArray(versionsList) && versionsList.length > 0
        ? [...versionsList]
            .sort((a, b) => a.versionNumber - b.versionNumber)
            .map((v) => ({
              versionNumber: v.versionNumber,
              versionId: v.id || `v${v.versionNumber}`,
              actionStepCount: v.actionStepCount,
              perMoveStepCounts: v.perMoveStepCounts,
              createdAt: v.createdAt,
              archivedAt: v.archivedAt,
              isCurrent: v.versionNumber === currentVersion,
            }))
        : [];

  if (timeline.length <= 1) {
    return currentVersion;
  }

  // Timeline match by enrollment start timestamp
  const startedMs = enrollment?.started_at ? new Date(enrollment.started_at).getTime() : NaN;
  if (!isNaN(startedMs)) {
    // Walk from highest version down to 1: pick the version that was live when the user started
    for (let i = timeline.length - 1; i >= 0; i--) {
      const entry = timeline[i];
      const createdMs = entry.createdAt ? new Date(entry.createdAt).getTime() : NaN;
      if (entry.versionNumber === 1) {
        return 1;
      }
      if (!isNaN(createdMs) && startedMs >= createdMs) {
        return entry.versionNumber;
      }
    }
    return 1;
  }

  // Secondary match using observed recorded action steps
  if (enrollment?.sprintActionStepCount) {
    const exact = timeline.find((t) => t.actionStepCount === enrollment.sprintActionStepCount);
    if (exact) return exact.versionNumber;
  }

  const observed = getEnrollmentObservedDayStepCounts(enrollment);
  const observedDays = Object.keys(observed).map(Number).filter((d) => observed[d] > 0);
  if (observedDays.length > 0) {
    const matching = timeline.find((t) =>
      Array.isArray(t.perMoveStepCounts) &&
      observedDays.every((dayNum) => (t.perMoveStepCounts?.[dayNum - 1] ?? 0) >= observed[dayNum])
    );
    if (matching) return matching.versionNumber;
  }

  // Legacy unversioned enrollments predate newer archived versions -> Version 1
  return 1;
};

/**
 * Overlays an archived `SprintVersionSnapshot` cleanly onto a canonical `Sprint` object
 * so downstream views (Coach Participants, Sprint View, Progress Reports) render the exact version
 * the participant started or completed.
 */
export const mergeSprintWithVersionSnapshot = (
  canonicalSprint: Sprint,
  snapshot: SprintVersionSnapshot | null | undefined
): Sprint => {
  if (!snapshot) return canonicalSprint;

  const isOlderArchive = snapshot.versionNumber < Math.max(1, Number(canonicalSprint.versionNumber || 1));

  return {
    ...canonicalSprint,
    title: snapshot.title || canonicalSprint.title,
    subtitle: snapshot.subtitle !== undefined ? snapshot.subtitle : canonicalSprint.subtitle,
    description: snapshot.description || canonicalSprint.description,
    duration: snapshot.duration || snapshot.dailyContent?.length || canonicalSprint.duration,
    dailyContent: Array.isArray(snapshot.dailyContent) && snapshot.dailyContent.length > 0
      ? snapshot.dailyContent.map((dc) => ({
          ...dc,
          taskPrompts: Array.isArray(dc.taskPrompts) && dc.taskPrompts.length > 0
            ? dc.taskPrompts
            : [dc.taskPrompt || ''],
        }))
      : canonicalSprint.dailyContent,
    outcomes: Array.isArray(snapshot.outcomes) ? snapshot.outcomes : canonicalSprint.outcomes,
    forWho: Array.isArray(snapshot.forWho) ? snapshot.forWho : canonicalSprint.forWho,
    notForWho: Array.isArray(snapshot.notForWho) ? snapshot.notForWho : canonicalSprint.notForWho,
    methodSnapshot: Array.isArray(snapshot.methodSnapshot) ? snapshot.methodSnapshot : canonicalSprint.methodSnapshot,
    dynamicSections: Array.isArray(snapshot.dynamicSections) ? snapshot.dynamicSections : canonicalSprint.dynamicSections,
    versionNumber: snapshot.versionNumber,
    versionUpdatedAt: snapshot.createdAt,
    isArchivedVersionView: isOlderArchive,
  };
};
