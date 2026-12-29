import admin, { db, isFirebaseAdminAvailable } from '../lib/firebaseAdmin.js';

const EXPERIENCES_COLLECTION = 'experiences';
const EXPERIENCE_SINGULAR_COLLECTION = 'experience';
const LEGACY_SPRINTS_COLLECTION = 'sprints';
const EXPERIENCE_DOC_NAMES = ['Sprint', 'RiseBlog', 'Ignite', 'Challenge'];

interface ReviewTarget {
  id: string;
  participantId?: string;
  userName?: string;
  comment?: string;
  rating?: number;
}

const isSafeDocId = (val: unknown): val is string =>
  typeof val === 'string' && val.trim().length > 0 && !val.includes('/') && val.trim().length <= 300;

const getReviewDedupKey = (r: any): string => {
  if (!r) return '';
  const sId = String(r.sprintId || '').trim();
  const pid = String(r.participantId || '').trim().toLowerCase();
  if (pid) {
    return `s_${sId}_p_${pid}`;
  }
  const name = String(r.userName || '').trim().toLowerCase();
  const comment = String(r.comment || '').trim().toLowerCase();
  const rating = Number(r.rating) || 5;
  if (name || comment) {
    return `s_${sId}_u_${name}_r_${rating}_c_${comment.slice(0, 100)}`;
  }
  return String(r.id || '').trim();
};

const deduplicateReviewList = (reviews: any[]): any[] => {
  const map = new Map<string, any>();
  const sorted = [...reviews].sort((a, b) => {
    const tA = a?.timestamp ? new Date(a.timestamp).getTime() || 0 : 0;
    const tB = b?.timestamp ? new Date(b.timestamp).getTime() || 0 : 0;
    return tB - tA;
  });
  for (const rev of sorted) {
    if (!rev) continue;
    const key = getReviewDedupKey(rev);
    if (!key) continue;
    if (!map.has(key)) {
      map.set(key, rev);
    } else {
      const existing = map.get(key);
      const existingLen = String(existing?.comment || '').trim().length;
      const newLen = String(rev?.comment || '').trim().length;
      if (newLen > existingLen || (!existing?.userAvatar && rev?.userAvatar)) {
        map.set(key, rev);
      }
    }
  }
  return Array.from(map.values());
};

export default async (req: any, res: any) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!isFirebaseAdminAvailable() || !admin.apps.length) {
    return res.status(503).json({ error: 'Server database access is unavailable.' });
  }

  // Verify Firebase ID token & admin role
  const authHeader = String(req.headers?.authorization || '');
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return res.status(401).json({ error: 'Invalid authentication token.' });
  }

  try {
    const decoded = await admin.auth().verifyIdToken(idToken);
    const tokenRole = String((decoded as any)?.role || '').trim().toLowerCase();
    let isAdmin = (decoded as any)?.admin === true || tokenRole === 'admin';

    if (!isAdmin) {
      const userSnap = await db.collection('users').doc(decoded.uid).get();
      if (userSnap.exists) {
        const userRole = String(userSnap.data()?.role || '').trim().toLowerCase();
        isAdmin = userRole === 'admin';
      }
    }

    if (!isAdmin) {
      return res.status(403).json({ error: 'Admin permission required to remove reviews.' });
    }
  } catch (authErr: any) {
    console.warn('[Admin Delete Review] Token verification failed:', authErr?.message || authErr);
    return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }

  const rawSprintId = req.body?.sprintId;
  const rawReview = req.body?.review as ReviewTarget | undefined;

  if (!isSafeDocId(rawSprintId) || !rawReview || !isSafeDocId(rawReview.id)) {
    return res.status(400).json({ error: 'Valid sprintId and review id are required.' });
  }

  const sprintId = rawSprintId.trim();
  const targetReviewId = rawReview.id.trim();
  const targetParticipantId = String(rawReview.participantId || '').trim().toLowerCase();
  const targetUserName = String(rawReview.userName || '').trim().toLowerCase();
  const targetComment = String(rawReview.comment || '').trim().toLowerCase();
  const targetRating = Number(rawReview.rating) || 0;

  const targetIds = new Set<string>([targetReviewId]);
  if (rawReview.participantId && String(rawReview.participantId).trim()) {
    targetIds.add(`${sprintId}_${String(rawReview.participantId).trim()}`);
  }

  const shouldRemoveDoc = (docId: string, data: any): boolean => {
    if (targetIds.has(docId)) return true;
    const docPid = String(data?.participantId || '').trim().toLowerCase();
    if (targetParticipantId && docPid === targetParticipantId) return true;
    if (!targetParticipantId && !docPid) {
      const docName = String(data?.userName || '').trim().toLowerCase();
      const docComment = String(data?.comment || '').trim().toLowerCase();
      const docRating = Number(data?.rating) || 0;
      if ((targetUserName || targetComment) && docName === targetUserName && docComment === targetComment && (!targetRating || docRating === targetRating)) {
        return true;
      }
    }
    return false;
  };

  try {
    const deleteRefs = new Map<string, any>();

    // Collect direct doc refs
    const subCollections = [
      ...EXPERIENCE_DOC_NAMES.map((cat) => db.collection(EXPERIENCES_COLLECTION).doc(cat).collection('items').doc(sprintId).collection('reviews')),
      ...EXPERIENCE_DOC_NAMES.map((cat) => db.collection(EXPERIENCE_SINGULAR_COLLECTION).doc(cat).collection('items').doc(sprintId).collection('reviews')),
      db.collection(EXPERIENCES_COLLECTION).doc(sprintId).collection('reviews'),
      db.collection(EXPERIENCE_SINGULAR_COLLECTION).doc(sprintId).collection('reviews'),
      db.collection(LEGACY_SPRINTS_COLLECTION).doc(sprintId).collection('reviews'),
    ];

    // 1. Query root 'reviews' collection for matching sprintId / sprint_id and direct targetIds
    const rootCol = db.collection('reviews');
    for (const id of targetIds) {
      const ref = rootCol.doc(id);
      const snap = await ref.get().catch(() => null);
      if (snap?.exists) {
        const d = snap.data();
        const docSprintId = String(d?.sprintId || d?.sprint_id || '').trim();
        if (!docSprintId || docSprintId === sprintId) {
          deleteRefs.set(ref.path, ref);
        }
      }
    }

    const [rootByCamel, rootBySnake] = await Promise.all([
      rootCol.where('sprintId', '==', sprintId).get().catch(() => ({ docs: [] })),
      rootCol.where('sprint_id', '==', sprintId).get().catch(() => ({ docs: [] })),
    ]);

    for (const d of [...rootByCamel.docs, ...rootBySnake.docs]) {
      if (shouldRemoveDoc(d.id, d.data())) {
        deleteRefs.set(d.ref.path, d.ref);
        targetIds.add(d.id);
      }
    }

    // 2. Scan all sprint subcollections for matching reviews
    const subSnaps = await Promise.all(
      subCollections.map((colRef) => colRef.get().catch(() => ({ docs: [] })))
    );

    const remainingRaw: any[] = [];
    for (const d of [...rootByCamel.docs, ...rootBySnake.docs]) {
      if (!deleteRefs.has(d.ref.path)) {
        remainingRaw.push({ ...d.data(), id: d.id, sprintId });
      }
    }

    for (const snap of subSnaps) {
      for (const d of snap.docs) {
        if (shouldRemoveDoc(d.id, d.data())) {
          deleteRefs.set(d.ref.path, d.ref);
          targetIds.add(d.id);
        } else {
          remainingRaw.push({ ...d.data(), id: d.id, sprintId });
        }
      }
    }

    // 3. Delete all matched docs in batches
    const refsToDelete = Array.from(deleteRefs.values());
    for (let i = 0; i < refsToDelete.length; i += 400) {
      const batch = db.batch();
      refsToDelete.slice(i, i + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    // 4. Recalculate sprint rating stats from verified remaining reviews
    const remaining = deduplicateReviewList(
      remainingRaw.filter((r) => !shouldRemoveDoc(String(r?.id || ''), r))
    );
    const count = remaining.length;
    const sum = remaining.reduce((acc, r) => acc + (Number(r?.rating) || 5), 0);
    const avgRating = count > 0 ? Number((sum / count).toFixed(1)) : 5;

    const statsUpdate = {
      rating: avgRating,
      averageRating: avgRating,
      reviewsCount: count,
      totalRatings: count,
      totalRatingSum: sum,
      updatedAt: new Date().toISOString(),
    };

    const sprintDocRefs = [
      ...EXPERIENCE_DOC_NAMES.map((cat) => db.collection(EXPERIENCES_COLLECTION).doc(cat).collection('items').doc(sprintId)),
      db.collection(EXPERIENCES_COLLECTION).doc(sprintId),
    ];

    await Promise.all(
      sprintDocRefs.map(async (sRef) => {
        const snap = await sRef.get().catch(() => null);
        if (snap?.exists) {
          await sRef.update(statsUpdate).catch(() => {});
        }
      })
    );

    return res.status(200).json({
      success: true,
      deletedCount: refsToDelete.length,
      remainingCount: count,
    });
  } catch (err: any) {
    console.error('[Admin Delete Review] Failed to delete review:', err);
    return res.status(500).json({ error: err?.message || 'Failed to delete review from database.' });
  }
};
