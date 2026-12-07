import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { fakeSockets } from './fakeSocket.ts';

// No real network in component tests: every socket is a FakeSocket.
vi.mock('socket.io-client', async () => {
  const { fakeIo } = await import('./fakeSocket.ts');
  return { io: fakeIo };
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  fakeSockets.length = 0;
  vi.unstubAllGlobals();
});
