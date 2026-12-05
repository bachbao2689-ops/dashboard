/**
 * Serializes a contentEditable DOM tree into clean Dashboard markdown
 * compatible with RichCommentBody.tsx (**bold**, *italic*, <u>u</u>,
 * ~~strike~~, [label](url), `code`, ```codeblock```, > quote, - list, 1. list).
 */
export function serializeRichEditorToMarkdown(root: HTMLElement): string {
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || '').replace(/\u00a0/g, ' ');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const mentionToken = el.getAttribute('data-mention-token');
    if (mentionToken) return mentionToken;
    const tag = el.tagName.toLowerCase();

    if (tag === 'br') return '\n';

    if (tag === 'pre') {
      const raw = (el.textContent || '').replace(/\u00a0/g, ' ').replace(/\n+$/, '');
      if (!raw.trim()) return '';
      return `\n\`\`\`\n${raw}\n\`\`\`\n`;
    }

    if (tag === 'code') {
      const raw = (el.textContent || '').replace(/\u00a0/g, ' ');
      return raw ? `\`${raw}\`` : '';
    }

    const children = Array.from(el.childNodes).map(walk).join('');

    if (tag === 'strong' || tag === 'b') {
      const inner = children;
      return inner.trim() ? `**${inner}**` : inner;
    }
    if (tag === 'em' || tag === 'i') {
      const inner = children;
      return inner.trim() ? `*${inner}*` : inner;
    }
    if (tag === 'u') {
      const inner = children;
      return inner.trim() ? `<u>${inner}</u>` : inner;
    }
    if (tag === 's' || tag === 'strike' || tag === 'del') {
      const inner = children;
      return inner.trim() ? `~~${inner}~~` : inner;
    }
    if (tag === 'a') {
      const href = el.getAttribute('href') || '';
      const label = children.trim() || href;
      if (!href) return label;
      return `[${label}](${href})`;
    }
    if (tag === 'blockquote') {
      const lines = children
        .replace(/^\n+|\n+$/g, '')
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n');
      return lines ? `\n${lines}\n` : '';
    }
    if (tag === 'ul') {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .map((li) => `- ${Array.from(li.childNodes).map(walk).join('').trim()}`)
        .filter((s) => s !== '- ');
      return items.length ? `\n${items.join('\n')}\n` : '';
    }
    if (tag === 'ol') {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .map((li, idx) => `${idx + 1}. ${Array.from(li.childNodes).map(walk).join('').trim()}`)
        .filter((s) => !/^\d+\.\s*$/.test(s));
      return items.length ? `\n${items.join('\n')}\n` : '';
    }
    if (tag === 'div' || tag === 'p') {
      const cleaned = children.replace(/\n$/, '');
      return `${cleaned}\n`;
    }

    return children;
  };

  return Array.from(root.childNodes)
    .map(walk)
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
