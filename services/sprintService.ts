
import { auth, db } from './firebase';
import { collection, collectionGroup, query, where, getDocs, doc, setDoc, updateDoc, getDoc, addDoc, onSnapshot, deleteField, increment, serverTimestamp, deleteDoc, arrayUnion, arrayRemove, writeBatch } from 'firebase/firestore';
import { ParticipantSprint, ParticipantSprintRun, Sprint, OrchestratorLog, OrchestrationTrigger, PaymentSource, LifecycleSlotAssignment, GlobalOrchestrationSettings, Review, Track, InteractionUser, SprintVersionSnapshot, SprintVersionSummary } from '../types';
import { sanitizeData, safeJSONStringify, userService } from './userService';
import { userIdentificationService } from './userIdentificationService';
import { ensureSeedBlogsInFirestore } from './blogService';
import { getSprintActionStepSummary, hasActionStepCountChanged, resolveVersionNumberForEnrollment, mergeSprintWithVersionSnapshot } from '../src/utils/sprintVersionUtils';
import { parseSprintTimestampMs, getSprintRecencyMs, sortSprintsByMostRecent } from '../utils/sprintUtils';

const cleanDetailsData = (raw: any): any => {
    const sanitized = sanitizeData(raw);
    if (!sanitized) return {};
    const cleaned = { ...sanitized };
    delete cleaned.dailyContent;
    return cleaned;
};

export const determineExperienceContentType = (item: any): { contentType: 'sprint' | 'blog' | 'ignite' | 'challenge'; subcategory: string } => {
    if (!item) return { contentType: 'sprint', subcategory: 'sprint' };

    const ct = String(item.contentType || '').toLowerCase().trim();
    const sc = String(item.subcategory || '').toLowerCase().trim();
    const title = String(item.title || '').toLowerCase().trim();
    const cat = String(item.category || '').toLowerCase().trim();

    // 1. RiseBlog / Blog
    if (
        ct === 'blog' ||
        ct === 'riseblog' ||
        sc === 'riseblog' ||
        sc === 'blog' ||
        Boolean(item.blogBody) ||
        Boolean(item.blogImage) ||
        Boolean(item.blogTitle) ||
        title.includes('riseblog') ||
        cat.includes('riseblog')
    ) {
        return {
            contentType: 'blog',
            subcategory: 'riseblog'
        };
    }

    // 2. Ignite / Insight
    if (
        ct === 'ignite' ||
        ct === 'insight' ||
        sc === 'ignite' ||
        sc === 'insight' ||
        Boolean(item.igniteBody) ||
        Boolean(item.igniteBgColor) ||
        title.includes('ignite') ||
        title.includes('insight') ||
        cat.includes('ignite') ||
        cat.includes('insight')
    ) {
        return {
            contentType: 'ignite',
            subcategory: 'insight'
        };
    }

    // 3. Challenge
    if (
        ct === 'challenge' ||
        sc === 'challenge' ||
        Boolean(item.completionCriteria) ||
        Boolean(item.whatToDo) ||
        title.includes('challenge') ||
        cat.includes('challenge')
    ) {
        return {
            contentType: 'challenge',
            subcategory: 'challenge'
        };
    }

    // 4. Default to standard Sprint
    return {
        contentType: 'sprint',
        subcategory: item.subcategory || item.category || 'sprint'
    };
};

export const EXPERIENCES_COLLECTION = 'experiences';
export const EXPERIENCE_SINGULAR_COLLECTION = 'experience';
export const LEGACY_SPRINTS_COLLECTION = 'sprints';

export type ExperienceDocName = 'Sprint' | 'RiseBlog' | 'Ignite' | 'Challenge';
export const EXPERIENCE_DOC_NAMES: ExperienceDocName[] = ['Sprint', 'RiseBlog', 'Ignite', 'Challenge'];

export const getExperienceDocName = (item: any): ExperienceDocName => {
    const { contentType, subcategory } = determineExperienceContentType(item);
    if (contentType === 'blog' || subcategory === 'riseblog') return 'RiseBlog';
    if (contentType === 'ignite' || subcategory === 'insight') return 'Ignite';
    if (contentType === 'challenge' || subcategory === 'challenge') return 'Challenge';
    return 'Sprint';
};

let hasEnsuredCategoryDocs = false;
export const ensureExperienceCategoryDocs = async (): Promise<void> => {
    if (hasEnsuredCategoryDocs) return;
    hasEnsuredCategoryDocs = true;

    const categoryMetadata: Record<ExperienceDocName, { title: string; description: string }> = {
        Sprint: { title: 'Sprint Experiences', description: 'Structured multi-day action sprints.' },
        RiseBlog: { title: 'RiseBlog Experiences', description: 'Transformative articles and micro-habit learning.' },
        Ignite: { title: 'Ignite Insights', description: 'Bite-sized daily sparks and mindset insights.' },
        Challenge: { title: 'Challenge Experiences', description: 'Action-oriented personal and community challenges.' }
    };

    const collections = [EXPERIENCES_COLLECTION, EXPERIENCE_SINGULAR_COLLECTION];
    const writePromises: Promise<any>[] = [];
    for (const col of collections) {
        for (const cat of EXPERIENCE_DOC_NAMES) {
            writePromises.push(
                setDoc(doc(db, col, cat), {
                    id: cat,
                    name: cat,
                    title: categoryMetadata[cat].title,
                    description: categoryMetadata[cat].description,
                    type: cat,
                    updatedAt: new Date().toISOString()
                }, { merge: true }).catch(() => {})
            );
        }
    }
    await Promise.all(writePromises);
};

let isMigrationRunning = false;
let hasMigratedSession = false;

/**
 * Permanently cleans up and deletes all data in the former 'sprints' collection and flat 'experiences'
 * once confirmed safely relocated under experiences/{Category}/items/{id}.
 */
const cleanupLegacySprintDocs = async (itemId: string): Promise<void> => {
    try {
        // 1. Delete details from legacy sprints
        await deleteDoc(doc(db, LEGACY_SPRINTS_COLLECTION, itemId, 'sprintdetails', 'info')).catch(() => {});
        await deleteDoc(doc(db, LEGACY_SPRINTS_COLLECTION, itemId, 'sprintdetials', 'info')).catch(() => {});
        await deleteDoc(doc(db, LEGACY_SPRINTS_COLLECTION, itemId, 'details', 'info')).catch(() => {});

        // 2. Delete days from legacy sprints
        try {
            const daysSnap = await getDocs(collection(db, LEGACY_SPRINTS_COLLECTION, itemId, 'days'));
            for (const d of daysSnap.docs) {
                await deleteDoc(d.ref).catch(() => {});
            }
        } catch (e) {}

        // 3. Delete reviews from legacy sprints
        try {
            const revSnap = await getDocs(collection(db, LEGACY_SPRINTS_COLLECTION, itemId, 'reviews'));
            for (const r of revSnap.docs) {
                await deleteDoc(r.ref).catch(() => {});
            }
        } catch (e) {}

        // 4. Delete numbered day subcollections if any
        for (let dayNum = 1; dayNum <= 40; dayNum++) {
            try {
                const subColSnap = await getDocs(collection(db, LEGACY_SPRINTS_COLLECTION, itemId, `day ${dayNum}`));
                for (const subDoc of subColSnap.docs) {
                    await deleteDoc(subDoc.ref).catch(() => {});
                }
            } catch (e) {}
        }

        // 5. Delete root doc in legacy sprints
        await deleteDoc(doc(db, LEGACY_SPRINTS_COLLECTION, itemId)).catch(() => {});

        // 6. Delete old flat document in experiences if itemId is not a category doc name
        if (!EXPERIENCE_DOC_NAMES.includes(itemId as any)) {
            await deleteDoc(doc(db, EXPERIENCES_COLLECTION, itemId, 'sprintdetails', 'info')).catch(() => {});
            await deleteDoc(doc(db, EXPERIENCES_COLLECTION, itemId, 'sprintdetials', 'info')).catch(() => {});
            await deleteDoc(doc(db, EXPERIENCES_COLLECTION, itemId, 'details', 'info')).catch(() => {});
            try {
                const flatDays = await getDocs(collection(db, EXPERIENCES_COLLECTION, itemId, 'days'));
                for (const fd of flatDays.docs) {
                    await deleteDoc(fd.ref).catch(() => {});
                }
            } catch (e) {}
            try {
                const flatRevs = await getDocs(collection(db, EXPERIENCES_COLLECTION, itemId, 'reviews'));
                for (const fr of flatRevs.docs) {
                    await deleteDoc(fr.ref).catch(() => {});
                }
            } catch (e) {}
            await deleteDoc(doc(db, EXPERIENCES_COLLECTION, itemId)).catch(() => {});
        }
    } catch (err) {
        console.warn(`[Cleanup] Non-fatal error cleaning legacy sprint doc ${itemId}:`, err);
    }
};

const mergeSprintByRecency = (existing: any, incoming: any): any => {
    if (!existing) return incoming;
    if (!incoming) return existing;
    const existingMs = getSprintRecencyMs(existing);
    const incomingMs = getSprintRecencyMs(incoming);
    const merged: any = existingMs > incomingMs
        ? { ...incoming, ...existing }
        : { ...existing, ...incoming };

    const existingUpdatedMs = parseSprintTimestampMs(existing.updatedAt);
    const incomingUpdatedMs = parseSprintTimestampMs(incoming.updatedAt);
    if (existingUpdatedMs > 0 || incomingUpdatedMs > 0) {
        merged.updatedAt = existingUpdatedMs >= incomingUpdatedMs ? existing.updatedAt : incoming.updatedAt;
    }

    const existingVersionUpdatedMs = parseSprintTimestampMs(existing.versionUpdatedAt);
    const incomingVersionUpdatedMs = parseSprintTimestampMs(incoming.versionUpdatedAt);
    if (existingVersionUpdatedMs > 0 || incomingVersionUpdatedMs > 0) {
        merged.versionUpdatedAt = existingVersionUpdatedMs >= incomingVersionUpdatedMs ? existing.versionUpdatedAt : incoming.versionUpdatedAt;
    }

    const existingCreatedMs = parseSprintTimestampMs(existing.createdAt);
    const incomingCreatedMs = parseSprintTimestampMs(incoming.createdAt);
    if (existingCreatedMs > 0 && incomingCreatedMs > 0) {
        merged.createdAt = existingCreatedMs <= incomingCreatedMs ? existing.createdAt : incoming.createdAt;
    } else if (existingCreatedMs > 0 || incomingCreatedMs > 0) {
        merged.createdAt = existingCreatedMs > 0 ? existing.createdAt : incoming.createdAt;
    }

    return merged;
};

export const migrateAllSprintsToExperiences = async (): Promise<void> => {
    if (isMigrationRunning || hasMigratedSession) return;
    isMigrationRunning = true;
    try {
        console.log('[Migration] Ensuring parent category documents in experiences collection (Sprint, RiseBlog, Ignite, Challenge)...');
        await ensureExperienceCategoryDocs().catch(() => {});

        const allItemIds = new Set<string>();
        const legacyItemIds = new Set<string>();
        const canonicalPathsMap = new Map<string, Set<string>>();
        const sprintDocsMap: Record<string, any> = {};

        // 1. Scan collectionGroup('sprintdetails')
        try {
            const sgSnap = await getDocs(query(collectionGroup(db, 'sprintdetails')));
            sgSnap.forEach(d => {
                const parentId = d.ref.parent?.parent?.id;
                if (parentId && !EXPERIENCE_DOC_NAMES.includes(parentId as any)) {
                    allItemIds.add(parentId);
                    const path = d.ref.path;
                    const match = path.match(/^experiences\/(Sprint|RiseBlog|Ignite|Challenge)\/items\/[^/]+\/sprintdetails\/info$/);
                    if (match) {
                        const set = canonicalPathsMap.get(parentId) || new Set<string>();
                        set.add(match[1]);
                        canonicalPathsMap.set(parentId, set);
                    } else if (/^sprints\//.test(path) || /^experiences\/[^/]+\/sprintdetails\//.test(path)) {
                        legacyItemIds.add(parentId);
                    }
                    sprintDocsMap[parentId] = mergeSprintByRecency(sprintDocsMap[parentId], { ...sanitizeData(d.data()), id: parentId });
                }
            });
        } catch (e) {
            console.warn('[Migration] collectionGroup sprintdetails scan skipped:', e);
        }

        // 2. Scan collectionGroup('details')
        try {
            const dgSnap = await getDocs(query(collectionGroup(db, 'details')));
            dgSnap.forEach(d => {
                const parentId = d.ref.parent?.parent?.id;
                if (parentId && !EXPERIENCE_DOC_NAMES.includes(parentId as any)) {
                    allItemIds.add(parentId);
                    const path = d.ref.path;
                    if (/^sprints\//.test(path) || /^experiences\/[^/]+\/details\//.test(path)) {
                        legacyItemIds.add(parentId);
                    }
                    sprintDocsMap[parentId] = mergeSprintByRecency(sprintDocsMap[parentId], { ...sanitizeData(d.data()), id: parentId });
                }
            });
        } catch (e) {
            console.warn('[Migration] collectionGroup details scan skipped:', e);
        }

        // 3. Scan legacy sprints root collection
        try {
            const legSnap = await getDocs(collection(db, LEGACY_SPRINTS_COLLECTION));
            legSnap.forEach(d => {
                if (d.id && !EXPERIENCE_DOC_NAMES.includes(d.id as any)) {
                    allItemIds.add(d.id);
                    legacyItemIds.add(d.id);
                    const data = d.data();
                    if (data && Object.keys(data).length > 0) {
                        sprintDocsMap[d.id] = mergeSprintByRecency(sprintDocsMap[d.id], { ...sanitizeData(data), id: d.id });
                    }
                }
            });
        } catch (e) {
            console.warn('[Migration] legacy sprints root scan skipped:', e);
        }

        // 4. Scan experiences root collection for old flat documents
        try {
            const expSnap = await getDocs(collection(db, EXPERIENCES_COLLECTION));
            for (const d of expSnap.docs) {
                if (d.id && !EXPERIENCE_DOC_NAMES.includes(d.id as any)) {
                    allItemIds.add(d.id);
                    legacyItemIds.add(d.id);
                    const data = d.data();
                    if (data && Object.keys(data).length > 0) {
                        sprintDocsMap[d.id] = mergeSprintByRecency(sprintDocsMap[d.id], { ...sanitizeData(data), id: d.id });
                    }
                }
            }
        } catch (e) {
            console.warn('[Migration] experiences root scan skipped:', e);
        }

        // 5. Scan categorized subcollections: experiences/{Category}/items
        for (const cat of EXPERIENCE_DOC_NAMES) {
            try {
                const catSnap = await getDocs(collection(db, EXPERIENCES_COLLECTION, cat, 'items'));
                catSnap.forEach(d => {
                    if (d.id) {
                        allItemIds.add(d.id);
                        const data = d.data();
                        if (data && Object.keys(data).length > 0) {
                            sprintDocsMap[d.id] = mergeSprintByRecency(sprintDocsMap[d.id], { ...sanitizeData(data), id: d.id });
                        }
                    }
                });
            } catch (e) {}
        }

        let migratedCount = 0;
        for (const itemId of Array.from(allItemIds)) {
            if (!itemId || EXPERIENCE_DOC_NAMES.includes(itemId as any)) continue;
            try {
                let itemData = sprintDocsMap[itemId] || { id: itemId };
                if (!itemData.title && !itemData.blogBody && !itemData.igniteBody && !itemData.blogTitle) {
                    const full = await sprintService.getSprintById(itemId, true);
                    if (full) itemData = full;
                }

                if (!itemData.title && !itemData.blogBody && !itemData.igniteBody && !itemData.blogTitle) {
                    continue;
                }

                const { contentType, subcategory } = determineExperienceContentType(itemData);
                itemData.contentType = contentType;
                itemData.subcategory = subcategory;

                const docName = getExperienceDocName(itemData);
                const canonicalCats = canonicalPathsMap.get(itemId);
                const alreadyAtCanonical = Boolean(canonicalCats && canonicalCats.has(docName));
                const hasLegacyCopy = legacyItemIds.has(itemId);

                // Never rewrite already-migrated items on every session load (prevents clobbering updatedAt)
                if (alreadyAtCanonical && !hasLegacyCopy) {
                    continue;
                }

                // Write to hierarchical experience path while preserving original updatedAt
                await sprintService._writeSubcollections(itemId, itemData, { preserveUpdatedAt: true });

                // Confirm that the document has been successfully moved and is accessible in experiences
                const checkSnap = await getDoc(doc(db, EXPERIENCES_COLLECTION, docName, 'items', itemId, 'sprintdetails', 'info'));
                if (checkSnap.exists()) {
                    // Confirmed moved: Now safely delete from former sprints collection & old flat locations
                    await cleanupLegacySprintDocs(itemId);
                    migratedCount++;
                }
            } catch (err) {
                console.error(`[Migration] Failed relocating item ${itemId}:`, err);
            }
        }

        // Final cleanup sweep across remaining root docs in legacy 'sprints' collection
        try {
            const remainingSprintsSnap = await getDocs(collection(db, LEGACY_SPRINTS_COLLECTION));
            for (const rDoc of remainingSprintsSnap.docs) {
                await cleanupLegacySprintDocs(rDoc.id);
            }
        } catch (e) {}

        hasMigratedSession = true;
        console.log(`[Migration] Successfully structured ${migratedCount} items under category documents in experiences collection and deleted former sprints data.`);
    } catch (error) {
        console.error('[Migration] Global migration failed:', error);
    } finally {
        isMigrationRunning = false;
    }
};

const SPRINTS_COLLECTION = 'experiences';
const ENROLLMENTS_COLLECTION = 'enrollments';
const ORCHESTRATOR_LOGS = 'orchestrator_logs';
const ORCHESTRATION_COLLECTION = 'orchestration';
const ORCHESTRATION_SLOTS_COLLECTION = 'orchestration_slots';
const LINK_STATS_COLLECTION = 'link_stats';

/**
 * Converts nested arrays (like taskLinkedSources: number[][]) in DailyContent to a flat format (e.g., string[]) for Firestore compatibility.
 */
export const serializeSprint = (sprint: any): any => {
    if (!sprint) return sprint;
    const cloned = { ...sprint };
    if (Array.isArray(cloned.dailyContent)) {
        cloned.dailyContent = cloned.dailyContent.map((day: any) => {
            if (!day) return day;
            const dayClone = { ...day };
            const toOrderedArray = (raw: any): any[] | undefined => {
                if (Array.isArray(raw)) return raw;
                if (raw && typeof raw === 'object') {
                    const numericKeys = Object.keys(raw)
                        .filter((k) => /^\d+$/.test(k))
                        .map(Number)
                        .sort((a, b) => a - b);
                    if (numericKeys.length === 0) return [];
                    const maxIdx = numericKeys[numericKeys.length - 1];
                    const arr: any[] = Array(maxIdx + 1).fill(null);
                    numericKeys.forEach((k) => {
                        arr[k] = raw[String(k)];
                    });
                    return arr;
                }
                return undefined;
            };
            const normInputTypes = toOrderedArray(dayClone.taskInputTypes);
            if (normInputTypes) {
                dayClone.taskInputTypes = normInputTypes.map((t: any) => {
                    if (typeof t === 'string') {
                        const trimmed = t.trim();
                        return trimmed ? trimmed : 'text';
                    }
                    return 'text';
                });
            }
            const normSpread = toOrderedArray(dayClone.taskSpread);
            if (normSpread) {
                dayClone.taskSpread = normSpread.map((val: any) => {
                    if (val === true) return true;
                    if (val === false) return false;
                    return null;
                });
            }
            const normLinkedToNext = toOrderedArray(dayClone.taskLinkedToNext);
            if (normLinkedToNext) {
                dayClone.taskLinkedToNext = normLinkedToNext.map((val: any) => val === true);
            }
            const normLinkedSources = toOrderedArray(dayClone.taskLinkedSources);
            if (normLinkedSources) {
                dayClone.taskLinkedSources = normLinkedSources.map((item: any) => {
                    let arr: any[] = [];
                    if (Array.isArray(item)) {
                        arr = item;
                    } else if (typeof item === 'string') {
                        try {
                            const parsed = JSON.parse(item);
                            if (Array.isArray(parsed)) arr = parsed;
                        } catch (e) {
                            arr = [];
                        }
                    }
                    const cleaned = Array.from(
                        new Set(
                            arr
                                .map((n: any) => (typeof n === 'number' ? n : Number(n)))
                                .filter((n: number) => Number.isFinite(n))
                        )
                    );
                    return safeJSONStringify(cleaned);
                });
            }
            if (Array.isArray(dayClone.taskMultiTextLabels)) {
                dayClone.taskMultiTextLabels = dayClone.taskMultiTextLabels.map((item: any) => {
                    if (Array.isArray(item)) {
                        return safeJSONStringify(item);
                    }
                    if (typeof item === 'string') {
                        return item;
                    }
                    return '[]';
                });
            }
            if (Array.isArray(dayClone.taskMultiTextSignals)) {
                dayClone.taskMultiTextSignals = dayClone.taskMultiTextSignals.map((item: any) => {
                    if (Array.isArray(item) || (typeof item === 'object' && item !== null)) {
                        return safeJSONStringify(item);
                    }
                    if (typeof item === 'string') {
                        return item;
                    }
                    return '[]';
                });
            }
            if (Array.isArray(dayClone.taskMultiTextTags)) {
                dayClone.taskMultiTextTags = dayClone.taskMultiTextTags.map((item: any) => {
                    if (Array.isArray(item) || (typeof item === 'object' && item !== null)) {
                        return safeJSONStringify(item);
                    }
                    if (typeof item === 'string') {
                        return item;
                    }
                    return '[]';
                });
            }
            if (Array.isArray(dayClone.taskMultiTextLinks)) {
                dayClone.taskMultiTextLinks = dayClone.taskMultiTextLinks.map((item: any) => {
                    if (Array.isArray(item)) {
                        return safeJSONStringify(item);
                    }
                    if (typeof item === 'string') {
                        return item;
                    }
                    return '[]';
                });
            }
            return dayClone;
        });
    }
    if (cloned.pendingChanges) {
        cloned.pendingChanges = serializeSprint(cloned.pendingChanges);
    }
    return cloned;
};

/**
 * Deeply normalizes multi-text 2D/3D array structures on a daily content item.
 * Ensures taskMultiTextLabels is string[][], taskMultiTextSignals is string[][][],
 * taskMultiTextTags is string[][][], and taskMultiTextLinks is (string | null)[][].
 */
export const normalizeMultiTextDailyContent = (day: any): any => {
    if (!day || typeof day !== 'object') return day;
    const dayClone = { ...day };

    // 1. taskMultiTextLabels: string[][]
    if (dayClone.taskMultiTextLabels) {
        let labelsRaw = dayClone.taskMultiTextLabels;
        if (typeof labelsRaw === 'string') {
            try {
                const parsed = JSON.parse(labelsRaw);
                labelsRaw = Array.isArray(parsed) ? parsed : [];
            } catch (e) {
                labelsRaw = [];
            }
        }
        if (Array.isArray(labelsRaw)) {
            dayClone.taskMultiTextLabels = labelsRaw.map((stepItem: any) => {
                let stepParsed = stepItem;
                if (typeof stepItem === 'string') {
                    try {
                        const parsed = JSON.parse(stepItem);
                        stepParsed = Array.isArray(parsed) ? parsed : (stepItem.trim() ? [stepItem.trim()] : []);
                    } catch (e) {
                        stepParsed = stepItem.trim() ? [stepItem.trim()] : [];
                    }
                }
                if (Array.isArray(stepParsed)) {
                    return stepParsed.map((l: any) => (l === null || l === undefined) ? '' : String(l));
                }
                return [];
            });
        } else {
            dayClone.taskMultiTextLabels = [];
        }
    }

    // 2. taskMultiTextSignals: string[][][] (Step -> LabelIndex -> Signals[])
    if (dayClone.taskMultiTextSignals) {
        let signalsRaw = dayClone.taskMultiTextSignals;
        if (typeof signalsRaw === 'string') {
            try {
                const parsed = JSON.parse(signalsRaw);
                signalsRaw = Array.isArray(parsed) ? parsed : [];
            } catch (e) {
                signalsRaw = [];
            }
        }
        if (Array.isArray(signalsRaw)) {
            dayClone.taskMultiTextSignals = signalsRaw.map((stepItem: any) => {
                let stepParsed = stepItem;
                if (typeof stepItem === 'string') {
                    try {
                        stepParsed = JSON.parse(stepItem);
                    } catch (e) {
                        stepParsed = [];
                    }
                }
                if (Array.isArray(stepParsed)) {
                    return stepParsed.map((lblSignals: any) => {
                        let lblParsed = lblSignals;
                        if (typeof lblSignals === 'string') {
                            try {
                                const parsed = JSON.parse(lblSignals);
                                lblParsed = Array.isArray(parsed) ? parsed : (lblSignals.trim() ? [lblSignals.trim()] : []);
                            } catch (e) {
                                lblParsed = lblSignals.trim() ? [lblSignals.trim()] : [];
                            }
                        }
                        if (Array.isArray(lblParsed)) {
                            return lblParsed.filter(Boolean).map(String);
                        }
                        return [];
                    });
                }
                return [];
            });
        } else {
            dayClone.taskMultiTextSignals = [];
        }
    }

    // 3. taskMultiTextTags: string[][][] (Step -> LabelIndex -> Tags[])
    if (dayClone.taskMultiTextTags) {
        let tagsRaw = dayClone.taskMultiTextTags;
        if (typeof tagsRaw === 'string') {
            try {
                const parsed = JSON.parse(tagsRaw);
                tagsRaw = Array.isArray(parsed) ? parsed : [];
            } catch (e) {
                tagsRaw = [];
            }
        }
        if (Array.isArray(tagsRaw)) {
            dayClone.taskMultiTextTags = tagsRaw.map((stepItem: any) => {
                let stepParsed = stepItem;
                if (typeof stepItem === 'string') {
                    try {
                        stepParsed = JSON.parse(stepItem);
                    } catch (e) {
                        stepParsed = [];
                    }
                }
                if (Array.isArray(stepParsed)) {
                    return stepParsed.map((lblTags: any) => {
                        let lblParsed = lblTags;
                        if (typeof lblTags === 'string') {
                            try {
                                const parsed = JSON.parse(lblTags);
                                lblParsed = Array.isArray(parsed) ? parsed : (lblTags.trim() ? [lblTags.trim()] : []);
                            } catch (e) {
                                lblParsed = lblTags.trim() ? [lblTags.trim()] : [];
                            }
                        }
                        if (Array.isArray(lblParsed)) {
                            return lblParsed.filter(Boolean).map(String);
                        }
                        return [];
                    });
                }
                return [];
            });
        } else {
            dayClone.taskMultiTextTags = [];
        }
    }

    // 4. taskMultiTextLinks: (string | null)[][] (Step -> LabelIndex -> linkId)
    if (dayClone.taskMultiTextLinks) {
        let linksRaw = dayClone.taskMultiTextLinks;
        if (typeof linksRaw === 'string') {
            try {
                const parsed = JSON.parse(linksRaw);
                linksRaw = Array.isArray(parsed) ? parsed : [];
            } catch (e) {
                linksRaw = [];
            }
        }
        if (Array.isArray(linksRaw)) {
            dayClone.taskMultiTextLinks = linksRaw.map((stepItem: any) => {
                let stepParsed = stepItem;
                if (typeof stepItem === 'string') {
                    try {
                        const parsed = JSON.parse(stepItem);
                        stepParsed = Array.isArray(parsed) ? parsed : [stepItem];
                    } catch (e) {
                        stepParsed = [stepItem];
                    }
                }
                if (Array.isArray(stepParsed)) {
                    return stepParsed.map((link: any) => (link === null || link === undefined || link === '') ? null : String(link));
                }
                return [];
            });
        } else {
            dayClone.taskMultiTextLinks = [];
        }
    }

    return dayClone;
};

/**
 * Converts flat serialized values back into nested arrays (like taskLinkedSources: number[][]) for application usage.
 */
export const deserializeSprint = (sprint: any): any => {
    if (!sprint) return sprint;
    const cloned = { ...sprint };
    if (Array.isArray(cloned.dailyContent)) {
        cloned.dailyContent = cloned.dailyContent.map((day: any) => {
            if (!day) return day;
            let dayClone = { ...day };
            const toOrderedArray = (raw: any): any[] | undefined => {
                if (Array.isArray(raw)) return raw;
                if (raw && typeof raw === 'object') {
                    const numericKeys = Object.keys(raw)
                        .filter((k) => /^\d+$/.test(k))
                        .map(Number)
                        .sort((a, b) => a - b);
                    if (numericKeys.length === 0) return [];
                    const maxIdx = numericKeys[numericKeys.length - 1];
                    const arr: any[] = Array(maxIdx + 1).fill(null);
                    numericKeys.forEach((k) => {
                        arr[k] = raw[String(k)];
                    });
                    return arr;
                }
                return undefined;
            };
            const normInputTypes = toOrderedArray(dayClone.taskInputTypes);
            if (normInputTypes) {
                dayClone.taskInputTypes = normInputTypes.map((t: any) => {
                    if (typeof t === 'string') {
                        const trimmed = t.trim();
                        return trimmed ? trimmed : 'text';
                    }
                    return 'text';
                });
            }
            const normSpread = toOrderedArray(dayClone.taskSpread);
            if (normSpread) {
                dayClone.taskSpread = normSpread.map((val: any) => {
                    if (val === true) return true;
                    if (val === false) return false;
                    return null;
                });
            }
            const normLinkedToNext = toOrderedArray(dayClone.taskLinkedToNext);
            if (normLinkedToNext) {
                dayClone.taskLinkedToNext = normLinkedToNext.map((val: any) => val === true);
            }
            const normLinkedSources = toOrderedArray(dayClone.taskLinkedSources);
            if (normLinkedSources) {
                dayClone.taskLinkedSources = normLinkedSources.map((item: any) => {
                    let parsedArr: any[] = [];
                    if (typeof item === 'string') {
                        try {
                            const parsed = JSON.parse(item);
                            if (Array.isArray(parsed)) parsedArr = parsed;
                        } catch (e) {
                            parsedArr = [];
                        }
                    } else if (Array.isArray(item)) {
                        parsedArr = item;
                    }
                    return Array.from(
                        new Set(
                            parsedArr
                                .map((n: any) => (typeof n === 'number' ? n : Number(n)))
                                .filter((n: number) => Number.isFinite(n))
                        )
                    );
                });
            }
            dayClone = normalizeMultiTextDailyContent(dayClone);
            return dayClone;
        });
    }
    if (cloned.pendingChanges) {
        cloned.pendingChanges = deserializeSprint(cloned.pendingChanges);
    }
    return cloned;
};

// In-memory cache for resolved sprint documents
const sprintCache: Record<string, Sprint> = {};
const sprintVersionsCache: Record<string, SprintVersionSnapshot[]> = {};
let cachedAllEnrollments: { data: ParticipantSprint[]; cachedAt: number } | null = null;
let cachedPublishedSprints: { data: Sprint[]; cachedAt: number } | null = null;
let cachedAdminSprints: { data: Sprint[]; cachedAt: number } | null = null;
let cachedAdminCoachSprints: { data: Sprint[]; cachedAt: number } | null = null;
const cachedCoachSprintsMap = new Map<string, { data: Sprint[]; cachedAt: number }>();
let cachedOrchestrationData: { data: Record<string, any>; cachedAt: number } | null = null;
const SPRINT_CACHE_TTL_MS = 30 * 1000; // 30 seconds TTL

const notifyCoachesOnSprintStart = async (userId: string, sprintId: string, coachIdInput?: string) => {
    try {
        const { notificationService } = await import('./notificationService');
        // 1. Fetch user details
        const userDoc = await getDoc(doc(db, 'users', userId));
        const userData = userDoc.exists() ? userDoc.data() : null;
        const userName = userData?.name || 'A participant';

        // 2. Fetch sprint details
        const sprint = await sprintService.getSprintById(sprintId);
        const sprintTitle = sprint?.title || 'a sprint';

        // 3. Determine target coach IDs to notify
        const coachesToNotify = new Set<string>();
        if (coachIdInput && coachIdInput.trim() !== '') {
            coachesToNotify.add(coachIdInput.trim());
        }
        if (sprint?.coachId && sprint.coachId.trim() !== '') {
            coachesToNotify.add(sprint.coachId.trim());
        }



        const title = `🚀 New Sprint Started: ${sprintTitle}`;
        const body = `${userName} just started "${sprintTitle}". Check the app to review their progress and respond!`;
        const actionUrl = `/coach/sprints`;

        for (const coachId of Array.from(coachesToNotify)) {
            if (coachId && coachId !== userId) {
                await notificationService.createNotification(
                    coachId,
                    'coach_message',
                    title,
                    body,
                    { actionUrl, bypassActiveCheck: true }
                ).catch(err => console.error(`[SprintService] Failed to notify coach ${coachId}:`, err));
            }
        }
    } catch (err) {
        console.error('[SprintService] Error in notifyCoachesOnSprintStart:', err);
    }
};

export const deduplicateSprintsById = (sprints: Sprint[]): Sprint[] => {
    const map = new Map<string, Sprint>();
    for (const s of sprints) {
        if (s && s.id && typeof s.id === 'string' && !EXPERIENCE_DOC_NAMES.includes(s.id as any)) {
            if (!map.has(s.id)) {
                map.set(s.id, s);
            } else {
                map.set(s.id, mergeSprintByRecency(map.get(s.id)!, s));
            }
        }
    }
    return Array.from(map.values());
};

export const getReviewDeduplicationKey = (r: Partial<Review>): string => {
    if (!r) return '';
    const sId = (r.sprintId || '').trim();
    if (r.participantId && r.participantId.trim()) {
        return `s_${sId}_p_${r.participantId.trim().toLowerCase()}`;
    }
    const name = (r.userName || '').trim().toLowerCase();
    const comment = (r.comment || '').trim().toLowerCase();
    const rating = Number(r.rating) || 5;
    if (name || comment) {
        return `s_${sId}_u_${name}_r_${rating}_c_${comment.slice(0, 100)}`;
    }
    return r.id || `r_${Math.random()}`;
};

export const deduplicateReviews = (reviews: Review[]): Review[] => {
    if (!Array.isArray(reviews) || reviews.length === 0) return [];
    const map = new Map<string, Review>();
    
    const sorted = [...reviews].sort((a, b) => {
        const tA = a.timestamp ? new Date(a.timestamp).getTime() : 0;
        const tB = b.timestamp ? new Date(b.timestamp).getTime() : 0;
        return tB - tA;
    });

    for (const rev of sorted) {
        if (!rev) continue;
        const key = getReviewDeduplicationKey(rev);
        if (!key) continue;
        if (!map.has(key)) {
            map.set(key, rev);
        } else {
            const existing = map.get(key)!;
            const existingCommentLen = (existing.comment || '').trim().length;
            const newCommentLen = (rev.comment || '').trim().length;
            if (newCommentLen > existingCommentLen || (!existing.userAvatar && rev.userAvatar)) {
                map.set(key, rev);
            }
        }
    }

    return Array.from(map.values()).sort((a, b) => {
        const tA = a.timestamp ? new Date(a.timestamp).getTime() : 0;
        const tB = b.timestamp ? new Date(b.timestamp).getTime() : 0;
        return tB - tA;
    });
};

export const sprintService = {
    incrementLinkClick: async (referralCode: string, sprintId?: string | null) => {
        try {
            const docId = sprintId ? `${referralCode}_${sprintId}` : `${referralCode}_main`;
            const docRef = doc(db, LINK_STATS_COLLECTION, docId);
            await setDoc(docRef, {
                referralCode,
                sprintId: sprintId || 'main',
                clicks: increment(1),
                lastClickAt: serverTimestamp()
            }, { merge: true });
        } catch (error) {
            console.error("[Telemetry] Failed to log click:", error);
        }
    },

    subscribeToLinkStats: (referralCode: string, callback: (stats: Record<string, number>) => void) => {
        const q = query(collection(db, LINK_STATS_COLLECTION), where("referralCode", "==", referralCode));
        return onSnapshot(q, (snapshot) => {
            const statsMap: Record<string, number> = {};
            snapshot.forEach(doc => {
                const data = doc.data();
                statsMap[data.sprintId] = data.clicks || 0;
            });
            callback(statsMap);
        });
    },

    logOrchestratorResolution: async (log: Omit<OrchestratorLog, 'timestamp'>) => {
        try {
            const entry = sanitizeData({
                ...log,
                timestamp: new Date().toISOString()
            });
            await addDoc(collection(db, ORCHESTRATOR_LOGS), entry);
        } catch (e) {
            console.error("[Orchestrator] Logging failed:", e);
        }
    },

    createSprint: async (sprint: Sprint) => {
        const now = new Date().toISOString();
        const newSprint = sanitizeData({ ...sprint, createdAt: now, updatedAt: now, deleted: false });
        await ensureExperienceCategoryDocs().catch(() => {});
        await sprintService._writeSubcollections(sprint.id, newSprint);
        sprintCache[sprint.id] = newSprint;
        try {
            localStorage.setItem(`vectorise_sprint_cache_${sprint.id}`, safeJSONStringify(newSprint));
        } catch (e) {}
        return newSprint;
    },

    fetchAndCacheSprintInBackground: async (sprintId: string) => {
        if (!sprintId || typeof sprintId !== 'string' || !sprintId.trim() || sprintId === 'undefined' || sprintId.includes('/')) return;
        const cacheKey = `vectorise_sprint_cache_${sprintId}`;
        try {
            let sprintData: any = null;

            // 1. Try categorized experiences paths: experiences/{Category}/items/{sprintId}
            for (const cat of EXPERIENCE_DOC_NAMES) {
                try {
                    let detailsSnap = await getDoc(doc(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId, 'sprintdetails', 'info'));
                    if (!detailsSnap.exists()) {
                        detailsSnap = await getDoc(doc(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId, 'details', 'info'));
                    }
                    if (detailsSnap.exists()) {
                        sprintData = { id: sprintId, ...cleanDetailsData(detailsSnap.data()) };
                        break;
                    }
                } catch (e) {}
            }

            // 2. Try singular experience paths: experience/{Category}/items/{sprintId}
            if (!sprintData) {
                for (const cat of EXPERIENCE_DOC_NAMES) {
                    try {
                        let detailsSnap = await getDoc(doc(db, EXPERIENCE_SINGULAR_COLLECTION, cat, 'items', sprintId, 'sprintdetails', 'info'));
                        if (detailsSnap.exists()) {
                            sprintData = { id: sprintId, ...cleanDetailsData(detailsSnap.data()) };
                            break;
                        }
                    } catch (e) {}
                }
            }

            // 3. Fallback to flat experiences paths
            if (!sprintData) {
                let snap = await getDoc(doc(db, EXPERIENCES_COLLECTION, sprintId));
                let detailsSnap = await getDoc(doc(db, EXPERIENCES_COLLECTION, sprintId, 'sprintdetails', 'info'));
                if (!detailsSnap.exists()) {
                    detailsSnap = await getDoc(doc(db, EXPERIENCES_COLLECTION, sprintId, 'details', 'info'));
                }
                if (detailsSnap.exists()) {
                    sprintData = { id: sprintId, ...cleanDetailsData(detailsSnap.data()) };
                } else if (snap.exists() && snap.data()?.title) {
                    sprintData = { id: sprintId, ...cleanDetailsData(snap.data()) };
                }
            }

            if (!sprintData) return;
            
            const resolved = await sprintService.resolveSprintDays(sprintData);
            if (resolved) {
                sprintCache[sprintId] = resolved;
                try {
                    localStorage.setItem(cacheKey, safeJSONStringify(resolved));
                } catch (err) {
                    console.error("Failed to save to localStorage:", err);
                }
            }
        } catch (e: any) {
            console.warn(`[sprintService] Background fetch failed for sprint ${sprintId} (offline?):`, e.message);
        }
    },

    getSprintById: async (sprintId: string, forceRefresh: boolean = false): Promise<Sprint | null> => {
        if (!sprintId || typeof sprintId !== 'string' || !sprintId.trim() || sprintId === 'undefined' || sprintId.includes('/')) return null;
        const cacheKey = `vectorise_sprint_cache_${sprintId}`;
        
        // 1. Check in-memory cache first (skip if forceRefresh is true)
        if (!forceRefresh && sprintCache[sprintId]) {
            sprintService.fetchAndCacheSprintInBackground(sprintId).catch(() => {});
            return sprintCache[sprintId];
        }

        // 2. Check localStorage cache (skip if forceRefresh is true)
        if (!forceRefresh) {
            try {
                const localCached = localStorage.getItem(cacheKey);
                if (localCached) {
                    const parsed = JSON.parse(localCached);
                    sprintCache[sprintId] = parsed;
                    sprintService.fetchAndCacheSprintInBackground(sprintId).catch(() => {});
                    return parsed;
                }
            } catch (e) {
                console.error("Error reading sprint from localStorage cache:", e);
            }
        }

        // 3. No cache available. Fetch from Firestore across categorized documents
        try {
            console.log(`[sprintService] Fetching sprint ${sprintId} from Firestore...`);
            
            const fetchPromise: Promise<Sprint | null> = (async (): Promise<Sprint | null> => {
                let sprintData: any = null;

                // A. Try categorized experiences paths in parallel: experiences/{Category}/items/{sprintId}
                const catPromises = EXPERIENCE_DOC_NAMES.map(async (cat) => {
                    try {
                        let detailsSnap = await getDoc(doc(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId, 'sprintdetails', 'info'));
                        if (!detailsSnap.exists()) {
                            detailsSnap = await getDoc(doc(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId, 'details', 'info'));
                        }
                        if (detailsSnap.exists()) {
                            return { id: sprintId, ...cleanDetailsData(detailsSnap.data()) };
                        }
                    } catch (e) {}
                    return null;
                });
                const catResults = await Promise.all(catPromises);
                sprintData = catResults.find(r => r !== null);

                // B. Try singular experience paths in parallel: experience/{Category}/items/{sprintId}
                if (!sprintData) {
                    const singPromises = EXPERIENCE_DOC_NAMES.map(async (cat) => {
                        try {
                            let detailsSnap = await getDoc(doc(db, EXPERIENCE_SINGULAR_COLLECTION, cat, 'items', sprintId, 'sprintdetails', 'info'));
                            if (detailsSnap.exists()) {
                                return { id: sprintId, ...cleanDetailsData(detailsSnap.data()) };
                            }
                        } catch (e) {}
                        return null;
                    });
                    const singResults = await Promise.all(singPromises);
                    sprintData = singResults.find(r => r !== null);
                }

                // C. Fallback to flat experiences collection
                if (!sprintData) {
                    let snap = await getDoc(doc(db, EXPERIENCES_COLLECTION, sprintId));
                    let detailsSnap = await getDoc(doc(db, EXPERIENCES_COLLECTION, sprintId, 'sprintdetails', 'info'));
                    if (!detailsSnap.exists()) {
                        detailsSnap = await getDoc(doc(db, EXPERIENCES_COLLECTION, sprintId, 'details', 'info'));
                    }

                    if (detailsSnap.exists()) {
                        sprintData = { id: sprintId, ...cleanDetailsData(detailsSnap.data()) };
                    } else if (snap.exists() && snap.data()?.title) {
                        sprintData = { id: sprintId, ...cleanDetailsData(snap.data()) };
                    }
                }

                // Fallback D: Check if sprintId is an orchestration slot ID
                if (!sprintData) {
                    try {
                        const slotSnap = await getDoc(doc(db, ORCHESTRATION_SLOTS_COLLECTION, sprintId));
                        if (slotSnap.exists()) {
                            const slotData = slotSnap.data();
                            const targetId = slotData.sprintId || (slotData.sprintIds && slotData.sprintIds[0]);
                            if (targetId && targetId !== sprintId) {
                                return await sprintService.getSprintById(targetId);
                            }
                        }
                    } catch (e) {}
                }

                // Fallback E: Search collectionGroup('sprintdetails') or collectionGroup('details')
                if (!sprintData) {
                    try {
                        const q = query(collectionGroup(db, 'sprintdetails'));
                        const cgSnap = await getDocs(q);
                        for (const dDoc of cgSnap.docs) {
                            const parentId = dDoc.ref.parent?.parent?.id;
                            const data = dDoc.data();
                            if (parentId === sprintId || data.id === sprintId || data.sprintId === sprintId) {
                                sprintData = { id: parentId || sprintId, ...cleanDetailsData(data) };
                                break;
                            }
                        }
                    } catch (e) {}
                }

                if (!sprintData) return null;

                const resolved = await sprintService.resolveSprintDays(sprintData);
                if (resolved) {
                    sprintCache[sprintId] = resolved;
                    if (resolved.id && resolved.id !== sprintId) {
                        sprintCache[resolved.id] = resolved;
                    }
                    try {
                        localStorage.setItem(cacheKey, safeJSONStringify(resolved));
                        if (resolved.id) {
                            localStorage.setItem(`vectorise_sprint_cache_${resolved.id}`, safeJSONStringify(resolved));
                        }
                    } catch (err) {
                        console.error("Failed to save sprint to localStorage cache:", err);
                    }
                }
                return resolved;
            })();

            const timeoutPromise = new Promise<null>((resolve) => 
                setTimeout(() => {
                    console.warn(`[sprintService] getSprintById timeout check reached for ${sprintId}.`);
                    resolve(null);
                }, 12000)
            );

            const result = await Promise.race([fetchPromise, timeoutPromise]);
            if (result) {
                return result;
            }
            
            // If timed out or returned null from promise race, check local storage again
            const finalCheck = localStorage.getItem(cacheKey);
            return finalCheck ? JSON.parse(finalCheck) : null;
        } catch (err) {
            console.error(`[sprintService] Error fetching sprint ${sprintId}:`, err);
            const finalCheck = localStorage.getItem(cacheKey);
            return finalCheck ? JSON.parse(finalCheck) : null;
        }
    },

    getSprintsByIds: async (sprintIds: string[]) => {
        const validIds = Array.from(new Set((sprintIds || []).filter(id => !!id && typeof id === 'string' && id !== '')));
        if (validIds.length === 0) return [];
        try {
            const results: Sprint[] = [];
            const sprintPromises = validIds.map(id => sprintService.getSprintById(id));
            const fetched = await Promise.all(sprintPromises);
            for (const s of fetched) {
                if (s) results.push(s);
            }
            return results;
        } catch (error) {
            console.error("Error fetching sprints by IDs:", error);
            return [];
        }
    },

    subscribeToSprint: (sprintId: string, callback: (sprint: Sprint | null) => void) => {
        let latestDetails: any = null;
        let latestDays: Record<number, any> = {};
        const unsubs: (() => void)[] = [];

        const emitMerged = () => {
            if (!latestDetails) return;
            
            let dailyContent: any[] = [];
            const dayNums = Object.keys(latestDays).map(Number).sort((a, b) => a - b);
            
            if (dayNums.length > 0) {
                dayNums.forEach(d => {
                    dailyContent.push({ day: d, ...latestDays[d] });
                });
            } else if (Array.isArray(latestDetails.dailyContent) && latestDetails.dailyContent.length > 0) {
                dailyContent = latestDetails.dailyContent;
            }

            const mergedSprint = {
                ...latestDetails,
                dailyContent
            };
            
            const deserialized = deserializeSprint(mergedSprint);
            
            // Keep in-memory & localStorage cache updated with the latest realtime snapshot
            sprintCache[sprintId] = deserialized;
            try {
                localStorage.setItem(`vectorise_sprint_cache_${sprintId}`, safeJSONStringify(deserialized));
            } catch (e) {}

            callback(deserialized);
        };

        // Set up listeners on categorized paths
        for (const cat of EXPERIENCE_DOC_NAMES) {
            try {
                const catDetailsRef = doc(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId, 'sprintdetails', 'info');
                const u1 = onSnapshot(catDetailsRef, (snap) => {
                    if (snap.exists()) {
                        latestDetails = { id: sprintId, ...cleanDetailsData(snap.data()) };
                        emitMerged();
                    }
                }, () => {});
                unsubs.push(u1);

                const catDaysRef = collection(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId, 'days');
                const u2 = onSnapshot(catDaysRef, (snap) => {
                    if (!snap.empty) {
                        const days: Record<number, any> = {};
                        snap.forEach(dDoc => {
                            const data = dDoc.data();
                            const dayNum = parseInt(dDoc.id.replace('day ', ''));
                            if (!isNaN(dayNum)) {
                                days[dayNum] = data;
                            }
                        });
                        latestDays = { ...latestDays, ...days };
                        emitMerged();
                    }
                }, () => {});
                unsubs.push(u2);
            } catch (e) {}
        }

        // Listen to legacy flat experiences & sprints details
        try {
            const detailsRef = doc(db, EXPERIENCES_COLLECTION, sprintId, 'sprintdetails', 'info');
            const u3 = onSnapshot(detailsRef, async (detailsSnap) => {
                if (detailsSnap.exists()) {
                    latestDetails = { id: sprintId, ...cleanDetailsData(detailsSnap.data()) };
                    emitMerged();
                } else if (!latestDetails) {
                    sprintService.getSprintById(sprintId).then(res => {
                        if (res) {
                            latestDetails = res;
                            emitMerged();
                        }
                    }).catch(() => {});
                }
            }, () => {});
            unsubs.push(u3);

            const unsubDays = onSnapshot(collection(db, EXPERIENCES_COLLECTION, sprintId, 'days'), async (daysSnap) => {
                if (!daysSnap.empty) {
                    const days: Record<number, any> = {};
                    daysSnap.forEach(dDoc => {
                        const data = dDoc.data();
                        const dayNum = parseInt(dDoc.id.replace('day ', ''));
                        if (!isNaN(dayNum)) {
                            days[dayNum] = data;
                        }
                    });
                    latestDays = { ...latestDays, ...days };
                    emitMerged();
                }
            }, () => {});
            unsubs.push(unsubDays);
        } catch (e) {}

        // Initial fallback check
        sprintService.getSprintById(sprintId).then((res) => {
            if (res && !latestDetails) {
                latestDetails = res;
                emitMerged();
            }
        }).catch(() => {});

        return () => {
            unsubs.forEach(u => {
                try { u(); } catch (e) {}
            });
        };
    },

    getExperiencesByCategory: async (categoryName: ExperienceDocName): Promise<Sprint[]> => {
        try {
            const colRef = collection(db, EXPERIENCES_COLLECTION, categoryName, 'items');
            const snap = await getDocs(colRef);
            const items: Sprint[] = [];
            for (const d of snap.docs) {
                const item = await sprintService.getSprintById(d.id);
                if (item && item.deleted !== true) {
                    items.push(item);
                }
            }
            return items;
        } catch (e) {
            console.error(`Error getting experiences for category ${categoryName}:`, e);
            return [];
        }
    },

    subscribeToExperiencesByCategory: (categoryName: ExperienceDocName, callback: (sprints: Sprint[]) => void) => {
        try {
            const colRef = collection(db, EXPERIENCES_COLLECTION, categoryName, 'items');
            return onSnapshot(colRef, async (snap) => {
                const ids = snap.docs.map(d => d.id);
                const items = await sprintService.getSprintsByIds(ids);
                callback(items.filter(i => i.deleted !== true));
            }, (err) => {
                console.warn(`subscribeToExperiencesByCategory error for ${categoryName}:`, err);
            });
        } catch (e) {
            console.error(`Error subscribing to experiences category ${categoryName}:`, e);
            return () => {};
        }
    },

    getCoachSprints: async (coachId: string) => {
        if (!coachId) return [];
        const cached = cachedCoachSprintsMap.get(coachId);
        if (cached && Date.now() - cached.cachedAt < SPRINT_CACHE_TTL_MS) {
            return cached.data;
        }

        const q = query(collectionGroup(db, 'sprintdetails'));
        const snap = await getDocs(q);
        const rawList: Sprint[] = [];
        snap.docs.forEach(d => {
            const id = d.ref.parent?.parent?.id;
            if (id && !EXPERIENCE_DOC_NAMES.includes(id as any)) {
                const data = sanitizeData(d.data()) as Sprint;
                data.id = id;
                const { contentType, subcategory } = determineExperienceContentType(data);
                data.contentType = contentType;
                data.subcategory = subcategory;
                rawList.push(data);
            }
        });
        const merged = deduplicateSprintsById(rawList).filter(data => data.coachId === coachId && data.deleted !== true);
        const resolved = sortSprintsByMostRecent(await sprintService.resolveSprintsList(merged));
        cachedCoachSprintsMap.set(coachId, { data: resolved, cachedAt: Date.now() });
        return resolved;
    },

    getAdminCoachSprints: async () => {
        if (cachedAdminCoachSprints && Date.now() - cachedAdminCoachSprints.cachedAt < SPRINT_CACHE_TTL_MS) {
            return cachedAdminCoachSprints.data;
        }

        const q = query(collectionGroup(db, 'sprintdetails'));
        const snap = await getDocs(q);
        const rawList: Sprint[] = [];
        snap.docs.forEach(d => {
            const id = d.ref.parent?.parent?.id;
            if (id && !EXPERIENCE_DOC_NAMES.includes(id as any)) {
                const data = sanitizeData(d.data()) as Sprint;
                data.id = id;
                rawList.push(data);
            }
        });
        const merged = deduplicateSprintsById(rawList).filter(data => data.deleted !== true);
        const resolved = await sprintService.resolveSprintsList(merged);
        const filtered = sortSprintsByMostRecent(resolved.filter(s => 
            s.sprintType === 'Foundational' || 
            s.sprintType === 'Fundamentals' || 
            s.sprintType === 'Core' || 
            s.sprintType === 'Expert' || 
            s.category === 'Core Platform Sprint' || 
            s.category === 'Growth Fundamentals'
        ));
        cachedAdminCoachSprints = { data: filtered, cachedAt: Date.now() };
        return filtered;
    },

    subscribeToCoachSprints: (coachId: string, callback: (sprints: Sprint[]) => void) => {
        ensureSeedBlogsInFirestore().catch(() => {});
        migrateAllSprintsToExperiences().catch(() => {});
        const q = query(collectionGroup(db, 'sprintdetails'));
        return onSnapshot(q, async (snap) => {
            const rawList: Sprint[] = [];
            snap.docs.forEach(d => {
                const id = d.ref.parent?.parent?.id;
                if (id && !EXPERIENCE_DOC_NAMES.includes(id as any)) {
                    const data = sanitizeData(d.data()) as Sprint;
                    data.id = id;
                    const { contentType, subcategory } = determineExperienceContentType(data);
                    data.contentType = contentType;
                    data.subcategory = subcategory;
                    rawList.push(data);
                }
            });
            const merged = deduplicateSprintsById(rawList).filter(data => data.coachId === coachId && data.deleted !== true);
            const resolved = sortSprintsByMostRecent(await sprintService.resolveSprintsList(merged));
            if (coachId) {
                cachedCoachSprintsMap.set(coachId, { data: resolved, cachedAt: Date.now() });
            }
            callback(resolved);
        });
    },

    getAdminSprints: async () => {
        if (cachedAdminSprints && Date.now() - cachedAdminSprints.cachedAt < SPRINT_CACHE_TTL_MS) {
            return cachedAdminSprints.data;
        }

        ensureSeedBlogsInFirestore().catch(() => {});
        migrateAllSprintsToExperiences().catch(() => {});
        const q = query(collectionGroup(db, 'sprintdetails'));
        const snap = await getDocs(q);
        const rawList: Sprint[] = [];
        snap.docs.forEach(d => {
            const id = d.ref.parent?.parent?.id;
            if (id && !EXPERIENCE_DOC_NAMES.includes(id as any)) {
                const data = sanitizeData(d.data()) as Sprint;
                data.id = id;
                const { contentType, subcategory } = determineExperienceContentType(data);
                data.contentType = contentType;
                data.subcategory = subcategory;
                rawList.push(data);
            }
        });
        const merged = deduplicateSprintsById(rawList).filter(data => data.deleted !== true);
        const resolved = sortSprintsByMostRecent(await sprintService.resolveSprintsList(merged));
        cachedAdminSprints = { data: resolved, cachedAt: Date.now() };
        return resolved;
    },

    subscribeToAdminSprints: (callback: (sprints: Sprint[]) => void, onError?: (error: any) => void) => {
        ensureSeedBlogsInFirestore().catch(() => {});
        migrateAllSprintsToExperiences().catch(() => {});
        const q = query(collectionGroup(db, 'sprintdetails'));
        return onSnapshot(q, async (snap) => {
            const rawList: Sprint[] = [];
            snap.docs.forEach(d => {
                const id = d.ref.parent?.parent?.id;
                if (id && !EXPERIENCE_DOC_NAMES.includes(id as any)) {
                    const data = sanitizeData(d.data()) as Sprint;
                    data.id = id;
                    const { contentType, subcategory } = determineExperienceContentType(data);
                    data.contentType = contentType;
                    data.subcategory = subcategory;
                    rawList.push(data);
                }
            });
            const merged = deduplicateSprintsById(rawList).filter(data => data.deleted !== true);
            const resolved = sortSprintsByMostRecent(await sprintService.resolveSprintsList(merged));
            cachedAdminSprints = { data: resolved, cachedAt: Date.now() };
            callback(resolved);
        }, (error) => {
            if (onError) onError(error);
        });
    },

    subscribeToAllSprints: (callback: (sprints: Sprint[]) => void, onError?: (error: any) => void) => {
        ensureSeedBlogsInFirestore().catch(() => {});
        migrateAllSprintsToExperiences().catch(() => {});
        const q = query(collectionGroup(db, 'sprintdetails'));
        return onSnapshot(q, async (snap) => {
            const rawList: Sprint[] = [];
            snap.docs.forEach(d => {
                const id = d.ref.parent?.parent?.id;
                if (id && !EXPERIENCE_DOC_NAMES.includes(id as any)) {
                    const data = sanitizeData(d.data()) as Sprint;
                    data.id = id;
                    const { contentType, subcategory } = determineExperienceContentType(data);
                    data.contentType = contentType;
                    data.subcategory = subcategory;
                    rawList.push(data);
                }
            });
            const resolved = sortSprintsByMostRecent(await sprintService.resolveSprintsList(rawList));
            callback(resolved);
        }, (error) => {
            if (onError) onError(error);
        });
    },

    getPublishedSprints: async () => {
        if (cachedPublishedSprints && Date.now() - cachedPublishedSprints.cachedAt < SPRINT_CACHE_TTL_MS) {
            return cachedPublishedSprints.data;
        }

        ensureSeedBlogsInFirestore().catch(() => {});
        migrateAllSprintsToExperiences().catch(() => {});
        const q = query(collectionGroup(db, 'sprintdetails'));
        const snap = await getDocs(q);
        const rawList: Sprint[] = [];
        snap.docs.forEach(d => {
            const id = d.ref.parent?.parent?.id;
            if (id && !EXPERIENCE_DOC_NAMES.includes(id as any)) {
                const data = sanitizeData(d.data()) as Sprint;
                data.id = id;
                const { contentType, subcategory } = determineExperienceContentType(data);
                data.contentType = contentType;
                data.subcategory = subcategory;
                rawList.push(data);
            }
        });
        const merged = deduplicateSprintsById(rawList).filter(data => {
            if (data.deleted === true) return false;
            if (data.contentType === 'blog') return data.approvalStatus === 'approved';
            if (data.contentType === 'ignite') return data.published === true || data.approvalStatus === 'approved';
            return data.approvalStatus === 'approved' && data.published === true;
        });
        const resolved = sortSprintsByMostRecent(await sprintService.resolveSprintsList(merged));
        cachedPublishedSprints = { data: resolved, cachedAt: Date.now() };
        return resolved;
    },

    subscribeToPublishedSprints: (callback: (sprints: Sprint[]) => void, onError?: (error: any) => void) => {
        ensureSeedBlogsInFirestore().catch(() => {});
        migrateAllSprintsToExperiences().catch(() => {});
        const q = query(collectionGroup(db, 'sprintdetails'));
        return onSnapshot(q, async (snap) => {
            const rawList: Sprint[] = [];
            snap.docs.forEach(d => {
                const id = d.ref.parent?.parent?.id;
                if (id && !EXPERIENCE_DOC_NAMES.includes(id as any)) {
                    const data = sanitizeData(d.data()) as Sprint;
                    data.id = id;
                    const { contentType, subcategory } = determineExperienceContentType(data);
                    data.contentType = contentType;
                    data.subcategory = subcategory;
                    rawList.push(data);
                }
            });
            const merged = deduplicateSprintsById(rawList).filter(data => {
                if (data.deleted === true) return false;
                if (data.contentType === 'blog') return data.approvalStatus === 'approved';
                if (data.contentType === 'ignite') return data.published === true || data.approvalStatus === 'approved';
                return data.approvalStatus === 'approved' && data.published === true;
            });
            const resolved = sortSprintsByMostRecent(await sprintService.resolveSprintsList(merged));
            cachedPublishedSprints = { data: resolved, cachedAt: Date.now() };
            callback(resolved);
        }, (error) => {
            if (onError) onError(error);
        });
    },

    resolveSprintDays: async (sprint: Sprint): Promise<Sprint> => {
        if (!sprint || !sprint.id) return sprint;
        
        // Fast path: If dailyContent is already populated in the sprint, return immediately
        if (Array.isArray(sprint.dailyContent) && sprint.dailyContent.length > 0) {
            return deserializeSprint(sprint);
        }

        try {
            const { contentType, subcategory } = determineExperienceContentType(sprint);
            sprint.contentType = contentType;
            sprint.subcategory = subcategory;
            const primaryDocName = getExperienceDocName(sprint);

            let daysSnap: any = null;

            // 1. Check primary categorized path: experiences/{Category}/items/{sprint.id}/days
            try {
                daysSnap = await getDocs(collection(db, EXPERIENCES_COLLECTION, primaryDocName, 'items', sprint.id, 'days'));
            } catch (e) {}

            // 2. Check other categories in parallel if empty
            if (!daysSnap || daysSnap.empty) {
                const otherCatSnaps = await Promise.all(
                    EXPERIENCE_DOC_NAMES.filter(c => c !== primaryDocName).map(async (cat) => {
                        try {
                            const snap = await getDocs(collection(db, EXPERIENCES_COLLECTION, cat, 'items', sprint.id, 'days'));
                            return !snap.empty ? snap : null;
                        } catch (e) { return null; }
                    })
                );
                daysSnap = otherCatSnaps.find(s => s !== null);
            }

            // 3. Check singular experience collection in parallel: experience/{Category}/items/{sprint.id}/days
            if (!daysSnap || daysSnap.empty) {
                const singSnaps = await Promise.all(
                    EXPERIENCE_DOC_NAMES.map(async (cat) => {
                        try {
                            const snap = await getDocs(collection(db, EXPERIENCE_SINGULAR_COLLECTION, cat, 'items', sprint.id, 'days'));
                            return !snap.empty ? snap : null;
                        } catch (e) { return null; }
                    })
                );
                daysSnap = singSnaps.find(s => s !== null);
            }

            // 4. Fallback to flat experiences collection
            if (!daysSnap || daysSnap.empty) {
                try {
                    daysSnap = await getDocs(collection(db, EXPERIENCES_COLLECTION, sprint.id, 'days'));
                } catch (e) {}
            }

            const loadedDays: Record<number, any> = {};
            if (daysSnap && !daysSnap.empty) {
                daysSnap.forEach((dDoc: any) => {
                    const data = dDoc.data();
                    const dayNum = parseInt(dDoc.id.replace('day ', ''));
                    if (!isNaN(dayNum)) {
                        loadedDays[dayNum] = data;
                    }
                });
            }

            if (Object.keys(loadedDays).length > 0) {
                const dailyContent = [];
                const maxDay = Math.max(...Object.keys(loadedDays).map(Number));
                for (let d = 1; d <= maxDay; d++) {
                    if (loadedDays[d]) {
                        dailyContent.push({ day: d, ...loadedDays[d] });
                    }
                }
                sprint.dailyContent = dailyContent;
            } else if (sprint.dailyContent && sprint.dailyContent.length > 0) {
                // Auto-migrate old format sprint to new subcollections in the background without clobbering updatedAt
                sprintService._writeSubcollections(sprint.id, sprint, { preserveUpdatedAt: true }).catch(() => {});
            }
        } catch (err) {
            console.error("Error resolving sprint subcollection days:", err);
        }
        return deserializeSprint(sprint);
    },

    resolveSprintsList: async (sprints: Sprint[]): Promise<Sprint[]> => {
        const uniqueInputs = deduplicateSprintsById(sprints);
        const results = uniqueInputs.map((s) => {
            const cached = sprintCache[s.id];
            if (cached) {
                const cachedMs = getSprintRecencyMs(cached);
                const incomingMs = getSprintRecencyMs(s);
                if (incomingMs > cachedMs || cachedMs === 0) {
                    const deserialized = deserializeSprint(s);
                    const merged = {
                        ...cached,
                        ...deserialized,
                        dailyContent:
                            Array.isArray(deserialized.dailyContent) && deserialized.dailyContent.length > 0
                                ? deserialized.dailyContent
                                : cached.dailyContent,
                    };
                    sprintCache[s.id] = merged;
                    return merged;
                }
                return cached;
            }
            const deserialized = deserializeSprint(s);
            sprintCache[s.id] = deserialized;
            return deserialized;
        });
        return sortSprintsByMostRecent(results);
    },

    _writeSubcollections: async (sprintId: string, sprintData: any, options?: { preserveUpdatedAt?: boolean }) => {
        try {
            const serializedSprint = serializeSprint(sprintData);
            const { 
                dailyContent, 
                ...metadata 
            } = serializedSprint;
            
            const { contentType, subcategory } = determineExperienceContentType(metadata);
            metadata.contentType = contentType;
            metadata.subcategory = subcategory;

            const docName = getExperienceDocName(metadata);
            const effectiveUpdatedAt =
                options?.preserveUpdatedAt && parseSprintTimestampMs(metadata.updatedAt) > 0
                    ? metadata.updatedAt
                    : new Date().toISOString();
            const detailsData = sanitizeData({ ...metadata, contentType, subcategory, updatedAt: effectiveUpdatedAt });
            
            // Clean up dailyContent from detailsData
            delete (detailsData as any).dailyContent;

            // Ensure parent category documents exist in background (non-blocking)
            ensureExperienceCategoryDocs().catch(() => {});

            // Immediately sync memory, list, & localStorage caches for instant responsiveness
            const updatedSprintObj = { ...sprintData, id: sprintId, updatedAt: detailsData.updatedAt };
            sprintCache[sprintId] = updatedSprintObj;
            cachedAdminSprints = null;
            cachedAdminCoachSprints = null;
            cachedCoachSprintsMap.clear();
            try {
                localStorage.setItem(`vectorise_sprint_cache_${sprintId}`, safeJSONStringify(updatedSprintObj));
            } catch (err) {}
            
            // Perform all primary document and day writes atomically using a single writeBatch
            const batch = writeBatch(db);

            // 1. Hierarchical categorized paths: experiences/{Category}/items/{sprintId}/...
            batch.set(doc(db, EXPERIENCES_COLLECTION, docName, 'items', sprintId, 'sprintdetails', 'info'), detailsData);
            batch.set(doc(db, EXPERIENCES_COLLECTION, docName, 'items', sprintId, 'details', 'info'), detailsData);
            batch.set(doc(db, EXPERIENCES_COLLECTION, docName, 'items', sprintId), {
                id: sprintId,
                title: metadata.title || metadata.blogTitle || metadata.igniteTitle || '',
                contentType,
                subcategory,
                updatedAt: detailsData.updatedAt
            }, { merge: true });

            // 2. Singular experience collection alias
            batch.set(doc(db, EXPERIENCE_SINGULAR_COLLECTION, docName, 'items', sprintId, 'sprintdetails', 'info'), detailsData);
            batch.set(doc(db, EXPERIENCE_SINGULAR_COLLECTION, docName, 'items', sprintId, 'details', 'info'), detailsData);

            // 3. Write all days in the same atomic batch
            if (Array.isArray(dailyContent)) {
                dailyContent.forEach((day) => {
                    if (!day || typeof day.day === 'undefined') return;
                    const dayNum = day.day;
                    const dayData = sanitizeData(day);
                    
                    const catDayRef = doc(db, EXPERIENCES_COLLECTION, docName, 'items', sprintId, 'days', `day ${dayNum}`);
                    batch.set(catDayRef, dayData);

                    const singDayRef = doc(db, EXPERIENCE_SINGULAR_COLLECTION, docName, 'items', sprintId, 'days', `day ${dayNum}`);
                    batch.set(singDayRef, dayData);
                });
            }

            // Commit all document and subcollection writes in ONE atomic network roundtrip
            await batch.commit();

            // Background cleanups that should NEVER block or slow down user saving:
            cleanupLegacySprintDocs(sprintId).catch(() => {});

            (async () => {
                // If duration was reduced, clean up orphaned days in the background
                if (Array.isArray(dailyContent)) {
                    try {
                        const daysSnap = await getDocs(collection(db, EXPERIENCES_COLLECTION, docName, 'items', sprintId, 'days'));
                        const newDayNums = new Set(dailyContent.map(d => d.day));
                        const deletePromises: Promise<any>[] = [];
                        for (const dDoc of daysSnap.docs) {
                            const dayNum = parseInt(dDoc.id.replace('day ', ''));
                            if (!isNaN(dayNum) && !newDayNums.has(dayNum)) {
                                deletePromises.push(deleteDoc(dDoc.ref).catch(() => {}));
                                deletePromises.push(deleteDoc(doc(db, EXPERIENCE_SINGULAR_COLLECTION, docName, 'items', sprintId, 'days', dDoc.id)).catch(() => {}));
                            }
                        }
                        if (deletePromises.length > 0) {
                            await Promise.all(deletePromises);
                        }
                    } catch (e) {}
                }

                // Cleanup other categories if item was re-categorized
                for (const otherCat of EXPERIENCE_DOC_NAMES) {
                    if (otherCat !== docName) {
                        try {
                            await Promise.all([
                                deleteDoc(doc(db, EXPERIENCES_COLLECTION, otherCat, 'items', sprintId, 'sprintdetails', 'info')).catch(() => {}),
                                deleteDoc(doc(db, EXPERIENCES_COLLECTION, otherCat, 'items', sprintId, 'details', 'info')).catch(() => {}),
                                deleteDoc(doc(db, EXPERIENCES_COLLECTION, otherCat, 'items', sprintId)).catch(() => {}),
                                deleteDoc(doc(db, EXPERIENCE_SINGULAR_COLLECTION, otherCat, 'items', sprintId, 'sprintdetails', 'info')).catch(() => {}),
                                deleteDoc(doc(db, EXPERIENCE_SINGULAR_COLLECTION, otherCat, 'items', sprintId, 'details', 'info')).catch(() => {})
                            ]);
                        } catch (e) {}
                    }
                }
            })().catch(() => {});
        } catch (err) {
            console.error("Error writing subcollections:", err);
            throw err;
        }
    },

    addReview: async (sprintId: string, review: Omit<Review, 'id' | 'sprintId'> & { id?: string }) => {
        try {
            if (!sprintId) throw new Error("sprintId is required for review");
            const ratingNum = Math.min(5, Math.max(1, Number(review.rating) || 5));
            const reviewId = review.id || (review.participantId ? `${sprintId}_${review.participantId}` : `rev_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`);
            
            const reviewData: Review = {
                id: reviewId,
                sprintId,
                participantId: review.participantId || '',
                userName: review.userName || 'Anonymous Participant',
                userAvatar: review.userAvatar || '',
                rating: ratingNum,
                comment: (review.comment || '').trim(),
                timestamp: review.timestamp || new Date().toISOString()
            };

            const sanitized = sanitizeData(reviewData);

            // 1. Primary write to root 'reviews' collection for global real-time indexing & listening
            try {
                const rootCol = collection(db, 'reviews');
                await setDoc(doc(rootCol, reviewId), sanitized, { merge: true });
            } catch (e) {
                console.warn("[addReview] Error saving to root reviews collection:", e);
            }

            // 2. Write to hierarchical experiences subcollections across all categories (Sprint, RiseBlog, Ignite, Challenge)
            for (const cat of EXPERIENCE_DOC_NAMES) {
                try {
                    const catSubCol = collection(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId, 'reviews');
                    await setDoc(doc(catSubCol, reviewId), sanitized, { merge: true });
                } catch (e) {}
            }

            // 3. Write to flat subcollections for backward compatibility
            try {
                const flatSubCol = collection(db, EXPERIENCES_COLLECTION, sprintId, 'reviews');
                await setDoc(doc(flatSubCol, reviewId), sanitized, { merge: true });
            } catch (e) {}

            try {
                const legacySubCol = collection(db, LEGACY_SPRINTS_COLLECTION, sprintId, 'reviews');
                await setDoc(doc(legacySubCol, reviewId), sanitized, { merge: true });
            } catch (e) {}

            // 4. Update the Sprint documents with real-time calculated average rating and reviews count
            try {
                const allReviews = await sprintService.getReviewsForSprint(sprintId);
                const combinedList = deduplicateReviews([reviewData, ...allReviews]);
                const count = combinedList.length;
                const sum = combinedList.reduce((acc, r) => acc + (Number(r.rating) || 5), 0);
                const avgRating = count > 0 ? Number((sum / count).toFixed(1)) : 5;

                const statsUpdate = {
                    rating: avgRating,
                    averageRating: avgRating,
                    reviewsCount: count,
                    totalRatings: count,
                    totalRatingSum: sum,
                    updatedAt: new Date().toISOString()
                };

                for (const cat of EXPERIENCE_DOC_NAMES) {
                    try {
                        const sprintDocRef = doc(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId);
                        const sSnap = await getDoc(sprintDocRef);
                        if (sSnap.exists()) {
                            await updateDoc(sprintDocRef, statsUpdate).catch(() => {});
                        }
                    } catch (e) {}
                }

                try {
                    const flatDocRef = doc(db, EXPERIENCES_COLLECTION, sprintId);
                    const fSnap = await getDoc(flatDocRef);
                    if (fSnap.exists()) {
                        await updateDoc(flatDocRef, statsUpdate).catch(() => {});
                    }
                } catch (e) {}
            } catch (errStats) {
                console.warn("[addReview] Non-fatal error updating sprint doc rating stats:", errStats);
            }

            // 5. Update local cache for instant offline responsiveness
            try {
                const cacheKey = `vectorise_reviews_${sprintId}`;
                const existing = JSON.parse(localStorage.getItem(cacheKey) || '[]');
                const filtered = Array.isArray(existing) ? existing.filter((r: any) => r.id !== reviewId && r.participantId !== review.participantId) : [];
                filtered.unshift(reviewData);
                localStorage.setItem(cacheKey, JSON.stringify(deduplicateReviews(filtered)));
            } catch (e) {}

            return reviewId;
        } catch (err) {
            console.error("[addReview] Error adding review:", err);
            throw err;
        }
    },

    deleteReview: async (
        sprintId: string,
        review: { id: string; participantId?: string; userName?: string; comment?: string; rating?: number }
    ): Promise<void> => {
        if (!sprintId || !review?.id) throw new Error("sprintId and review id are required");

        const targetIds = new Set<string>([review.id.trim()]);
        const rawParticipantId = (review.participantId || '').trim();
        const targetParticipantId = rawParticipantId.toLowerCase();
        const targetUserName = (review.userName || '').trim().toLowerCase();
        const targetComment = (review.comment || '').trim().toLowerCase();
        const targetRating = Number(review.rating) || 0;

        if (rawParticipantId) {
            targetIds.add(`${sprintId}_${rawParticipantId}`);
        }

        const shouldRemoveDoc = (docId: string, data: any): boolean => {
            if (targetIds.has(String(docId || '').trim())) return true;
            const docPid = String(data?.participantId || '').trim().toLowerCase();
            if (targetParticipantId && docPid === targetParticipantId) return true;
            if (!targetParticipantId && !docPid) {
                const docName = String(data?.userName || '').trim().toLowerCase();
                const docComment = String(data?.comment || '').trim().toLowerCase();
                const docRating = Number(data?.rating) || 0;
                if (
                    (targetUserName || targetComment) &&
                    docName === targetUserName &&
                    docComment === targetComment &&
                    (!targetRating || docRating === targetRating)
                ) {
                    return true;
                }
            }
            return false;
        };

        // 1. Try authenticated server-side Admin SDK deletion first (handles all Firestore paths atomically
        //    even if client security rules restrict delete on review collections).
        let serverDeleted = false;
        let serverErrorMessage = '';
        try {
            const currentUser = auth.currentUser;
            if (currentUser) {
                const idToken = await currentUser.getIdToken();
                const response = await fetch('/api/admin/delete-review', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${idToken}`,
                    },
                    body: JSON.stringify({
                        sprintId,
                        review: {
                            id: review.id,
                            participantId: rawParticipantId,
                            userName: review.userName || '',
                            comment: review.comment || '',
                            rating: targetRating,
                        },
                    }),
                });
                if (response.ok) {
                    serverDeleted = true;
                } else {
                    const errBody = await response.json().catch(() => null);
                    serverErrorMessage = errBody?.error || `Server deletion failed (${response.status})`;
                    console.warn('[deleteReview] Admin endpoint returned non-OK:', response.status, serverErrorMessage);
                }
            }
        } catch (serverErr: any) {
            serverErrorMessage = serverErr?.message || '';
            console.warn('[deleteReview] Admin endpoint unreachable, attempting direct Firestore deletion:', serverErr);
        }

        // 2. If server deletion did not succeed, run direct client Firestore deletion across all paths
        //    and track real errors instead of silently swallowing them.
        const clientDeleteErrors: any[] = [];
        if (!serverDeleted) {
            const subCollections = [
                ...EXPERIENCE_DOC_NAMES.map((cat) => collection(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId, 'reviews')),
                ...EXPERIENCE_DOC_NAMES.map((cat) => collection(db, EXPERIENCE_SINGULAR_COLLECTION, cat, 'items', sprintId, 'reviews')),
                collection(db, EXPERIENCES_COLLECTION, sprintId, 'reviews'),
                collection(db, EXPERIENCE_SINGULAR_COLLECTION, sprintId, 'reviews'),
                collection(db, LEGACY_SPRINTS_COLLECTION, sprintId, 'reviews'),
            ];

            const attemptDeleteDoc = async (ref: any) => {
                try {
                    await deleteDoc(ref);
                } catch (err: any) {
                    clientDeleteErrors.push(err);
                }
            };

            const tasks: Promise<void>[] = [];

            // Root 'reviews' collection
            tasks.push((async () => {
                for (const id of targetIds) {
                    await attemptDeleteDoc(doc(db, 'reviews', id));
                }
                const rootCol = collection(db, 'reviews');
                const [byCamel, bySnake] = await Promise.all([
                    getDocs(query(rootCol, where("sprintId", "==", sprintId))).catch(() => ({ docs: [] as any[] })),
                    getDocs(query(rootCol, where("sprint_id", "==", sprintId))).catch(() => ({ docs: [] as any[] })),
                ]);
                const seenPaths = new Set<string>();
                for (const d of [...byCamel.docs, ...bySnake.docs]) {
                    if (seenPaths.has(d.ref.path)) continue;
                    seenPaths.add(d.ref.path);
                    if (shouldRemoveDoc(d.id, d.data())) {
                        targetIds.add(d.id);
                        await attemptDeleteDoc(d.ref);
                    }
                }
            })());

            // All sprint review subcollections
            for (const subCol of subCollections) {
                tasks.push((async () => {
                    for (const id of targetIds) {
                        await attemptDeleteDoc(doc(subCol, id));
                    }
                    const snap = await getDocs(subCol).catch(() => ({ docs: [] as any[] }));
                    for (const d of snap.docs) {
                        if (shouldRemoveDoc(d.id, d.data())) {
                            targetIds.add(d.id);
                            await attemptDeleteDoc(d.ref);
                        }
                    }
                })());
            }

            await Promise.all(tasks);

            // Verify whether matching review docs actually disappeared from Firestore
            const afterRaw = await sprintService.getReviewsForSprint(sprintId);
            const stillPresent = afterRaw.some((r) => shouldRemoveDoc(r.id, r));
            if (stillPresent) {
                const firstErr = clientDeleteErrors[0];
                throw new Error(
                    serverErrorMessage ||
                    firstErr?.message ||
                    'Could not remove review from the database. Please check permissions and try again.'
                );
            }

            // Recalculate and update sprint rating stats in Firestore
            try {
                const remaining = deduplicateReviews(
                    afterRaw.filter((r) => !shouldRemoveDoc(r.id, r))
                );
                const count = remaining.length;
                const sum = remaining.reduce((acc, r) => acc + (Number(r.rating) || 5), 0);
                const avgRating = count > 0 ? Number((sum / count).toFixed(1)) : 5;

                const statsUpdate = {
                    rating: avgRating,
                    averageRating: avgRating,
                    reviewsCount: count,
                    totalRatings: count,
                    totalRatingSum: sum,
                    updatedAt: new Date().toISOString()
                };

                await Promise.all([
                    ...EXPERIENCE_DOC_NAMES.map(async (cat) => {
                        const sprintDocRef = doc(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId);
                        const sSnap = await getDoc(sprintDocRef).catch(() => null);
                        if (sSnap?.exists()) {
                            await updateDoc(sprintDocRef, statsUpdate).catch(() => {});
                        }
                    }),
                    (async () => {
                        const flatDocRef = doc(db, EXPERIENCES_COLLECTION, sprintId);
                        const fSnap = await getDoc(flatDocRef).catch(() => null);
                        if (fSnap?.exists()) {
                            await updateDoc(flatDocRef, statsUpdate).catch(() => {});
                        }
                    })(),
                ]);
            } catch (errStats) {
                console.warn("[deleteReview] Non-fatal error updating sprint doc rating stats:", errStats);
            }
        }

        // 3. Always update local cache immediately after verified deletion
        try {
            const cacheKey = `vectorise_reviews_${sprintId}`;
            const existing = JSON.parse(localStorage.getItem(cacheKey) || '[]');
            if (Array.isArray(existing)) {
                const filtered = existing.filter((r: any) => !shouldRemoveDoc(r?.id, r));
                localStorage.setItem(cacheKey, JSON.stringify(deduplicateReviews(filtered)));
            }
        } catch (e) {}
    },

    getReviewsForSprint: async (sprintId: string): Promise<Review[]> => {
        if (!sprintId) return [];
        const rawReviews: Review[] = [];
        try {
            let receivedAnyRemoteSnapshot = false;

            const collectDocs = (docs: any[]) => {
                docs.forEach((d) => {
                    rawReviews.push({ ...sanitizeData(d.data()), id: d.id, sprintId } as Review);
                });
            };

            const fetches: Promise<void>[] = [
                // 1. Root reviews collection
                (async () => {
                    try {
                        const rootCol = collection(db, 'reviews');
                        const [camelSnap, snakeSnap] = await Promise.all([
                            getDocs(query(rootCol, where("sprintId", "==", sprintId))),
                            getDocs(query(rootCol, where("sprint_id", "==", sprintId))).catch(() => null),
                        ]);
                        receivedAnyRemoteSnapshot = true;
                        collectDocs(camelSnap.docs);
                        if (snakeSnap) collectDocs(snakeSnap.docs);
                    } catch (e) {}
                })(),
                // 2. Categorized subcollections (plural + singular)
                ...EXPERIENCE_DOC_NAMES.map(async (cat) => {
                    try {
                        const snap = await getDocs(collection(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId, 'reviews'));
                        receivedAnyRemoteSnapshot = true;
                        collectDocs(snap.docs);
                    } catch (e) {}
                }),
                ...EXPERIENCE_DOC_NAMES.map(async (cat) => {
                    try {
                        const snap = await getDocs(collection(db, EXPERIENCE_SINGULAR_COLLECTION, cat, 'items', sprintId, 'reviews'));
                        receivedAnyRemoteSnapshot = true;
                        collectDocs(snap.docs);
                    } catch (e) {}
                }),
                // 3. Flat subcollections (plural + singular)
                (async () => {
                    try {
                        const snap = await getDocs(collection(db, EXPERIENCES_COLLECTION, sprintId, 'reviews'));
                        receivedAnyRemoteSnapshot = true;
                        collectDocs(snap.docs);
                    } catch (e) {}
                })(),
                (async () => {
                    try {
                        const snap = await getDocs(collection(db, EXPERIENCE_SINGULAR_COLLECTION, sprintId, 'reviews'));
                        receivedAnyRemoteSnapshot = true;
                        collectDocs(snap.docs);
                    } catch (e) {}
                })(),
                // 4. Legacy subcollection
                (async () => {
                    try {
                        const snap = await getDocs(collection(db, LEGACY_SPRINTS_COLLECTION, sprintId, 'reviews'));
                        receivedAnyRemoteSnapshot = true;
                        collectDocs(snap.docs);
                    } catch (e) {}
                })(),
            ];

            await Promise.all(fetches);

            // 5. Local cache fallback ONLY when no remote source responded
            if (rawReviews.length === 0 && !receivedAnyRemoteSnapshot) {
                try {
                    const cacheKey = `vectorise_reviews_${sprintId}`;
                    const cached = JSON.parse(localStorage.getItem(cacheKey) || '[]');
                    if (Array.isArray(cached)) {
                        cached.forEach((r: any) => {
                            if (r && (r.id || r.participantId)) rawReviews.push(r);
                        });
                    }
                } catch (e) {}
            }

            return deduplicateReviews(rawReviews);
        } catch (err) {
            console.warn(`[getReviewsForSprint] Error fetching reviews for ${sprintId}:`, err);
            return deduplicateReviews(rawReviews);
        }
    },

    subscribeToSprintReviews: (sprintId: string, callback: (reviews: Review[]) => void) => {
        if (!sprintId) {
            callback([]);
            return () => {};
        }

        const sourceMaps = new Map<string, Map<string, Review>>();
        const unsubs: (() => void)[] = [];
        const cacheKey = `vectorise_reviews_${sprintId}`;
        let hasRemoteSnapshot = false;

        // Seed cache source first for instant initial render; cleared once any remote snapshot arrives
        try {
            const cached = JSON.parse(localStorage.getItem(cacheKey) || '[]');
            if (Array.isArray(cached) && cached.length > 0) {
                const cacheMap = new Map<string, Review>();
                cached.forEach((r: any) => {
                    if (r) {
                        const k = String(r.id || getReviewDeduplicationKey(r) || '');
                        if (k) cacheMap.set(k, r);
                    }
                });
                sourceMaps.set('cache', cacheMap);
            }
        } catch (e) {}

        const emitAll = (syncCache = false) => {
            const combined: Review[] = [];
            sourceMaps.forEach((map) => {
                map.forEach((rev) => combined.push(rev));
            });
            const list = deduplicateReviews(combined);
            if (syncCache) {
                try {
                    localStorage.setItem(cacheKey, JSON.stringify(list));
                } catch (e) {}
            }
            callback(list);
        };

        const applySnapshot = (sourceKey: string, docs: any[]) => {
            if (!hasRemoteSnapshot) {
                hasRemoteSnapshot = true;
                sourceMaps.delete('cache');
            }
            const nextMap = new Map<string, Review>();
            docs.forEach((d) => {
                const data = { ...sanitizeData(d.data()), id: d.id, sprintId } as Review;
                nextMap.set(d.id, data);
            });
            sourceMaps.set(sourceKey, nextMap);
            emitAll(true);
        };

        // Emit initial local cache state
        emitAll(false);

        // 1. Real-time listeners on root 'reviews' collection (sprintId + legacy sprint_id)
        try {
            const rootCol = collection(db, 'reviews');
            const unsubRoot = onSnapshot(
                query(rootCol, where("sprintId", "==", sprintId)),
                (snapshot) => applySnapshot('root_camel', snapshot.docs),
                (err) => {
                    console.warn(`[subscribeToSprintReviews] Root reviews query error for ${sprintId}:`, err);
                }
            );
            unsubs.push(unsubRoot);
        } catch (e) {
            console.warn(`[subscribeToSprintReviews] Error attaching root listener:`, e);
        }

        try {
            const rootCol = collection(db, 'reviews');
            const unsubRootSnake = onSnapshot(
                query(rootCol, where("sprint_id", "==", sprintId)),
                (snapshot) => applySnapshot('root_snake', snapshot.docs),
                () => {}
            );
            unsubs.push(unsubRootSnake);
        } catch (e) {}

        // 2. Real-time listeners on category subcollections (plural + singular)
        for (const cat of EXPERIENCE_DOC_NAMES) {
            try {
                const subCol = collection(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId, 'reviews');
                unsubs.push(onSnapshot(subCol, (snapshot) => applySnapshot(`cat_${cat}`, snapshot.docs), () => {}));
            } catch (e) {}
            try {
                const singCol = collection(db, EXPERIENCE_SINGULAR_COLLECTION, cat, 'items', sprintId, 'reviews');
                unsubs.push(onSnapshot(singCol, (snapshot) => applySnapshot(`sing_cat_${cat}`, snapshot.docs), () => {}));
            } catch (e) {}
        }

        // 3. Real-time listeners on flat subcollections (plural + singular)
        try {
            const flatCol = collection(db, EXPERIENCES_COLLECTION, sprintId, 'reviews');
            unsubs.push(onSnapshot(flatCol, (snapshot) => applySnapshot('flat', snapshot.docs), () => {}));
        } catch (e) {}
        try {
            const singFlatCol = collection(db, EXPERIENCE_SINGULAR_COLLECTION, sprintId, 'reviews');
            unsubs.push(onSnapshot(singFlatCol, (snapshot) => applySnapshot('sing_flat', snapshot.docs), () => {}));
        } catch (e) {}

        // 4. Real-time listener on legacy subcollection: sprints/{sprintId}/reviews
        try {
            const legCol = collection(db, LEGACY_SPRINTS_COLLECTION, sprintId, 'reviews');
            unsubs.push(onSnapshot(legCol, (snapshot) => applySnapshot('legacy', snapshot.docs), () => {}));
        } catch (e) {}

        return () => {
            unsubs.forEach((u) => {
                try { u(); } catch (e) {}
            });
        };
    },

    subscribeToReviewsForSprints: (sprintIds: string[], callback: (reviews: Review[]) => void) => {
        if (!sprintIds.length) {
            callback([]);
            return () => {};
        }

        const validSprintIds = sprintIds.filter(id => !!id && typeof id === 'string' && id.trim() !== '');
        if (!validSprintIds.length) {
            callback([]);
            return () => {};
        }

        const targetSprintIdSet = new Set(validSprintIds);
        const unsubs: (() => void)[] = [];
        const sourceMaps = new Map<string, Map<string, Review>>();
        let hasRemoteSnapshot = false;

        // Load local cached reviews for initial responsiveness; cleared once remote snapshot arrives
        const cacheMap = new Map<string, Review>();
        validSprintIds.forEach(sId => {
            try {
                const cacheKey = `vectorise_reviews_${sId}`;
                const cached = JSON.parse(localStorage.getItem(cacheKey) || '[]');
                if (Array.isArray(cached)) {
                    cached.forEach((r: any) => {
                        if (r) {
                            const k = `${sId}_${r.id || getReviewDeduplicationKey(r)}`;
                            cacheMap.set(k, r);
                        }
                    });
                }
            } catch (e) {}
        });
        if (cacheMap.size > 0) {
            sourceMaps.set('cache', cacheMap);
        }

        const emitAll = () => {
            const combined: Review[] = [];
            sourceMaps.forEach((map) => {
                map.forEach((r) => {
                    if (targetSprintIdSet.has(r.sprintId)) {
                        combined.push(r);
                    }
                });
            });
            callback(deduplicateReviews(combined));
        };

        const applySnapshot = (sourceKey: string, docs: any[], fallbackSprintId?: string) => {
            if (!hasRemoteSnapshot) {
                hasRemoteSnapshot = true;
                sourceMaps.delete('cache');
            }
            const nextMap = new Map<string, Review>();
            docs.forEach((d) => {
                const data = { ...sanitizeData(d.data()), id: d.id } as Review;
                if (!data.sprintId && fallbackSprintId) data.sprintId = fallbackSprintId;
                nextMap.set(d.id, data);
            });
            sourceMaps.set(sourceKey, nextMap);
            emitAll();
        };

        // Emit initial cache state
        emitAll();

        // 1. Root collection query chunked in batches of 10 for "in" filter
        for (let i = 0; i < validSprintIds.length; i += 10) {
            const chunk = validSprintIds.slice(i, i + 10);
            try {
                const rootReviewsCol = collection(db, 'reviews');
                const qRoot = query(rootReviewsCol, where("sprintId", "in", chunk));
                const unsub = onSnapshot(
                    qRoot,
                    (snapshot) => applySnapshot(`root_batch_${i}`, snapshot.docs),
                    (err) => {
                        console.warn('[subscribeToReviewsForSprints] Root reviews query error:', err);
                    }
                );
                unsubs.push(unsub);
            } catch (e) {
                console.warn('[subscribeToReviewsForSprints] Error setting root query batch:', e);
            }
        }

        // 2. Subcollection listeners for each sprint across categories
        validSprintIds.forEach((sprintId) => {
            for (const cat of EXPERIENCE_DOC_NAMES) {
                try {
                    const subCol = collection(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId, 'reviews');
                    unsubs.push(
                        onSnapshot(
                            subCol,
                            (snapshot) => applySnapshot(`cat_${sprintId}_${cat}`, snapshot.docs, sprintId),
                            () => {}
                        )
                    );
                } catch (e) {}
            }
        });

        return () => {
            unsubs.forEach(u => {
                try { u(); } catch (e) {}
            });
        };
    },

    saveOrchestration: async (assignments: Record<string, LifecycleSlotAssignment>) => {
        // Legacy method - keeping for compatibility but will be phased out
        const docRef = doc(db, ORCHESTRATION_COLLECTION, 'current_mapping');
        await setDoc(docRef, sanitizeData({ assignments, updatedAt: new Date().toISOString() }), { merge: true });
    },

    saveSlotAssignment: async (slotId: string, assignment: LifecycleSlotAssignment) => {
        const docRef = doc(db, ORCHESTRATION_SLOTS_COLLECTION, slotId);
        await setDoc(docRef, sanitizeData({ ...assignment, updatedAt: new Date().toISOString() }));
    },

    deleteSlotAssignment: async (slotId: string) => {
        const docRef = doc(db, ORCHESTRATION_SLOTS_COLLECTION, slotId);
        try {
            const { deleteDoc } = await import('firebase/firestore');
            await deleteDoc(docRef);
        } catch (e) {
            console.error("Delete failed:", e);
        }
    },

    clearAllOrchestration: async () => {
        try {
            const { deleteDoc } = await import('firebase/firestore');
            
            // Clear legacy
            await deleteDoc(doc(db, ORCHESTRATION_COLLECTION, 'current_mapping'));
            
            // Clear new slots
            const q = query(collection(db, ORCHESTRATION_SLOTS_COLLECTION));
            const snap = await getDocs(q);
            for (const d of snap.docs) {
                await deleteDoc(doc(db, ORCHESTRATION_SLOTS_COLLECTION, d.id));
            }
        } catch (e) {
            console.error("Clear all failed:", e);
        }
    },

    getOrchestration: async (): Promise<Record<string, LifecycleSlotAssignment>> => {
        if (cachedOrchestrationData && (Date.now() - cachedOrchestrationData.cachedAt < SPRINT_CACHE_TTL_MS)) {
            return cachedOrchestrationData.data;
        }
        const q = query(collection(db, ORCHESTRATION_SLOTS_COLLECTION));
        const snap = await getDocs(q);
        const mapping: Record<string, LifecycleSlotAssignment> = {};
        snap.forEach(doc => {
            mapping[doc.id] = sanitizeData(doc.data()) as LifecycleSlotAssignment;
        });
        cachedOrchestrationData = { data: mapping, cachedAt: Date.now() };
        return mapping;
    },

    subscribeToOrchestration: (callback: (mapping: Record<string, LifecycleSlotAssignment>) => void) => {
        const q = query(collection(db, ORCHESTRATION_SLOTS_COLLECTION));
        return onSnapshot(q, (snapshot) => {
            const mapping: Record<string, LifecycleSlotAssignment> = {};
            snapshot.forEach(doc => {
                mapping[doc.id] = sanitizeData(doc.data()) as LifecycleSlotAssignment;
            });
            cachedOrchestrationData = { data: mapping, cachedAt: Date.now() };
            callback(mapping);
        });
    },

    getGlobalOrchestrationSettings: async (): Promise<GlobalOrchestrationSettings | null> => {
        const snap = await getDoc(doc(db, ORCHESTRATION_COLLECTION, 'global_settings'));
        return snap.exists() ? sanitizeData(snap.data()) as GlobalOrchestrationSettings : null;
    },

    subscribeToGlobalSettings: (callback: (settings: GlobalOrchestrationSettings | null) => void) => {
        return onSnapshot(doc(db, ORCHESTRATION_COLLECTION, 'global_settings'), (doc) => {
            callback(doc.exists() ? sanitizeData(doc.data()) as GlobalOrchestrationSettings : null);
        });
    },

    enrollUser: async (
        userId: string, 
        sprintId: string, 
        duration: number, 
        commercial?: { 
            coachId?: string, 
            pricePaid?: number, 
            currency?: string,
            source?: PaymentSource, 
            referral?: string | null,
            firstActionInput?: string, 
            taskInputs?: string[],
            completed?: boolean,
            startedFromPreview?: boolean,
            paymentUnlocked?: boolean,
            coinsPaid?: number,
            selectedTier?: 'standard' | 'complete'
        }
    ) => {
        const enrollmentId = `enrollment_${userId}_${sprintId}`;
        const enrollmentRef = doc(db, 'users', userId, 'enrollments', enrollmentId);
        const existing = await getDoc(enrollmentRef);

        const rawInputs = commercial?.taskInputs || (commercial?.firstActionInput ? [commercial.firstActionInput] : []);
        const cleanInputs: string[] = Array.isArray(rawInputs) 
            ? rawInputs.map(a => a !== undefined && a !== null ? (typeof a === 'object' ? JSON.stringify(a) : String(a)) : '') 
            : [];
        const hasInputs = cleanInputs.some(a => a && a.trim().length > 0) || !!(commercial?.firstActionInput && commercial.firstActionInput.trim().length > 0) || !!commercial?.completed;
        const primarySubmission = cleanInputs.find(a => a && a.trim().length > 0) || commercial?.firstActionInput || cleanInputs[0] || "";
        const now = new Date().toISOString();
        let targetSprintData: Sprint | null = null;
        try {
            targetSprintData = await sprintService.getSprintById(sprintId);
        } catch (e) {}
        const liveVersionNumber = Math.max(1, Number(targetSprintData?.versionNumber || 1));
        const liveVersionId = `v${liveVersionNumber}`;
        const liveStepSummary = getSprintActionStepSummary(targetSprintData || { duration });

        if (existing.exists()) {
            const existingData = sanitizeData(existing.data()) as ParticipantSprint;
            const isAllProgressCompleted = Array.isArray(existingData.progress) && 
                existingData.progress.length > 0 && 
                existingData.progress.every(p => p.completed);

            // If the user has already completed this sprint (or all days in previous run are completed), start a new run (Run 2, Run 3, etc.)
            if (existingData.status === 'completed' || isAllProgressCompleted) {
                const activeQuery = query(
                    collection(db, 'users', userId, 'enrollments'), 
                    where("status", "==", "active")
                );
                const activeSnap = await getDocs(activeQuery);
                const hasActive = activeSnap.docs.some(docSnap => {
                    if (docSnap.id === enrollmentId) return false;
                    const d = docSnap.data() as ParticipantSprint;
                    if (!d || d.status !== 'active' || d.completed_at) return false;
                    const isAllDaysDone = Array.isArray(d.progress) && d.progress.length > 0 && d.progress.every(p => p && p.completed);
                    return !isAllDaysDone;
                });

                const previousRuns = existingData.pastRuns || [];
                const prevVersionNumber = existingData.sprintVersionNumber || resolveVersionNumberForEnrollment(existingData, targetSprintData);
                const completedRun: ParticipantSprintRun = {
                    runNumber: existingData.currentRun || existingData.runNumber || (previousRuns.length + 1) || 1,
                    started_at: existingData.started_at,
                    completed_at: existingData.completed_at || now,
                    status: 'completed',
                    sprintVersionNumber: prevVersionNumber,
                    sprintVersionId: existingData.sprintVersionId || `v${prevVersionNumber}`,
                    ...(existingData.sprintActionStepCount ? { sprintActionStepCount: existingData.sprintActionStepCount } : {}),
                    progress: existingData.progress || []
                };
                const newPastRuns = [...previousRuns, completedRun];
                const newRunNumber = newPastRuns.length + 1;
                const effectiveDuration = targetSprintData?.duration || (duration && duration > 0 ? duration : (existingData.progress?.length || 5));
                const freshProgress = Array.from({ length: effectiveDuration }, (_, i) => ({
                    day: i + 1,
                    completed: (i === 0 && hasInputs) ? true : false,
                    completedAt: (i === 0 && hasInputs) ? now : undefined,
                    answers: (i === 0 && cleanInputs.length > 0) ? cleanInputs : [],
                    submission: (i === 0 && primarySubmission) ? primarySubmission : ""
                }));

                const updatedData: Partial<ParticipantSprint> = {
                    status: hasActive ? 'queued' : 'active',
                    currentRun: newRunNumber,
                    runNumber: newRunNumber,
                    pastRuns: newPastRuns,
                    started_at: now,
                    completed_at: null,
                    progress: freshProgress,
                    last_activity_at: now,
                    sprintVersionNumber: liveVersionNumber,
                    sprintVersionId: liveVersionId,
                    ...(liveStepSummary.totalSteps > 0 ? { sprintActionStepCount: liveStepSummary.totalSteps } : {}),
                    ...(commercial?.startedFromPreview !== undefined ? { startedFromPreview: commercial.startedFromPreview } : {}),
                    ...(commercial?.paymentUnlocked !== undefined ? { paymentUnlocked: commercial.paymentUnlocked } : commercial?.startedFromPreview ? { paymentUnlocked: false } : {}),
                    ...(commercial?.selectedTier ? { selectedTier: commercial.selectedTier } : {})
                };

                await updateDoc(enrollmentRef, sanitizeData(updatedData));
                cachedAllEnrollments = null;
                try {
                    const userRef = doc(db, 'users', userId);
                    await updateDoc(userRef, {
                        enrolledSprintIds: arrayUnion(sprintId)
                    });
                } catch (e) {}

                return { ...existingData, ...updatedData } as ParticipantSprint;
            }

            if (existingData.progress && existingData.progress[0]) {
                const updatedProgress = [...existingData.progress];
                const existingAnswers = Array.isArray(updatedProgress[0].answers) ? updatedProgress[0].answers : [];
                const existingSubmission = updatedProgress[0].submission || "";
                const mergedAnswers = cleanInputs.length > 0 ? cleanInputs : existingAnswers;
                const mergedSubmission = primarySubmission || existingSubmission || (mergedAnswers[0] || "");
                const shouldMarkCompleted = hasInputs || updatedProgress[0].completed;
                
                updatedProgress[0] = {
                    ...updatedProgress[0],
                    completed: shouldMarkCompleted,
                    completedAt: updatedProgress[0].completedAt || (shouldMarkCompleted ? now : undefined),
                    answers: mergedAnswers,
                    submission: mergedSubmission
                };

                const activeQuery = query(
                    collection(db, 'users', userId, 'enrollments'), 
                    where("status", "==", "active")
                );
                const activeSnap = await getDocs(activeQuery);
                const hasOtherActive = activeSnap.docs.some(docSnap => {
                    if (docSnap.id === enrollmentId) return false;
                    const d = docSnap.data() as ParticipantSprint;
                    if (!d || d.status !== 'active' || d.completed_at) return false;
                    const isAllDaysDone = Array.isArray(d.progress) && d.progress.length > 0 && d.progress.every(p => p && p.completed);
                    return !isAllDaysDone;
                });
                const resolvedStatus = hasOtherActive ? existingData.status : 'active';

                const alreadyPaid = existingData.paymentUnlocked === true ||
                    Number(existingData.price_paid || 0) > 0 ||
                    Number(existingData.coins_paid || 0) > 0 ||
                    existingData.payment_source === 'coin' ||
                    existingData.payment_source === 'cash';

                const previewFields: Partial<ParticipantSprint> = {};
                if (commercial?.paymentUnlocked === true) {
                    previewFields.paymentUnlocked = true;
                } else if (commercial?.startedFromPreview && !alreadyPaid) {
                    previewFields.startedFromPreview = true;
                    if (existingData.paymentUnlocked === undefined) {
                        previewFields.paymentUnlocked = false;
                    }
                }
                if (commercial?.selectedTier && !existingData.selectedTier) {
                    previewFields.selectedTier = commercial.selectedTier;
                }

                await updateDoc(enrollmentRef, sanitizeData({
                    status: resolvedStatus,
                    progress: updatedProgress,
                    last_activity_at: now,
                    ...previewFields
                }));
                cachedAllEnrollments = null;
                existingData.status = resolvedStatus;
                existingData.progress = updatedProgress;
                Object.assign(existingData, previewFields);
            }
            try {
                const userRef = doc(db, 'users', userId);
                await updateDoc(userRef, {
                    enrolledSprintIds: arrayUnion(sprintId)
                });
            } catch (e) {}
            return existingData;
        }

        // Check for active enrollments to determine if this should be queued
        const activeQuery = query(
            collection(db, 'users', userId, 'enrollments'), 
            where("status", "==", "active")
        );
        const activeSnap = await getDocs(activeQuery);
        const hasActive = activeSnap.docs.some(docSnap => {
            if (docSnap.id === enrollmentId) return false;
            const d = docSnap.data() as ParticipantSprint;
            if (!d || d.status !== 'active' || d.completed_at) return false;
            const isAllDaysDone = Array.isArray(d.progress) && d.progress.length > 0 && d.progress.every(p => p && p.completed);
            return !isAllDaysDone;
        });

        const effectiveDuration = targetSprintData?.duration || (duration && duration > 0 ? duration : 5);
        const isPaidDirect = (commercial?.pricePaid && commercial.pricePaid > 0) ||
            (commercial?.coinsPaid && commercial.coinsPaid > 0) ||
            commercial?.source === 'coin' ||
            commercial?.source === 'cash';
        const newEnrollment: ParticipantSprint = {
            id: enrollmentId,
            sprint_id: sprintId,
            user_id: userId,
            coach_id: commercial?.coachId || '',
            started_at: now,
            price_paid: commercial?.pricePaid || 0,
            currency: commercial?.currency || 'NGN',
            payment_source: commercial?.source || 'direct',
            referral_source: commercial?.referral || null,
            status: hasActive ? 'queued' : 'active',
            last_activity_at: now,
            sentNudges: [],
            soundDisabled: false,
            notificationsDisabled: false,
            sprintVersionNumber: liveVersionNumber,
            sprintVersionId: liveVersionId,
            ...(liveStepSummary.totalSteps > 0 ? { sprintActionStepCount: liveStepSummary.totalSteps } : {}),
            ...(commercial?.startedFromPreview ? { startedFromPreview: true } : {}),
            paymentUnlocked: commercial?.paymentUnlocked ?? (isPaidDirect ? true : !commercial?.startedFromPreview),
            ...(commercial?.coinsPaid ? { coins_paid: commercial.coinsPaid } : {}),
            ...(commercial?.selectedTier ? { selectedTier: commercial.selectedTier } : {}),
            progress: Array.from({ length: effectiveDuration }, (_, i) => ({
                day: i + 1,
                completed: (i === 0 && hasInputs) ? true : false,
                completedAt: (i === 0 && hasInputs) ? now : undefined,
                answers: (i === 0 && cleanInputs.length > 0) ? cleanInputs : [],
                submission: (i === 0 && primarySubmission) ? primarySubmission : ""
            }))
        };

        await setDoc(enrollmentRef, sanitizeData(newEnrollment));
        cachedAllEnrollments = null;

        try {
            const userRef = doc(db, 'users', userId);
            if (!targetSprintData) {
                targetSprintData = await sprintService.getSprintById(sprintId);
            }
            const isCoachSprint = !!(targetSprintData && targetSprintData.audience && targetSprintData.audience.some((a: any) => typeof a === 'string' && a.toLowerCase().includes("coach")));
            
            await updateDoc(userRef, {
                enrolledSprintIds: arrayUnion(sprintId),
                ...(isCoachSprint ? { isCoachRequestMode: true } : {})
            });
        } catch (e) {
            console.warn("[SprintService] Failed to update enrolledSprintIds or isCoachRequestMode on user doc:", e);
        }
        
        // Notify coach(es) via push and in-app notification when a user starts a sprint
        notifyCoachesOnSprintStart(userId, sprintId, commercial?.coachId).catch(err => 
            console.warn("[SprintService] Failed to notify coach on sprint start:", err)
        );

        if (newEnrollment.status === 'active') {
            await sprintService.checkReferralStart(userId);
        }

        if (hasInputs && cleanInputs.length > 0) {
            userIdentificationService.applyUserIdentificationTracking(userId, targetSprintData || { id: sprintId, title: '' }, 1, cleanInputs).catch(err => {
                console.warn("[SprintService] Failed to apply user identification tracking on enrollment:", err);
            });
        }
        
        return newEnrollment;
    },

    getUserEnrollments: async (userId: string) => {
        if (!userId || typeof userId !== 'string' || !userId.trim() || userId === 'undefined') {
            return [];
        }
        try {
            const q = query(collection(db, 'users', userId, 'enrollments'));
            const snap = await getDocs(q);
            return (snap.docs || []).map(doc => ({ id: doc.id, ...sanitizeData(doc.data()) } as ParticipantSprint));
        } catch (e) {
            console.error("[sprintService] getUserEnrollments error:", e);
            return [];
        }
    },

    deleteEnrollment: async (enrollmentId: string, explicitUserId?: string, explicitSprintId?: string) => {
        try {
            let userId = explicitUserId;
            let sprintId = explicitSprintId;

            if (!userId && enrollmentId.startsWith('enrollment_')) {
                const parts = enrollmentId.split('_');
                userId = parts[1];
                if (!sprintId && parts.length >= 3) {
                    sprintId = parts.slice(2).join('_');
                }
            }

            if (userId) {
                // Delete from user's enrollments subcollection (both 'enrollments' and 'enrollment')
                await deleteDoc(doc(db, 'users', userId, 'enrollments', enrollmentId)).catch(() => {});
                await deleteDoc(doc(db, 'users', userId, 'enrollment', enrollmentId)).catch(() => {});

                // If sprintId is known, remove from enrolledSprintIds and check currentSprintId/activeSprintId
                if (sprintId) {
                    const userRef = doc(db, 'users', userId);
                    const userSnap = await getDoc(userRef).catch(() => null);
                    if (userSnap && userSnap.exists()) {
                        const userData = userSnap.data();
                        const updatePayload: any = {
                            enrolledSprintIds: arrayRemove(sprintId)
                        };
                        if (userData?.currentSprintId === sprintId) {
                            updatePayload.currentSprintId = deleteField();
                        }
                        if (userData?.activeSprintId === sprintId) {
                            updatePayload.activeSprintId = deleteField();
                        }
                        await updateDoc(userRef, updatePayload).catch(err => {
                            console.warn("[sprintService] Failed to clean up user document fields on enrollment deletion:", err);
                        });
                    }
                }
            } else {
                // Fallback if userId was not known
                const parts = enrollmentId.split('_');
                if (parts.length > 1) {
                    await deleteDoc(doc(db, 'users', parts[1], 'enrollments', enrollmentId)).catch(() => {});
                }
            }
            // Clear memory cache so all admin queries get fresh data
            cachedAllEnrollments = null;
        } catch (e) {
            console.error("Delete enrollment failed:", e);
            throw e;
        }
    },

    subscribeToUserEnrollments: (userId: string, callback: (enrollments: ParticipantSprint[]) => void, onError?: (error: any) => void) => {
        if (!userId || typeof userId !== 'string' || !userId.trim() || userId === 'undefined') {
            callback([]);
            return () => {};
        }
        try {
            const q = query(collection(db, 'users', userId, 'enrollments'));
            return onSnapshot(q, (snapshot) => {
                callback((snapshot.docs || []).map(doc => ({ id: doc.id, ...sanitizeData(doc.data()) } as ParticipantSprint)));
            }, (error) => {
                console.error("[sprintService] subscribeToUserEnrollments error:", error);
                if (onError) onError(error);
                else callback([]);
            });
        } catch (err) {
            console.error("[sprintService] subscribeToUserEnrollments init error:", err);
            callback([]);
            return () => {};
        }
    },

    completeSprint: async (enrollmentId: string, userId?: string) => {
        if (!enrollmentId || typeof enrollmentId !== 'string') return;
        const resolvedUserId = userId || enrollmentId.split('_')[1];
        if (!resolvedUserId || resolvedUserId === 'undefined') return;
        try {
            const now = new Date().toISOString();
            const enrollRef = doc(db, 'users', resolvedUserId, 'enrollments', enrollmentId);
            await updateDoc(enrollRef, {
                status: 'completed',
                completed_at: now,
                last_activity_at: now
            });
            cachedAllEnrollments = null;
        } catch (e) {
            console.error("[sprintService] completeSprint error:", e);
        }
    },

    getEnrollmentsForSprints: async (sprintIds: string[]) => {
        if (!sprintIds.length) return [];
        const sprintIdSet = new Set(sprintIds.filter(id => !!id && typeof id === 'string'));
        if (sprintIdSet.size === 0) return [];
        const all = await sprintService.getAllEnrollments();
        return all.filter(e => sprintIdSet.has(e.sprint_id));
    },

    subscribeToEnrollment: (enrollmentId: string, callback: (data: ParticipantSprint | null) => void, onError?: (error: any) => void) => {
        if (!enrollmentId || typeof enrollmentId !== 'string') {
            callback(null);
            return () => {};
        }
        const parts = enrollmentId.split('_');
        const userId = parts[1];
        if (!userId || userId === 'undefined') {
            callback(null);
            return () => {};
        }
        try {
            return onSnapshot(doc(db, 'users', userId, 'enrollments', enrollmentId), (doc) => {
                callback(doc.exists() ? ({ id: doc.id, ...sanitizeData(doc.data()) } as ParticipantSprint) : null);
            }, (error) => {
                console.error("[sprintService] subscribeToEnrollment error:", error);
                if (onError) onError(error);
                else callback(null);
            });
        } catch (err) {
            console.error("[sprintService] subscribeToEnrollment init error:", err);
            callback(null);
            return () => {};
        }
    },

    getAllEnrollments: async () => {
        if (cachedAllEnrollments && (Date.now() - cachedAllEnrollments.cachedAt < SPRINT_CACHE_TTL_MS)) {
            return cachedAllEnrollments.data;
        }

        const map = new Map<string, ParticipantSprint>();
        try {
            // 1. Run collectionGroup queries in parallel
            await Promise.all([
                (async () => {
                    try {
                        const q = query(collectionGroup(db, 'enrollments'));
                        const snap = await getDocs(q);
                        snap.docs.forEach(d => {
                            const data = sanitizeData(d.data()) as ParticipantSprint;
                            const id = d.id;
                            const userId = d.ref.parent?.parent?.id || data.user_id;
                            if (userId && data.sprint_id) {
                                map.set(id, { ...data, id, user_id: data.user_id || userId });
                            }
                        });
                    } catch (e) {
                        console.warn("[sprintService] collectionGroup enrollments query warning:", e);
                    }
                })(),
                (async () => {
                    try {
                        const qSingular = query(collectionGroup(db, 'enrollment'));
                        const snapSingular = await getDocs(qSingular);
                        snapSingular.docs.forEach(d => {
                            const data = sanitizeData(d.data()) as ParticipantSprint;
                            const id = d.id;
                            const userId = d.ref.parent?.parent?.id || data.user_id;
                            if (userId && data.sprint_id && !map.has(id)) {
                                map.set(id, { ...data, id, user_id: data.user_id || userId });
                            }
                        });
                    } catch (e) {}
                })()
            ]);

            // 2. Only fallback to per-user scan if collectionGroup found NOTHING (e.g. index building)
            if (map.size === 0) {
                try {
                    const usersSnap = await getDocs(collection(db, 'users'));
                    await Promise.all(usersSnap.docs.map(async (userDoc) => {
                        const userId = userDoc.id;
                        try {
                            const snap = await getDocs(collection(db, 'users', userId, 'enrollments'));
                            snap.forEach(d => {
                                const data = sanitizeData(d.data()) as ParticipantSprint;
                                if (data.sprint_id && !map.has(d.id)) {
                                    map.set(d.id, { ...data, id: d.id, user_id: data.user_id || userId });
                                }
                            });
                        } catch (e) {}
                        try {
                            const snapSing = await getDocs(collection(db, 'users', userId, 'enrollment'));
                            snapSing.forEach(d => {
                                const data = sanitizeData(d.data()) as ParticipantSprint;
                                if (data.sprint_id && !map.has(d.id)) {
                                    map.set(d.id, { ...data, id: d.id, user_id: data.user_id || userId });
                                }
                            });
                        } catch (e) {}
                    }));
                } catch (e) {}
            }
            const results = Array.from(map.values());
            cachedAllEnrollments = { data: results, cachedAt: Date.now() };
            return results;
        } catch (err) {
            console.error("Failed to load all enrollments:", err);
            return cachedAllEnrollments?.data || [];
        }
    },

    subscribeToAllEnrollments: (callback: (enrollments: ParticipantSprint[]) => void) => {
        const q = query(collectionGroup(db, 'enrollments'));
        return onSnapshot(q, (snapshot) => {
            const list = snapshot.docs.map(doc => ({ id: doc.id, ...sanitizeData(doc.data()) } as ParticipantSprint));
            cachedAllEnrollments = { data: list, cachedAt: Date.now() };
            callback(list);
        });
    },

    updateEnrollment: async (enrollmentId: string, data: Partial<ParticipantSprint>) => {
        const parts = enrollmentId.split('_');
        const userId = parts[1];
        const enrollmentRef = doc(db, 'users', userId, 'enrollments', enrollmentId);
        await updateDoc(enrollmentRef, sanitizeData({ ...data, last_activity_at: new Date().toISOString() }));
        if (data.status === 'active') {
            const snap = await getDoc(enrollmentRef);
            if (snap.exists()) {
                const user_id = snap.data().user_id || userId;
                if (user_id) {
                    // Enforce single active sprint constraint: Place any other active sprints into queued (waitlist)
                    try {
                        const activeQuery = query(
                            collection(db, 'users', user_id, 'enrollments'),
                            where("status", "==", "active")
                        );
                        const activeSnap = await getDocs(activeQuery);
                        for (const docSnap of activeSnap.docs) {
                            if (docSnap.id !== enrollmentId) {
                                await updateDoc(docSnap.ref, {
                                    status: 'queued',
                                    last_activity_at: new Date().toISOString()
                                });
                            }
                        }
                    } catch (queueErr) {
                        console.error("Error setting other active sprints to queued status:", queueErr);
                    }
                    await sprintService.checkReferralStart(user_id);
                }
            }
        }
    },

    getDirectEnrollmentsForSprint: async (sprintId: string): Promise<ParticipantSprint[]> => {
        if (!sprintId) return [];
        const map = new Map<string, ParticipantSprint>();
        let querySucceeded = false;

        try {
            const q = query(collectionGroup(db, 'enrollments'), where('sprint_id', '==', sprintId));
            const snap = await getDocs(q);
            querySucceeded = true;
            snap.docs.forEach(d => {
                const data = sanitizeData(d.data()) as ParticipantSprint;
                const userId = d.ref.parent?.parent?.id || data.user_id;
                if (userId) {
                    map.set(d.id, { ...data, id: d.id, user_id: data.user_id || userId });
                }
            });
        } catch (e) {
            console.warn("[sprintService] getDirectEnrollmentsForSprint collectionGroup fallback:", e);
        }

        try {
            const qSing = query(collectionGroup(db, 'enrollment'), where('sprint_id', '==', sprintId));
            const snapSing = await getDocs(qSing);
            querySucceeded = true;
            snapSing.docs.forEach(d => {
                const data = sanitizeData(d.data()) as ParticipantSprint;
                const userId = d.ref.parent?.parent?.id || data.user_id;
                if (userId && !map.has(d.id)) {
                    map.set(d.id, { ...data, id: d.id, user_id: data.user_id || userId });
                }
            });
        } catch (e) {}

        if (!querySucceeded) {
            const all = await sprintService.getAllEnrollments();
            return all.filter(e => e.sprint_id === sprintId);
        }
        return Array.from(map.values());
    },

    getSprintVersions: async (sprintId: string, forceRefresh: boolean = false): Promise<SprintVersionSnapshot[]> => {
        if (!sprintId || typeof sprintId !== 'string') return [];
        if (!forceRefresh && sprintVersionsCache[sprintId]) {
            return sprintVersionsCache[sprintId];
        }

        try {
            let docsFound: SprintVersionSnapshot[] = [];

            const catSnaps = await Promise.all(
                EXPERIENCE_DOC_NAMES.map(async (cat) => {
                    try {
                        const snap = await getDocs(collection(db, EXPERIENCES_COLLECTION, cat, 'items', sprintId, 'versions'));
                        return !snap.empty ? snap : null;
                    } catch (e) {
                        return null;
                    }
                })
            );
            let targetSnap = catSnaps.find(s => s !== null);

            if (!targetSnap) {
                const singSnaps = await Promise.all(
                    EXPERIENCE_DOC_NAMES.map(async (cat) => {
                        try {
                            const snap = await getDocs(collection(db, EXPERIENCE_SINGULAR_COLLECTION, cat, 'items', sprintId, 'versions'));
                            return !snap.empty ? snap : null;
                        } catch (e) {
                            return null;
                        }
                    })
                );
                targetSnap = singSnaps.find(s => s !== null);
            }

            if (targetSnap) {
                docsFound = targetSnap.docs.map((d) => {
                    const raw = sanitizeData(d.data()) || {};
                    const deserialized = deserializeSprint({ dailyContent: raw.dailyContent });
                    const parsedVer = Number(raw.versionNumber || String(d.id).replace(/^v/i, '') || 1);
                    return {
                        ...raw,
                        id: raw.id || d.id,
                        sprintId: raw.sprintId || sprintId,
                        versionNumber: isNaN(parsedVer) ? 1 : parsedVer,
                        dailyContent: Array.isArray(deserialized?.dailyContent) ? deserialized.dailyContent : []
                    } as SprintVersionSnapshot;
                }).sort((a, b) => a.versionNumber - b.versionNumber);
            }

            sprintVersionsCache[sprintId] = docsFound;
            return docsFound;
        } catch (err) {
            console.warn(`[sprintService] Failed loading versions for ${sprintId}:`, err);
            return sprintVersionsCache[sprintId] || [];
        }
    },

    getSprintVersionSnapshot: async (sprintId: string, versionNumber: number): Promise<SprintVersionSnapshot | null> => {
        if (!sprintId || !versionNumber || versionNumber < 1) return null;
        const versions = await sprintService.getSprintVersions(sprintId, false);
        const match = versions.find(v => v.versionNumber === versionNumber);
        if (match) return match;
        const refreshed = await sprintService.getSprintVersions(sprintId, true);
        return refreshed.find(v => v.versionNumber === versionNumber) || null;
    },

    resolveSprintForEnrollment: async (
        sprintOrId: Sprint | string,
        enrollment: Partial<ParticipantSprint> | null | undefined,
        preloadedVersions?: SprintVersionSnapshot[]
    ): Promise<Sprint | null> => {
        const canonicalSprint = typeof sprintOrId === 'string'
            ? await sprintService.getSprintById(sprintOrId)
            : sprintOrId;
        if (!canonicalSprint) return null;

        const currentVer = Math.max(1, Number(canonicalSprint.versionNumber || 1));
        const hasVersionHistory =
            currentVer > 1 ||
            Number(canonicalSprint.archivedVersionsCount || 0) > 0 ||
            (Array.isArray(canonicalSprint.versionTimeline) && canonicalSprint.versionTimeline.length > 1);

        if (!hasVersionHistory && !enrollment?.sprintVersionNumber) {
            return canonicalSprint;
        }

        const versions = preloadedVersions || await sprintService.getSprintVersions(canonicalSprint.id);
        const targetVer = resolveVersionNumberForEnrollment(enrollment, canonicalSprint, versions);

        if (targetVer >= currentVer) {
            return canonicalSprint;
        }

        const snapshot = versions.find(v => v.versionNumber === targetVer);
        if (!snapshot) {
            return canonicalSprint;
        }

        return mergeSprintWithVersionSnapshot(canonicalSprint, snapshot);
    },

    _buildVersionSnapshotPayload: (
        sprintData: any,
        versionNumber: number,
        meta: {
            createdAt: string;
            archivedAt?: string;
            changeReason?: string;
            stepDelta?: number;
        }
    ): SprintVersionSnapshot => {
        const summary = getSprintActionStepSummary(sprintData);
        const dailyContent = Array.isArray(sprintData?.dailyContent)
            ? sprintData.dailyContent.map((dc: any) => ({ ...dc }))
            : [];

        return {
            id: `v${versionNumber}`,
            sprintId: sprintData.id || '',
            versionNumber,
            createdAt: meta.createdAt,
            ...(meta.archivedAt ? { archivedAt: meta.archivedAt } : {}),
            actionStepCount: summary.totalSteps,
            perMoveStepCounts: summary.perMoveSteps,
            ...(meta.changeReason ? { changeReason: meta.changeReason } : {}),
            ...(meta.stepDelta !== undefined ? { stepDelta: meta.stepDelta } : {}),
            title: sprintData.title || '',
            subtitle: sprintData.subtitle || '',
            description: sprintData.description || '',
            duration: Number(sprintData.duration || dailyContent.length || 5),
            dailyContent,
            ...(Array.isArray(sprintData.outcomes) ? { outcomes: sprintData.outcomes } : {}),
            ...(Array.isArray(sprintData.forWho) ? { forWho: sprintData.forWho } : {}),
            ...(Array.isArray(sprintData.notForWho) ? { notForWho: sprintData.notForWho } : {}),
            ...(Array.isArray(sprintData.methodSnapshot) ? { methodSnapshot: sprintData.methodSnapshot } : {}),
            ...(Array.isArray(sprintData.dynamicSections) ? { dynamicSections: sprintData.dynamicSections } : {})
        };
    },

    _saveVersionSnapshot: async (sprintId: string, snapshot: SprintVersionSnapshot, sprintMeta?: any): Promise<void> => {
        const docName = getExperienceDocName(sprintMeta || snapshot);
        const serializedSnapshot = sanitizeData(serializeSprint({ ...snapshot, sprintId }));
        delete sprintVersionsCache[sprintId];

        await Promise.all([
            setDoc(
                doc(db, EXPERIENCES_COLLECTION, docName, 'items', sprintId, 'versions', snapshot.id),
                serializedSnapshot
            ),
            setDoc(
                doc(db, EXPERIENCE_SINGULAR_COLLECTION, docName, 'items', sprintId, 'versions', snapshot.id),
                serializedSnapshot
            ).catch(() => {})
        ]);
    },

    _applyAutoVersioningIfNeeded: async (
        sprintId: string,
        previousPersisted: any,
        nextPayload: any
    ): Promise<any> => {
        if (!previousPersisted || (!previousPersisted.title && !Array.isArray(previousPersisted.dailyContent))) {
            return nextPayload;
        }

        const { contentType } = determineExperienceContentType(nextPayload);
        if (contentType !== 'sprint') {
            return nextPayload;
        }

        const prevVerNum = Math.max(1, Number(previousPersisted.versionNumber || 1));
        const resultPayload = { ...nextPayload };

        // Prevent stale client state (e.g. from settings modal) from lowering existing versionNumber
        if (resultPayload.versionNumber === undefined || Number(resultPayload.versionNumber) < prevVerNum) {
            resultPayload.versionNumber = prevVerNum;
        }
        if (!resultPayload.versionTimeline && Array.isArray(previousPersisted.versionTimeline)) {
            resultPayload.versionTimeline = previousPersisted.versionTimeline;
        }
        if (resultPayload.archivedVersionsCount === undefined && previousPersisted.archivedVersionsCount !== undefined) {
            resultPayload.archivedVersionsCount = previousPersisted.archivedVersionsCount;
        }
        if (!resultPayload.versionUpdatedAt && previousPersisted.versionUpdatedAt) {
            resultPayload.versionUpdatedAt = previousPersisted.versionUpdatedAt;
        }

        const hasCurriculumPayload = Array.isArray(resultPayload.dailyContent) && resultPayload.dailyContent.length > 0;
        if (!hasCurriculumPayload) {
            return resultPayload;
        }

        const prevSummary = getSprintActionStepSummary(previousPersisted);
        const nextSummary = getSprintActionStepSummary(resultPayload);
        const now = new Date().toISOString();

        if (!hasActionStepCountChanged(prevSummary, nextSummary)) {
            // Keep current version snapshot in sync if this sprint already has version history
            if (Array.isArray(resultPayload.versionTimeline) && resultPayload.versionTimeline.length > 0) {
                const currentVer = Math.max(1, Number(resultPayload.versionNumber || prevVerNum));
                const existingEntry = resultPayload.versionTimeline.find((e: SprintVersionSummary) => e.versionNumber === currentVer);
                const snap = sprintService._buildVersionSnapshotPayload(
                    { ...resultPayload, id: sprintId },
                    currentVer,
                    {
                        createdAt: existingEntry?.createdAt || resultPayload.versionUpdatedAt || resultPayload.updatedAt || now,
                        changeReason: existingEntry?.changeReason,
                        stepDelta: existingEntry?.stepDelta
                    }
                );
                await sprintService._saveVersionSnapshot(sprintId, snap, resultPayload).catch(() => {});
            }
            return resultPayload;
        }

        const enrollments = await sprintService.getDirectEnrollmentsForSprint(sprintId);
        if (!enrollments || enrollments.length === 0) {
            // No participants have started or completed this sprint yet
            if (prevVerNum > 1 && Array.isArray(resultPayload.versionTimeline)) {
                const updatedSnap = sprintService._buildVersionSnapshotPayload(
                    { ...resultPayload, id: sprintId },
                    prevVerNum,
                    { createdAt: now }
                );
                await sprintService._saveVersionSnapshot(sprintId, updatedSnap, resultPayload).catch(() => {});
            }
            return resultPayload;
        }

        // Build baseline timeline
        const rawTimeline: SprintVersionSummary[] = Array.isArray(previousPersisted.versionTimeline) && previousPersisted.versionTimeline.length > 0
            ? previousPersisted.versionTimeline.map((entry: SprintVersionSummary) => ({ ...entry }))
            : [
                {
                    versionNumber: 1,
                    versionId: 'v1',
                    actionStepCount: prevSummary.totalSteps,
                    perMoveStepCounts: prevSummary.perMoveSteps,
                    createdAt: previousPersisted.versionUpdatedAt || previousPersisted.createdAt || previousPersisted.updatedAt || now,
                    isCurrent: prevVerNum === 1,
                    changeReason: 'original',
                    stepDelta: 0
                }
            ];

        rawTimeline.sort((a, b) => a.versionNumber - b.versionNumber);

        const hasUsersOnPrevVersion =
            prevVerNum === 1 ||
            enrollments.some((e) =>
                Number(e.sprintVersionNumber) === prevVerNum ||
                resolveVersionNumberForEnrollment(e, previousPersisted) === prevVerNum
            );

        if (hasUsersOnPrevVersion) {
            // Archive the prior live version cleanly and bump to a new live version
            const prevTimelineEntry = rawTimeline.find(t => t.versionNumber === prevVerNum);
            const prevCreatedAt = prevTimelineEntry?.createdAt || previousPersisted.versionUpdatedAt || previousPersisted.createdAt || now;
            const archivedSnapshot = sprintService._buildVersionSnapshotPayload(
                { ...previousPersisted, id: sprintId },
                prevVerNum,
                {
                    createdAt: prevCreatedAt,
                    archivedAt: now,
                    changeReason: prevTimelineEntry?.changeReason || (prevVerNum === 1 ? 'original' : 'steps_changed'),
                    stepDelta: prevTimelineEntry?.stepDelta ?? 0
                }
            );
            await sprintService._saveVersionSnapshot(sprintId, archivedSnapshot, previousPersisted);

            const newVerNum = prevVerNum + 1;
            const stepDelta = nextSummary.totalSteps - prevSummary.totalSteps;
            const changeReason: SprintVersionSummary['changeReason'] =
                stepDelta > 0 ? 'steps_increased' : stepDelta < 0 ? 'steps_decreased' : 'steps_changed';

            const updatedTimeline: SprintVersionSummary[] = rawTimeline.map((entry) => ({
                ...entry,
                isCurrent: false,
                ...(entry.versionNumber === prevVerNum ? { archivedAt: entry.archivedAt || now } : {})
            }));

            if (!updatedTimeline.some(t => t.versionNumber === prevVerNum)) {
                updatedTimeline.push({
                    versionNumber: prevVerNum,
                    versionId: `v${prevVerNum}`,
                    actionStepCount: prevSummary.totalSteps,
                    perMoveStepCounts: prevSummary.perMoveSteps,
                    createdAt: prevCreatedAt,
                    archivedAt: now,
                    isCurrent: false,
                    changeReason: prevVerNum === 1 ? 'original' : 'steps_changed',
                    stepDelta: 0
                });
            }

            updatedTimeline.push({
                versionNumber: newVerNum,
                versionId: `v${newVerNum}`,
                actionStepCount: nextSummary.totalSteps,
                perMoveStepCounts: nextSummary.perMoveSteps,
                createdAt: now,
                isCurrent: true,
                changeReason,
                stepDelta
            });
            updatedTimeline.sort((a, b) => a.versionNumber - b.versionNumber);

            const newSnapshot = sprintService._buildVersionSnapshotPayload(
                { ...resultPayload, id: sprintId, versionNumber: newVerNum },
                newVerNum,
                {
                    createdAt: now,
                    changeReason,
                    stepDelta
                }
            );
            await sprintService._saveVersionSnapshot(sprintId, newSnapshot, resultPayload);

            // Backfill unversioned existing enrollments so their resolved version is locked in Firestore
            Promise.all(
                enrollments.map(async (enr) => {
                    if (enr.sprintVersionNumber) return;
                    const uid = enr.user_id || (enr.id?.startsWith('enrollment_') ? enr.id.split('_')[1] : '');
                    if (!uid || !enr.id) return;
                    const matchedVer = resolveVersionNumberForEnrollment(enr, previousPersisted);
                    const matchedEntry = updatedTimeline.find(t => t.versionNumber === matchedVer);
                    await updateDoc(doc(db, 'users', uid, 'enrollments', enr.id), sanitizeData({
                        sprintVersionNumber: matchedVer,
                        sprintVersionId: `v${matchedVer}`,
                        sprintActionStepCount: matchedEntry?.actionStepCount || prevSummary.totalSteps
                    })).catch(() => {});
                })
            ).catch(() => {});

            resultPayload.versionNumber = newVerNum;
            resultPayload.versionUpdatedAt = now;
            resultPayload.archivedVersionsCount = newVerNum - 1;
            resultPayload.versionTimeline = updatedTimeline;
        } else {
            // Prior bumped version had zero participants yet -> update it in place cleanly
            const prevIdx = rawTimeline.findIndex(t => t.versionNumber === prevVerNum);
            const baselineSteps = prevIdx > 0 ? rawTimeline[prevIdx - 1].actionStepCount : prevSummary.totalSteps;
            const stepDelta = nextSummary.totalSteps - baselineSteps;
            const changeReason: SprintVersionSummary['changeReason'] =
                stepDelta > 0 ? 'steps_increased' : stepDelta < 0 ? 'steps_decreased' : 'steps_changed';

            if (prevIdx >= 0) {
                rawTimeline[prevIdx] = {
                    ...rawTimeline[prevIdx],
                    actionStepCount: nextSummary.totalSteps,
                    perMoveStepCounts: nextSummary.perMoveSteps,
                    createdAt: now,
                    isCurrent: true,
                    changeReason,
                    stepDelta
                };
            }

            const updatedSnap = sprintService._buildVersionSnapshotPayload(
                { ...resultPayload, id: sprintId, versionNumber: prevVerNum },
                prevVerNum,
                {
                    createdAt: now,
                    changeReason,
                    stepDelta
                }
            );
            await sprintService._saveVersionSnapshot(sprintId, updatedSnap, resultPayload);

            resultPayload.versionNumber = prevVerNum;
            resultPayload.versionUpdatedAt = now;
            resultPayload.archivedVersionsCount = Math.max(0, prevVerNum - 1);
            resultPayload.versionTimeline = rawTimeline;
        }

        cachedPublishedSprints = null;
        cachedAdminSprints = null;
        cachedAdminCoachSprints = null;
        cachedCoachSprintsMap.clear();
        cachedAllEnrollments = null;

        return resultPayload;
    },

    updateSprint: async (sprintId: string, data: Partial<Sprint>, isDirect: boolean = false): Promise<Sprint> => {
        try {
            const shouldLoadFresh = data.dailyContent !== undefined || data.duration !== undefined;
            let existingDetails: any = shouldLoadFresh ? null : sprintCache[sprintId];
            if (!existingDetails) {
                existingDetails = await sprintService.getSprintById(sprintId, shouldLoadFresh);
            }
            if (!existingDetails) {
                existingDetails = {};
            }

            // Also fetch existing days if neither data nor existingDetails has dailyContent
            if (!data.dailyContent && !existingDetails.dailyContent) {
                try {
                    const docName = getExperienceDocName(existingDetails);
                    const daysSnap = await getDocs(collection(db, EXPERIENCES_COLLECTION, docName, 'items', sprintId, 'days'));
                    if (!daysSnap.empty) {
                        const days = daysSnap.docs.map(d => sanitizeData(d.data())).sort((a: any, b: any) => (a.day || 0) - (b.day || 0));
                        existingDetails.dailyContent = days;
                    }
                } catch (e) {}
            }
            
            // Construct the merged data to write back to subcollections
            let mergedSub = { ...existingDetails, ...data, id: sprintId, updatedAt: new Date().toISOString() };

            // Auto-version if action step count changed and participants exist
            mergedSub = await sprintService._applyAutoVersioningIfNeeded(sprintId, existingDetails, mergedSub);
            
            // Synchronously update in-memory cache and localStorage for zero-latency local availability
            sprintCache[sprintId] = mergedSub;
            try {
                localStorage.setItem(`vectorise_sprint_cache_${sprintId}`, safeJSONStringify(mergedSub));
            } catch (e) {}

            await sprintService._writeSubcollections(sprintId, mergedSub);
            return mergedSub as Sprint;
        } catch (e) {
            console.error("Failed to sync subcollections in updateSprint", e);
            throw e;
        }
    },

    deleteSprint: async (sprintId: string) => {
        try {
            const existing = await sprintService.getSprintById(sprintId, true);
            if (existing) {
                const details = {
                    ...existing,
                    deleted: true,
                    published: false,
                    updatedAt: new Date().toISOString()
                };
                await sprintService._writeSubcollections(sprintId, details);
            }
        } catch (err) {
            console.error("[SprintService] Failed to mark experience as deleted:", err);
        }

        // 2. Remove from all Tracks
        try {
            const tracksQuery = query(collection(db, 'tracks'), where("sprintIds", "array-contains", sprintId));
            const tracksSnap = await getDocs(tracksQuery);
            for (const trackDoc of tracksSnap.docs) {
                const trackData = trackDoc.data() as Track;
                const newSprintIds = trackData.sprintIds.filter(id => id !== sprintId);
                await updateDoc(doc(db, 'tracks', trackDoc.id), { 
                    sprintIds: newSprintIds,
                    updatedAt: new Date().toISOString()
                });
            }
        } catch (err) {
            console.error("[SprintService] Failed to cleanup tracks after sprint deletion:", err);
        }

        // 3. Remove from Orchestration
        try {
            const orchSlotsQuery = query(collection(db, ORCHESTRATION_SLOTS_COLLECTION));
            const orchSlotsSnap = await getDocs(orchSlotsQuery);
            
            for (const slotDoc of orchSlotsSnap.docs) {
                const assignment = slotDoc.data() as LifecycleSlotAssignment;
                let changed = false;

                // Check primary sprintId
                if (assignment.sprintId === sprintId) {
                    assignment.sprintId = '';
                    changed = true;
                }

                // Check sprintIds array
                if (assignment.sprintIds && assignment.sprintIds.includes(sprintId)) {
                    assignment.sprintIds = assignment.sprintIds.filter(id => id !== sprintId);
                    changed = true;
                }

                // Check focus map
                if (assignment.sprintFocusMap && assignment.sprintFocusMap[sprintId]) {
                    delete assignment.sprintFocusMap[sprintId];
                    changed = true;
                }

                if (changed) {
                    await updateDoc(doc(db, ORCHESTRATION_SLOTS_COLLECTION, slotDoc.id), { 
                        ...assignment,
                        updatedAt: new Date().toISOString()
                    });
                }
            }
        } catch (err) {
            console.error("[SprintService] Failed to cleanup orchestration after sprint deletion:", err);
        }
    },

    approveSprint: async (sprintId: string, data?: Partial<Sprint>): Promise<Sprint> => {
        try {
            let existingDetails: any = await sprintService.getSprintById(sprintId, true);
            if (!existingDetails) existingDetails = {};

            let finalData = { 
                ...existingDetails, 
                ...(data || {}), 
                id: sprintId, 
                approvalStatus: 'approved' as const, 
                published: true, 
                updatedAt: new Date().toISOString() 
            };
            if ((finalData as any).pendingChanges) {
                delete (finalData as any).pendingChanges;
            }

            // Auto-version if pending/approved edit changes action step count with active/completed users
            finalData = await sprintService._applyAutoVersioningIfNeeded(sprintId, existingDetails, finalData);

            await sprintService._writeSubcollections(sprintId, finalData);

            sprintCache[sprintId] = finalData as Sprint;
            try {
                localStorage.setItem(`vectorise_sprint_cache_${sprintId}`, safeJSONStringify(finalData));
            } catch (e) {}
            return finalData as Sprint;
        } catch (e) {
            console.error("Failed to sync subcollections in approveSprint", e);
            throw e;
        }
    },

    startNextQueuedSprint: async (userId: string) => {
        try {
            console.log("[SprintService] Attempting to start next queued sprint for user:", userId);
            
            // 1. Check for any truly active enrollments
            const activeQuery = query(
                collection(db, 'users', userId, 'enrollments'), 
                where("status", "==", "active")
            );
            const activeSnap = await getDocs(activeQuery);
            
            const activeEnrollments = activeSnap.docs.map(doc => sanitizeData(doc.data()) as ParticipantSprint);
            
            // Filter out those that are actually completed (all days done)
            const trulyActive = activeEnrollments.filter(e => {
                const isDone = e.progress && e.progress.every(p => p.completed);
                if (isDone) {
                    console.log("[SprintService] Found 'active' sprint that is actually completed, ignoring:", e.id);
                    // Optionally update its status to completed in the background
                    updateDoc(doc(db, 'users', userId, 'enrollments', e.id), { status: 'completed', completed_at: new Date().toISOString() }).catch(err => console.error("Failed to auto-complete sprint:", err));
                }
                return !isDone;
            });

            if (trulyActive.length > 0) {
                console.log("[SprintService] User already has truly active sprints:", trulyActive.map(t => t.id));
                return null;
            }

            // 2. Find the oldest queued enrollment
            const queuedQuery = query(
                collection(db, 'users', userId, 'enrollments'), 
                where("status", "==", "queued")
            );
            const queuedSnap = await getDocs(queuedQuery);
            
            if (queuedSnap.empty) {
                console.log("[SprintService] No queued sprints found for user.");
                return null;
            }

            // Sort by started_at (oldest first)
            const queued = queuedSnap.docs
                .map(doc => ({ id: doc.id, ...sanitizeData(doc.data()) } as ParticipantSprint))
                .sort((a, b) => new Date(a.started_at).getTime() - new Date(b.started_at).getTime());

            const nextSprint = queued[0];
            console.log("[SprintService] Starting next queued sprint:", nextSprint.id);
            
            const enrollmentRef = doc(db, 'users', userId, 'enrollments', nextSprint.id);
            
            const now = new Date().toISOString();
            await updateDoc(enrollmentRef, { 
                status: 'active',
                started_at: now, // Reset start time to now when it actually starts
                last_activity_at: now
            });

            // Notify coach when queued sprint becomes active
            notifyCoachesOnSprintStart(userId, nextSprint.sprint_id, nextSprint.coach_id).catch(err =>
                console.warn("[SprintService] Failed to notify coach on queued sprint activation:", err)
            );

            await sprintService.checkReferralStart(userId);

            return nextSprint.id;
        } catch (error) {
            console.error("[SprintService] Failed to start next queued sprint:", error);
            return null;
        }
    },

    startSpecificQueuedSprint: async (userId: string, enrollmentId: string) => {
        try {
            console.log("[SprintService] Starting specific queued sprint:", enrollmentId, "for user:", userId);
            const enrollmentRef = doc(db, 'users', userId, 'enrollments', enrollmentId);
            const now = new Date().toISOString();
            
            // 1. Enforce single active sprint constraint: place any other currently active sprints into queued
            const activeQuery = query(
                collection(db, 'users', userId, 'enrollments'), 
                where("status", "==", "active")
            );
            const activeSnap = await getDocs(activeQuery);
            for (const docSnap of activeSnap.docs) {
                if (docSnap.id !== enrollmentId) {
                    await updateDoc(docSnap.ref, {
                        status: 'queued',
                        last_activity_at: now
                    });
                }
            }

            // 2. Set target enrollment to active
            await updateDoc(enrollmentRef, {
                status: 'active',
                started_at: now,
                last_activity_at: now
            });

            // 3. Notify coach
            const snap = await getDoc(enrollmentRef);
            if (snap.exists()) {
                const data = snap.data();
                notifyCoachesOnSprintStart(userId, data.sprint_id, data.coach_id).catch(err =>
                    console.warn("[SprintService] Failed to notify coach on specific queued sprint activation:", err)
                );
            }

            await sprintService.checkReferralStart(userId);
            return enrollmentId;
        } catch (error) {
            console.error("[SprintService] Failed to start specific queued sprint:", error);
            return null;
        }
    },

    checkReferralStart: async (userId: string) => {
        try {
            const q = query(
                collectionGroup(db, 'referrals'),
                where('refereeId', '==', userId)
            );
            const snap = await getDocs(q);
            if (snap.empty) return;

            const docsToProcess = snap.docs.filter(d => d.data()?.status === 'joined');
            if (docsToProcess.length === 0) return;

            const { runTransaction } = await import('firebase/firestore');
            for (const referralDoc of docsToProcess) {
                const rData = referralDoc.data();
                const referrerId = rData.referrerId;
                
                await runTransaction(db, async (transaction) => {
                    const refDocRef = referralDoc.ref;
                    const referrerRef = doc(db, 'users', referrerId);
                    
                    const referrerSnap = await transaction.get(referrerRef);
                    if (!referrerSnap.exists()) return;

                    transaction.update(refDocRef, { status: 'started_sprint' });
                    transaction.update(referrerRef, {
                        'impactStats.peopleHelped': increment(1)
                    });

                    // Also update nested subcollection record
                    const subRefDoc = doc(db, 'users', referrerId, 'referrals', userId);
                    transaction.set(subRefDoc, { status: 'started_sprint' }, { merge: true });

                    // Drop a notification about referral completion immediately
                    const notifId = `${referrerId}_completed_${userId}`;
                    const notifRef = doc(db, 'users', referrerId, 'notifications', notifId);
                    transaction.set(notifRef, {
                        id: notifId,
                        userId: referrerId,
                        type: 'referral_update',
                        title: 'Referral Completed! 🌱',
                        body: 'Congratulations! A friend completed registration and started a sprint. Click to view rewards.',
                        actionUrl: '/impact',
                        isRead: false,
                        readAt: null,
                        pushSent: false,
                        createdAt: new Date().toISOString(),
                        expiresAt: null,
                        bypassActiveCheck: true,
                        data: {
                          title: 'Referral Completed! 🌱',
                          body: 'Congratulations! A friend completed registration and started a sprint. Click to view rewards.',
                          tag: 'referral-completion',
                          url: '/impact'
                        }
                    });
                });
                console.log(`[Referral System] Realtime trigger: Referee ${userId} started first sprint. Referrer ${referrerId} peopleHelped count incremented. Nested referral and notifications set.`);
            }
        } catch (err) {
            console.error("Error checking referral start:", err);
        }
    },

    runSystemMigration: async (onProgress?: (message: string) => void): Promise<any> => {
        const report = {
            sprintsScanned: 0,
            sprintsMigratedToSubcollection: 0,
            legacyDocsDeleted: 0,
            parentFieldsCleaned: 0,
            detailsFieldsCleaned: 0,
            errors: [] as string[],
            logs: [] as string[]
        };

        const log = (msg: string) => {
            report.logs.push(msg);
            console.log(`[Migration] ${msg}`);
            if (onProgress) onProgress(msg);
        };

        try {
            log("Starting system-wide migration to experiences/{Category}/items/{id} and wiping former sprints collection...");
            await ensureExperienceCategoryDocs().catch(() => {});
            
            const sprintsSnap = await getDocs(collection(db, LEGACY_SPRINTS_COLLECTION));
            report.sprintsScanned = sprintsSnap.size;
            log(`Found ${sprintsSnap.size} legacy sprints in former 'sprints' collection.`);

            for (const sprintDoc of sprintsSnap.docs) {
                const sprintId = sprintDoc.id;
                log(`Processing sprint: ${sprintId}...`);

                // 1. Fetch full sprint details
                const fullSprint = await sprintService.getSprintById(sprintId, true);
                if (fullSprint) {
                    const docName = getExperienceDocName(fullSprint);
                    log(`Relocating ${sprintId} to experiences/${docName}/items/${sprintId}...`);
                    await sprintService._writeSubcollections(sprintId, fullSprint);
                    report.sprintsMigratedToSubcollection++;
                }

                // 2. Wipe from legacy sprints collection
                await cleanupLegacySprintDocs(sprintId);
                report.legacyDocsDeleted++;
                log(`Successfully deleted legacy copy from former 'sprints/${sprintId}'.`);
            }

            // Also migrate global experiences
            await migrateAllSprintsToExperiences();

            log("Migration and legacy sprints cleanup complete! All sprint views and operations now draw from 'experiences' alone.");
            return report;
        } catch (e: any) {
            log(`Fatal error during migration: ${e.message}`);
            report.errors.push(e.message);
            return report;
        }
    },

    getSprintLinks: async (): Promise<any[]> => {
        try {
            const q = query(collection(db, 'sprint_links'));
            const snap = await getDocs(q);
            const links: any[] = [];
            snap.forEach(doc => {
                links.push({ id: doc.id, ...sanitizeData(doc.data()) });
            });
            return links;
        } catch (e) {
            console.error("Failed to fetch sprint links:", e);
            return [];
        }
    },

    subscribeToSprintLinks: (callback: (links: any[]) => void): (() => void) => {
        try {
            const colRef = collection(db, 'sprint_links');
            const unsub = onSnapshot(colRef, (snap) => {
                const links: any[] = [];
                snap.forEach(doc => {
                    links.push({ id: doc.id, ...sanitizeData(doc.data()) });
                });
                callback(links);
            }, (err) => {
                console.error("Error subscribing to sprint links:", err);
                callback([]);
            });
            return unsub;
        } catch (e) {
            console.error("Error setting sprint links listener:", e);
            callback([]);
            return () => {};
        }
    },

    saveSprintLink: async (link: any) => {
        const linkId = link.id || doc(collection(db, 'sprint_links')).id;
        const docRef = doc(db, 'sprint_links', linkId);
        const dataToSave = { ...link, id: linkId, updatedAt: new Date().toISOString() };
        await setDoc(docRef, sanitizeData(dataToSave));
        return dataToSave;
    },

    deleteSprintLink: async (id: string) => {
        try {
            const { deleteDoc } = await import('firebase/firestore');
            await deleteDoc(doc(db, 'sprint_links', id));
        } catch (e) {
            console.error("Failed to delete sprint link:", e);
        }
    },

    getSprintBlogLinks: async (): Promise<any[]> => {
        try {
            const q = query(collection(db, 'sprint_blog_links'));
            const snap = await getDocs(q);
            const links: any[] = [];
            snap.forEach(doc => {
                links.push({ id: doc.id, ...sanitizeData(doc.data()) });
            });
            return links;
        } catch (e) {
            console.error("Failed to fetch sprint blog links:", e);
            return [];
        }
    },

    subscribeToSprintBlogLinks: (callback: (links: any[]) => void): (() => void) => {
        try {
            const colRef = collection(db, 'sprint_blog_links');
            const unsub = onSnapshot(colRef, (snap) => {
                const links: any[] = [];
                snap.forEach(doc => {
                    links.push({ id: doc.id, ...sanitizeData(doc.data()) });
                });
                callback(links);
            }, (err) => {
                console.error("Error subscribing to sprint blog links:", err);
                callback([]);
            });
            return unsub;
        } catch (e) {
            console.error("Error setting sprint blog links listener:", e);
            callback([]);
            return () => {};
        }
    },

    saveSprintBlogLink: async (link: any) => {
        const linkId = link.id || doc(collection(db, 'sprint_blog_links')).id;
        const docRef = doc(db, 'sprint_blog_links', linkId);
        const dataToSave = { ...link, id: linkId, updatedAt: new Date().toISOString() };
        await setDoc(docRef, sanitizeData(dataToSave));
        return dataToSave;
    },

    deleteSprintBlogLink: async (id: string) => {
        try {
            const { deleteDoc } = await import('firebase/firestore');
            await deleteDoc(doc(db, 'sprint_blog_links', id));
        } catch (e) {
            console.error("Failed to delete sprint blog link:", e);
        }
    },

    // Record view of an experience (Ignite, Riseblog, Challenge, Sprint)
    recordExperienceView: async (experienceId: string, user: { id: string; name?: string; email?: string; profileImageUrl?: string; role?: string }) => {
        if (!experienceId || !user?.id) return;
        try {
            const viewDocRef = doc(db, 'experience_interactions', experienceId, 'views', user.id);
            const viewData: InteractionUser = {
                userId: user.id,
                userName: user.name || user.email?.split('@')[0] || 'Member',
                userEmail: user.email || '',
                userPhoto: user.profileImageUrl || '',
                role: user.role || 'Seeker',
                timestamp: new Date().toISOString(),
                action: 'view'
            };
            await setDoc(viewDocRef, sanitizeData(viewData), { merge: true });
        } catch (e) {
            console.warn('[recordExperienceView] error:', e);
        }
    },

    // Record completed read of an article (RiseBlog / Insights)
    recordExperienceRead: async (experienceId: string, user: { id: string; name?: string; email?: string; profileImageUrl?: string; role?: string }, durationSeconds?: number) => {
        if (!experienceId || !user?.id) return;
        try {
            const readDocRef = doc(db, 'experience_interactions', experienceId, 'reads', user.id);
            const readData: InteractionUser = {
                userId: user.id,
                userName: user.name || user.email?.split('@')[0] || 'Member',
                userEmail: user.email || '',
                userPhoto: user.profileImageUrl || '',
                role: user.role || 'Seeker',
                timestamp: new Date().toISOString(),
                action: 'read',
                durationSeconds: durationSeconds || 0
            };
            await setDoc(readDocRef, sanitizeData(readData), { merge: true });
        } catch (e) {
            console.warn('[recordExperienceRead] error:', e);
        }
    },

    // Toggle or record like of an experience with user identity
    toggleExperienceLike: async (experienceId: string, user: { id: string; name?: string; email?: string; profileImageUrl?: string; role?: string }, isLiked: boolean) => {
        if (!experienceId || !user?.id) return;
        try {
            const likeDocRef = doc(db, 'experience_interactions', experienceId, 'likes', user.id);
            if (isLiked) {
                const likeData: InteractionUser = {
                    userId: user.id,
                    userName: user.name || user.email?.split('@')[0] || 'Member',
                    userEmail: user.email || '',
                    userPhoto: user.profileImageUrl || '',
                    role: user.role || 'Seeker',
                    timestamp: new Date().toISOString(),
                    action: 'like'
                };
                await setDoc(likeDocRef, sanitizeData(likeData));
            } else {
                await deleteDoc(likeDocRef).catch(() => {});
            }
        } catch (e) {
            console.warn('[toggleExperienceLike] error:', e);
        }
    },

    // Get all tracked views, reads, and likes for an experience
    getExperienceInteractions: async (experienceId: string): Promise<{ views: InteractionUser[]; likes: InteractionUser[]; reads: InteractionUser[]; viewCount: number; likeCount: number; readCount: number }> => {
        if (!experienceId) return { views: [], likes: [], reads: [], viewCount: 0, likeCount: 0, readCount: 0 };
        try {
            const viewsCol = collection(db, 'experience_interactions', experienceId, 'views');
            const likesCol = collection(db, 'experience_interactions', experienceId, 'likes');
            const readsCol = collection(db, 'experience_interactions', experienceId, 'reads');
            
            const [viewsSnap, likesSnap, readsSnap] = await Promise.all([
                getDocs(viewsCol).catch(() => ({ docs: [] } as any)),
                getDocs(likesCol).catch(() => ({ docs: [] } as any)),
                getDocs(readsCol).catch(() => ({ docs: [] } as any))
            ]);

            const views: InteractionUser[] = [];
            viewsSnap.docs.forEach((d: any) => {
                views.push({ id: d.id, ...sanitizeData(d.data()) } as any);
            });

            const likes: InteractionUser[] = [];
            likesSnap.docs.forEach((d: any) => {
                likes.push({ id: d.id, ...sanitizeData(d.data()) } as any);
            });

            const reads: InteractionUser[] = [];
            readsSnap.docs.forEach((d: any) => {
                reads.push({ id: d.id, ...sanitizeData(d.data()) } as any);
            });

            // Sort most recent first
            views.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
            likes.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
            reads.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());

            return {
                views,
                likes,
                reads,
                viewCount: views.length,
                likeCount: likes.length,
                readCount: reads.length
            };
        } catch (e) {
            console.error('[getExperienceInteractions] error:', e);
            return { views: [], likes: [], reads: [], viewCount: 0, likeCount: 0, readCount: 0 };
        }
    },

    // Real-time subscription to experience interactions (views, likes, reads)
    subscribeToExperienceInteractions: (experienceId: string, callback: (data: { views: InteractionUser[]; likes: InteractionUser[]; reads: InteractionUser[]; viewCount: number; likeCount: number; readCount: number }) => void) => {
        if (!experienceId) return () => {};

        let viewsList: InteractionUser[] = [];
        let likesList: InteractionUser[] = [];
        let readsList: InteractionUser[] = [];

        const notify = () => {
            callback({
                views: [...viewsList].sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()),
                likes: [...likesList].sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()),
                reads: [...readsList].sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()),
                viewCount: viewsList.length,
                likeCount: likesList.length,
                readCount: readsList.length
            });
        };

        const unsubViews = onSnapshot(collection(db, 'experience_interactions', experienceId, 'views'), (snap) => {
            viewsList = snap.docs.map(d => ({ id: d.id, ...sanitizeData(d.data()) } as any));
            notify();
        }, (err) => {
            console.warn('[subscribeToExperienceInteractions views error]', err);
        });

        const unsubLikes = onSnapshot(collection(db, 'experience_interactions', experienceId, 'likes'), (snap) => {
            likesList = snap.docs.map(d => ({ id: d.id, ...sanitizeData(d.data()) } as any));
            notify();
        }, (err) => {
            console.warn('[subscribeToExperienceInteractions likes error]', err);
        });

        const unsubReads = onSnapshot(collection(db, 'experience_interactions', experienceId, 'reads'), (snap) => {
            readsList = snap.docs.map(d => ({ id: d.id, ...sanitizeData(d.data()) } as any));
            notify();
        }, (err) => {
            console.warn('[subscribeToExperienceInteractions reads error]', err);
        });

        return () => {
            unsubViews();
            unsubLikes();
            unsubReads();
        };
    },

    // Real-time subscription to multiple experience interactions (for coach dashboards & notification dots)
    subscribeToMultipleExperienceInteractions: (experienceIds: string[], callback: (dataMap: Record<string, { views: InteractionUser[]; likes: InteractionUser[]; reads: InteractionUser[]; viewCount: number; likeCount: number; readCount: number; latestTimestamp: number }>) => void) => {
        if (!experienceIds || !experienceIds.length) {
            callback({});
            return () => {};
        }

        const unsubs: (() => void)[] = [];
        const stateMap: Record<string, { views: InteractionUser[]; likes: InteractionUser[]; reads: InteractionUser[]; viewCount: number; likeCount: number; readCount: number; latestTimestamp: number }> = {};

        experienceIds.forEach(id => {
            if (!id) return;
            const unsub = sprintService.subscribeToExperienceInteractions(id, (stats) => {
                const allTimestamps = [
                    ...stats.views.map(v => new Date(v.timestamp || 0).getTime()),
                    ...stats.reads.map(r => new Date(r.timestamp || 0).getTime()),
                    ...stats.likes.map(l => new Date(l.timestamp || 0).getTime())
                ];
                const latestTimestamp = allTimestamps.length > 0 ? Math.max(...allTimestamps) : 0;

                stateMap[id] = {
                    ...stats,
                    latestTimestamp
                };
                callback({ ...stateMap });
            });
            unsubs.push(unsub);
        });

        return () => {
            unsubs.forEach(u => u());
        };
    }
};
