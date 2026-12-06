import { describe, expect, it, vi } from 'vitest';

vi.mock('next/server', () => ({
  after: vi.fn(),
}));

import { POST } from '../app/api/agent/route';

describe('POST /api/agent', () => {
  it('відхиляє некоректний JSON-контракт без виклику моделі', async () => {
    const response = await POST(new Request('http://localhost/api/agent', {
      method: 'POST',
      body: JSON.stringify({ prompt: '' }),
      headers: { 'content-type': 'application/json' },
    }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Некоректний запит.' });
  });
});
