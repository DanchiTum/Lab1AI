import { readFile } from 'node:fs/promises';

import {
  COST_TABLE_HEADER,
  costTableRow,
  errorPct,
  fromGeminiUsage,
  fromMessagesUsage,
  languageMultiplier,
  priceUsd,
  withinTolerance,
  type GeminiUsage,
  type MessagesUsage,
  type Usage,
} from '../src/cost';
import { CATALOG, MODELS, type ModelSpec } from '../src/models';

const GEMINI = CATALOG['gemini-3.8-flash'];
const LOCAL = MODELS.local;
const QUESTION = 'Одним реченням: що перевіряє scripts/doctor.ts?';
const STABLE_PREFIX = Array.from(
  { length: 4_096 },
  (_, index) => `Стабільний контекст навчального проєкту, рядок ${index + 1}.`,
).join('\n');
const GEMINI_SYSTEM = `Ти рецензент коду. ${STABLE_PREFIX}`;
const LOCAL_SYSTEM = GEMINI_SYSTEM.slice(0, 6_000);

interface HttpResult {
  readonly json: unknown;
  readonly ms: number;
}

async function post(
  url: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<HttpResult> {
  const started = performance.now();
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  const ms = performance.now() - started;
  if (!response.ok) {
    throw new Error(`${url} -> HTTP ${response.status}: ${text.slice(0, 500)}`);
  }
  return { json: JSON.parse(text), ms };
}

function gemini(
  method: 'countTokens' | 'generateContent',
  body: unknown,
): Promise<HttpResult> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error('GEMINI_API_KEY не задано');
  }
  return post(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI.id}:${method}`,
    { 'x-goog-api-key': key },
    body,
  );
}

function report(
  run: string,
  spec: ModelSpec,
  usage: Usage,
  ms: number,
  estimatedInput?: number,
  actualUsd = 0,
): void {
  console.log(costTableRow({
    run,
    provider: spec.provider,
    model: spec.id,
    usage,
    actualUsd,
    listUsd: priceUsd(spec, usage),
    latencyMs: ms,
    date: new Date().toISOString().slice(0, 10),
    ...(estimatedInput === undefined ? {} : { estimatedInput }),
  }));
  if (estimatedInput !== undefined) {
    const verdict = withinTolerance(estimatedInput, usage.inputTokens) ? 'у межах 10%' : 'ПОНАД 10%';
    console.log(
      `Оцінка ${estimatedInput} vs факт ${usage.inputTokens}: `
      + `${errorPct(estimatedInput, usage.inputTokens).toFixed(1)}% — ${verdict}`,
    );
  }
}

async function measureGemini(): Promise<void> {
  const request = {
    contents: [{ role: 'user', parts: [{ text: QUESTION }] }],
    systemInstruction: { parts: [{ text: GEMINI_SYSTEM }] },
  };
  const counted = await gemini('countTokens', {
    generateContentRequest: {
      model: `models/${GEMINI.id}`,
      ...request,
    },
  });
  const estimatedInput = (counted.json as { totalTokens: number }).totalTokens;
  console.log(COST_TABLE_HEADER);
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const result = await gemini('generateContent', request);
    const raw = (result.json as { usageMetadata?: GeminiUsage }).usageMetadata;
    if (raw === undefined) {
      throw new Error('Gemini generateContent не повернув usageMetadata');
    }
    console.log(`usageMetadata: ${JSON.stringify(raw)}`);
    const usage = fromGeminiUsage(raw);
    report(`gemini-${attempt}`, GEMINI, usage, result.ms, estimatedInput);
    if (attempt >= 2 && usage.cachedTokens > 0) {
      break;
    }
  }
}

async function ollamaMessages(
  system: string | undefined,
  content: string,
  maxTokens: number,
): Promise<{ raw: MessagesUsage; ms: number }> {
  const result = await post(`${LOCAL.baseUrl ?? 'http://localhost:11434'}/v1/messages`, {}, {
    model: 'qwen3:4b',
    max_tokens: maxTokens,
    ...(system === undefined ? {} : { system }),
    messages: [{ role: 'user', content }],
  });
  const raw = (result.json as { usage?: MessagesUsage }).usage;
  if (raw === undefined) {
    throw new Error('Ollama /v1/messages не повернув usage');
  }
  return { raw, ms: result.ms };
}

async function measureOllama(): Promise<void> {
  console.log(COST_TABLE_HEADER);
  for (const run of ['ollama-1', 'ollama-2']) {
    const result = await ollamaMessages(LOCAL_SYSTEM, QUESTION, 64);
    console.log(`usage: ${JSON.stringify(result.raw)}`);
    report(run, LOCAL, fromMessagesUsage(result.raw), result.ms);
  }
}

function languageBlock(markdown: string, tag: 'ua' | 'en'): string {
  const startMarker = `<!-- ${tag}:start -->`;
  const endMarker = `<!-- ${tag}:end -->`;
  const start = markdown.indexOf(startMarker);
  const end = start === -1 ? -1 : markdown.indexOf(endMarker, start + startMarker.length);
  const text = end === -1
    ? ''
    : markdown.slice(start + startMarker.length, end).trim();
  if (text === '') {
    throw new Error(`У cost.md немає непорожнього блоку ${tag}`);
  }
  return text;
}

async function measureLang(costMdPath: string): Promise<void> {
  const markdown = (await readFile(costMdPath, 'utf8')).replaceAll('\r\n', '\n');
  const ua = languageBlock(markdown, 'ua');
  const en = languageBlock(markdown, 'en');
  if (process.env.GEMINI_API_KEY) {
    const count = async (text: string): Promise<number> => {
      const result = await gemini('countTokens', {
        contents: [{ role: 'user', parts: [{ text }] }],
      });
      return (result.json as { totalTokens: number }).totalTokens;
    };
    const uaTokens = await count(ua);
    const enTokens = await count(en);
    console.log(`google ${GEMINI.id}: ${languageMultiplier(uaTokens, enTokens).toFixed(2)}`);
  }

  const templateTokens = fromMessagesUsage((await ollamaMessages(undefined, '.', 1)).raw).inputTokens;
  const uaTokens = fromMessagesUsage((await ollamaMessages(undefined, ua, 1)).raw).inputTokens - templateTokens;
  const enTokens = fromMessagesUsage((await ollamaMessages(undefined, en, 1)).raw).inputTokens - templateTokens;
  console.log(
    `ollama ${LOCAL.id}: ${languageMultiplier(uaTokens, enTokens).toFixed(2)} `
    + `(ua ${uaTokens} / en ${enTokens}, шаблон ${templateTokens})`,
  );
}

const [mode, costMdPath] = process.argv.slice(2);
if (mode === 'gemini') {
  await measureGemini();
} else if (mode === 'ollama') {
  await measureOllama();
} else if (mode === 'lang' && costMdPath !== undefined) {
  await measureLang(costMdPath);
} else {
  console.error('Використання: npx tsx scripts/measure-cost.ts gemini | ollama | lang docs/lab1/cost.md');
  process.exitCode = 1;
}
