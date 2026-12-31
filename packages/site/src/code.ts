/* Build-time syntax highlighting. Shiki owns grammar tokenization and scope
   classification; Merlin owns every visible value. The theme therefore carries
   no colours, only references to the code role tokens the engine already gates.
   Tokens are returned as data so the UI renders its own markup and class names. */

import { createHighlighter, type BundledLanguage } from 'shiki';
import { CODE_ROLES, type CodeRole } from '@merlin/theme/fonts';
import type { CodeDocument, CodeTokenData } from '@merlin/ui/code-block';

const THEME = 'merlin';
const LANGUAGES = [
  'typescript',
  'tsx',
  'javascript',
  'jsx',
  'json',
  'jsonc',
  'css',
  'html',
  'markdown',
  'yaml',
  'bash',
  'rust',
] as const;

const ALIASES: Readonly<Record<string, string>> = {
  ts: 'typescript',
  js: 'javascript',
  sh: 'bash',
  shell: 'bash',
  yml: 'yaml',
  md: 'markdown',
  rs: 'rust',
  txt: 'text',
  plaintext: 'text',
  text: 'text',
};

const token = (role: CodeRole): string => `var(--code-${role})`;
const ROLE_BY_COLOR = new Map(CODE_ROLES.map((role) => [token(role), role]));

/* Scopes are the TextMate contract between grammar and theme. Each scope belongs
   to one role; unmatched scopes keep the theme ink instead of a reset rule.
   Font style stays absent: syntax colour is the only distinction Merlin adds. */
const ROLE_SCOPES: Readonly<Record<CodeRole, readonly string[]>> = {
  comment: ['comment', 'punctuation.definition.comment'],
  keyword: [
    'keyword',
    'storage',
    'storage.type',
    'storage.modifier',
    'entity.name.tag',
    'variable.language',
    'markup.heading',
  ],
  string: [
    'string',
    'string.quoted',
    'string.template',
    'string.regexp',
    'punctuation.definition.string',
    'markup.inline.raw.string',
  ],
  fn: [
    'entity.name.function',
    'support.function',
    'variable.function',
    'entity.name.method',
    'meta.function-call.generic',
  ],
  type: [
    'entity.name.type',
    'entity.other.inherited-class',
  ],
  constant: [
    'constant',
    'support.constant',
    'support.type.primitive',
    'support.type.builtin',
    'keyword.other.unit',
  ],
};

function merlinTheme() {
  return {
    name: THEME,
    type: 'dark' as const,
    bg: 'transparent',
    fg: 'var(--text-primary)',
    settings: [
      ...CODE_ROLES.map((role) => ({
        scope: [...ROLE_SCOPES[role]],
        settings: { foreground: token(role) },
      })),
      /* `keyword` is a broad selector, so operators need their own ink rule. */
      { scope: ['keyword.operator'], settings: { foreground: 'var(--text-primary)' } },
    ],
  };
}

function roleOf(color: string | undefined): CodeRole | undefined {
  return color === undefined ? undefined : ROLE_BY_COLOR.get(color);
}

function append(tokens: CodeTokenData[], token: CodeTokenData): void {
  const previous = tokens[tokens.length - 1];
  if (previous && previous.role === token.role) {
    tokens[tokens.length - 1] = { ...previous, content: previous.content + token.content };
    return;
  }
  tokens.push(token);
}

function plain(source: string): CodeDocument {
  return source.split('\n').map((line) => (line.length === 0 ? [] : [{ content: line }]));
}

export type CodeHighlighter = (source: string, language: string) => CodeDocument;

export async function createCodeHighlight(): Promise<CodeHighlighter> {
  const highlighter = await createHighlighter({ langs: [...LANGUAGES], themes: [merlinTheme()] });
  return (source: string, language: string): CodeDocument => {
    const requested = language.trim().toLowerCase();
    const lang = ALIASES[requested] ?? requested;
    if (lang === 'text') return plain(source);
    if (!(LANGUAGES as readonly string[]).includes(lang)) {
      throw new Error(`CodeBlock: unsupported language "${language}"`);
    }
    const result = highlighter.codeToTokens(source, {
      lang: lang as BundledLanguage,
      theme: THEME,
    });
    return result.tokens.map((line) => {
      const tokens: CodeTokenData[] = [];
      for (const item of line) {
        const role = roleOf(item.color);
        append(tokens, { content: item.content, ...(role === undefined ? {} : { role }) });
      }
      return tokens;
    });
  };
}
