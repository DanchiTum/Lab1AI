import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const MAX_INPUT_LENGTH = 200;

function parseArgs(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value;
  }

  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      return { command: value };
    }
  }

  return {};
}

function redact(value) {
  return value
    .replace(
      /((?:api[_-]?key|token|secret|password|passwd|authorization|bearer)\s*[:=]\s*)(["']?)[^\s"';&|]+/gi,
      '$1$2***',
    )
    .replace(/\b([A-Z][A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD))=([^\s;&|]+)/g, '$1=***');
}

function brief(tool, rawArgs) {
  const args = parseArgs(rawArgs);

  if (tool === 'apply_patch') {
    const patch = Array.isArray(args.command)
      ? args.command.join('\n')
      : String(args.patchText ?? args.command ?? '');
    const files = [...patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)]
      .map((match) => match[1].trim())
      .filter(Boolean);
    return { files };
  }

  const input = {};
  for (const key of [
    'filePath',
    'file_path',
    'path',
    'command',
    'pattern',
    'name',
    'skill',
  ]) {
    const value = args[key];
    if (typeof value === 'string') {
      input[key] = redact(value).slice(0, MAX_INPUT_LENGTH);
    }
  }
  return input;
}

export const AgentLog = async ({ directory }) => {
  const logDirectory = path.join(directory ?? process.cwd(), '.agent-log');

  const log = (row) => {
    mkdirSync(logDirectory, { recursive: true });
    appendFileSync(
      path.join(logDirectory, 'opencode.jsonl'),
      `${JSON.stringify(row)}\n`,
      { encoding: 'utf8' },
    );
  };

  return {
    'tool.execute.after': async (input, output) => {
      const tool = input?.tool ?? 'unknown';
      const args = output?.args ?? input?.args ?? input?.toolArgs;
      log({
        ts: new Date().toISOString(),
        tool,
        input: brief(tool, args),
        result: 'ok',
        session: input?.sessionID ?? input?.sessionId ?? 'unknown',
        source: 'opencode',
      });
    },
  };
};
