import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [source = 'unknown', result = 'ok'] = process.argv.slice(2);
const event = JSON.parse(readFileSync(0, 'utf8'));
const tool = event.tool_name ?? event.toolName ?? 'unknown';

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
    return {
      files: [...patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)]
        .map((match) => match[1].trim())
        .filter(Boolean),
    };
  }

  const input = {};
  for (const key of [
    'file_path',
    'filePath',
    'path',
    'command',
    'pattern',
    'name',
    'skill',
  ]) {
    const value = args[key];
    if (typeof value === 'string') {
      input[key] = redact(value).slice(0, 200);
    }
  }
  return input;
}

const directory = join(process.env.CLAUDE_PROJECT_DIR ?? process.cwd(), '.agent-log');
mkdirSync(directory, { recursive: true });

const row = {
  ts: new Date().toISOString(),
  tool,
  input: brief(tool, event.tool_input ?? event.toolArgs),
  result,
  session: event.session_id ?? event.sessionId ?? 'unknown',
  source,
};

appendFileSync(join(directory, `${source}.jsonl`), `${JSON.stringify(row)}\n`, {
  encoding: 'utf8',
});
