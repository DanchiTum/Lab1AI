import { appendFileSync, mkdirSync, realpathSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import { z } from 'zod';

export type ToolOutcome = 'ok' | 'error' | 'denied';

export interface AgentTool {
  readonly name: string;
  readonly description: string;
  readonly jsonSchema: Record<string, unknown>;
  run(input: unknown): Promise<{ readonly outcome: ToolOutcome; readonly content: string }>;
}

export interface LogEntry {
  readonly ts: string;
  readonly tool: string;
  readonly input: unknown;
  readonly result: ToolOutcome;
  readonly session: string;
  readonly source: 'agent-loop';
}

class DeniedError extends Error {}

const MAX_CHARS = 20_000;
const HIDDEN = new Set(['node_modules', '.git', '.next']);
const SECRET_FILE = /^\.env(?:\..+)?$/i;

function isHiddenPart(part: string): boolean {
  return HIDDEN.has(part.toLowerCase());
}

function isSecretPart(part: string): boolean {
  return SECRET_FILE.test(part) && part.toLowerCase() !== '.env.example';
}

function assertSafeRelativePath(relative: string): void {
  const parts = relative.split(/[\\/]+/).filter(Boolean);
  if (parts.some(isHiddenPart)) {
    throw new DeniedError(`службовий шлях недоступний: ${relative}`);
  }
  if (parts.some(isSecretPart)) {
    throw new DeniedError(`секрети агент не читає: ${relative}`);
  }
}

export function resolveInside(root: string, relative: string): string {
  assertSafeRelativePath(relative);
  const rootReal = realpathSync.native(path.resolve(root));
  const absolute = path.resolve(rootReal, relative);
  const lexicalRelative = path.relative(rootReal, absolute);
  if (
    lexicalRelative === '..'
    || lexicalRelative.startsWith(`..${path.sep}`)
    || path.isAbsolute(lexicalRelative)
  ) {
    throw new DeniedError(`шлях поза репозиторієм: ${relative}`);
  }

  let real: string;
  try {
    real = realpathSync.native(absolute);
  } catch {
    throw new DeniedError(`шлях не існує або недоступний: ${relative}`);
  }
  const realRelative = path.relative(rootReal, real);
  if (
    realRelative === '..'
    || realRelative.startsWith(`..${path.sep}`)
    || path.isAbsolute(realRelative)
  ) {
    throw new DeniedError(`символічне посилання виходить за межі репозиторію: ${relative}`);
  }
  return absolute;
}

function defineTool<S extends z.ZodType>(
  name: string,
  description: string,
  schema: S,
  execute: (args: z.output<S>) => Promise<string>,
): AgentTool {
  const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(schema) };
  delete jsonSchema.$schema;
  return {
    name,
    description,
    jsonSchema,
    async run(input) {
      const parsed = schema.safeParse(input);
      if (!parsed.success) {
        return {
          outcome: 'error',
          content: `Невалідні аргументи ${name}:\n${z.prettifyError(parsed.error)}`,
        };
      }
      try {
        return { outcome: 'ok', content: await execute(parsed.data) };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          outcome: error instanceof DeniedError ? 'denied' : 'error',
          content: message,
        };
      }
    },
  };
}

const PathArgs = z.strictObject({
  path: z.string().min(1).describe('відносний шлях від кореня репозиторію'),
});

export function createTools(root: string): readonly AgentTool[] {
  return [
    defineTool(
      'list_files',
      'Показати файли й теки за відносним шляхом ("." — корінь). Теки мають "/" у кінці.',
      PathArgs,
      async (args) => {
        const entries = await readdir(resolveInside(root, args.path), { withFileTypes: true });
        return entries
          .filter((entry) => !isHiddenPart(entry.name))
          .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name))
          .sort()
          .join('\n');
      },
    ),
    defineTool(
      'read_file',
      'Прочитати текстовий файл за відносним шляхом.',
      PathArgs,
      async (args) => {
        const text = await readFile(resolveInside(root, args.path), 'utf8');
        return text.length <= MAX_CHARS
          ? text
          : `${text.slice(0, MAX_CHARS)}\n… обрізано, у файлі ${text.length} символів`;
      },
    ),
  ];
}

function redactLogInput(value: unknown, key?: string): unknown {
  if (key !== undefined && /(?:secret|token|password|api.?key|content|text|value)/i.test(key)) {
    return '[redacted]';
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactLogInput(item));
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([entryKey, entryValue]) => [
        entryKey,
        redactLogInput(entryValue, entryKey),
      ]),
    );
  }
  return value;
}

export function jsonlLogger(file: string): (entry: LogEntry) => void {
  return (entry) => {
    mkdirSync(path.dirname(file), { recursive: true });
    const safeEntry: LogEntry = { ...entry, input: redactLogInput(entry.input) };
    appendFileSync(file, `${JSON.stringify(safeEntry)}\n`, 'utf8');
  };
}
