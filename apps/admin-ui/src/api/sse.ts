export interface SseEvent {
  event: string;
  data: unknown;
}

export async function parseSseStream(
  response: Response,
  onEvent: (event: SseEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) {
    throw new AbortError();
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('Response body is not readable');
  }

  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      if (signal?.aborted) {
        throw new AbortError();
      }

      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Process complete event blocks (separated by \n\n)
      let boundaryIndex: number;
      while ((boundaryIndex = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, boundaryIndex);
        buffer = buffer.slice(boundaryIndex + 2);
        processBlock(block, onEvent);
      }
    }

    // Flush any remaining data
    buffer += decoder.decode(undefined, { stream: false });
    if (buffer.trim().length > 0) {
      processBlock(buffer, onEvent);
    }
  } catch (error) {
    if (error instanceof AbortError) {
      throw error;
    }
    if (error instanceof Error && error.name === 'AbortError') {
      throw error;
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function processBlock(block: string, onEvent: (event: SseEvent) => void): void {
  const lines = block.split('\n');
  let eventType = 'message';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith('event:')) {
      eventType = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) {
    return;
  }

  const dataStr = dataLines.join('\n');
  try {
    const data = JSON.parse(dataStr);
    onEvent({ event: eventType, data });
  } catch {
    // If JSON.parse fails, pass the raw string
    onEvent({ event: eventType, data: dataStr });
  }
}

class AbortError extends Error {
  constructor() {
    super('The operation was aborted');
    this.name = 'AbortError';
  }
}
