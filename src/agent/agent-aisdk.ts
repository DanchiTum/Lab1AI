import { realpathSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import path from 'node:path';

import {
  Output,
  ToolLoopAgent,
  isStepCount,
  tool,
  type LanguageModel,
  type ModelMessage,
  type ToolApprovalResponse,
} from 'ai';
import { google } from '@ai-sdk/google';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createOllama } from 'ollama-ai-provider-v2';
import { z } from 'zod';

import { addUsage, ZERO_USAGE, type Usage } from '../cost';
import { CATALOG, MODELS } from '../models';

const MAX_FILE_CHARS = 20_000;
const HIDDEN_PARTS = new Set(['node_modules', '.git', '.next']);
const SECRET_FILE = /^\.env(?:\..+)?$/i;

export interface FileOps {
  list(dir: string): Promise<string[]>;
  read(path: string): Promise<string>;
  write(path: string, content: string): Promise<void>;
}

export interface NodeFileSystem {
  list(dir: string): Promise<string[]>;
  read(path: string): Promise<string>;
  write(path: string, content: string): Promise<void>;
}

class FileAccessError extends Error {}

function assertSafeRelativePath(root: string, relative: string): string {
  if (path.isAbsolute(relative)) {
    throw new FileAccessError(`абсолютний шлях недоступний: ${relative}`);
  }
  const parts = relative.split(/[\\/]+/).filter(Boolean);
  if (parts.some((part) => HIDDEN_PARTS.has(part.toLowerCase()))) {
    throw new FileAccessError(`службовий шлях недоступний: ${relative}`);
  }
  if (parts.some((part) => SECRET_FILE.test(part) && part.toLowerCase() !== '.env.example')) {
    throw new FileAccessError(`секрети агент не читає: ${relative}`);
  }

  const rootReal = realpathSync.native(path.resolve(root));
  const absolute = path.resolve(rootReal, relative);
  const lexicalRelative = path.relative(rootReal, absolute);
  if (
    lexicalRelative === '..'
    || lexicalRelative.startsWith(`..${path.sep}`)
    || path.isAbsolute(lexicalRelative)
  ) {
    throw new FileAccessError(`шлях поза репозиторієм: ${relative}`);
  }

  if (absolute !== rootReal) {
    const parent = path.dirname(absolute);
    const realParent = realpathSync.native(parent);
    const parentRelative = path.relative(rootReal, realParent);
    if (
      parentRelative === '..'
      || parentRelative.startsWith(`..${path.sep}`)
      || path.isAbsolute(parentRelative)
    ) {
      throw new FileAccessError(`символічне посилання виходить за межі репозиторію: ${relative}`);
    }
  }
  try {
    const realTarget = realpathSync.native(absolute);
    const targetRelative = path.relative(rootReal, realTarget);
    if (
      targetRelative === '..'
      || targetRelative.startsWith(`..${path.sep}`)
      || path.isAbsolute(targetRelative)
    ) {
      throw new FileAccessError(`символічне посилання виходить за межі репозиторію: ${relative}`);
    }
  } catch (error) {
    if (error instanceof FileAccessError) {
      throw error;
    }
    // A new file is safe when its already-validated parent is inside root.
  }
  return absolute;
}

export function createFileOps(root: string): FileOps {
  return {
    async list(dir) {
      const entries = await readdir(assertSafeRelativePath(root, dir), { withFileTypes: true });
      return entries
        .filter((entry) => !HIDDEN_PARTS.has(entry.name.toLowerCase()))
        .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name))
        .sort();
    },
    async read(relative) {
      const text = await readFile(assertSafeRelativePath(root, relative), 'utf8');
      return text.length <= MAX_FILE_CHARS
        ? text
        : `${text.slice(0, MAX_FILE_CHARS)}\n… обрізано, у файлі ${text.length} символів`;
    },
    async write(relative, content) {
      await writeFile(assertSafeRelativePath(root, relative), content, 'utf8');
    },
  };
}

function guardedFileOps(root: string, fs: FileOps): FileOps {
  return {
    list: async (dir) => {
      assertSafeRelativePath(root, dir);
      return fs.list(dir);
    },
    read: async (filePath) => {
      assertSafeRelativePath(root, filePath);
      return fs.read(filePath);
    },
    write: async (filePath, content) => {
      assertSafeRelativePath(root, filePath);
      return fs.write(filePath, content);
    },
  };
}

export function pickModel(): LanguageModel {
  const local = MODELS.local;
  if (process.env.LLM_PROVIDER === 'ollama') {
    return createOllama({ baseURL: `${local.baseUrl ?? 'http://localhost:11434'}/api` })(local.id);
  }
  if (process.env.LLM_PROVIDER === 'openai-compatible') {
    return createOpenAICompatible({
      name: 'ollama',
      baseURL: `${local.baseUrl ?? 'http://localhost:11434'}/v1`,
      apiKey: 'ollama',
    })(local.id);
  }
  return google(CATALOG['gemini-3.8-flash'].id);
}

export const Report = z.strictObject({
  summary: z.string(),
  written: z.array(z.string()),
});

export function createAgent(
  model: LanguageModel,
  fs: FileOps,
  maxSteps = 5,
  root = process.cwd(),
) {
  const safeFs = guardedFileOps(root, fs);
  return new ToolLoopAgent({
    model,
    instructions: 'Ти файловий асистент. Якщо запис відхилено, не повторюй його.',
    tools: {
      list_files: tool({
        description: 'Показати файли у теці без змін.',
        inputSchema: z.strictObject({ dir: z.string().min(1) }),
        execute: async ({ dir }) => safeFs.list(dir),
      }),
      read_file: tool({
        description: 'Прочитати текстовий файл без змін.',
        inputSchema: z.strictObject({ path: z.string().min(1) }),
        execute: async ({ path: filePath }) => safeFs.read(filePath),
      }),
      write_file: tool({
        description: 'Записати файл. Операція перезаписує вміст і потребує підтвердження.',
        inputSchema: z.strictObject({
          path: z.string().min(1),
          content: z.string(),
        }),
        execute: async ({ path: filePath, content }) => {
          await safeFs.write(filePath, content);
          return { ok: true, path: filePath };
        },
      }),
    },
    toolApproval: { write_file: 'user-approval' },
    stopWhen: isStepCount(maxSteps),
    output: Output.object({ schema: Report }),
  });
}

export type Ask = (toolName: string, input: unknown) => Promise<boolean>;

export async function runWithApproval(
  agent: ReturnType<typeof createAgent>,
  prompt: string,
  ask: Ask,
) {
  const messages: ModelMessage[] = [{ role: 'user', content: prompt }];
  const first = await agent.generate({ messages });
  const approvals: ToolApprovalResponse[] = [];

  for (const part of first.content) {
    if (part.type === 'tool-approval-request' && !part.isAutomatic) {
      const approved = await ask(part.toolCall.toolName, part.toolCall.input);
      approvals.push({
        type: 'tool-approval-response',
        approvalId: part.approvalId,
        approved,
      });
    }
  }

  const second = approvals.length > 0
    ? await agent.generate({
      messages: [
        ...messages,
        ...first.responseMessages,
        { role: 'tool', content: approvals },
      ],
    })
    : undefined;
  const steps = [...first.steps, ...(second?.steps ?? [])];
  const usage = steps.reduce<Usage>(
    (total, step) => addUsage(total, {
      inputTokens: step.usage.inputTokens ?? 0,
      cachedTokens: 0,
      outputTokens: step.usage.outputTokens ?? 0,
    }),
    ZERO_USAGE,
  );
  return {
    first,
    final: second ?? first,
    approvals,
    steps,
    usage,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
  };
}

if (process.argv[1]?.endsWith('agent-aisdk.ts')) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const agent = createAgent(pickModel(), createFileOps(process.cwd()));
  const prompt = process.argv[2] ?? 'Перевір структуру проєкту та запропонуй безпечну зміну.';
  const run = await runWithApproval(agent, prompt, async (toolName, input) => (
    (await rl.question(`Дозволити ${toolName} ${JSON.stringify(input)}? (y/n) `)).trim() === 'y'
  ));
  rl.close();
  try {
    console.log(run.final.output);
  } catch {
    console.log('Структурованого виходу немає: агент зупинився на ліміті кроків.');
  }
  console.log({
    inputTokens: run.inputTokens,
    outputTokens: run.outputTokens,
    steps: run.steps,
  });
}
