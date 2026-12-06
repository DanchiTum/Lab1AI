import { LangfuseSpanProcessor } from '@langfuse/otel';

const globalWithLangfuse = globalThis as typeof globalThis & {
  __lab01LangfuseSpanProcessor?: LangfuseSpanProcessor;
};

export const langfuseSpanProcessor = globalWithLangfuse.__lab01LangfuseSpanProcessor
  ?? (globalWithLangfuse.__lab01LangfuseSpanProcessor = new LangfuseSpanProcessor({
    exportMode: 'immediate',
  }));
