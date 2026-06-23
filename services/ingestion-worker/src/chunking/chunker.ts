export interface ChunkerOptions {
  /** Target characters per chunk. */
  chunkSize: number;
  /** Overlap characters between consecutive chunks. */
  overlap: number;
}

export interface Chunk {
  index: number;
  content: string;
}

/**
 * Character-based chunker with paragraph/sentence/word boundary preferences.
 *
 * Algorithm:
 *   1. Normalize whitespace (collapse runs of newlines/spaces).
 *   2. Split into paragraphs by double-newline.
 *   3. Greedily group paragraphs into chunks up to `chunkSize`.
 *   4. If a paragraph exceeds `chunkSize`, split by sentence (`. ! ?`).
 *   5. If a sentence exceeds `chunkSize`, split by word.
 *   6. Carry last `overlap` characters into the next chunk for context.
 *
 * Output is deterministic given the same input and options.
 */
export function chunkText(text: string, opts: ChunkerOptions): Chunk[] {
  const { chunkSize, overlap } = opts;
  if (chunkSize <= 0) throw new Error('chunkSize must be > 0');
  if (overlap < 0 || overlap >= chunkSize) {
    throw new Error('overlap must be in [0, chunkSize)');
  }

  const normalized = normalize(text);
  if (normalized.length === 0) return [];

  // Split into atomic units (paragraphs), then recurse on oversized units.
  const units = splitUnits(normalized, chunkSize);
  return packUnits(units, chunkSize, overlap);
}

/**
 * Normalize whitespace: collapse runs of spaces/tabs/newlines into single spaces,
 * but preserve paragraph boundaries (double newline).
 */
function normalize(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/[\t\f\v]+/g, ' ')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Split the text into units each no larger than `chunkSize`, preferring
 * paragraph > sentence > word boundaries.
 */
function splitUnits(text: string, chunkSize: number): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  const units: string[] = [];

  for (const para of paragraphs) {
    if (para.length <= chunkSize) {
      units.push(para);
      continue;
    }
    // Paragraph too big — split by sentence.
    const sentences = splitSentences(para);
    for (const sent of sentences) {
      if (sent.length <= chunkSize) {
        units.push(sent);
        continue;
      }
      // Sentence too big — split by word.
      units.push(...splitWords(sent, chunkSize));
    }
  }

  return units;
}

function splitSentences(text: string): string[] {
  // Split on `. ! ?` followed by whitespace + capital letter or end of string.
  // Keep the delimiter attached to the previous sentence.
  const out: string[] = [];
  const re = /([^.!?]+[.!?]+)(?=\s|$)/g;
  let match: RegExpExecArray | null;
  let lastIndex = 0;
  while ((match = re.exec(text)) !== null) {
    out.push(match[1].trim());
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    const remainder = text.slice(lastIndex).trim();
    if (remainder.length > 0) out.push(remainder);
  }
  return out.filter((s) => s.length > 0);
}

function splitWords(text: string, maxLen: number): string[] {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  const out: string[] = [];
  let buf = '';

  for (const w of words) {
    if (w.length > maxLen) {
      // Hard-split a single overlong token.
      if (buf) {
        out.push(buf);
        buf = '';
      }
      for (let i = 0; i < w.length; i += maxLen) {
        out.push(w.slice(i, i + maxLen));
      }
      continue;
    }
    if (buf.length === 0) {
      buf = w;
    } else if (buf.length + 1 + w.length <= maxLen) {
      buf = `${buf} ${w}`;
    } else {
      out.push(buf);
      buf = w;
    }
  }
  if (buf) out.push(buf);
  return out;
}

/**
 * Greedily pack units into chunks no larger than `chunkSize`, with `overlap`
 * characters carried from the previous chunk's tail into the next chunk.
 */
function packUnits(units: string[], chunkSize: number, overlap: number): Chunk[] {
  const chunks: Chunk[] = [];
  let current = '';
  let index = 0;

  const flush = () => {
    const trimmed = current.trim();
    if (trimmed.length === 0) return;
    chunks.push({ index, content: trimmed });
    index++;
    current = '';
  };

  for (const unit of units) {
    if (current.length === 0) {
      // Start a fresh chunk. If we have a previous chunk, prepend its tail
      // as overlap.
      if (overlap > 0 && chunks.length > 0) {
        const prev = chunks[chunks.length - 1].content;
        const tail = prev.slice(Math.max(0, prev.length - overlap));
        const combined = `${tail} ${unit}`.trim();
        if (combined.length <= chunkSize) {
          current = combined;
          continue;
        }
        // Combined still too big — fall through, no overlap carry.
      }
      current = unit;
      continue;
    }
    if (current.length + 2 + unit.length <= chunkSize) {
      current = `${current}\n\n${unit}`;
    } else {
      flush();
      // Prepend overlap tail from the just-flushed chunk.
      const prev = chunks[chunks.length - 1].content;
      const tail = overlap > 0 ? prev.slice(Math.max(0, prev.length - overlap)) : '';
      current = tail ? `${tail} ${unit}` : unit;
    }
  }
  flush();

  return chunks.map((c, i) => ({ ...c, index: i }));
}
