import {
  BOLD_ITALIC_STAR,
  BOLD_ITALIC_UNDERSCORE,
  BOLD_STAR,
  BOLD_UNDERSCORE,
  INLINE_CODE,
  ITALIC_STAR,
  ITALIC_UNDERSCORE,
  STRIKETHROUGH,
} from '@lexical/markdown';
import { describe, expect, it } from 'vitest';
import {
  AVAILABLE_BUTTONS,
  BLOCK_BUTTON_TYPES,
  DEFAULT_BUTTON_TYPES,
  DISABLED_MARKDOWN_TAGS,
  HTML_ONLY_BUTTON_TYPES,
  HTML_ONLY_FORMAT_TYPES,
  INLINE_BUTTON_TYPES,
  isHtmlOnlyButton,
  LIST_TYPES,
  OPTIONAL_BUTTON_TYPES,
  TEXT_FORMAT_BUTTON_TYPES,
  TRANSFORMER_MAP,
} from './constants.js';
import { WHITESPACE_INLINE_CODE } from './conversion/transformers/inline-code.js';
import { TASK_LIST } from './conversion/transformers/task-list.js';

describe('AVAILABLE_BUTTONS', () => {
  it('should contain all expected button keys', () => {
    const expectedKeys = [
      'bold',
      'italic',
      'underline',
      'strikethrough',
      'code',
      'link',
      'paragraph',
      'heading-1',
      'heading-2',
      'heading-3',
      'heading-4',
      'heading-5',
      'heading-6',
      'bulleted-list',
      'numbered-list',
      'task-list',
      'blockquote',
      'code-block',
    ];

    expectedKeys.forEach((key) => {
      expect(AVAILABLE_BUTTONS).toHaveProperty(key);
    });
  });

  it('should mark inline buttons correctly', () => {
    expect(AVAILABLE_BUTTONS.bold.inline).toBe(true);
    expect(AVAILABLE_BUTTONS.italic.inline).toBe(true);
    expect(AVAILABLE_BUTTONS.link.inline).toBe(true);
    expect(AVAILABLE_BUTTONS.paragraph.inline).toBe(false);
    expect(AVAILABLE_BUTTONS['heading-1'].inline).toBe(false);
  });

  it('should have a labelKey and icon for each button', () => {
    Object.values(AVAILABLE_BUTTONS).forEach(({ labelKey, icon }) => {
      expect(typeof labelKey).toBe('string');
      expect(labelKey.length).toBeGreaterThan(0);
      expect(typeof icon).toBe('string');
      expect(icon.length).toBeGreaterThan(0);
    });
  });
});

describe('TEXT_FORMAT_BUTTON_TYPES', () => {
  it('should include bold, italic, underline, strikethrough, code', () => {
    expect(TEXT_FORMAT_BUTTON_TYPES).toEqual([
      'bold',
      'italic',
      'underline',
      'strikethrough',
      'code',
    ]);
  });
});

describe('HTML_ONLY_BUTTON_TYPES', () => {
  it('should include underline and align, which have no Markdown transformer', () => {
    expect(HTML_ONLY_BUTTON_TYPES).toEqual(['underline', 'align']);
    HTML_ONLY_BUTTON_TYPES.forEach((type) => {
      expect(TRANSFORMER_MAP).not.toHaveProperty(type);
    });
  });
});

describe('isHtmlOnlyButton', () => {
  it('should tell the HTML-only buttons from the others', () => {
    expect(isHtmlOnlyButton('underline')).toBe(true);
    expect(isHtmlOnlyButton('align')).toBe(true);
    expect(isHtmlOnlyButton('bold')).toBe(false);
    expect(isHtmlOnlyButton('heading-1')).toBe(false);
  });
});

describe('HTML_ONLY_FORMAT_TYPES', () => {
  it('should only include underline, the HTML-only text format', () => {
    expect(HTML_ONLY_FORMAT_TYPES).toEqual(['underline']);
  });
});

describe('OPTIONAL_BUTTON_TYPES', () => {
  it('should include the HTML-only buttons and the task list', () => {
    expect(OPTIONAL_BUTTON_TYPES).toEqual(['underline', 'align', 'task-list']);
  });
});

describe('LIST_TYPES', () => {
  it('should only hold block types, each with its own list type and command', () => {
    LIST_TYPES.forEach(({ type }) => {
      expect(BLOCK_BUTTON_TYPES).toContain(type);
    });
    expect(new Set(LIST_TYPES.map(({ listType }) => listType)).size).toBe(LIST_TYPES.length);
    expect(new Set(LIST_TYPES.map(({ command }) => command)).size).toBe(LIST_TYPES.length);
  });
});

describe('DEFAULT_BUTTON_TYPES', () => {
  it('should include the inline and block level buttons but the HTML-only ones and the task list', () => {
    expect(DEFAULT_BUTTON_TYPES).toEqual([
      'bold',
      'italic',
      'strikethrough',
      'code',
      'link',
      'paragraph',
      'heading-1',
      'heading-2',
      'heading-3',
      'heading-4',
      'heading-5',
      'heading-6',
      'bulleted-list',
      'numbered-list',
      'blockquote',
      'code-block',
    ]);
  });
});

describe('INLINE_BUTTON_TYPES', () => {
  it('should include all text format types plus link', () => {
    expect(INLINE_BUTTON_TYPES).toContain('bold');
    expect(INLINE_BUTTON_TYPES).toContain('italic');
    expect(INLINE_BUTTON_TYPES).toContain('strikethrough');
    expect(INLINE_BUTTON_TYPES).toContain('code');
    expect(INLINE_BUTTON_TYPES).toContain('link');
  });

  it('should be a superset of TEXT_FORMAT_BUTTON_TYPES', () => {
    TEXT_FORMAT_BUTTON_TYPES.forEach((type) => {
      expect(INLINE_BUTTON_TYPES).toContain(type);
    });
  });
});

describe('BLOCK_BUTTON_TYPES', () => {
  it('should include paragraph and all heading levels', () => {
    expect(BLOCK_BUTTON_TYPES).toContain('paragraph');

    for (let i = 1; i <= 6; i += 1) {
      expect(BLOCK_BUTTON_TYPES).toContain(`heading-${i}`);
    }
  });

  it('should include list, blockquote, and code-block types', () => {
    expect(BLOCK_BUTTON_TYPES).toContain('bulleted-list');
    expect(BLOCK_BUTTON_TYPES).toContain('numbered-list');
    expect(BLOCK_BUTTON_TYPES).toContain('task-list');
    expect(BLOCK_BUTTON_TYPES).toContain('blockquote');
    expect(BLOCK_BUTTON_TYPES).toContain('code-block');
  });
});

describe('TRANSFORMER_MAP', () => {
  it('should check for a task list item before a bulleted list item, which both match `- [ ]`', () => {
    const keys = Object.keys(TRANSFORMER_MAP);

    expect(TRANSFORMER_MAP['task-list']).toEqual([TASK_LIST]);
    expect(keys.indexOf('task-list')).toBeLessThan(keys.indexOf('bulleted-list'));
  });

  it('should include all expected transformers for bold', () => {
    expect(TRANSFORMER_MAP.bold).toEqual([
      BOLD_STAR,
      BOLD_UNDERSCORE,
      BOLD_ITALIC_STAR,
      BOLD_ITALIC_UNDERSCORE,
    ]);
  });

  it('should include all expected transformers for italic', () => {
    expect(TRANSFORMER_MAP.italic).toEqual([
      ITALIC_UNDERSCORE,
      ITALIC_STAR,
      BOLD_ITALIC_STAR,
      BOLD_ITALIC_UNDERSCORE,
    ]);
  });

  it('should include strikethrough transformer', () => {
    expect(TRANSFORMER_MAP.strikethrough).toEqual([STRIKETHROUGH]);
  });

  it('should include code transformer', () => {
    expect(TRANSFORMER_MAP.code).toEqual([INLINE_CODE, WHITESPACE_INLINE_CODE]);
  });

  it('should have entries for all text format button types but the HTML-only ones', () => {
    TEXT_FORMAT_BUTTON_TYPES.filter((type) => !isHtmlOnlyButton(type)).forEach((type) => {
      expect(TRANSFORMER_MAP[type]?.length).toBeGreaterThan(0);
    });
  });
});

describe('DISABLED_MARKDOWN_TAGS', () => {
  it('should be an array containing all disabled markdown tags', () => {
    expect(Array.isArray(DISABLED_MARKDOWN_TAGS)).toBe(true);
    expect(DISABLED_MARKDOWN_TAGS).toEqual(['*', '__', '***', '___']);
  });

  it('should disable ITALIC_STAR tag for Lexical-to-Markdown conversion', () => {
    expect(DISABLED_MARKDOWN_TAGS).toContain('*');
  });

  it('should disable BOLD_UNDERSCORE tag for Lexical-to-Markdown conversion', () => {
    expect(DISABLED_MARKDOWN_TAGS).toContain('__');
  });

  it('should disable BOLD_ITALIC_STAR tag for Lexical-to-Markdown conversion', () => {
    expect(DISABLED_MARKDOWN_TAGS).toContain('***');
  });

  it('should disable BOLD_ITALIC_UNDERSCORE tag for Lexical-to-Markdown conversion', () => {
    expect(DISABLED_MARKDOWN_TAGS).toContain('___');
  });
});
