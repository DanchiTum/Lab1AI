import { mkdirSync, mkdtempSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { chatCompletionsModel, messagesModel, type Fetch } from '../src/agent/adapters';
import { runAgentLoop, type Message, type Model, type ModelTurn } from '../src/agent/agent-loop';
import { createTools, resolveInside, type LogEntry } from '../src/agent/tools';

beforeEach(() => {
  vi.stubGlobal('fetch', () => Promise.reject(new Error('мережа в тестах заборонена')));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const root = mkdtempSync(path.join(tmpdir(), 'lab1-loop-'));
mkdirSync(path.join(root, 'src'));
writeFileSync(path.join(root, 'src', 'health.ts'), 'export const HealthResponse = {};\n');
writeFileSync(path.join(root, '.env.local'), 'GEMINI_API_KEY=не-читати\n');
writeFileSync(path.join(root, '.env.example'), 'GEMINI_API_KEY=\n');
const outside = mkdtempSync(path.join(tmpdir(), 'lab1-outside-'));
writeFileSync(path.join(outside, 'secret.txt'), 'outside\n');
try {
  symlinkSync(path.join(outside, 'secret.txt'), path.join(root, 'outside-link.txt'));
} catch {
  // Symlink tests are skipped on systems where the current user cannot create them.
}
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

const tools = createTools(root);
const Answer = z.strictObject({ summary: z.string(), files: z.array(z.string()) });
const usage = (input: number, output: number) => ({
  inputTokens: input,
  cachedTokens: 0,
  outputTokens: output,
});
const callTool = (name: string, input: unknown, tokens = usage(10, 5)): ModelTurn => ({
  text: '',
  calls: [{ id: `c-${name}`, name, input }],
  usage: tokens,
});
const answer = (text: string, tokens = usage(10, 5)): ModelTurn => ({
  text,
  calls: [],
  usage: tokens,
});

function fakeModel(...turns: ModelTurn[]): { model: Model; seen: Message[][] } {
  const seen: Message[][] = [];
  const model: Model = async (_system, messages) => {
    seen.push([...messages]);
    return turns[Math.min(seen.length, turns.length) - 1] ?? answer('');
  };
  return { model, seen };
}

function run(model: Model, maxSteps: number, tokenBudget: number) {
  const log: LogEntry[] = [];
  const result = runAgentLoop({
    model,
    tools,
    system: 'тест',
    task: 'задача',
    output: Answer,
    maxSteps,
    tokenBudget,
    session: 's1',
    log: (entry) => log.push(entry),
  });
  return { result, log };
}

describe('runAgentLoop', () => {
  it('зупиняється на max-steps', async () => {
    const { model, seen } = fakeModel(callTool('list_files', { path: '.' }));
    const { result, log } = run(model, 3, 1_000_000);
    const actual = await result;
    expect(actual.stop).toBe('max-steps');
    expect(actual.steps).toBe(3);
    expect(seen).toHaveLength(3);
    expect(log).toHaveLength(3);
  });

  it('зупиняється на token-budget до нового виклику моделі', async () => {
    const { model, seen } = fakeModel(callTool('list_files', { path: '.' }, usage(400, 100)));
    const actual = await run(model, 1_000, 1_200).result;
    expect(actual.stop).toBe('token-budget');
    expect(seen).toHaveLength(3);
    expect(actual.steps).toBe(3);
    expect(actual.usage.inputTokens + actual.usage.outputTokens).toBe(1_500);
  });

  it('приймає валідний структурований JSON', async () => {
    const { model } = fakeModel(answer('```json\n{"summary":"ok","files":[]}\n```'));
    const actual = await run(model, 5, 10_000).result;
    expect(actual).toMatchObject({ stop: 'done', output: { summary: 'ok', files: [] } });
  });

  it('повторює спробу після невалідної схеми', async () => {
    const { model, seen } = fakeModel(answer('{"summary":42}'), answer('{"summary":"ok","files":[]}'));
    const actual = await run(model, 5, 10_000).result;
    expect(actual.stop).toBe('done');
    expect(actual.steps).toBe(2);
    expect(seen[1]?.at(-1)).toMatchObject({ role: 'user' });
  });

  it('викликає інструменти й накопичує usage', async () => {
    const { model } = fakeModel(
      callTool('read_file', { path: 'src/health.ts' }, usage(10, 5)),
      answer('{"summary":"ok","files":[]}', usage(20, 7)),
    );
    const { result, log } = run(model, 5, 10_000);
    const actual = await result;
    expect(actual.stop).toBe('done');
    expect(actual.usage).toEqual({ inputTokens: 30, cachedTokens: 0, outputTokens: 12 });
    expect(log[0]).toMatchObject({ tool: 'read_file', result: 'ok' });
  });

  it('відхиляє невалідні аргументи й не виконує інструмент', async () => {
    const { model, seen } = fakeModel(
      callTool('read_file', { path: 42 }),
      answer('{"summary":"ok","files":[]}'),
    );
    const { result, log } = run(model, 5, 10_000);
    expect((await result).stop).toBe('done');
    expect(log[0]).toMatchObject({ tool: 'read_file', result: 'error' });
    expect(seen[1]?.at(-1)).toMatchObject({ role: 'tool' });
  });
});

describe('захист файлових інструментів', () => {
  it('блокує секрети, службові теки та вихід за межі кореня', async () => {
    const readFileTool = tools.find((tool) => tool.name === 'read_file');
    await expect(readFileTool?.run({ path: '.env.local' })).resolves.toMatchObject({ outcome: 'denied' });
    await expect(readFileTool?.run({ path: '../outside.txt' })).resolves.toMatchObject({ outcome: 'denied' });
    await expect(readFileTool?.run({ path: '.git/config' })).resolves.toMatchObject({ outcome: 'denied' });
    await expect(readFileTool?.run({ path: '.env.example' })).resolves.toMatchObject({ outcome: 'ok' });
  });

  it('забороняє symlink за межі репозиторію та має strict JSON Schema', async () => {
    const readFileTool = tools.find((tool) => tool.name === 'read_file');
    expect(readFileTool?.jsonSchema).toMatchObject({
      additionalProperties: false,
      required: ['path'],
    });
    await expect(readFileTool?.run({ path: 'src/health.ts', extra: true })).resolves.toMatchObject({
      outcome: 'error',
    });
    if (resolveInside(root, '.') !== path.resolve(root)) {
      expect(() => resolveInside(root, '.')).not.toThrow();
    }
    await expect(readFileTool?.run({ path: 'outside-link.txt' })).resolves.toMatchObject({
      outcome: 'denied',
    });
  });
});

function fakeFetch(responseBody: unknown, status = 200) {
  const requests: { url: string; headers: HeadersInit | undefined; body: Record<string, unknown> }[] = [];
  const send: Fetch = async (url, init) => {
    requests.push({
      url,
      headers: init.headers,
      body: JSON.parse(String(init.body)) as Record<string, unknown>,
    });
    return new Response(JSON.stringify(responseBody), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { send, requests };
}

describe('адаптери без мережі', () => {
  const readCall = { id: 'toolu_1', name: 'read_file', input: { path: 'src/health.ts' } };
  const history: Message[] = [
    { role: 'user', text: 'задача' },
    { role: 'assistant', text: '', calls: [readCall] },
    { role: 'tool', results: [{ call: readCall, outcome: 'denied', content: 'ні' }] },
  ];

  it('Messages перетворює tools, tool_result і usage', async () => {
    const { send, requests } = fakeFetch({
      content: [
        { type: 'text', text: 'дивлюсь' },
        { type: 'tool_use', id: 'toolu_2', name: 'list_files', input: { path: 'app' } },
      ],
      usage: { input_tokens: 20, cache_read_input_tokens: 980, output_tokens: 7 },
    });
    const model = messagesModel({
      url: 'http://localhost:11434/v1/messages',
      model: 'qwen3:4b',
      fetch: send,
    });
    const turn = await model('система', history, tools);
    expect(requests[0]?.body).toMatchObject({ model: 'qwen3:4b', system: 'система' });
    expect(requests[0]?.body.tools).toContainEqual(
      expect.objectContaining({ name: 'read_file', input_schema: expect.objectContaining({ additionalProperties: false }) }),
    );
    expect(turn.calls[0]).toMatchObject({ id: 'toolu_2', name: 'list_files' });
    expect(turn.calls[0]?.raw).toMatchObject({ type: 'tool_use' });
    expect(turn.usage).toEqual({ inputTokens: 1_000, cachedTokens: 980, outputTokens: 7 });
  });

  it('Chat Completions зберігає сирий tool call і перетворює tool result', async () => {
    const rawCall = {
      id: 'call_9',
      type: 'function',
      function: { name: 'read_file', arguments: '{"path":"AGENTS.md"}' },
      thought_signature: 'opaque-gemini-field',
    };
    const { send, requests } = fakeFetch({
      choices: [{ message: { content: null, tool_calls: [rawCall] } }],
      usage: { prompt_tokens: 1_000, completion_tokens: 12, prompt_tokens_details: { cached_tokens: 900 } },
    });
    const model = chatCompletionsModel({
      url: 'https://example.test/v1/chat/completions',
      model: 'gemini-3.8-flash',
      headers: { authorization: 'Bearer test-key' },
      fetch: send,
    });
    const turn = await model('система', history, tools);
    expect(requests[0]?.headers).toMatchObject({ authorization: 'Bearer test-key' });
    expect(requests[0]?.body.messages).toEqual([
      { role: 'system', content: 'система' },
      { role: 'user', content: 'задача' },
      {
        role: 'assistant',
        content: null,
        tool_calls: [{
          id: 'toolu_1',
          type: 'function',
          function: { name: 'read_file', arguments: '{"path":"src/health.ts"}' },
        }],
      },
      { role: 'tool', tool_call_id: 'toolu_1', content: 'ПОМИЛКА (denied): ні' },
    ]);
    expect(turn.calls[0]?.raw).toEqual({ ...rawCall, id: 'call_9' });
    expect(turn.usage).toEqual({ inputTokens: 1_000, cachedTokens: 900, outputTokens: 12 });
  });

  it('не приховує HTTP-помилку', async () => {
    const send: Fetch = async () => new Response('RESOURCE_EXHAUSTED', { status: 429 });
    const model = chatCompletionsModel({
      url: 'https://example.test/v1/chat/completions',
      model: 'm',
      fetch: send,
    });
    await expect(model('s', history, tools)).rejects.toThrow('HTTP 429');
  });
});
