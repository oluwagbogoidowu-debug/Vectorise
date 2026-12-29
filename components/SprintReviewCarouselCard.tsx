import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Calendar, Star } from 'lucide-react';
import { Review } from '../types';
import { sprintService, deduplicateReviews } from '../services/sprintService';

interface SprintReviewCarouselCardProps {
  sprintId?: string;
  parentSprintId?: string;
  fallbackSprintId?: string;
}

const getReviewText = (rev: Review): string => {
  const raw =
    rev.comment ??
    (rev as any).feedback ??
    (rev as any).review ??
    (rev as any).message ??
    (rev as any).text ??
    '';
  return typeof raw === 'string' ? raw.trim() : String(raw || '').trim();
};

const formatReviewDate = (rawTimestamp: any): string => {
  if (!rawTimestamp) return 'Recent completion';
  let dateObj: Date | null = null;

  if (typeof rawTimestamp === 'string' || typeof rawTimestamp === 'number') {
    dateObj = new Date(rawTimestamp);
  } else if (typeof rawTimestamp?.toDate === 'function') {
    dateObj = rawTimestamp.toDate();
  } else if (typeof rawTimestamp?.seconds === 'number') {
    dateObj = new Date(rawTimestamp.seconds * 1000);
  }

  if (!dateObj || Number.isNaN(dateObj.getTime())) {
    return 'Recent completion';
  }

  return dateObj.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const SprintReviewCarouselCard: React.FC<SprintReviewCarouselCardProps> = ({
  sprintId,
  parentSprintId,
  fallbackSprintId,
}) => {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  const targetIdsKey = useMemo(() => {
    const ids = Array.from(
      new Set([sprintId, parentSprintId, fallbackSprintId].filter((id): id is string => Boolean(id && id.trim())))
    );
    return ids.join('|');
  }, [sprintId, parentSprintId, fallbackSprintId]);

  useEffect(() => {
    const targetIds = targetIdsKey ? targetIdsKey.split('|') : [];
    if (targetIds.length === 0) {
      setReviews([]);
      return;
    }

    let isActive = true;
    const bySourceId = new Map<string, Review[]>();

    const emitMerged = () => {
      if (!isActive) return;
      const combined: Review[] = [];
      bySourceId.forEach((list) => {
        if (Array.isArray(list)) combined.push(...list);
      });
      const deduped = deduplicateReviews(combined).sort((a, b) => {
        const tA = a.timestamp ? new Date(a.timestamp as any).getTime() || 0 : 0;
        const tB = b.timestamp ? new Date(b.timestamp as any).getTime() || 0 : 0;
        return tB - tA;
      });
      setReviews(deduped);
    };

    const liveSourceReady = new Set<string>();

    // Subscribe to real-time updates for each matching sprint ID (same source as SprintReviewsModal)
    const unsubs = targetIds.map((id) =>
      sprintService.subscribeToSprintReviews(id, (data) => {
        const list = Array.isArray(data) ? data : [];
        bySourceId.set(`sub_${id}`, list);
        if (liveSourceReady.has(id) || list.length === 0) {
          bySourceId.delete(`get_${id}`);
        }
        liveSourceReady.add(id);
        emitMerged();
      })
    );

    // Also run a direct fetch fallback in case any subcollection listener is delayed
    Promise.all(
      targetIds.map(async (id) => {
        try {
          const fetched = await sprintService.getReviewsForSprint(id);
          if (!isActive) return;
          if (fetched.length > 0 && !bySourceId.has(`sub_${id}`)) {
            bySourceId.set(`get_${id}`, fetched);
          } else {
            bySourceId.delete(`get_${id}`);
          }
        } catch (e) {}
      })
    ).then(() => emitMerged());

    return () => {
      isActive = false;
      unsubs.forEach((u) => {
        try {
          u();
        } catch (e) {}
      });
    };
  }, [targetIdsKey]);

  useEffect(() => {
    if (activeIndex >= reviews.length) {
      setActiveIndex(0);
    }
  }, [reviews.length, activeIndex]);

  useEffect(() => {
    if (reviews.length <= 1) return;

    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % reviews.length);
    }, 10000);

    return () => clearInterval(timer);
  }, [reviews.length]);

  const currentReview = useMemo(() => {
    if (reviews.length === 0) return null;
    return reviews[activeIndex % reviews.length];
  }, [reviews, activeIndex]);

  if (!currentReview) return null;

  const dateString = formatReviewDate(currentReview.timestamp);
  const reviewText = getReviewText(currentReview);
  const initial = (currentReview.userName || 'P').charAt(0).toUpperCase();
  const showAvatar = Boolean(currentReview.userAvatar && !failedAvatars[currentReview.id]);

  return (
    <section className="py-1" style={{ perspective: '1200px' }}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={currentReview.id}
          initial={{ rotateY: 90, opacity: 0 }}
          animate={{ rotateY: 0, opacity: 1 }}
          exit={{ rotateY: -90, opacity: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="bg-white dark:bg-zinc-900 rounded-[2rem] p-6 md:p-7 border border-gray-100 dark:border-zinc-800 shadow-sm flex flex-col justify-between"
        >
          {/* Review Header: Image, Name, Date & Stars */}
          <div className={`flex items-start justify-between gap-4 ${reviewText ? 'mb-4' : ''}`}>
            <div className="flex items-center gap-3 min-w-0">
              {showAvatar ? (
                <img
                  src={currentReview.userAvatar}
                  alt={currentReview.userName || 'Participant'}
                  className="w-11 h-11 rounded-2xl object-cover border border-gray-100 dark:border-zinc-800 shadow-sm shrink-0"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedAvatars((prev) => ({ ...prev, [currentReview.id]: true }))
                  }
                />
              ) : (
                <div className="w-11 h-11 rounded-2xl bg-[#0E7850]/10 text-[#0E7850] dark:bg-[#0E7850]/20 dark:text-emerald-400 font-black text-sm flex items-center justify-center border border-[#0E7850]/20 shrink-0">
                  {initial}
                </div>
              )}

              <div className="min-w-0">
                <h3 className="font-black text-gray-900 dark:text-white text-sm truncate tracking-tight">
                  {currentReview.userName || 'Participant'}
                </h3>
                <div className="flex items-center gap-1.5 text-[10px] text-gray-400 dark:text-zinc-500 font-bold uppercase tracking-wider mt-0.5">
                  <Calendar className="w-3 h-3 text-gray-400 shrink-0" />
                  <span>{dateString}</span>
                </div>
              </div>
            </div>

            {/* Stars & Score */}
            <div className="flex flex-col items-end shrink-0">
              <div className="flex items-center gap-0.5 text-amber-400">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`w-4 h-4 ${
                      star <= Number(currentReview.rating || 5)
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-gray-200 dark:text-zinc-700'
                    }`}
                  />
                ))}
              </div>
              <span className="text-[10px] font-black text-amber-600 dark:text-amber-400 mt-1 uppercase tracking-widest">
                {Number(currentReview.rating || 5).toFixed(1)} / 5.0
              </span>
            </div>
          </div>

          {/* Review Content (shown only when written review exists) */}
          {reviewText && (
            <div className="p-4 bg-gray-50/70 dark:bg-zinc-800/50 rounded-2xl border border-gray-100 dark:border-zinc-800/80">
              <p className="text-xs md:text-sm text-gray-700 dark:text-zinc-300 font-medium leading-relaxed italic">
                "{reviewText}"
              </p>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </section>
  );
};

export default SprintReviewCarouselCard;
