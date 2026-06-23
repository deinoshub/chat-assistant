import { promises as fs } from 'node:fs';
import path from 'node:path';
import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';

export interface ParsedFile {
  text: string;
  metadata: {
    pages?: number;
    original_name?: string;
    mime_type: string;
    size_bytes: number;
  };
}

export class FileParseError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'FileParseError';
  }
}

/**
 * Parse a file from disk into plain text.
 *
 * Supports:
 *   - text/plain: read directly
 *   - application/pdf: pdf-parse
 *   - application/vnd.openxmlformats-officedocument.wordprocessingml.document: mammoth
 */
export async function parseFile(filePath: string, mimeType: string): Promise<ParsedFile> {
  const absolute = path.resolve(filePath);

  let stat;
  try {
    stat = await fs.stat(absolute);
  } catch (err) {
    throw new FileParseError(`File not found: ${filePath}`, err);
  }

  const baseMeta = {
    original_name: path.basename(filePath),
    mime_type: mimeType,
    size_bytes: stat.size,
  };

  // Strip parameters from mime_type (e.g., "text/plain; charset=utf-8").
  const normalizedMime = mimeType.split(';')[0].trim().toLowerCase();

  if (normalizedMime === 'text/plain' || normalizedMime === 'text/markdown') {
    const text = await fs.readFile(absolute, 'utf-8');
    return { text, metadata: baseMeta };
  }

  if (normalizedMime === 'application/pdf' || normalizedMime === 'application/x-pdf') {
    const buffer = await fs.readFile(absolute);
    const result = await pdfParse(buffer);
    return {
      text: result.text,
      metadata: { ...baseMeta, pages: result.numpages },
    };
  }

  if (
    normalizedMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    normalizedMime === 'application/msword'
  ) {
    const result = await mammoth.extractRawText({ path: absolute });
    return {
      text: result.value,
      metadata: {
        ...baseMeta,
        ...(result.messages.length > 0 ? { mammoth_warnings: result.messages } : {}),
      },
    };
  }

  // Fallback: treat as text and hope for the best.
  try {
    const text = await fs.readFile(absolute, 'utf-8');
    return { text, metadata: baseMeta };
  } catch (err) {
    throw new FileParseError(`Unsupported MIME type '${mimeType}' or file unreadable`, err);
  }
}
