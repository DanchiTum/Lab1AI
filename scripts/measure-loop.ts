import { z } from 'zod';

import { chatCompletionsModel, messagesModel } from '../src/agent/adapters';
import { runAgentLoop, type Model } from '../src/agent/agent-loop';
import { createTools, jsonlLogger } from '../src/agent/tools';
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

function pick(kind: string): { model: Model; spec: ModelSpec; form: string } {
  if (kind === 'gemini') {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      throw new Error('GEMINI_API_KEY не задано');
    }
    const spec = CATALOG['gemini-3.8-flash'];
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
  throw new Error(`Невідомий режим «${kind}». Дозволені: ollama-messages, gemini, ollama-chat`);
}

const [kind = 'ollama-messages', runsArg = '1'] = process.argv.slice(2);
const runs = Number(runsArg);
if (!Number.isInteger(runs) || runs < 1) {
  throw new Error('Кількість прогонів має бути додатним цілим числом');
}

const { model, spec, form } = pick(kind);
const tools = createTools(process.cwd());
const log = jsonlLogger('.agent-log/agent-loop.jsonl');
let valid = 0;
let firstOutput: unknown;

console.log('| # | провайдер | форма API | модель | зупинка | кроки | вхідні | кешовані | вихідні | $ фактично | $ за прайсом | затримка, мс | session |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');

for (let index = 1; index <= runs; index += 1) {
  const session = `agent-loop-${kind}-${new Date().toISOString().replace(/[:.]/g, '-')}-${index}`;
  const started = performance.now();
  try {
    const result = await runAgentLoop({
      model,
      tools,
      system: SYSTEM,
      task: TASK,
      output: Proposal,
      maxSteps: 12,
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
if (firstOutput !== undefined) {
  console.log(JSON.stringify(firstOutput, null, 2));
}
