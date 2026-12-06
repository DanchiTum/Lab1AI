import { NextResponse } from 'next/server';
import type { HealthResponse } from '@/src/health';

export function GET(): NextResponse<HealthResponse> {
  const data: HealthResponse = {
    status: 'ok',
    timestamp: new Date().toISOString(),
  };

  return NextResponse.json(data);
}