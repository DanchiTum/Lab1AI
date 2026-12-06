import { z } from 'zod';

export const AgentRequest = z.strictObject({
  prompt: z.string().trim().min(1).default('Котра зараз година?'),
});

export const AgentResponse = z.strictObject({
  text: z.string(),
  usage: z.unknown(),
});
