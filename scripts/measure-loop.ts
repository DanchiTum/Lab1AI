import { z } from 'zod';

import { chatCompletionsModel, messagesModel } from '../src/agent/adapters';
import { runAgentLoop, type Model } from '../src/agent/agent-loop';
import { createTools, jsonlLogger, type LogEntry } from '../src/agent/tools';
import { priceUsd } from '../src/cost';
import { CATALOG, MODELS, type ModelSpec } from '../src/models';

const Proposal = z.strictObject({
  summary: z.string().min(1),
  files: z.array(z.strictObject({
    path: z.string().min(1),
    content: z.string().min(1),
  })).min(1),
});

const SYSTEM = [
  'Ти агент кодування в цьому репозиторії (Next.js App Router, TypeScript strict, Vitest).',
  'Маєш лише інструменти читання list_files і read_file. Прочитай src/health.ts і tests/health.test.ts.',
  'Коли рішення готове, відповідай БЕЗ викликів інструментів, лише JSON:',
  '{"summary":"що зроблено","files":[{"path":"app/api/health/route.ts","content":"повний вміст файлу"}]}',
].join('\n');
const TASK = [
  'Виклич read_file для src/health.ts та tests/health.test.ts.',
  'Після цього поверни фінальний JSON із повним запропонованим вмістом app/api/health/route.ts.',
].join(' ');
const VERIFY_SYSTEM = [
  'You are a tool-using coding agent in a Next.js App Router repository.',
  'You have read-only tools list_files and read_file.',
  'Before producing the final JSON, you MUST make actual successful read_file tool calls for exactly these two files:',
  '- src/health.ts',
  '- tests/health.test.ts',
  'Do not claim that a file was read unless the tool call was actually emitted and executed.',
  'Text saying that a file was read is not a tool call. Use the tool calls first, then return only the requested JSON.',
].join('\n');
const VERIFY_TASK = [
  'First, use read_file on src/health.ts and tests/health.test.ts.',
  'Wait for the tool results and use them to propose the complete app/api/health/route.ts file.',
  'Return the final structured JSON only after both successful tool results are available.',
].join(' ');

function pick(kind: string): { model: Model; spec: ModelSpec; form: string } {
  if (kind === 'gemini') {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      throw new Error('GEMINI_API_KEY не задано');
    }
    const spec = MODELS.cheap;
    return {
      spec,
      form: 'chat-completions',
      model: chatCompletionsModel({
        url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        model: spec.id,
        headers: { authorization: `Bearer ${key}` },
      }),
    };
  }

  if (kind === 'openrouter') {
    const key = process.env.OPENROUTER_API_KEY;
    const model = process.env.OPENROUTER_MODEL;
    if (!key) {
      throw new Error('OPENROUTER_API_KEY не задано');
    }
    if (!model || !model.endsWith(':free')) {
      throw new Error('OPENROUTER_MODEL має бути моделлю із суфіксом :free');
    }
    const spec: ModelSpec = {
      id: model,
      provider: 'openai',
      inputPerMTok: 0,
      outputPerMTok: 0,
      pricingUrl: 'https://openrouter.ai/models',
    };
    return {
      spec,
      form: 'chat-completions',
      model: chatCompletionsModel({
        url: 'https://openrouter.ai/api/v1/chat/completions',
        model,
        headers: { authorization: `Bearer ${key}` },
      }),
    };
  }

  const spec = MODELS.local;
  if (kind === 'ollama-messages') {
    return {
      spec,
      form: 'messages',
      model: messagesModel({
        url: `${spec.baseUrl ?? 'http://localhost:11434'}/v1/messages`,
        model: spec.id,
        maxTokens: 2048,
      }),
    };
  }
  if (kind === 'ollama-chat') {
    return {
      spec,
      form: 'chat-completions',
      model: chatCompletionsModel({
        url: `${spec.baseUrl ?? 'http://localhost:11434'}/v1/chat/completions`,
        model: spec.id,
      }),
    };
  }
  throw new Error(`Невідомий режим «${kind}». Дозволені: ollama-messages, gemini, ollama-chat, openrouter`);
}

const args = process.argv.slice(2);
const verifyTools = args.includes('--verify-tools');
const positionalArgs = args.filter((arg) => arg !== '--verify-tools');
const [kind = 'ollama-messages', runsArg = '1'] = positionalArgs;
const runs = Number(runsArg);
if (!Number.isInteger(runs) || runs < 1) {
  throw new Error('Кількість прогонів має бути додатним цілим числом');
}

const { model, spec, form } = pick(kind);
const tools = createTools(process.cwd());
let valid = 0;
let verifiedRuns = 0;
let firstOutput: unknown;

console.log('| # | провайдер | форма API | модель | зупинка | кроки | вхідні | кешовані | вихідні | $ фактично | $ за прайсом | затримка, мс | session |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');

for (let index = 1; index <= runs; index += 1) {
  const session = `agent-loop-${kind}-${new Date().toISOString().replace(/[:.]/g, '-')}-${index}`;
  const started = performance.now();
  const persistedLog = jsonlLogger('.agent-log/agent-loop.jsonl');
  const sessionLog: LogEntry[] = [];
  const log = (entry: LogEntry): void => {
    persistedLog(entry);
    if (verifyTools) {
      sessionLog.push(entry);
    }
  };
  try {
    const result = await runAgentLoop({
      model,
      tools,
      system: verifyTools ? VERIFY_SYSTEM : SYSTEM,
      task: verifyTools ? VERIFY_TASK : TASK,
      output: Proposal,
      maxSteps: verifyTools ? 4 : 12,
      tokenBudget: 150_000,
      session,
      log,
    });
    const latency = Math.round(performance.now() - started);
    const usage = result.usage;
    console.log(
      `| ${index} | ${kind} | ${form} | ${spec.id} | ${result.stop} | ${result.steps} | `
      + `${usage.inputTokens} | ${usage.cachedTokens} | ${usage.outputTokens} | 0.000000 | `
      + `${priceUsd(spec, usage).toFixed(6)} | ${latency} | ${session} |`,
    );
    if (verifyTools) {
      const successfulReads = sessionLog.filter((entry) => {
        if (entry.tool !== 'read_file' || entry.result !== 'ok') {
          return false;
        }
        if (entry.input === null || typeof entry.input !== 'object') {
          return false;
        }
        const input = entry.input as { readonly path?: unknown };
        return input.path === 'src/health.ts' || input.path === 'tests/health.test.ts';
      });
      const verifiedPaths = new Set(
        successfulReads.map((entry) => (entry.input as { readonly path: string }).path),
      );
      const verified = verifiedPaths.has('src/health.ts')
        && verifiedPaths.has('tests/health.test.ts');
      if (verified) {
        verifiedRuns += 1;
      }
      console.log(
        `verify-tools: successful read_file calls=${successfulReads.length}; `
        + `verified=${verified}; session=${session}`,
      );
    }
    if (result.stop === 'done') {
      valid += 1;
      if (firstOutput === undefined) {
        firstOutput = result.output;
      }
    }
  } catch (error) {
    console.error(`Прогін ${index} перервано:`, error instanceof Error ? error.message : error);
    break;
  }
}

console.log(`\nВалідних структурованих виходів: ${valid} з ${runs}`);
if (verifyTools) {
  console.log(`Перевірених прогонів із двома фактичними read_file: ${verifiedRuns} з ${runs}`);
}
if (firstOutput !== undefined) {
  console.log(JSON.stringify(firstOutput, null, 2));
}
