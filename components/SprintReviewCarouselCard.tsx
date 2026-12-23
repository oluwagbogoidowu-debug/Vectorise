import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Calendar } from 'lucide-react';
import { Review } from '../types';
import { sprintService, deduplicateReviews } from '../services/sprintService';

interface SprintReviewCarouselCardProps {
  sprintId?: string;
}

const SprintReviewCarouselCard: React.FC<SprintReviewCarouselCardProps> = ({ sprintId }) => {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!sprintId) {
      setReviews([]);
      return;
    }

    const unsubscribe = sprintService.subscribeToSprintReviews(sprintId, (data) => {
      const cleaned = deduplicateReviews(data)
        .filter((rev) => typeof rev.comment === 'string' && rev.comment.trim().length > 0)
        .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
      setReviews(cleaned);
    });

    return () => {
      try {
        unsubscribe();
      } catch (e) {}
    };
  }, [sprintId]);

  useEffect(() => {
    if (activeIndex >= reviews.length) {
      setActiveIndex(0);
    }
  }, [reviews.length, activeIndex]);

  useEffect(() => {
    if (reviews.length <= 1) return;

    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % reviews.length);
    }, 5000);

    return () => clearInterval(timer);
  }, [reviews.length]);

  const currentReview = useMemo(() => {
    if (reviews.length === 0) return null;
    return reviews[activeIndex % reviews.length];
  }, [reviews, activeIndex]);

  if (!currentReview) return null;

  const dateString = currentReview.timestamp
    ? new Date(currentReview.timestamp).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Recent completion';

  const initial = (currentReview.userName || 'P').charAt(0).toUpperCase();
  const showAvatar = Boolean(currentReview.userAvatar && !failedAvatars[currentReview.id]);

  return (
    <section className="animate-fade-in py-1" style={{ perspective: '1200px' }}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={currentReview.id}
          initial={{ rotateY: 90, opacity: 0 }}
          animate={{ rotateY: 0, opacity: 1 }}
          exit={{ rotateY: -90, opacity: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          style={{ transformStyle: 'preserve-3d', backfaceVisibility: 'hidden' }}
          className="bg-white dark:bg-zinc-900 rounded-[2rem] p-6 md:p-7 border border-gray-100 dark:border-zinc-800 shadow-sm flex flex-col justify-between"
        >
          {/* Review Header: Image, Name, Date */}
          <div className="flex items-center gap-3 min-w-0 mb-4">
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

          {/* Review Content */}
          <div className="p-4 bg-gray-50/70 dark:bg-zinc-800/50 rounded-2xl border border-gray-100 dark:border-zinc-800/80">
            <p className="text-xs md:text-sm text-gray-700 dark:text-zinc-300 font-medium leading-relaxed italic">
              "{(currentReview.comment || '').trim()}"
            </p>
          </div>
        </motion.div>
      </AnimatePresence>
    </section>
  );
};

export default SprintReviewCarouselCard;
