import { chunkText } from '../../../src/chunking/chunker.js';

describe('chunking/chunkText', () => {
  it('returns empty array for empty input', () => {
    expect(chunkText('', { chunkSize: 100, overlap: 10 })).toEqual([]);
    expect(chunkText('   \n\n  ', { chunkSize: 100, overlap: 10 })).toEqual([]);
  });

  it('returns single chunk for short text', () => {
    const result = chunkText('Hello world.', { chunkSize: 100, overlap: 10 });
    expect(result).toHaveLength(1);
    expect(result[0].index).toBe(0);
    expect(result[0].content).toBe('Hello world.');
  });

  it('splits paragraphs when size exceeded', () => {
    const para1 = 'a'.repeat(50);
    const para2 = 'b'.repeat(50);
    const para3 = 'c'.repeat(50);
    const text = `${para1}\n\n${para2}\n\n${para3}`;

    const result = chunkText(text, { chunkSize: 120, overlap: 10 });
    // Para1 + para2 fit (100 chars + 2 separators = 102 < 120).
    // Para3 spills into chunk 2.
    expect(result.length).toBeGreaterThanOrEqual(2);
    expect(result[0].content).toContain('aaa');
    expect(result[result.length - 1].content).toContain('ccc');
  });

  it('splits sentences when paragraph is too big', () => {
    const sent1 = 'First sentence here.';
    const sent2 = 'Second sentence here.';
    const sent3 = 'Third sentence here.';
    const text = `${sent1} ${sent2} ${sent3}`;

    const result = chunkText(text, { chunkSize: 30, overlap: 0 });
    // Each sentence is ~20 chars, so they fit individually but not together.
    expect(result.length).toBeGreaterThan(1);
    for (const chunk of result) {
      expect(chunk.content.length).toBeLessThanOrEqual(30);
    }
  });

  it('splits words when sentence is too big', () => {
    const long = 'word '.repeat(50).trim();
    const result = chunkText(long, { chunkSize: 30, overlap: 0 });
    for (const chunk of result) {
      expect(chunk.content.length).toBeLessThanOrEqual(30);
    }
  });

  it('includes overlap between chunks', () => {
    const para1 = 'a'.repeat(40);
    const para2 = 'b'.repeat(40);
    const text = `${para1}\n\n${para2}`;

    const result = chunkText(text, { chunkSize: 50, overlap: 10 });
    if (result.length >= 2) {
      // Chunk 2 should start with the tail of chunk 1.
      const tail = result[0].content.slice(-10);
      expect(result[1].content.startsWith(tail)).toBe(true);
    }
  });

  it('assigns sequential indices starting at 0', () => {
    const text = 'a\n\nb\n\nc\n\nd';
    const result = chunkText(text, { chunkSize: 5, overlap: 0 });
    for (let i = 0; i < result.length; i++) {
      expect(result[i].index).toBe(i);
    }
  });

  it('trims whitespace', () => {
    const result = chunkText('  hello  \n\n  world  ', { chunkSize: 100, overlap: 10 });
    expect(result[0].content).toBe('hello\n\nworld');
  });

  it('throws on invalid options', () => {
    expect(() => chunkText('x', { chunkSize: 0, overlap: 0 })).toThrow();
    expect(() => chunkText('x', { chunkSize: 10, overlap: 10 })).toThrow();
    expect(() => chunkText('x', { chunkSize: 10, overlap: -1 })).toThrow();
  });

  it('handles a single paragraph larger than chunk size', () => {
    const text = 'sentence one. sentence two. sentence three. sentence four.';
    const result = chunkText(text, { chunkSize: 25, overlap: 5 });
    expect(result.length).toBeGreaterThan(1);
    for (const chunk of result) {
      expect(chunk.content.length).toBeLessThanOrEqual(25);
    }
  });
});
