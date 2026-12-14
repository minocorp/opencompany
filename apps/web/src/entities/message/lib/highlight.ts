import hljs from 'highlight.js/lib/common';

const highlightLimit = 100 * 1024;

export function highlightCode(text: string, language: string) {
  if (language === 'plaintext' || text.length > highlightLimit || !hljs.getLanguage(language))
    return null;
  return hljs.highlight(text, { language, ignoreIllegals: true }).value;
}
