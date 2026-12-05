import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const SECRET_ENV_FILE = /\.env(?:\.[a-z0-9_-]+)*/gi;
const PROCESS_ENV_REFERENCE = /process\s*(?:\.\s*env|\[\s*['"]env['"]\s*\])(?:\s*\.\s*[a-z_$][\w$]*)?/gi;

function containsSecretEnvFile(value) {
  if (typeof value !== 'string') {
    return false;
  }

  const withoutProcessEnv = value.replace(PROCESS_ENV_REFERENCE, 'process_env');
  const matches = withoutProcessEnv.match(SECRET_ENV_FILE);

  return matches?.some((match) => match.toLowerCase() !== '.env.example') ?? false;
}

function containsSecretReference(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) {
    return false;
  }

  if (typeof value === 'string') {
    return containsSecretEnvFile(value);
  }

  if (Array.isArray(value)) {
    return value.some((item) => containsSecretReference(item, depth + 1));
  }

  if (typeof value === 'object') {
    return Object.values(value).some((item) => containsSecretReference(item, depth + 1));
  }

  return false;
}

export const GuardEnv = async ({ directory }) => {
  const logDirectory = path.join(directory ?? process.cwd(), '.agent-log');
  const logPath = path.join(logDirectory, 'opencode.jsonl');

  const logDenied = (tool, sessionID) => {
    mkdirSync(logDirectory, { recursive: true });
    appendFileSync(
      logPath,
      `${JSON.stringify({
        ts: new Date().toISOString(),
        tool: typeof tool === 'string' ? tool : 'unknown',
        input: { reason: 'secret environment file reference' },
        result: 'denied',
        session: typeof sessionID === 'string' ? sessionID : 'unknown',
        source: 'opencode',
      })}\n`,
      { encoding: 'utf8' },
    );
  };

  return {
    'tool.execute.before': async (input, output) => {
      const args = output?.args ?? input?.args ?? input?.toolArgs;
      if (!containsSecretReference(args)) {
        return;
      }

      logDenied(input?.tool, input?.sessionID ?? input?.sessionId);
      throw new Error('Access to secret .env files is blocked by policy.');
    },
  };
};
