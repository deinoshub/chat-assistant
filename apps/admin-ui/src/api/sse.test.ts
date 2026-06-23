import { describe, it, expect, vi } from 'vitest';
import { parseSseStream, type SseEvent } from './sse';

function createMockResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  let index = 0;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      function push() {
        if (index >= chunks.length) {
          controller.close();
          return;
        }
        controller.enqueue(encoder.encode(chunks[index]));
        index++;
        push();
      }
      push();
    },
  });
  return new Response(stream);
}

describe('parseSseStream', () => {
  it('parses a single event', async () => {
    const events: SseEvent[] = [];
    const response = createMockResponse(['event: token\ndata: {"t":"hello"}\n\n']);

    await parseSseStream(response, (event) => events.push(event));

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ event: 'token', data: { t: 'hello' } });
  });

  it('parses multiple events in one chunk', async () => {
    const events: SseEvent[] = [];
    const response = createMockResponse([
      'event: token\ndata: {"t":"hello"}\n\nevent: token\ndata: {"t":" world"}\n\n',
    ]);

    await parseSseStream(response, (event) => events.push(event));

    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({ event: 'token', data: { t: 'hello' } });
    expect(events[1]).toEqual({ event: 'token', data: { t: ' world' } });
  });

  it('parses events split across chunks', async () => {
    const events: SseEvent[] = [];
    const response = createMockResponse([
      'event: token\ndata: {"t":"hel',
      'lo"}\n\nevent: done\ndata: {"finish_reason":"stop"}\n\n',
    ]);

    await parseSseStream(response, (event) => events.push(event));

    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({ event: 'token', data: { t: 'hello' } });
    expect(events[1]).toEqual({ event: 'done', data: { finish_reason: 'stop' } });
  });

  it('throws AbortError when signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    const response = createMockResponse(['event: token\ndata: {}\n\n']);

    await expect(
      parseSseStream(response, () => {}, controller.signal)
    ).rejects.toSatisfy((err: unknown) => err instanceof Error && err.name === 'AbortError');
  });

  it('defaults event type to "message" when event: line is missing', async () => {
    const events: SseEvent[] = [];
    const response = createMockResponse(['data: {"msg":"hello"}\n\n']);

    await parseSseStream(response, (event) => events.push(event));

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ event: 'message', data: { msg: 'hello' } });
  });

  it('handles multi-line data values', async () => {
    const events: SseEvent[] = [];
    const response = createMockResponse([
      'event: message\ndata: hello\ndata: world\n\n',
    ]);

    await parseSseStream(response, (event) => events.push(event));

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ event: 'message', data: 'hello\nworld' });
  });

  it('ignores empty blocks gracefully', async () => {
    const events: SseEvent[] = [];
    const response = createMockResponse(['\n\n\n\nevent: token\ndata: {}\n\n\n\n']);

    await parseSseStream(response, (event) => events.push(event));

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ event: 'token', data: {} });
  });

  it('falls back to raw string when data is not valid JSON', async () => {
    const events: SseEvent[] = [];
    const response = createMockResponse(['event: token\ndata: not-json\n\n']);

    await parseSseStream(response, (event) => events.push(event));

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ event: 'token', data: 'not-json' });
  });
});
