import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import { routes } from '../routes.tsx';

/** Renders the real route table at `path` with a fresh query client. */
export function renderRoute(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, ...view };
}

export type MockRequest = {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
};
type MockResponse = { status: number; body?: unknown };
type Handler = MockResponse | ((req: MockRequest) => MockResponse);

/**
 * Stubs global fetch for `/api` calls. Keys are "METHOD /path" (without
 * the /api prefix). Unmatched requests fail the test loudly with a 599.
 */
export function mockApi(handlers: Record<string, Handler>) {
  const calls: MockRequest[] = [];
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const path = url.replace(/^.*?\/api/, '');
    const method = init?.method ?? 'GET';
    const headers = Object.fromEntries(
      Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [
        k.toLowerCase(),
        v,
      ]),
    );
    const req: MockRequest = {
      method,
      path,
      headers,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(req);
    const handler = handlers[`${method} ${path}`];
    const res =
      handler === undefined
        ? { status: 599, body: { unmatched: `${method} ${path}` } }
        : typeof handler === 'function'
          ? handler(req)
          : handler;
    return new Response(res.body === undefined ? null : JSON.stringify(res.body), {
      status: res.status,
      headers: { 'content-type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}
