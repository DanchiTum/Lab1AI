import { after } from 'next/server';
import { Output, ToolLoopAgent, isStepCount, tool } from 'ai';
import { google } from '@ai-sdk/google';
import { z } from 'zod';

import { AgentRequest, AgentResponse } from '../../../src/agent-api';
import { CATALOG } from '../../../src/models';
import { langfuseSpanProcessor } from '../../../src/otel/langfuse';

export const maxDuration = 60;

const agent = new ToolLoopAgent({
  model: google(CATALOG['gemini-3.8-flash'].id),
  instructions: 'Відповідай коротко українською. Для поточного часу використовуй getTime.',
  tools: {
    getTime: tool({
      description: 'Повертає поточний час сервера у форматі ISO 8601.',
      inputSchema: z.strictObject({}),
      execute: async () => new Date().toISOString(),
    }),
  },
  stopWhen: isStepCount(3),
  telemetry: { functionId: 'lab01-agent' },
});

export async function POST(request: Request): Promise<Response> {
  after(() => langfuseSpanProcessor.forceFlush());

  try {
    const body: unknown = await request.json();
    const input = AgentRequest.parse(body);
    const result = await agent.generate({
      prompt: input.prompt,
    });

    return Response.json(AgentResponse.parse({
      text: result.text,
      usage: result.usage,
    }));
  } catch (error) {
    const isInvalidRequest = error instanceof z.ZodError
      || error instanceof SyntaxError;
    return Response.json(
      { error: isInvalidRequest ? 'Некоректний запит.' : 'Не вдалося виконати запит.' },
      { status: isInvalidRequest ? 400 : 500 },
    );
  }
}
