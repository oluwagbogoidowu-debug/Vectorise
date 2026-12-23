import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface FormattedTextProps {
  text: string;
  className?: string;
  inline?: boolean;
  bold?: boolean;
  boldQuestions?: boolean;
  extraBoldQuestions?: boolean;
}

export const boldQuestionSentences = (inputText: string): string => {
  if (!inputText || typeof inputText !== 'string') return '';

  return inputText
    .split('\n')
    .map((line) => {
      if (!line.trim()) return line;

      // Preserve leading list bullets, numbers, blockquotes, or markdown headings
      const prefixMatch = line.match(
        /^(\s*(?:(?:[↠•→\-\*\+]|->|=>|\d+[\.\)]|>+)\s+|#{1,6}\s+))(.*)$/
      );
      const linePrefix = prefixMatch ? prefixMatch[1] : '';
      const body = prefixMatch ? prefixMatch[2] : line;

      if (!body.includes('?')) return line;

      // Protect inline code, markdown links, and raw URLs so query '?' isn't treated as sentence end
      const placeholders: string[] = [];
      const protectedBody = body.replace(
        /(`[^`]*`|\[[^\]]*\]\([^)]*\)|https?:\/\/[^\s)]+)/g,
        (match) => {
          const token = `\u0000FMTQ${placeholders.length}\u0000`;
          placeholders.push(match);
          return token;
        }
      );

      if (!protectedBody.includes('?')) return line;

      const sentenceRegex =
        /(?:[^.!?\n]|[.!?](?!["'”’\)\]\*_~]*(?:\s|$)))+[.!?]*["'”’\)\]\*_~]*|[.!?]+["'”’\)\]\*_~]*/g;
      const chunks = protectedBody.match(sentenceRegex);
      if (!chunks) return line;

      const transformed = chunks
        .map((chunk) => {
          if (!chunk) return chunk;
          const leadingMatch = chunk.match(/^(\s*)([\s\S]*)$/);
          const leadingWs = leadingMatch ? leadingMatch[1] : '';
          const core = leadingMatch ? leadingMatch[2] : chunk;
          if (!core) return chunk;

          const strippedTrailing = core.replace(/["'”’\)\]\*_~]+$/g, '');
          if (!/\?[!]*$/.test(strippedTrailing)) {
            return chunk;
          }

          const trimmedCore = core.trim();
          if (
            (/^\*\*[\s\S]+\*\*$/.test(trimmedCore) &&
              !trimmedCore.slice(2, -2).includes('**')) ||
            (/^__[\s\S]+__$/.test(trimmedCore) &&
              !trimmedCore.slice(2, -2).includes('__'))
          ) {
            return chunk;
          }

          const coreTrimmedEnd = core.replace(/\s+$/, '');
          const trailingWs = core.slice(coreTrimmedEnd.length);
          const cleanCore = coreTrimmedEnd.replace(/\*\*/g, '');
          return `${leadingWs}**${cleanCore}**${trailingWs}`;
        })
        .join('');

      const restored = transformed.replace(
        /\u0000FMTQ(\d+)\u0000/g,
        (_, idx) => placeholders[Number(idx)] ?? ''
      );

      return `${linePrefix}${restored}`;
    })
    .join('\n');
};

const processListText = (inputText: string): string => {
  if (!inputText || typeof inputText !== 'string') return "";

  const lines = inputText.split("\n");
  const processedLines: string[] = [];
  
  const bulletRegex = /^(?:([↠•→]|->|=>)\s*|([\-\*\+])\s+)(.*)$/;
  const numRegex = /^(\d+[\.\)])\s+(.*)$/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      processedLines.push("");
      continue;
    }

    // Check if the line is a thematic break (horizontal rule/divider) like --- or *** or ___
    if (/^(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      processedLines.push(line);
      continue;
    }

    const bulletMatch = line.match(bulletRegex);
    const numMatch = line.match(numRegex);

    if (bulletMatch) {
      const marker = bulletMatch[1] || bulletMatch[2];
      const remaining = bulletMatch[3];
      let displayMarker = marker;
      if (marker === "->") displayMarker = "→";
      if (marker === "=>") displayMarker = "↠";
      
      processedLines.push(`- [bullet:${displayMarker}] ${remaining}`);
    } else if (numMatch) {
      const marker = numMatch[1];
      const remaining = numMatch[2];
      processedLines.push(`- [bullet:${marker}] ${remaining}`);
    } else {
      processedLines.push(line);
    }
  }

  let output = "";
  for (let i = 0; i < processedLines.length; i++) {
    const current = processedLines[i];
    if (i === 0) {
      output = current;
      continue;
    }

    const prev = processedLines[i - 1];

    if (current === "" || prev === "") {
      output += "\n" + current;
    } else {
      const isCurrentListItem = current.startsWith("- [bullet:");
      const isPrevListItem = prev.startsWith("- [bullet:");

      if (isCurrentListItem && isPrevListItem) {
        output += "\n" + current;
      } else if (isCurrentListItem !== isPrevListItem) {
        output += "\n\n" + current;
      } else {
        output += "\n" + current;
      }
    }
  }

  return output.replace(/\n\n\n+/g, '\n\n');
};

const extractBulletPrefix = (children: any): { bulletChar: string | null; cleaned: any } => {
  if (!children) return { bulletChar: null, cleaned: children };
  
  if (typeof children === 'string') {
    const match = children.match(/\[bullet:([^\]]*)\]\s*/);
    if (match) {
      return { bulletChar: match[1], cleaned: children.replace(/\[bullet:([^\]]*)\]\s*/g, '') };
    }
    return { bulletChar: null, cleaned: children };
  }

  if (Array.isArray(children)) {
    let extractedBulletChar: string | null = null;
    const cleanedArray = children.map(child => {
      const { bulletChar, cleaned } = extractBulletPrefix(child);
      if (bulletChar !== null && extractedBulletChar === null) {
        extractedBulletChar = bulletChar;
      }
      return cleaned;
    });
    return { bulletChar: extractedBulletChar, cleaned: cleanedArray };
  }

  if (typeof children === 'object' && children !== null) {
    if (children.props && children.props.children) {
      const { bulletChar, cleaned } = extractBulletPrefix(children.props.children);
      if (bulletChar !== null) {
        const cloned = React.cloneElement(children, {
          ...children.props,
          children: cleaned
        });
        return { bulletChar, cleaned: cloned };
      }
    }
  }

  return { bulletChar: null, cleaned: children };
};

const FormattedText: React.FC<FormattedTextProps> = ({ text, className = "", inline = false, bold = false, boldQuestions = false, extraBoldQuestions = false }) => {
  if (!text) return null;
  const safeText = typeof text === 'string' ? text : String(text || '');
  if (!safeText.trim()) return null;

  const formattedInput = (boldQuestions || extraBoldQuestions) ? boldQuestionSentences(safeText) : safeText;
  const strongWeightClass = bold ? "font-black" : extraBoldQuestions ? "font-extrabold" : "font-bold";
  const processedText = inline ? formattedInput : processListText(formattedInput);

  if (inline) {
    return (
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ node, ...props }) => <span className={bold ? "font-bold" : "font-normal"} {...props} />,
          em: ({ node, ...props }) => <em className={`italic text-gray-900 dark:text-gray-100 ${bold ? "font-bold" : "font-normal"}`} {...props} />,
          strong: ({ node, ...props }) => <strong className={`${strongWeightClass} text-gray-950 dark:text-white`} {...props} />,
          code: ({ node, ...props }) => <code className="inline-block bg-[#F2F3F5] dark:bg-zinc-800 text-gray-900 dark:text-gray-100 font-mono text-[0.875em] px-2 py-0.5 rounded-md font-normal whitespace-pre-wrap break-words align-baseline" {...props} />,
        }}
      >
        {processedText}
      </ReactMarkdown>
    );
  }

  const hasExplicitTextSize = /\btext-(?:xs|sm|base|lg|xl|2xl|3xl|4xl|5xl|\[\d+px\])\b/.test(className);
  const baseSizeClass = hasExplicitTextSize ? '' : 'text-base';
  const textWeightClass = bold ? 'font-bold text-gray-950 dark:text-white' : 'font-normal text-gray-800 dark:text-gray-200';

  return (
    <div className={`markdown-content leading-[1.6] max-w-[60ch] ${baseSizeClass} ${textWeightClass} ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          em: ({ node, ...props }) => <em className={`italic text-gray-900 dark:text-gray-100 ${bold ? "font-bold" : "font-normal"}`} {...props} />,
          strong: ({ node, ...props }) => <strong className={`${strongWeightClass} text-gray-950 dark:text-white`} {...props} />,
          ul: ({ node, ...props }) => <ul className="list-none p-0 space-y-2 my-3" {...props} />,
          ol: ({ node, ...props }) => <ol className="list-none p-0 space-y-2 my-3" {...props} />,
          li: ({ node, ...props }) => {
            const { bulletChar, cleaned: modifiedChildren } = extractBulletPrefix(props.children);

            let bulletElement: React.ReactNode = null;
            if (bulletChar !== null) {
              if (bulletChar === '↠' || bulletChar === '→' || bulletChar === '=>' || bulletChar === '->') {
                bulletElement = (
                  <span className="text-[#0E7850] font-black select-none flex-shrink-0 mt-0.5 animate-pulse">
                    {bulletChar}
                  </span>
                );
              } else if (bulletChar === '•' || bulletChar === '*' || bulletChar === '-' || bulletChar === '') {
                bulletElement = (
                  <span className="mt-[0.62em] w-[0.38em] h-[0.38em] rounded-full bg-[#0E7850] flex-shrink-0" />
                );
              } else {
                bulletElement = (
                  <span className="text-[#0E7850] font-black select-none flex-shrink-0 mt-0.5">
                    {bulletChar}
                  </span>
                );
              }
            } else {
              bulletElement = (
                <span className="mt-[0.62em] w-[0.38em] h-[0.38em] rounded-full bg-[#0E7850] flex-shrink-0" />
              );
            }

            return (
              <li className={`flex items-start gap-2.5 my-2 leading-relaxed ${bold ? "font-bold text-gray-950 dark:text-white" : "font-normal text-gray-700 dark:text-gray-300"}`} {...props}>
                {bulletElement}
                <span className="flex-1">{modifiedChildren}</span>
              </li>
            );
          },
          p: ({ node, ...props }) => <p className={`mb-4 last:mb-0 leading-[1.6] whitespace-pre-line text-inherit ${bold ? "font-bold" : "font-normal"}`} {...props} />,
          hr: ({ node, ...props }) => (
            <hr className="my-8 border-t border-gray-200 dark:border-zinc-800 w-full" {...props} />
          ),
          h1: ({ node, ...props }) => <h1 className="text-3xl font-black text-gray-950 dark:text-white mb-6 mt-8 tracking-tight" {...props} />,
          h2: ({ node, ...props }) => <h2 className="text-2xl font-black text-gray-950 dark:text-white mb-4 mt-6 tracking-tight" {...props} />,
          h3: ({ node, ...props }) => <h3 className="text-xl font-black text-gray-950 dark:text-white mb-3 mt-5 tracking-tight" {...props} />,
          a: ({ node, ...props }) => <a className="text-primary font-bold hover:underline decoration-2 underline-offset-4" {...props} />,
          code: ({ node, ...props }) => <code className="inline-block bg-[#F2F3F5] dark:bg-zinc-800 text-gray-900 dark:text-gray-100 font-mono text-[0.875em] px-2 py-0.5 rounded-md font-normal whitespace-pre-wrap break-words align-baseline" {...props} />,
          blockquote: ({ node, ...props }) => (
            <blockquote className="border-l-4 border-primary/20 pl-6 py-3 my-6 italic text-gray-700 dark:text-gray-300 bg-gray-50/50 dark:bg-zinc-800/50 rounded-r-xl" {...props} />
          ),
        }}
      >
        {processedText}
      </ReactMarkdown>
    </div>
  );
};

export default FormattedText;
