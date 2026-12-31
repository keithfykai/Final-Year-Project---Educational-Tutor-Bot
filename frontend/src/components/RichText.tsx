'use client';

import { memo } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkBreaks from 'remark-breaks';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';

const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/;
// In order: $$…$$, \[…\], \(…\), $…$, then any leftover dollar sign. A single-$
// span must hug its content and not be followed by a digit, so "$5 and $10"
// stays money instead of becoming an equation.
const MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?![\s$])((?:\\.|[^$\n\\])*?(?:\\.|[^\s$\\]))\$(?!\d)|\\\$|\$/g;

export function normaliseMath(text: string): string {
  return text
    .split(CODE)
    .map((part, i) => {
      if (i % 2) return part;
      return part.replace(MATH, (match, dollars, bracket, paren, inline) => {
        const display = dollars ?? bracket;
        if (display !== undefined) return `$$${display.replace(/\s*\n\s*/g, ' ').trim()}$$`;
        const inner = paren ?? inline;
        if (inner !== undefined) return `$${inner.replace(/\s*\n\s*/g, ' ').trim()}$`;
        return '\\$';
      });
    })
    .join('');
}

type MdNode = {
  type: string;
  children?: MdNode[];
  data?: { hProperties?: { className?: string[] } };
  position?: { start: { offset?: number } };
};

/** remark-math treats one-line $$…$$ as inline; mark it so KaTeX uses display mode. */
function remarkDisplayMath() {
  return (tree: MdNode, file: { value: unknown }) => {
    const source = String(file.value);
    const visit = (node: MdNode) => {
      const start = node.position?.start.offset;
      if (node.type === 'inlineMath' && start !== undefined && source.startsWith('$$', start)) {
        node.data = { ...node.data, hProperties: { className: ['language-math', 'math-display'] } };
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}

const components: Components = {
  a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
};
// Quiz options sit inside a <button>, where block elements are invalid.
const inlineComponents: Components = { p: ({ children }) => <>{children}</> };

/** Stops short answers such as "+ 5" or "4." being parsed as lists or headings. */
function escapeBlockMarkers(text: string) {
  return text.trim().replace(/^(\d+)([.)])(?=\s|$)/, '$1\\$2').replace(/^([-+*#>])(?=\s|$)/, '\\$1');
}

function RichText({ text, inline = false, className = '' }: { text: string; inline?: boolean; className?: string }) {
  const content = (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath, remarkDisplayMath, remarkBreaks]}
      rehypePlugins={[[rehypeKatex, { errorColor: 'currentColor', strict: false }]]}
      components={inline ? inlineComponents : components}
    >
      {normaliseMath(inline ? escapeBlockMarkers(text) : text)}
    </ReactMarkdown>
  );
  return inline ? <span className={className}>{content}</span> : <div className={`rich ${className}`}>{content}</div>;
}

export default memo(RichText);
