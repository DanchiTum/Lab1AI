import { z } from 'zod';

import { addUsage, ZERO_USAGE, type Usage } from '../cost';
import type { AgentTool, LogEntry, ToolOutcome } from './tools';

export interface ToolCall {
  readonly id: string;
  readonly name: string;
  readonly input: unknown;
  readonly raw?: unknown;
}

export interface ToolResult {
  readonly call: ToolCall;
  readonly outcome: ToolOutcome;
  readonly content: string;
}

export type Message =
  | { readonly role: 'user'; readonly text: string }
  | { readonly role: 'assistant'; readonly text: string; readonly calls: readonly ToolCall[] }
  | { readonly role: 'tool'; readonly results: readonly ToolResult[] };

export interface ModelTurn {
  readonly text: string;
  readonly calls: readonly ToolCall[];
  readonly usage: Usage;
}

export type Model = (
  system: string,
  messages: readonly Message[],
  tools: readonly AgentTool[],
) => Promise<ModelTurn>;

export interface LoopOptions<T> {
  readonly model: Model;
  readonly tools: readonly AgentTool[];
  readonly system: string;
  readonly task: string;
  readonly output: z.ZodType<T>;
  readonly maxSteps: number;
  readonly tokenBudget: number;
  readonly session: string;
  readonly log: (entry: LogEntry) => void;
}

export type LoopResult<T> =
  | { readonly stop: 'done'; readonly output: T; readonly steps: number; readonly usage: Usage }
  | { readonly stop: 'max-steps' | 'token-budget'; readonly steps: number; readonly usage: Usage };

export function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end < start) {
    return undefined;
  }
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

export async function runAgentLoop<T>(options: LoopOptions<T>): Promise<LoopResult<T>> {
  const messages: Message[] = [{ role: 'user', text: options.task }];
  let usage = ZERO_USAGE;

  for (let step = 1; step <= options.maxSteps; step += 1) {
    if (usage.inputTokens + usage.outputTokens >= options.tokenBudget) {
      return { stop: 'token-budget', steps: step - 1, usage };
    }

    const turn = await options.model(options.system, messages, options.tools);
    usage = addUsage(usage, turn.usage);
    messages.push({ role: 'assistant', text: turn.text, calls: turn.calls });

    if (turn.calls.length === 0) {
      const parsed = options.output.safeParse(extractJson(turn.text));
      if (parsed.success) {
        return { stop: 'done', output: parsed.data, steps: step, usage };
      }
      messages.push({
        role: 'user',
        text: `Відповідь не пройшла схему:\n${z.prettifyError(parsed.error)}\nПоверни лише JSON за схемою.`,
      });
      continue;
    }

    const results: ToolResult[] = [];
    for (const call of turn.calls) {
      const tool = options.tools.find((candidate) => candidate.name === call.name);
      const result = tool === undefined
        ? { outcome: 'error' as const, content: `Невідомий інструмент: ${call.name}` }
        : await tool.run(call.input);
      options.log({
        ts: new Date().toISOString(),
        tool: call.name,
        input: call.input,
        result: result.outcome,
        session: options.session,
        source: 'agent-loop',
      });
      results.push({ call, outcome: result.outcome, content: result.content });
    }
    messages.push({ role: 'tool', results });
  }

  return { stop: 'max-steps', steps: options.maxSteps, usage };
}
