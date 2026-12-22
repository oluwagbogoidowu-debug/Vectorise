import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { Sprint, Coach, Review, ChallengeType, ChallengeCategory } from '../../types';
import { sprintService } from '../../services/sprintService';
import { assetService } from '../../services/assetService';
import Button from '../../components/Button';
import { Eye, Flame, BookOpen, Sparkles, Save, Share2, Trophy, Info, Star, Heart, Repeat, ListOrdered, Link2, X, MoreVertical, Search, Plus, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import CustomSelect from '../../components/CustomSelect';
import CreateTypeModal from '../../components/CreateTypeModal';
import SprintReviewsModal from '../../components/SprintReviewsModal';
import { CHALLENGE_TYPES, CHALLENGE_CATEGORIES } from '../../constants/sprintConstants';
import { sortSprintsByMostRecent } from '../../utils/sprintUtils';

const IGNITE_COLORS = [
  { hex: '#111827', name: 'Charcoal' },
  { hex: '#6D28D9', name: 'Magic Purple' },
  { hex: '#0F766E', name: 'Deep Teal' },
  { hex: '#047857', name: 'Emerald' },
  { hex: '#B45309', name: 'Warm Amber' },
  { hex: '#BE123C', name: 'Crimson' },
];

const BlogPreviewModal: React.FC<{
  title: string;
  body: string;
  coverImage: string;
  coachName: string;
  onClose: () =>
                                 void;
}>
                                 = ({ title, body, coverImage, coachName, onClose }) => {
  const currentDate = new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });

  return (
    <div className="fixed inset-0 z-[400] bg-white flex flex-col overflow-y-auto animate-fade-in text-gray-900">
                                
      {/* Cover Image Banner (Full Bleed) */}
      <div className="relative w-full h-80 md:h-[480px] bg-gray-100 flex-shrink-0">
                                
        <img 
          src={coverImage || 'https://images.unsplash.com/photo-1517048676732-d65bc937f952?auto=format&fit=crop&w=1350&q=80'} 
          className="w-full h-full object-cover" 
          alt="Cover Image" 
        />
                                
        <div className="absolute inset-0 bg-gradient-to-t from-gray-900/95 via-gray-900/50 to-black/20" />
                                
        
        {/* Float Close Button */}
        <button 
          type="button"
          onClick={onClose} 
          className="absolute top-6 right-6 md:top-8 md:right-8 z-[420] bg-black/40 hover:bg-black/60 p-3 rounded-full transition-all text-white font-bold active:scale-90 cursor-pointer shadow-lg backdrop-blur-sm"
          title="Close Preview"
        >
                                
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                                
          </svg>
                                
        </button>
                                

        {/* Overlaid Title and Info for immersive reading look */}
        <div className="absolute bottom-0 inset-x-0 p-6 md:p-12 max-w-4xl mx-auto text-white flex flex-col justify-end h-full w-full">
                                
          <span className="text-[10px] md:text-[11px] font-black text-amber-400 uppercase tracking-[0.25em] mb-3">
                                RiseBlog Preview</span>
          <h1 className="text-3xl md:text-5xl font-black leading-tight tracking-tight italic drop-shadow-sm mb-4">
                                
            {title || 'Untitled Rising Post'}
          </h1>
                                
          
          {/* Meta details over gradient */}
          <div className="flex items-center gap-3 pt-2 text-[10px] font-black text-white/80 uppercase tracking-widest border-t border-white/20">
                                
            <span className="px-2.5 py-1 bg-white/15 rounded-lg text-white">
                                Author</span>
            <span className="text-white font-black">
                                {coachName}</span>
            <div className="w-1.5 h-1.5 bg-white/30 rounded-full">
                                </div>
            <span className="text-white/70">
                                {currentDate}</span>
          </div>
                                
        </div>
                                
      </div>
                                

      {/* Article content below */}
      <div className="flex-1 max-w-4xl w-full mx-auto px-6 py-12 md:py-16 space-y-8 animate-slide-up">
                                
        <div className="bg-white rounded-[2rem] p-6 md:p-12 border border-gray-100 shadow-sm leading-relaxed text-gray-800 text-base md:text-lg whitespace-pre-wrap font-medium font-sans">
                                
          {body || 'Write something inspiring to rise...'}
        </div>
                                
      </div>
                                
    </div>
                                
  );
};

const IgnitePlayer: React.FC<{
  text: string;
  bgColor: string;
  onClose: () =>
                                 void;
}>
                                 = ({ text, bgColor, onClose }) => {
  const slides = React.useMemo(() =>
                                 {
    return text.split(/\r?\n\s*\r?\n/).map(s =>
                                 s.trim()).filter(Boolean);
  }, [text]);

  const activeSlides = slides.length >
                                 0 ? slides : ["Type some inspiration to preview!"];
  
  const [activeSlide, setActiveSlide] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() =>
                                 {
    setProgress(0);
  }, [activeSlide]);

  useEffect(() => {
    const slideDuration = 4500; // 4.5 seconds per slide
    const intervalTime = 50; // tick every 50ms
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

  const handleNext = (e: React.MouseEvent) =>
                                 {
    e.stopPropagation();
    setActiveSlide(curr =>
                                 (curr + 1) % activeSlides.length);
  };

  const handlePrev = (e: React.MouseEvent) =>
                                 {
    e.stopPropagation();
    setActiveSlide(curr =>
                                 (curr - 1 + activeSlides.length) % activeSlides.length);
  };

  return (
    <div 
      className="fixed inset-0 z-[400] flex flex-col justify-between p-6 select-none animate-fade-in text-white font-sans"
      style={{ backgroundColor: bgColor }}
    >
                                
      {/* Bars at the top */}
      <div className="absolute top-6 left-6 right-6 flex gap-1 z-[410]">
                                
        {activeSlides.map((_, idx) =>
                                 (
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
                                

      {/* Close button */}
      <button 
        type="button"
        onClick={onClose} 
        className="absolute top-10 right-6 z-[420] bg-black/40 hover:bg-black/60 p-2.5 rounded-full transition-all text-white/90 font-bold active:scale-90 cursor-pointer"
        title="Exit Fullscreen"
      >
                                
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                                
        </svg>
                                
      </button>
                                

      {/* Main slide display - split clickable regions for left/right nav */}
      <div className="relative flex-1 flex items-center justify-center px-4 md:px-12 my-12">
                                
        {/* Left click catcher */}
        <div className="absolute left-0 top-0 bottom-0 w-1/3 cursor-w-resize" onClick={handlePrev} />
                                
        
        {/* Main large text content */}
        <p className="text-3xl md:text-5xl font-extrabold text-center leading-relaxed tracking-wide text-white drop-shadow-md whitespace-pre-wrap max-w-3xl pointer-events-none px-4 select-none animate-slide-up">
                                
          {activeSlides[activeSlide]}
        </p>
                                

        {/* Right click catcher */}
        <div className="absolute right-0 top-0 bottom-0 w-2/3 cursor-e-resize" onClick={handleNext} />
                                
      </div>
                                

      {/* Bottom info */}
      <div className="flex justify-between items-center z-[410] px-4 font-black tracking-widest text-[10px] text-white/60 uppercase">
                                
        <span>
                                Ignite Post</span>
        <span>
                                Slide {activeSlide + 1} of {activeSlides.length}</span>
      </div>
                                
    </div>
                                
  );
};

const DeleteConfirmationModal: React.FC<{
    sprint: Sprint;
    onClose: () =>
                                 void;
    onConfirm: (sprintId: string) =>
                                 void;
    isDeleting: boolean;
}>
                                 = ({ sprint, onClose, onConfirm, isDeleting }) => {
    return (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-6 bg-black/60 backdrop-blur-sm animate-fade-in">
                                
            <div className="bg-white rounded-[2.5rem] w-full max-w-sm shadow-2xl relative overflow-hidden animate-slide-up flex flex-col p-8 text-center">
                                
                <div className="w-16 h-16 bg-red-50 text-red-500 rounded-full flex items-center justify-center mx-auto mb-6">
                                
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1-1v3M4 7h16" />
                                
                    </svg>
                                
                </div>
                                
                <h3 className="text-xl font-black text-gray-900 tracking-tight mb-2">
                                Delete Course?</h3>
                <p className="text-sm text-gray-500 font-medium leading-relaxed mb-8 italic">
                                
                    "This content will be permanently removed. Enrolled participants may no longer be able to view it."
                </p>
                                
                <div className="flex gap-3">
                                
                    <button 
                        onClick={onClose}
                        className="flex-1 py-3.5 bg-gray-50 text-gray-500 font-black uppercase tracking-widest text-[10px] rounded-xl hover:bg-gray-100 transition-all cursor-pointer"
                    >
                                
                        Cancel
                    </button>
                                
                    <button 
                        onClick={() =>
                                 onConfirm(sprint.id)}
                        disabled={isDeleting}
                        className="flex-1 py-3.5 bg-red-500 text-white font-black uppercase tracking-widest text-[10px] rounded-xl shadow-lg shadow-red-100 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
                    >
                                
                        {isDeleting ? 'Deleting...' : 'Delete'}
                    </button>
                                
                </div>
                                
            </div>
                                
        </div>
                                
    );
};

const EditBlogModal: React.FC<{
  blog: Sprint;
  onClose: () =>
                                 void;
  onSave: (updated: Partial<Sprint>
                                ) => Promise<void>;
  isSaving: boolean;
}>
                                 = ({ blog, onClose, onSave, isSaving }) => {
  const [title, setTitle] = useState(blog.title || '');
  const [image, setImage] = useState(blog.blogImage || blog.coverImageUrl || '');
  const [body, setBody] = useState(blog.blogBody || blog.description || '');
  
  const initialCategory = blog.category || 'Mindset';
  const isPresetCategory = ['Mindset', 'Execution', 'Micro-Habits'].includes(initialCategory);
  const [category, setCategory] = useState(isPresetCategory ? initialCategory : 'Others');
  const [customCategory, setCustomCategory] = useState(isPresetCategory ? '' : initialCategory);

  const finalCategory = category === 'Others' ? (customCategory.trim() || 'Other') : category;

  const textareaRef = useRef<HTMLTextAreaElement>
                                (null);

  const handleSubmit = (e: React.FormEvent) =>
                                 {
    e.preventDefault();
    if (!title.trim()) {
        alert('Please enter a title');
        return;
    }
    onSave({
      title,
      blogBody: body,
      description: body,
      blogImage: image || `https://picsum.photos/seed/${blog.id}/800/400`,
      coverImageUrl: image || `https://picsum.photos/seed/${blog.id}/800/400`,
      category: finalCategory,
    });
  };

  const insertFormat = (prefix: string, suffix: string = '') =>
                                 {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const text = el.value;
    const selected = text.substring(start, end);

    let replacement = '';
    if (prefix === '# ' || prefix === '## ' || prefix === '> ' || prefix === '* ' || prefix === '1. ') {
      // Line-based block formatting
      const beforeCursor = text.substring(0, start);
      const lineStartIdx = beforeCursor.lastIndexOf('\n') + 1;
      const beforeLine = text.substring(0, lineStartIdx);
      const lineContent = text.substring(lineStartIdx, end);

      if (lineContent.startsWith(prefix)) {
        // Toggle off
        replacement = beforeLine + lineContent.substring(prefix.length) + text.substring(end);
      } else {
        // Toggle on
        replacement = beforeLine + prefix + lineContent + text.substring(end);
      }
    } else {
      // Inline formatting like wrapping text in bold asterisks
      replacement = text.substring(0, start) + prefix + (selected || 'bold text') + suffix + text.substring(end);
    }

    setBody(replacement);

    // Maintain focus and reset selection
    setTimeout(() =>
                                 {
      el.focus();
      const offset = prefix.length + (selected ? selected.length : (prefix === '**' ? 9 : 0)) + suffix.length;
      el.setSelectionRange(start + prefix.length, start + prefix.length + (selected ? selected.length : (prefix === '**' ? 9 : 0)));
    }, 50);
  };

  // Live rendered content formatter aligned with RiseBlog.tsx
  const renderFormattedPreview = (content: string) =>
                                 {
    if (!content.trim()) {
      return <p className="text-gray-300 italic text-sm">
                                Preview content will appear here in real-time...</p>;
    }

    const renderInlineText = (text: string) =>
                                 {
      const textLines = text.split('\n');
      return textLines.map((textLine, lineIdx) =>
                                 {
        const parts = textLine.split('**');
        const formattedLine = parts.map((part, pIdx) =>
                                 {
          if (pIdx % 2 === 1) {
            return (
              <strong key={pIdx} className="text-gray-900 font-black">
                                
                {part}
              </strong>
                                
            );
          }
          return part;
        });
        
        return (
          <React.Fragment key={lineIdx}>
                                
            {formattedLine}
            {lineIdx < textLines.length - 1 && <br />
                                }
          </React.Fragment>
                                
        );
      });
    };

    // Split content by double line breaks (empty lines) to identify paragraphs/blocks
    const blocks = content.split(/\n\s*\n+/);

    return blocks.map((block, idx) =>
                                 {
      const trimmedBlock = block.trim();
      if (!trimmedBlock) return null;

      // 1. Heading 1
      if (trimmedBlock.startsWith('# ')) {
        const text = trimmedBlock.replace(/^#\s+/, '');
        return (
          <h1 key={idx} className="text-xl md:text-2xl font-black text-gray-900 tracking-tight mt-6 mb-3 border-b pb-2 border-gray-100">
                                
            {renderInlineText(text)}
          </h1>
                                
        );
      }

      // 2. Heading 2
      if (trimmedBlock.startsWith('## ')) {
        const text = trimmedBlock.replace(/^##\s+/, '');
        return (
          <h2 key={idx} className="text-lg font-black text-gray-900 tracking-tight mt-4 mb-2">
                                
            {renderInlineText(text)}
          </h2>
                                
        );
      }

      // 3. Blockquote
      if (trimmedBlock.startsWith('> ')) {
        const quoteLines = trimmedBlock.split('\n').map(l =>
                                 l.replace(/^>\s*/, ''));
        const text = quoteLines.join('\n');
        return (
          <blockquote key={idx} className="border-l-4 border-[#0E7850] pl-4 py-1 italic my-3 text-gray-600 bg-gray-50/50 pr-2 rounded-r-lg font-medium">
                                
            {renderInlineText(text)}
          </blockquote>
                                
        );
      }

      // 4. List Items within a block (split by single newline)
      const lines = trimmedBlock.split('\n');
      const firstLine = lines[0].trim();
      if (firstLine.startsWith('* ') || firstLine.startsWith('- ') || firstLine.match(/^\d+\.\s+/)) {
        return (
          <ul key={idx} className="my-3 space-y-1">
                                
            {lines.map((line, lineIdx) =>
                                 {
              const tLine = line.trim();
              const isBullet = tLine.startsWith('* ') || tLine.startsWith('- ');
              const isNum = tLine.match(/^\d+\.\s+/);

              if (isBullet) {
                const text = tLine.replace(/^[\*\-]\s+/, '');
                return (
                  <li key={lineIdx} className="ml-6 list-disc text-xs text-gray-650 leading-relaxed mb-1.5 font-medium">
                                
                    {renderInlineText(text)}
                  </li>
                                
                );
              } else if (isNum) {
                const text = tLine.replace(/^\d+\.\s+/, '');
                return (
                  <li key={lineIdx} className="ml-6 list-decimal text-xs text-gray-650 leading-relaxed mb-1.5 font-medium">
                                
                    {renderInlineText(text)}
                  </li>
                                
                );
              } else {
                return (
                  <div key={lineIdx} className="ml-6 text-xs text-gray-650 leading-relaxed mb-1.5 font-medium">
                                
                    {renderInlineText(tLine)}
                  </div>
                                
                );
              }
            })}
          </ul>
                                
        );
      }

      // 5. Standard paragraph block
      return (
        <p key={idx} className="text-xs text-gray-650 leading-relaxed mb-3 font-medium">
                                
          {renderInlineText(trimmedBlock)}
        </p>
                                
      );
    });
  };

  return (
    <div className="fixed inset-0 z-[300] bg-[#FAFAFA] flex flex-col overflow-hidden animate-fade-in font-sans">
                                
      {/* Top action header */}
      <div className="bg-white border-b border-gray-150 px-8 py-4 flex justify-between items-center z-10 shadow-sm shrink-0">
                                
        <span className="text-xs font-black text-primary uppercase tracking-[0.25em]">
                                RiseBlog Studio</span>
        <button 
          type="button"
          disabled={isSaving}
          onClick={onClose} 
          className="p-1 text-gray-400 hover:text-gray-900 transition-colors cursor-pointer text-2xl font-light leading-none"
          title="Cancel"
        >
                                
          &times;
        </button>
                                
      </div>
                                

      {/* Main split work space */}
      <div className="flex-1 overflow-hidden flex flex-col">
                                
        
        {/* Left Side: Text input editor pane */}
        <div className="h-1/2 w-full border-b border-gray-100 bg-white p-6 md:p-8 overflow-y-auto flex flex-col space-y-6">
                                
          {/* Progress Hint Banner */}
          <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl flex items-center justify-between shadow-sm animate-fade-in shrink-0">
                                
            <div className="flex items-center gap-3">
                                
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 flex items-center justify-center text-base">
                                🌱</div>
              <div>
                                
                <span className="text-[10px] font-black text-emerald-800 uppercase tracking-widest block">
                                88% Complete</span>
                <span className="text-[8px] text-emerald-600 font-bold uppercase tracking-wider block mt-0.5">
                                0 more steps to go</span>
              </div>
                                
            </div>
                                
            <span className="px-2.5 py-1 bg-[#0E7850] text-white rounded-full text-[8px] font-black uppercase tracking-widest">
                                Ready to go</span>
          </div>
                                

          <div>
                                
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
                                Blog Post Title</label>
            <input 
              type="text" 
              value={title} 
              onChange={e =>
                                 setTitle(e.target.value)} 
              placeholder="e.g. 5 Micro-Habits That Redefine Executive Leadership"
              className="w-full px-4 py-3 bg-white border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-sm font-black mt-1.5 transition-all" 
              required 
            />
                                
          </div>
                                

          <div>
                                
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
                                Cover Image URL</label>
            <input 
              type="url" 
              value={image} 
              onChange={e =>
                                 setImage(e.target.value)} 
              placeholder="e.g. https://images.unsplash.com/... or leave blank for auto seed"
              className="w-full px-4 py-3 bg-white border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-xs font-bold mt-1.5 transition-all" 
            />
                                
          </div>
                                

          <div>
                                
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
                                Blog Category</label>
            <CustomSelect
              options={['Mindset', 'Execution', 'Micro-Habits', 'Others']}
              value={category}
              onChange={(val) =>
                                 setCategory(String(val))}
              className="mt-1.5"
            />
                                
          </div>
                                

          {category === 'Others' && (
            <div className="animate-fade-in">
                                
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
                                Custom Category Name</label>
              <input 
                type="text" 
                value={customCategory} 
                onChange={e =>
                                 setCustomCategory(e.target.value)} 
                placeholder="e.g. Influence, Wellness, Innovation"
                className="w-full px-4 py-3 bg-white border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-xs font-bold mt-1.5 transition-all" 
                required 
              />
                                
            </div>
                                
          )}

          <div className="flex-1 flex flex-col min-h-[350px]">
                                
            <div className="flex justify-between items-center mb-1.5">
                                
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
                                Blog Post Body</label>
              <span className="text-[8px] font-black text-gray-400 uppercase tracking-widest">
                                Single formatted input</span>
            </div>
                                

            {/* Quick format utility toolbar */}
            <div className="bg-gray-50 border border-gray-100 rounded-2xl p-2 mb-2 flex flex-wrap gap-1 items-center shadow-inner">
                                
              <button
                type="button"
                onClick={() =>
                                 insertFormat('# ')}
                className="px-3 py-1.5 bg-white hover:bg-gray-100 border border-gray-150 rounded-lg text-[10px] font-black text-gray-700 tracking-wider transition-all active:scale-95"
                title="Add Heading 1"
              >
                                
                H1
              </button>
                                
              <button
                type="button"
                onClick={() =>
                                 insertFormat('## ')}
                className="px-3 py-1.5 bg-white hover:bg-gray-100 border border-gray-150 rounded-lg text-[10px] font-black text-gray-700 tracking-wider transition-all active:scale-95"
                title="Add Subheading H2"
              >
                                
                H2
              </button>
                                
              <button
                type="button"
                onClick={() =>
                                 insertFormat('**', '**')}
                className="px-3 py-1.5 bg-white hover:bg-gray-100 border border-gray-150 rounded-lg text-[10px] font-black text-gray-700 tracking-wider transition-all active:scale-95"
                title="Format Selection Bold"
              >
                                
                Bold
              </button>
                                
              <button
                type="button"
                onClick={() =>
                                 insertFormat('> ')}
                className="px-3 py-1.5 bg-white hover:bg-gray-100 border border-gray-150 rounded-lg text-[10px] font-black text-gray-700 tracking-wider transition-all active:scale-95"
                title="Add Quote Block"
              >
                                
                Quote
              </button>
                                
              <button
                type="button"
                onClick={() =>
                                 insertFormat('* ')}
                className="px-3 py-1.5 bg-white hover:bg-gray-100 border border-gray-150 rounded-lg text-[10px] font-black text-gray-700 tracking-wider transition-all active:scale-95"
                title="Add Bullet point"
              >
                                
                Bullet
              </button>
                                
              <button
                type="button"
                onClick={() =>
                                 insertFormat('1. ')}
                className="px-3 py-1.5 bg-white hover:bg-gray-100 border border-gray-150 rounded-lg text-[10px] font-black text-gray-700 tracking-wider transition-all active:scale-95"
                title="Add Numbered List"
              >
                                
                List
              </button>
                                
            </div>
                                

            <textarea 
              ref={textareaRef}
              value={body} 
              onChange={e =>
                                 setBody(e.target.value)} 
              placeholder={`Write your post using the toolbar formatters, e.g.:

# My Major Heading
This is an inspiring introduction. You can add **bold keywords** easily to emphasize main steps.

## Dynamic Subheading
* Use bullet lists to break down steps
* Keep the content extremely concise and engaging`}
              className="w-full flex-1 p-4 bg-white border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-xs font-medium font-mono resize-none leading-relaxed min-h-[250px]" 
              required 
            />
                                
          </div>
                                
        </div>
                                

        {/* Right Side: Formatted Live Preview pane rendered exactly like real RiseBlog single-post details view */}
        <div className="h-1/2 w-full bg-[#FAFAFA] overflow-y-auto flex flex-col pb-24 relative">
                                
          {/* Detail Hero Header */}
          <div className="relative h-64 md:h-80 w-full flex-shrink-0">
                                
            <img 
              src={image || 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=800&q=80'} 
              alt="Post Preview" 
              className="w-full h-full object-cover" 
              onError={(e) =>
                                 {
                (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/placeholder/800/400';
              }}
            />
                                
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/10" />
                                
            
            <div className="absolute bottom-6 left-6 right-6 text-white max-w-2xl">
                                
              <span className="px-3 py-1 bg-[#0E7850] text-[9px] font-black uppercase tracking-widest rounded-full mb-3 inline-block">
                                
                {finalCategory}
              </span>
                                
              <h1 className="text-xl md:text-3xl font-black tracking-tight leading-snug drop-shadow-sm">
                                
                {title || 'Untitled Blog Post'}
              </h1>
                                
            </div>
                                
          </div>
                                

          {/* Article Container */}
          <div className="max-w-xl w-full mx-auto px-6 py-8">
                                
            {/* Author info */}
            <div className="flex items-center justify-between pb-6 border-b border-gray-100 mb-8">
                                
              <div className="flex items-center gap-3">
                                
                <div className="w-10 h-10 rounded-full bg-gray-200 border border-gray-300 flex items-center justify-center font-black text-xs text-gray-500 overflow-hidden">
                                
                  <span className="text-gray-600 font-bold uppercase">
                                C</span>
                </div>
                                
                <div>
                                
                  <p className="text-xs font-black text-gray-900">
                                Rise Coach</p>
                  <p className="text-[10px] text-gray-400 font-semibold">
                                Performance Coach</p>
                </div>
                                
              </div>
                                
              
              <div className="flex flex-col items-end text-right font-semibold text-[10px] text-gray-400">
                                
                <span className="flex items-center gap-1">
                                
                  📅 {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
                                
                <span className="flex items-center gap-1 mt-1">
                                
                  ⏱️ {Math.max(1, Math.round(body.split(/\s+/).length / 200))} min read
                </span>
                                
              </div>
                                
            </div>
                                

            {/* Article content */}
            <div className="prose prose-sm prose-emerald max-w-none mb-12">
                                
              <div className="space-y-1 font-sans">
                                
                {renderFormattedPreview(body)}
              </div>
                                
            </div>
                                
          </div>
                                
        </div>
                                

      </div>
                                

      {/* Floating Save Action Button in the bottom right corner */}
      <button 
        type="button"
        disabled={isSaving}
        onClick={handleSubmit}
        className="fixed bottom-6 right-6 z-50 w-12 h-12 bg-[#0E7850] text-white rounded-full shadow-lg hover:bg-[#0E7850]/95 hover:scale-105 active:scale-95 transition-all duration-300 flex items-center justify-center cursor-pointer border border-[#0E7850]/20"
        title={isSaving ? 'Saving Changes...' : 'Save & Publish'}
      >
                                
        {isSaving ? (
          <svg className="animate-spin h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                                
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                
          </svg>
                                
        ) : (
          <Save size={20} />
                                
        )}
      </button>
                                
    </div>
                                
  );
};

const EditIgniteModal: React.FC<{
  ignite: Sprint;
  onClose: () =>
                                 void;
  onSave: (updated: Partial<Sprint>
                                ) => Promise<void>;
  isSaving: boolean;
}>
                                 = ({ ignite, onClose, onSave, isSaving }) => {
  const [body, setBody] = useState(ignite.igniteBody || ignite.description || '');
  const [bgColor, setBgColor] = useState(ignite.igniteBgColor || '#6D28D9');
  const [igniteDate, setIgniteDate] = useState(ignite.igniteDate || '');

  const handleSubmit = (e: React.FormEvent) =>
                                 {
    e.preventDefault();
    if (!body.trim()) {
        alert('Please enter an inspiring thought');
        return;
    }
    const cleanSnippet = body.substring(0, 30) + (body.length >
                                 30 ? '...' : '');
    onSave({
      title: cleanSnippet,
      igniteBody: body,
      description: body,
      igniteBgColor: bgColor,
      igniteDate: igniteDate || "",
    });
  };

  return (
    <div className="fixed inset-0 z-[300] bg-gray-50 flex flex-col overflow-y-auto animate-fade-in font-sans">
                                
      <div className="bg-white border-b border-gray-150 px-8 py-5 sticky top-0 flex justify-between items-center z-10 shadow-sm">
                                
        <div className="flex items-center gap-3">
                                
          <span className="text-sm font-black text-primary uppercase tracking-[0.25em]">
                                Ignite Studio</span>
          <span className="text-xs text-gray-400 font-extrabold px-3 py-1 bg-gray-50 rounded-lg">
                                Full Bleed Studio</span>
        </div>
                                
        <div className="flex gap-3">
                                
          <button 
            type="button"
            disabled={isSaving}
            onClick={onClose} 
            className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-gray-700 text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer"
          >
                                
            Cancel
          </button>
                                
          <button 
            type="button"
            disabled={isSaving}
            onClick={handleSubmit} 
            className="px-6 py-2.5 bg-primary text-white hover:bg-primary/95 disabled:opacity-50 text-xs font-black uppercase tracking-wider rounded-xl transition-all shadow-md cursor-pointer"
          >
                                
            {isSaving ? 'Saving Changes...' : 'Save & Publish'}
          </button>
                                
        </div>
                                
      </div>
                                

      <div className="flex-1 max-w-4xl w-full mx-auto p-6 md:p-12 space-y-8 animate-slide-up">
                                
        <div className="bg-white rounded-[3.5rem] p-8 md:p-12 border border-gray-100 shadow-sm space-y-6">
                                
          <div>
                                
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
                                Inspire someone today (Double break splits slides)</label>
            <textarea 
              value={body} 
              onChange={e =>
                                 setBody(e.target.value)} 
              rows={10} 
              className="w-full px-5 py-4 border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none mt-2 font-medium resize-none text-center text-lg leading-relaxed h-[250px] italic pt-16" 
              required 
            />
                                
          </div>
                                

          <div>
                                
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
                                Set Background Color theme</label>
            <div className="flex flex-wrap gap-3 mt-3">
                                
              {IGNITE_COLORS.map(color =>
                                 (
                <button
                  key={color.hex}
                  type="button"
                  onClick={() =>
                                 setBgColor(color.hex)}
                  className={`w-12 h-12 rounded-full border-2 transition-all relative flex items-center justify-center hover:scale-105 active:scale-95 cursor-pointer`}
                  style={{ 
                    backgroundColor: color.hex,
                    borderColor: bgColor === color.hex ? '#3B82F6' : 'transparent' 
                  }}
                  title={color.name}
                >
                                
                  {bgColor === color.hex && (
                    <span className="text-white text-xs font-black">
                                ✓</span>
                  )}
                </button>
                                
              ))}
            </div>
                                
          </div>
                                

          <div>
                                
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
                                Live Date (Optional)</label>
            <input 
              type="date" 
              value={igniteDate} 
              onChange={e =>
                                 setIgniteDate(e.target.value)} 
              className="w-full px-5 py-3 bg-white border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none text-sm font-bold transition-all mt-2" 
            />
                                
            <p className="text-[10px] text-gray-400 font-extrabold mt-1.5 uppercase tracking-widest leading-none">
                                Schedule this Ignite to go live on a specific day. If left blank, it comes live immediately.</p>
          </div>
                                
        </div>
                                
      </div>
                                
    </div>
                                
  );
};

const EditChallengeModal: React.FC<{
  challenge: Sprint;
  availableSprints: Sprint[];
  onClose: () => void;
  onSave: (updated: Partial<Sprint>) => Promise<void>;
  isSaving: boolean;
}> = ({ challenge, availableSprints, onClose, onSave, isSaving }) => {
  const [name, setName] = useState(challenge.challengeData?.name || challenge.title || '');
  const [type, setType] = useState<ChallengeType>(challenge.challengeType || (challenge.challengeData?.type as ChallengeType) || 'Repetition');
  const [category, setCategory] = useState<ChallengeCategory>((challenge.challengeCategory as ChallengeCategory) || (challenge.category as ChallengeCategory) || 'Mastery');
  const [recommendedAfterSprintId, setRecommendedAfterSprintId] = useState<string>(
    challenge.recommendedAfterSprintId || challenge.challengeData?.recommendedAfterSprintId || ''
  );
  const [actionRecommendations, setActionRecommendations] = useState<string[]>(
    challenge.actionRecommendations || challenge.challengeData?.actionRecommendations || []
  );
  const [newTagInput, setNewTagInput] = useState('');
  const [actionFromSprintPlaceholder, setActionFromSprintPlaceholder] = useState<string>(
    challenge.actionFromSprintPlaceholder || challenge.challengeData?.actionFromSprintPlaceholder || '{m2 step 2}'
  );

  const handleAddTag = () => {
    const trimmed = newTagInput.trim().replace(/^,+|,+$/g, '');
    if (!trimmed) return;
    if (!actionRecommendations.includes(trimmed)) {
      setActionRecommendations(prev => [...prev, trimmed]);
    }
    setNewTagInput('');
  };

  const handleRemoveTag = (idx: number) => {
    setActionRecommendations(prev => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      alert('Please enter a challenge name');
      return;
    }
    const selectedSprint = availableSprints.find(s => s.id === recommendedAfterSprintId);
    const updated: Partial<Sprint> = {
      title: name.trim(),
      subtitle: `${type} Challenge • ${category}${selectedSprint ? ` • Recommended After: ${selectedSprint.title}` : ''}`,
      category: category,
      challengeType: type,
      challengeCategory: category,
      recommendedAfterSprintId: recommendedAfterSprintId || undefined,
      recommendedAfterSprintTitle: selectedSprint ? selectedSprint.title : undefined,
      actionRecommendations: actionRecommendations,
      actionFromSprintPlaceholder: actionFromSprintPlaceholder.trim() || '{m2 step 2}',
      challengeData: {
        ...(challenge.challengeData || {}),
        name: name.trim(),
        type: type,
        category: category,
        recommendedAfterSprintId: recommendedAfterSprintId || undefined,
        recommendedAfterSprintTitle: selectedSprint ? selectedSprint.title : undefined,
        actionRecommendations: actionRecommendations,
        actionFromSprintPlaceholder: actionFromSprintPlaceholder.trim() || '{m2 step 2}',
      }
    };
    onSave(updated);
  };

  return (
    <div className="fixed inset-0 z-[300] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in font-sans">
      <div className="bg-white rounded-[2.5rem] w-full max-w-xl shadow-2xl overflow-hidden border border-gray-100 animate-scale-up">
        {/* Header */}
        <div className="bg-white border-b border-gray-100 px-8 py-5 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-purple-600 text-white flex items-center justify-center shadow-md shadow-purple-200">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-black text-gray-900 tracking-tight">Edit Challenge</h2>
              <p className="text-[10px] text-purple-600 font-black uppercase tracking-[0.2em]">Coach Action Setup</p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 flex items-center justify-center transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-8 space-y-6">
          {/* 1. Challenge Name */}
          <div>
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
              1. Challenge Name
            </label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. 14-Day Morning Hydration & Deep Focus"
              className="w-full px-4 py-3 bg-white border border-gray-200 rounded-2xl shadow-sm focus:ring-4 focus:ring-purple-600/5 focus:border-purple-600 outline-none text-sm font-black mt-1.5 transition-all text-gray-900"
              required
            />
          </div>

          {/* 2. Challenge Type */}
          <div>
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
              2. Challenge Type
            </label>
            <div className="grid grid-cols-2 gap-3 mt-1.5">
              {CHALLENGE_TYPES.map((t) => {
                const isSelected = type === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                      isSelected
                        ? 'border-purple-600 bg-purple-50 text-purple-900 shadow-sm'
                        : 'border-gray-200 hover:border-gray-300 bg-white text-gray-700'
                    }`}
                  >
                    <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                      isSelected ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-500'
                    }`}>
                      {t === 'Repetition' ? <Repeat className="w-3.5 h-3.5" /> : <ListOrdered className="w-3.5 h-3.5" />}
                    </div>
                    <div>
                      <div className="text-xs font-black">{t}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Challenge Category */}
          <div>
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
              3. Challenge Category
            </label>
            <CustomSelect
              options={CHALLENGE_CATEGORIES.map(cat => ({ value: cat, label: cat }))}
              value={category}
              onChange={(val) => setCategory(val as ChallengeCategory)}
              className="mt-1.5"
            />
          </div>

          {/* 4. Recommended After */}
          <div>
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
                4. Recommended After
              </label>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Connects to Sprint</span>
            </div>
            <div className="mt-1.5">
              <CustomSelect
                options={[
                  { value: '', label: '-- None (Stand-alone Challenge) --' },
                  ...availableSprints.map(s => ({
                    value: s.id,
                    label: `${s.title} (${s.duration || 7} Days)`
                  }))
                ]}
                value={recommendedAfterSprintId}
                onChange={(val) => setRecommendedAfterSprintId(String(val))}
                placeholder="Select a sprint it connects to..."
              />
            </div>
            {recommendedAfterSprintId && (
              <div className="mt-2 flex items-center gap-2 p-2.5 bg-purple-50/60 border border-purple-100 rounded-xl text-[11px] text-purple-900 font-bold">
                <Link2 className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                <span>Connected to selected sprint</span>
              </div>
            )}
          </div>

          {/* 5. Action Recommendations */}
          <div>
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
                5. Action Recommendations
              </label>
              <span className="text-[10px] text-purple-600 font-bold uppercase tracking-wider">Poll on user end</span>
            </div>
            <p className="text-[11px] text-gray-500 mt-1 font-medium">
              Recommendation tags displayed as interactive options for participants.
            </p>
            <div className="flex gap-2 mt-1.5">
              <input
                type="text"
                value={newTagInput}
                onChange={e => setNewTagInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder="Type tag & press Enter..."
                className="w-full px-4 py-2.5 bg-white border border-gray-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-purple-600 text-gray-900"
              />
              <button
                type="button"
                onClick={handleAddTag}
                className="px-4 py-2.5 bg-purple-100 hover:bg-purple-200 text-purple-900 font-black text-[11px] uppercase tracking-wider rounded-xl shrink-0 cursor-pointer transition-all"
              >
                + Add
              </button>
            </div>
            {actionRecommendations.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {actionRecommendations.map((tag, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 border border-purple-200 text-purple-800 text-[11px] font-bold"
                  >
                    <span>{tag}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(idx)}
                      className="w-3.5 h-3.5 rounded-full hover:bg-purple-200 inline-flex items-center justify-center text-purple-600"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* 6. Action from Sprint Input */}
          <div>
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-relaxed">
                6. Action from Sprint Input
              </label>
              <span className="text-[10px] text-purple-600 font-bold uppercase tracking-wider">Dynamic Step</span>
            </div>
            <p className="text-[11px] text-gray-500 mt-1 font-medium">
              Specify the sprint milestone/step placeholder (e.g. <code className="text-purple-600 font-bold bg-purple-50 px-1 py-0.5 rounded">{"{m2 step 2}"}</code>) to pull participant's response.
            </p>
            <input
              type="text"
              value={actionFromSprintPlaceholder}
              onChange={e => setActionFromSprintPlaceholder(e.target.value)}
              placeholder="{m2 step 2}"
              className="w-full px-4 py-2.5 bg-white border border-gray-200 rounded-xl font-mono text-xs font-bold outline-none focus:ring-2 focus:ring-purple-600 text-gray-900 mt-1.5"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-6 py-3 rounded-2xl border border-gray-200 text-gray-600 hover:bg-gray-50 text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              Cancel
            </button>
            <Button
              type="submit"
              isLoading={isSaving}
              className="px-8 py-3 rounded-2xl bg-purple-600 hover:bg-purple-700 text-white shadow-lg shadow-purple-200 text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              Save Challenge
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};

const CoachSprints: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const location = useLocation();
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [orchestratedIds, setOrchestratedIds] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<'all' | 'published' | 'pending' | 'rejected' | 'draft'>('all');
  const [activeTab, setActiveTab] = useState<'sprint' | 'blog' | 'challenge' | 'ignite'>('sprint');
  const [isCreateTypeOpen, setIsCreateTypeOpen] = useState(false);
  const [isKebabOpen, setIsKebabOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const kebabRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (kebabRef.current && !kebabRef.current.contains(event.target as Node)) {
        setIsKebabOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsKebabOpen(false);
        if (isSearchOpen && !searchQuery) {
          setIsSearchOpen(false);
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSearchOpen, searchQuery]);

  useEffect(() => {
    if (isSearchOpen) {
      const timer = setTimeout(() => searchInputRef.current?.focus(), 60);
      return () => clearTimeout(timer);
    }
  }, [isSearchOpen]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tab = params.get('tab');
    if (tab === 'sprint' || tab === 'blog' || tab === 'ignite' || tab === 'challenge') {
      setActiveTab(tab as any);
    }
  }, [location.search]);
  const [isLoading, setIsLoading] = useState(true);
  
  const [sprintToDelete, setSprintToDelete] = useState<Sprint | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [reviewSprint, setReviewSprint] = useState<Sprint | null>(null);
  const [allReviews, setAllReviews] = useState<Review[]>([]);

  // Edit states for blog, ignite, and challenge
  const [editingBlog, setEditingBlog] = useState<Sprint | null>(null);
  const [editingIgnite, setEditingIgnite] = useState<Sprint | null>(null);
  const [editingChallenge, setEditingChallenge] = useState<Sprint | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Preview states
  const [previewingBlog, setPreviewingBlog] = useState<Sprint | null>(null);
  const [previewingIgnite, setPreviewingIgnite] = useState<Sprint | null>(null);

  useEffect(() => {
    if (!user) return;
    
    setIsLoading(true);
    
    // 1. Subscribe to coach's sprints in real-time
    const unsubSprints = sprintService.subscribeToCoachSprints(user.id, (data) => {
        setSprints(data);
        setIsLoading(false);
    });

    // 2. Load orchestration mapping
    const loadOrchestration = async () => {
        try {
            const orchestration = await sprintService.getOrchestration();
            const liveIds = new Set(
                Object.values(orchestration)
                    .map(m => m.sprintId)
                    .filter(id => !!id)
            );
            setOrchestratedIds(liveIds);
        } catch (err) {
            console.error(err);
        }
    };
    
    loadOrchestration();
    return () => unsubSprints();
  }, [user, location.key]);

  // Real-time listener for reviews across all coach sprints
  useEffect(() => {
    if (!sprints.length) {
      setAllReviews([]);
      return;
    }
    const sprintIds = sprints.map(s => s.id).filter(Boolean);
    const unsubReviews = sprintService.subscribeToReviewsForSprints(sprintIds, (data) => {
      setAllReviews(data);
    });
    return () => unsubReviews();
  }, [sprints]);

  // Real-time listener for RiseBlog reader interactions (reads, views, likes)
  const [blogInteractionsMap, setBlogInteractionsMap] = useState<Record<string, {
    views: any[];
    likes: any[];
    reads: any[];
    viewCount: number;
    likeCount: number;
    readCount: number;
    latestTimestamp: number;
  }>>({});
  const [seenBlogTimestampMap, setSeenBlogTimestampMap] = useState<Record<string, number>>({});

  useEffect(() => {
    const blogSprints = sprints.filter(s => s.contentType === 'blog' || s.subcategory === 'riseblog');
    const blogIds = blogSprints.map(s => s.id).filter(Boolean);
    if (!blogIds.length) {
      setBlogInteractionsMap({});
      return;
    }
    const unsub = sprintService.subscribeToMultipleExperienceInteractions(blogIds, (data) => {
      setBlogInteractionsMap(data);
    });
    return () => unsub();
  }, [sprints]);

  // Helper to determine if a RiseBlog has an unread / new read or view
  const hasNewBlogActivity = (sprintId: string) => {
    const stats = blogInteractionsMap[sprintId];
    if (!stats) return false;
    const totalActivity = (stats.readCount || 0) + (stats.viewCount || 0);
    if (totalActivity === 0) return false;

    // Check if seen in current session state
    const localSeenTime = seenBlogTimestampMap[sprintId];
    if (localSeenTime && stats.latestTimestamp && stats.latestTimestamp <= localSeenTime) {
      return false;
    }

    try {
      const stored = localStorage.getItem(`vectorise_seen_blog_${sprintId}`);
      if (!stored) {
        return totalActivity > 0;
      }
      const parsed = JSON.parse(stored);
      const storedTimestamp = Number(parsed.timestamp) || 0;
      const storedReadCount = Number(parsed.readCount) || 0;
      const storedViewCount = Number(parsed.viewCount) || 0;

      if (stats.latestTimestamp && stats.latestTimestamp > storedTimestamp) return true;
      if ((stats.readCount || 0) > storedReadCount || (stats.viewCount || 0) > storedViewCount) return true;
    } catch (e) {
      return totalActivity > 0;
    }
    return false;
  };

  // Handler to open reviews / engagement modal and clear new activity indicator
  const handleOpenReviewsModal = (sprint: Sprint) => {
    if (sprint.contentType === 'blog' || sprint.subcategory === 'riseblog') {
      const stats = blogInteractionsMap[sprint.id];
      const now = Date.now();
      setSeenBlogTimestampMap(prev => ({ ...prev, [sprint.id]: now }));
      try {
        localStorage.setItem(`vectorise_seen_blog_${sprint.id}`, JSON.stringify({
          timestamp: now,
          readCount: stats?.readCount || 0,
          viewCount: stats?.viewCount || 0,
          likeCount: stats?.likeCount || 0,
          seenAt: new Date().toISOString()
        }));
      } catch (e) {}
    }
    setReviewSprint(sprint);
  };

  // Real-time calculation of star average and review count per sprint
  const reviewStatsBySprint = useMemo(() => {
    const map: Record<string, { avg: number; count: number }> = {};
    sprints.forEach(s => {
      const matching = allReviews.filter(r => r.sprintId === s.id);
      if (matching.length > 0) {
        const sum = matching.reduce((acc, r) => acc + (Number(r.rating) || 5), 0);
        const avg = Number((sum / matching.length).toFixed(1));
        map[s.id] = { avg, count: matching.length };
      } else {
        const fallbackAvg = typeof s.rating === 'number' ? s.rating : 5.0;
        const fallbackCount = s.reviewsCount || s.totalRatings || 0;
        map[s.id] = { avg: fallbackAvg, count: fallbackCount };
      }
    });
    return map;
  }, [sprints, allReviews]);

  const handleTogglePublish = async (sprint: Sprint) =>
                                 {
    const newPublished = !sprint.published;
    try {
      await sprintService.updateSprint(sprint.id, { published: newPublished });
      toast.success(`${sprint.title} is now ${newPublished ? 'ON (Published)' : 'OFF (Hidden)'}`);
    } catch (error) {
      console.error("Error toggling publish state:", error);
      toast.error("Failed to update status");
    }
  };

  const tFiltered = useMemo(() =>
                                 {
    return sprints.filter(s =>
                                 {
      // If it is a version of a sprint, do not show it as a separate sprint in the main list
      if (s.parentSprintId) return false;

      if (activeTab === 'sprint') {
        return !s.contentType || s.contentType === 'sprint';
      }
      return s.contentType === activeTab;
    });
  }, [sprints, activeTab]);

  const counts = useMemo(() =>
                                 {
    return {
      all: tFiltered.length,
      published: tFiltered.filter(s =>
                                 s.published).length,
      pending: tFiltered.filter(s =>
                                 s.approvalStatus === 'pending_approval').length,
      rejected: tFiltered.filter(s =>
                                 s.approvalStatus === 'rejected').length,
      draft: tFiltered.filter(s =>
                                 s.approvalStatus === 'draft').length,
    };
  }, [tFiltered]);

  const filteredSprints = useMemo(() =>
                                 {
    let filtered = tFiltered;
    if (filter === 'published') filtered = tFiltered.filter(s =>
                                 s.published);
    else if (filter === 'pending') filtered = tFiltered.filter(s =>
                                 s.approvalStatus === 'pending_approval');
    else if (filter === 'rejected') filtered = tFiltered.filter(s =>
                                 s.approvalStatus === 'rejected');
    else if (filter === 'draft') filtered = tFiltered.filter(s =>
                                 s.approvalStatus === 'draft');

    const trimmedQuery = searchQuery.trim().toLowerCase();
    if (trimmedQuery) {
      filtered = filtered.filter(s => (s.title || '').toLowerCase().includes(trimmedQuery));
    }
    
    return sortSprintsByMostRecent(filtered);
  }, [tFiltered, filter, searchQuery]);

  const handleDelete = async (id: string) =>
                                 {
    setIsDeleting(true);
    try {
        await sprintService.deleteSprint(id);
        setSprintToDelete(null);
    } catch (err) {
        alert("Failed to delete sprint.");
    } finally {
        setIsDeleting(false);
    }
  };

  const handleSaveBlogEdit = async (updated: Partial<Sprint>
                                ) => {
    if (!editingBlog) return;
    setSavingEdit(true);
    try {
      await sprintService.updateSprint(editingBlog.id, updated);
      setEditingBlog(null);
    } catch (err) {
      console.error(err);
      alert('Save blog edit failed.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveIgniteEdit = async (updated: Partial<Sprint>) => {
    if (!editingIgnite) return;
    setSavingEdit(true);
    try {
      await sprintService.updateSprint(editingIgnite.id, updated);
      setEditingIgnite(null);
    } catch (err) {
      console.error(err);
      alert('Save ignite edit failed.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveChallengeEdit = async (updated: Partial<Sprint>) => {
    if (!editingChallenge) return;
    setSavingEdit(true);
    try {
      await sprintService.updateSprint(editingChallenge.id, updated);
      toast.success('Challenge updated successfully');
      setEditingChallenge(null);
    } catch (err) {
      console.error(err);
      toast.error('Failed to update challenge');
    } finally {
      setSavingEdit(false);
    }
  };

  if (!user) return null;

  const fallbackUrl = assetService.URLS.DEFAULT_SPRINT_COVER;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
                                
      {sprintToDelete && (
          <DeleteConfirmationModal 
            sprint={sprintToDelete} 
            onClose={() =>
                                 setSprintToDelete(null)} 
            onConfirm={handleDelete}
            isDeleting={isDeleting}
          />
                                
      )}

      {editingBlog && (
          <EditBlogModal 
            blog={editingBlog}
            onClose={() =>
                                 setEditingBlog(null)}
            onSave={handleSaveBlogEdit}
            isSaving={savingEdit}
          />
                                
      )}

      {editingIgnite && (
          <EditIgniteModal 
            ignite={editingIgnite}
            onClose={() =>
                                 setEditingIgnite(null)}
            onSave={handleSaveIgniteEdit}
            isSaving={savingEdit}
          />
                                
      )}

      {editingChallenge && (
          <EditChallengeModal 
            challenge={editingChallenge}
            availableSprints={sprints.filter(s => (!s.contentType || s.contentType === 'sprint') && s.id !== editingChallenge.id)}
            onClose={() => setEditingChallenge(null)}
            onSave={handleSaveChallengeEdit}
            isSaving={savingEdit}
          />
      )}

      {previewingBlog && (
          <BlogPreviewModal 
            title={previewingBlog.title || ''}
            body={previewingBlog.blogBody || previewingBlog.description || ''}
            coverImage={previewingBlog.blogImage || previewingBlog.coverImageUrl || ''}
            coachName={user.name || user.email || 'Coach'}
            onClose={() =>
                                 setPreviewingBlog(null)}
          />
                                
      )}

      {previewingIgnite && (
          <IgnitePlayer 
            text={previewingIgnite.igniteBody || previewingIgnite.description || ''}
            bgColor={previewingIgnite.igniteBgColor || '#6D28D9'}
            onClose={() =>
                                 setPreviewingIgnite(null)}
          />
                                
      )}



      {(() => {
        const sections: { key: 'sprint' | 'blog' | 'challenge' | 'ignite'; label: string; Icon: React.FC<{ className?: string }> }[] = [
          { key: 'sprint', label: 'Sprint', Icon: Flame },
          { key: 'blog', label: 'Riseblog', Icon: BookOpen },
          { key: 'challenge', label: 'Challenge', Icon: Trophy },
          { key: 'ignite', label: 'Ignite', Icon: Sparkles },
        ];
        const activeSection = sections.find(s => s.key === activeTab) || sections[0];
        const ActiveIcon = activeSection.Icon;

        return (
          <>
            <div className="flex items-center justify-between gap-3 mb-5 w-full">
              {/* Left: Active section icon & title */}
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <ActiveIcon className="w-5 h-5" />
                </div>
                <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight truncate">
                  {activeSection.label}
                </h1>
              </div>

              {/* Right: Search icon (left of kebab) + 3-dot Kebab menu */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsKebabOpen(false);
                    setIsSearchOpen(prev => {
                      if (prev && searchQuery) {
                        return false;
                      }
                      return !prev;
                    });
                  }}
                  className={`w-10 h-10 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer flex items-center justify-center ${
                    isSearchOpen || searchQuery.trim() ? 'ring-2 ring-primary/20 text-primary' : ''
                  }`}
                  title={`Search ${activeSection.label}`}
                  aria-label={`Search ${activeSection.label}`}
                >
                  <Search className="w-4 h-4" />
                </button>

                <div className="relative" ref={kebabRef}>
                  <button
                    type="button"
                    onClick={() => setIsKebabOpen(prev => !prev)}
                    className={`w-10 h-10 bg-white border border-gray-100 rounded-2xl shadow-sm text-gray-700 hover:text-gray-950 active:scale-95 transition-all cursor-pointer flex items-center justify-center ${
                      isKebabOpen ? 'ring-2 ring-primary/20' : ''
                    }`}
                    title="Options"
                    aria-label="Experience options"
                  >
                    <MoreVertical className="w-5 h-5" />
                  </button>

                  <AnimatePresence>
                    {isKebabOpen && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.92, y: -4 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.92, y: -4 }}
                        transition={{ duration: 0.16, ease: 'easeOut' }}
                        className="absolute right-0 mt-2 w-56 bg-white rounded-3xl shadow-2xl border border-gray-100/90 py-2 px-2 z-[100] origin-top-right overflow-hidden select-none"
                      >
                        <div className="space-y-1">
                          {hasPermission('sprint:create') && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsKebabOpen(false);
                                  setIsCreateTypeOpen(true);
                                }}
                                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-gray-50 active:bg-gray-100 transition-all text-left cursor-pointer group"
                              >
                                <div className="w-8 h-8 rounded-xl bg-[#0E7850]/10 text-[#0E7850] flex items-center justify-center shrink-0">
                                  <Plus className="w-4 h-4 stroke-[2.5]" />
                                </div>
                                <div className="text-xs truncate">
                                  <span className="font-bold text-gray-900">Add Experience</span>
                                </div>
                              </button>
                              <div className="my-1 border-t border-gray-100 mx-2" />
                            </>
                          )}

                          {sections.map(({ key, label, Icon }) => {
                            const isActive = activeTab === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => {
                                  setActiveTab(key);
                                  setFilter('all');
                                  setSearchQuery('');
                                  setIsKebabOpen(false);
                                }}
                                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl transition-all text-left cursor-pointer group ${
                                  isActive
                                    ? 'bg-primary/5 text-primary'
                                    : 'hover:bg-gray-50 active:bg-gray-100'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div
                                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                                      isActive
                                        ? 'bg-primary/10 text-primary'
                                        : 'bg-gray-50 text-gray-700 group-hover:bg-primary/10 group-hover:text-primary'
                                    }`}
                                  >
                                    <Icon className="w-4 h-4" />
                                  </div>
                                  <span className={`text-xs truncate ${isActive ? 'font-black text-primary' : 'font-bold text-gray-900'}`}>
                                    {label}
                                  </span>
                                </div>
                                {isActive && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>

            {/* Expandable search bar */}
            <AnimatePresence initial={false}>
              {isSearchOpen && (
                <motion.div
                  initial={{ opacity: 0, height: 0, marginBottom: 0 }}
                  animate={{ opacity: 1, height: 'auto', marginBottom: 20 }}
                  exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="overflow-hidden"
                >
                  <div className="relative flex items-center">
                    <Search className="w-4 h-4 text-gray-400 absolute left-4 pointer-events-none" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`Search ${activeSection.label.toLowerCase()} by title...`}
                      className="w-full pl-11 pr-10 py-3 bg-white border border-gray-200 rounded-2xl text-sm font-medium text-gray-900 placeholder:text-gray-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary/40 transition-all"
                    />
                    {searchQuery ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          searchInputRef.current?.focus();
                        }}
                        className="absolute right-3 p-1 text-gray-400 hover:text-gray-700 rounded-lg transition-colors cursor-pointer"
                        aria-label="Clear search"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsSearchOpen(false)}
                        className="absolute right-3 p-1 text-gray-400 hover:text-gray-700 rounded-lg transition-colors cursor-pointer"
                        aria-label="Close search"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Filter menu (only show if there are sprints or while loading) */}
            {(sprints.length > 0 || isLoading) && (
              <div className="flex gap-3 mb-8 overflow-x-auto pb-2 no-scrollbar">
                {(['all', 'published', 'pending', 'rejected', 'draft'] as const).map(f => {
                  const count = counts[f];
                  const label = f === 'rejected' ? 'Amend Required' : f === 'all' ? 'All' : f;
                  return (
                    <button
                      key={f}
                      onClick={() => setFilter(f)}
                      className={`px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-[0.15em] transition-all whitespace-nowrap border cursor-pointer ${
                        filter === f
                          ? 'bg-primary text-white border-primary shadow-md'
                          : 'bg-white text-gray-400 border-gray-100 hover:border-primary/20 hover:text-primary'
                      }`}
                    >
                      {label} {count > 0 ? `(${count})` : ''}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        );
      })()}

      {isLoading ? (
          <div className="grid grid-cols-1 gap-4 animate-pulse">
                                
              {[1, 2, 3].map((i) =>
                                 (
                  <div key={i} className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm flex flex-col sm:flex-row items-center gap-6">
                                
                      <div className="w-20 h-20 rounded-2xl bg-gray-200 flex-shrink-0">
                                </div>
                      <div className="flex-1 min-w-0 text-center sm:text-left space-y-3">
                                
                          <div className="flex items-center gap-2 justify-center sm:justify-start">
                                
                              <div className="h-5 w-48 bg-gray-200 rounded-lg">
                                </div>
                          </div>
                                
                          <div className="flex flex-wrap justify-center sm:justify-start items-center gap-3 mt-2">
                                
                              <div className="h-4 w-12 bg-gray-100 rounded-lg">
                                </div>
                              <div className="h-4 w-16 bg-gray-100 rounded-lg">
                                </div>
                              <div className="h-4 w-10 bg-gray-100 rounded-lg">
                                </div>
                          </div>
                                
                      </div>
                                
                      <div className="flex gap-2 flex-shrink-0">
                                
                          <div className="h-8 w-16 bg-gray-200 rounded-xl">
                                </div>
                          <div className="h-8 w-16 bg-gray-200 rounded-xl">
                                </div>
                      </div>
                                
                  </div>
                                
              ))}
          </div>
                                
      ) : filteredSprints.length >
                                 0 ? (
          <div className="grid grid-cols-1 gap-4">
                                
              {filteredSprints.map(sprint =>
                                 {
                  const isOrchestrated = orchestratedIds.has(sprint.id);
                  const isApproved = sprint.approvalStatus === 'approved';
                  const showNotLiveBadge = isApproved && !isOrchestrated && (!sprint.contentType || sprint.contentType === 'sprint');
                  const sprintStats = reviewStatsBySprint[sprint.id] || { avg: typeof sprint.rating === 'number' ? sprint.rating : 5.0, count: sprint.reviewsCount || sprint.totalRatings || 0 };

                  return (
                      <div key={sprint.id} className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm flex flex-col sm:flex-row items-center gap-6 group hover:shadow-md transition-all">
                                
                          <div className="w-20 h-20 rounded-2xl overflow-hidden flex-shrink-0 shadow-inner bg-gray-100 relative">
                                
                              <img 
                                src={sprint.coverImageUrl || fallbackUrl} 
                                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" 
                                alt="" 
                                onError={(e) =>
                                 { e.currentTarget.src = fallbackUrl }}
                              />
                                
                          </div>
                                
                          <div className="flex-1 min-w-0 w-full text-center sm:text-left">
                                
                              <div className="flex items-center gap-2 mb-1 justify-center sm:justify-start flex-wrap">
                                
                                <h3 className="font-black text-gray-900 text-lg group-hover:text-primary transition-colors line-clamp-2 break-words tracking-tight">
                                {sprint.title}</h3>
                                <span className="hidden" title={`Version ${sprint.versionNumber || 1}`}>
                                
                                    V{sprint.versionNumber || 1}
                                </span>
                                
                                {sprint.versionTag && (
                                    <span className="px-2 py-0.5 bg-gray-100 text-gray-700 border border-gray-200 rounded-md text-[9px] font-black uppercase tracking-wider shrink-0" title={`Version Tag: ${sprint.versionTag}`}>
                                
                                        {sprint.versionTag}
                                    </span>
                                
                                )}
                                {showNotLiveBadge && (
                                    <span className="px-2 py-0.5 bg-orange-50 text-orange-600 border border-orange-100 rounded-md text-[7px] font-black uppercase tracking-widest shrink-0">
                                
                                        Not Live (Pending Orchestration)
                                    </span>
                                
                                )}
                              </div>
                                
                              <div className="flex flex-wrap justify-center sm:justify-start items-center gap-2.5 text-[9px] font-black text-gray-400 mt-2 uppercase tracking-widest">
                                
                                  <span className="px-2 py-1 bg-gray-50 rounded-lg">
                                {sprint.contentType || 'Sprint'}</span>
                                  <div className="w-1 h-1 bg-gray-200 rounded-full">
                                </div>
                                  <span className="px-2 py-1 bg-gray-50 rounded-lg">
                                {sprint.category || 'General'}</span>
                                  <div className="w-1 h-1 bg-gray-200 rounded-full">
                                </div>
                                  <span className={`px-2 py-1 rounded-lg ${
                                      sprint.approvalStatus === 'approved' ? 'bg-green-50 text-green-600 border border-green-100' : 
                                      sprint.approvalStatus === 'rejected' ? 'bg-orange-50 text-orange-600 border border-orange-100' :
                                      'bg-blue-50 text-blue-500 border border-blue-100'
                                  }`}>
                                
                                      {sprint.approvalStatus === 'rejected' ? 'Amend Required' : sprint.approvalStatus?.replace('_', ' ') || 'draft'}
                                  </span>

                                  {/* Live Star Rating / Reads Pill */}
                                  {sprint.contentType === 'blog' || sprint.subcategory === 'riseblog' ? (
                                      <button
                                          type="button"
                                          onClick={() => handleOpenReviewsModal(sprint)}
                                          className="relative flex items-center gap-2 px-2.5 py-1 bg-emerald-50/90 hover:bg-emerald-100 text-emerald-900 border border-emerald-200/80 rounded-lg text-[9px] font-black tracking-wider transition-all active:scale-95 cursor-pointer shadow-xs"
                                          title={`View RiseBlog Activity: ${blogInteractionsMap[sprint.id]?.readCount || 0} Reads, ${blogInteractionsMap[sprint.id]?.viewCount || 0} Views, ${blogInteractionsMap[sprint.id]?.likeCount || 0} Likes`}
                                      >
                                          <div className="flex items-center gap-1 text-emerald-700">
                                              <BookOpen className="w-3 h-3 text-emerald-600" />
                                              <span>{blogInteractionsMap[sprint.id]?.readCount || 0} Reads</span>
                                          </div>
                                          <span className="text-emerald-300">•</span>
                                          <div className="flex items-center gap-1 text-blue-700">
                                              <Eye className="w-3 h-3 text-blue-500" />
                                              <span>{blogInteractionsMap[sprint.id]?.viewCount || 0} Views</span>
                                          </div>
                                          <span className="text-emerald-300">•</span>
                                          <div className="flex items-center gap-1 text-rose-700">
                                              <Heart className="w-3 h-3 fill-rose-400 text-rose-500" />
                                              <span>{blogInteractionsMap[sprint.id]?.likeCount || 0}</span>
                                          </div>
                                          {hasNewBlogActivity(sprint.id) && (
                                              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-red-500 rounded-full ring-2 ring-white animate-pulse" />
                                          )}
                                      </button>
                                  ) : (
                                      <button
                                          type="button"
                                          onClick={() => handleOpenReviewsModal(sprint)}
                                          className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-50/90 hover:bg-amber-100 text-amber-900 border border-amber-200/80 rounded-lg text-[9px] font-black tracking-wider transition-all active:scale-95 cursor-pointer shadow-xs"
                                          title={`View ${sprintStats.count} Reviews for ${sprint.title}`}
                                      >
                                          <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                                          <span>{sprintStats.avg.toFixed(1)}</span>
                                          <span className="text-amber-700/80 font-bold">({sprintStats.count})</span>
                                      </button>
                                  )}
                                
                              </div>
                                
                          </div>
                                
                          <div className="flex items-center gap-2 w-full sm:w-auto mt-4 sm:mt-0">
                                
                            {sprint.contentType === 'blog' ? (
                                <div className="flex items-center gap-2 w-full sm:w-auto">
                                
                                    <button 
                                        onClick={() =>
                                 setEditingBlog(sprint)}
                                        className="px-6 py-3 bg-white border border-gray-100 hover:bg-gray-50 hover:text-primary rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 flex-1 sm:flex-none cursor-pointer"
                                    >
                                
                                        Edit RiseBlog
                                    </button>
                                
                                    <button 
                                        onClick={() =>
                                 {
                                            const url = `${window.location.origin}/blog/${sprint.id}`;
                                            navigator.clipboard.writeText(url)
                                                .then(() =>
                                 toast.success("Blog link copied to clipboard!"))
                                                .catch(() =>
                                 toast.error("Could not copy link."));
                                        }}
                                        className="p-3 bg-white border border-gray-100 text-gray-400 hover:text-primary hover:bg-gray-50 rounded-xl transition-all active:scale-90 cursor-pointer"
                                        title="Share RiseBlog"
                                    >
                                
                                        <Share2 className="h-4 w-4" />
                                
                                    </button>
                                
                                </div>
                                
                            ) : sprint.contentType === 'ignite' ? (
                                <div className="flex items-center gap-4 w-full sm:w-auto p-1">
                                
                                    {/* Toggle Switch */}
                                    <div className="flex items-center gap-2 border-r border-gray-150 pr-4 mr-1">
                                
                                        <span className={`text-[9px] font-black uppercase tracking-wider ${sprint.published ? 'text-emerald-600' : 'text-gray-405'}`}>
                                
                                            {sprint.published ? 'ON' : 'OFF'}
                                        </span>
                                
                                        <button
                                            onClick={() =>
                                 handleTogglePublish(sprint)}
                                            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                                sprint.published ? 'bg-emerald-500' : 'bg-gray-200'
                                            }`}
                                            title={sprint.published ? "Turn Off" : "Turn On"}
                                        >
                                
                                            <span
                                                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                                    sprint.published ? 'translate-x-4' : 'translate-x-0'
                                                }`}
                                            />
                                
                                        </button>
                                
                                    </div>
                                
                                    <button 
                                        onClick={() =>
                                 setEditingIgnite(sprint)}
                                        className="px-6 py-3 bg-white border border-gray-100 hover:bg-gray-50 hover:text-primary rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 flex-1 sm:flex-none cursor-pointer"
                                    >
                                
                                        Edit Ignite
                                    </button>
                                
                                    <button 
                                        onClick={() =>
                                 setPreviewingIgnite(sprint)}
                                        className="p-3 bg-white border border-gray-100 text-gray-400 hover:text-primary hover:bg-gray-50 rounded-xl transition-all active:scale-90 cursor-pointer"
                                        title="Preview Ignite"
                                    >
                                
                                        <Eye className="h-4 w-4" />
                                
                                    </button>
                                
                                </div>
                                
                            ) : sprint.contentType === 'challenge' ? (
                                <div className="flex items-center gap-2 w-full sm:w-auto">
                                    <button 
                                        type="button"
                                        onClick={() => setEditingChallenge(sprint)}
                                        className="w-full sm:w-auto px-6 py-3 bg-white border border-gray-100 hover:bg-gray-50 hover:text-purple-700 text-gray-700 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 cursor-pointer shadow-sm"
                                    >
                                        Edit Challenge
                                    </button>

                                    <Link to={`/coach/sprint/preview/${sprint.id}`} className="flex-1 sm:flex-none">
                                        <button className="w-full sm:w-auto px-6 py-3 bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-100 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 cursor-pointer">
                                            Preview Challenge
                                        </button>
                                    </Link>
                                
                                    <button 
                                        onClick={() => {
                                            const url = `${window.location.origin}/sprint/${sprint.id}`;
                                            navigator.clipboard.writeText(url)
                                                .then(() => toast.success("Challenge link copied!"))
                                                .catch(() => toast.error("Could not copy link."));
                                        }}
                                        className="p-3 bg-white border border-gray-100 text-gray-400 hover:text-purple-600 hover:bg-purple-50 rounded-xl transition-all active:scale-90 cursor-pointer"
                                        title="Share Challenge"
                                    >
                                        <Share2 className="h-4 w-4" />
                                    </button>
                                </div>
                                
                            ) : (
                                <div className="flex items-center gap-2 flex-1 sm:flex-none">
                                
                                    <Link to={`/coach/sprint/edit/${sprint.id}`} className="flex-1 sm:flex-none">
                                
                                        <button className={`w-full sm:w-auto px-8 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 cursor-pointer ${
                                            sprint.approvalStatus === 'rejected' 
                                            ? 'bg-orange-500 text-white shadow-lg shadow-orange-100 hover:bg-orange-600' 
                                            : 'bg-white border border-gray-100 text-gray-500 hover:bg-gray-50 hover:text-primary'
                                        }`}>
                                
                                            {sprint.approvalStatus === 'rejected' ? 'Fix Errors' : 'Edit Sprint'}
                                        </button>
                                
                                    </Link>
                                
                                </div>
                                
                            )}
                            {sprint.contentType === 'blog' || sprint.subcategory === 'riseblog' ? (
                                <button 
                                    type="button"
                                    onClick={() => handleOpenReviewsModal(sprint)}
                                    className="relative p-3 bg-emerald-50/80 border border-emerald-200/70 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-100 rounded-xl transition-all active:scale-90 cursor-pointer flex items-center justify-center gap-1.5"
                                    title={`View RiseBlog Activity (${blogInteractionsMap[sprint.id]?.readCount || 0} Reads, ${blogInteractionsMap[sprint.id]?.viewCount || 0} Views, ${blogInteractionsMap[sprint.id]?.likeCount || 0} Likes)`}
                                    aria-label="View RiseBlog Analytics"
                                >
                                    <BookOpen className="h-4 w-4 text-emerald-600 shrink-0" />
                                    {((blogInteractionsMap[sprint.id]?.readCount || 0) + (blogInteractionsMap[sprint.id]?.viewCount || 0)) > 0 && (
                                        <span className="text-[10px] font-black text-emerald-950">
                                            {(blogInteractionsMap[sprint.id]?.readCount || 0) + (blogInteractionsMap[sprint.id]?.viewCount || 0)}
                                        </span>
                                    )}
                                    {hasNewBlogActivity(sprint.id) && (
                                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-red-500 rounded-full ring-2 ring-white animate-pulse shadow-xs" />
                                    )}
                                </button>
                            ) : (
                                <button 
                                    type="button"
                                    onClick={() => handleOpenReviewsModal(sprint)}
                                    className="p-3 bg-amber-50/80 border border-amber-200/70 text-amber-700 hover:text-amber-900 hover:bg-amber-100 rounded-xl transition-all active:scale-90 cursor-pointer flex items-center justify-center gap-1.5"
                                    title={`View Reviews (${sprintStats.count})`}
                                    aria-label="View Reviews"
                                >
                                    <Star className="h-4 w-4 fill-amber-400 text-amber-500 shrink-0" />
                                    {sprintStats.count > 0 && (
                                        <span className="text-[10px] font-black text-amber-950">{sprintStats.count}</span>
                                    )}
                                </button>
                            )}
                                
                            <button 
                                onClick={() =>
                                 setSprintToDelete(sprint)}
                                className="p-3 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all active:scale-90 cursor-pointer"
                                title="Delete Course"
                            >
                                
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1-1v3M4 7h16" />
                                
                                </svg>
                                
                            </button>
                                
                          </div>
                                
                      </div>
                                
                  );
              })}
          </div>
                                
      ) : sprints.length === 0 ? (
          <div className="text-center py-20 bg-gray-50/50 rounded-[2.5rem] border-2 border-dashed border-gray-100">
                                
              <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm grayscale opacity-30">
                                🏝️</div>
              <p className="text-gray-400 font-bold uppercase tracking-widest text-[10px]">
                                No experiences found.</p>
          </div>
                                
      ) : searchQuery.trim() ? (
          <div className="text-center py-20 bg-gray-50/50 rounded-[2.5rem] border-2 border-dashed border-gray-100">
              <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm text-gray-300">
                  <Search className="w-6 h-6" />
              </div>
              <p className="text-gray-400 font-bold uppercase tracking-widest text-[10px] mb-3">
                  No results matching &ldquo;{searchQuery.trim()}&rdquo;
              </p>
              <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs font-bold text-primary hover:underline cursor-pointer"
              >
                  Clear search
              </button>
          </div>
      ) : (
          <div className="text-center py-20 bg-gray-50/50 rounded-[2.5rem] border-2 border-dashed border-gray-100">
                                
              <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm grayscale opacity-30">
                                🏝️</div>
              <p className="text-gray-400 font-bold uppercase tracking-widest text-[10px]">
                                No cycles found in this registry view.</p>
          </div>
                                
      )}

      <CreateTypeModal isOpen={isCreateTypeOpen} onClose={() =>
                                 setIsCreateTypeOpen(false)} />

      {/* Full Bleed Reviews Modal */}
      <SprintReviewsModal 
        isOpen={reviewSprint !== null} 
        sprint={reviewSprint} 
        onClose={() =>
                                 setReviewSprint(null)} 
      />
                                
    </div>
                                
  );
};

export default CoachSprints;
