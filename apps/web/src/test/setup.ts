import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { fakeSockets } from './fakeSocket.ts';

// Lazy routes (the dashboard, phone views) load on first use, which can take
// over a second when every workspace runs its tests at once. Allow for that
// in findBy*/waitFor instead of failing on the cold start.
configure({ asyncUtilTimeout: 5000 });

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
