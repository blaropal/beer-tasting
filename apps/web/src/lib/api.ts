import type { z } from 'zod';
import { apiErrorSchema, type ErrorCode, type ValidationIssue } from '@beer/shared';

/** A failed API call. `code` is null for network failures and unexpected responses. */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: ErrorCode | null;
  readonly issues: ValidationIssue[];

  constructor(
    status: number,
    code: ErrorCode | null,
    message: string,
    issues: ValidationIssue[] = [],
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string;
  headers?: Record<string, string>;
};

async function request(path: string, options: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { accept: 'application/json', ...options.headers };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers,
      ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
    });
  } catch (err) {
    throw new ApiRequestError(0, null, err instanceof Error ? err.message : 'Network error');
  }
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    const parsed = apiErrorSchema.safeParse(body);
    if (parsed.success) {
      const { code, message, issues } = parsed.data.error;
      throw new ApiRequestError(res.status, code, message, issues);
    }
    throw new ApiRequestError(res.status, null, `HTTP ${res.status}`);
  }
  return res;
}

/** JSON request whose response is validated with `schema`. */
export async function apiJson<S extends z.ZodType>(
  path: string,
  schema: S,
  options: RequestOptions = {},
): Promise<z.infer<S>> {
  const res = await request(path, options);
  const parsed = schema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new ApiRequestError(res.status, null, 'Unexpected response');
  return parsed.data;
}

/** Request with no meaningful response body (e.g. 204). */
export async function apiVoid(path: string, options: RequestOptions = {}): Promise<void> {
  await request(path, options);
}

/**
 * Downloads a file with the bearer token (a plain link can't send one) and
 * hands it to the browser as a save. The name comes from Content-Disposition.
 */
export async function apiDownload(
  path: string,
  options: RequestOptions & { fallbackName: string },
): Promise<void> {
  const res = await request(path, { ...options, headers: { accept: '*/*' } });
  const blob = await res.blob();
  const name =
    /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ??
    options.fallbackName;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
