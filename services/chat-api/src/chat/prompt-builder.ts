import type { Message, RetrievedChunk, Tenant } from '@chat-assistant/contracts';

export interface BuiltPrompt {
  system: string;
  history: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  contextCitations: Array<{
    document_id: string;
    chunk_id: string;
    document_title: string;
    snippet: string;
    score: number;
  }>;
}

/**
 * Build the LLM prompt for a chat turn.
 *
 * - System prompt: tenant override or tenant system prompt or default.
 * - Retrieved KB context: injected as a system-ish block before history.
 * - Conversation history: last 20 messages (no summary yet — Chunk 7).
 * - Current user message: last.
 */
export function buildPrompt(params: {
  tenant: Tenant;
  userMessage: string;
  chunks: RetrievedChunk[];
  history: Message[];
}): BuiltPrompt {
  const system = params.tenant.system_prompt ?? defaultSystemPrompt();

  const contextCitations = params.chunks.map((c) => ({
    document_id: c.document_id,
    chunk_id: c.chunk_id,
    document_title: c.document_title,
    snippet: c.snippet,
    score: c.score,
  }));

  const historyMessages = params.history.map((m) => ({
    role: m.role as 'user' | 'assistant' | 'system',
    content: m.content,
  }));

  let contextBlock = '';
  if (contextCitations.length > 0) {
    contextBlock =
      `Use the following retrieved knowledge-base context to answer the question. ` +
      `If the context does not contain the answer, say so honestly.\n\n` +
      contextCitations.map((c, i) => `[${i + 1}] ${c.document_title}\n${c.snippet}`).join('\n\n');
  }

  const augmentedSystem = contextBlock ? `${system}\n\n${contextBlock}` : system;

  return {
    system: augmentedSystem,
    history: [...historyMessages, { role: 'user' as const, content: params.userMessage }],
    contextCitations,
  };
}

function defaultSystemPrompt(): string {
  return [
    "You are a helpful assistant for the user's organization.",
    'Answer based on the provided knowledge base context when available.',
    'Be concise, accurate, and cite the source documents by title when possible.',
  ].join(' ');
}
