import type { ErrorCode } from "@/platform/errors";

// Browser-side calls to our own API (docs/API Design v1.md): JSON in and out,
// the `{ data }` / `{ error }` envelope, and the X-Requested-With header that
// System Design requires on every mutation as a CSRF guard.

export type ApiErrorCode = ErrorCode | "NETWORK_ERROR";

/** A failed API call, carrying the server's error code for the UI to switch on. */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details: Record<string, unknown> | null;

  constructor(
    code: ApiErrorCode,
    message: string,
    status: number,
    details: Record<string, unknown> | null = null,
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

interface ErrorPayload {
  error?: {
    code?: ErrorCode;
    message?: string;
    details?: Record<string, unknown> | null;
  };
}

/** GETs JSON and returns the response's `data`, or throws an ApiError. */
export function getJson<T>(path: string): Promise<T> {
  return sendJson<T>("GET", path, undefined);
}

/** POSTs JSON and returns the response's `data`, or throws an ApiError. */
export function postJson<T>(path: string, body: unknown): Promise<T> {
  return sendJson<T>("POST", path, body);
}

/** PUTs JSON and returns the response's `data`, or throws an ApiError. */
export function putJson<T>(path: string, body: unknown): Promise<T> {
  return sendJson<T>("PUT", path, body);
}

/** PATCHes JSON and returns the response's `data`, or throws an ApiError. */
export function patchJson<T>(path: string, body: unknown): Promise<T> {
  return sendJson<T>("PATCH", path, body);
}

/**
 * POSTs a form with a file (`multipart/form-data`) and returns the
 * response's `data`, or throws an ApiError.
 */
export async function postForm<T>(path: string, form: FormData): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "X-Requested-With": "mmm" },
      body: form,
      credentials: "same-origin",
    });
  } catch {
    throw networkError();
  }
  return readResponse<T>(response);
}

/** DELETEs a resource (204 No Content), or throws an ApiError. */
export function deleteJson(path: string): Promise<void> {
  return sendJson<void>("DELETE", path, undefined);
}

async function sendJson<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers:
        method === "GET"
          ? { Accept: "application/json" }
          : {
              "Content-Type": "application/json",
              "X-Requested-With": "mmm",
            },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    throw networkError();
  }
  return readResponse<T>(response);
}

const networkError = () =>
  new ApiError(
    "NETWORK_ERROR",
    "Couldn't reach the server. Check your connection and try again.",
    0,
  );

async function readResponse<T>(response: Response): Promise<T> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (payload as ErrorPayload | null)?.error;
    if (error?.code) {
      throw new ApiError(
        error.code,
        error.message ?? "Something went wrong.",
        response.status,
        error.details ?? null,
      );
    }
    // No envelope, e.g. a route that doesn't exist yet.
    throw new ApiError(
      response.status === 404
        ? "NOT_FOUND"
        : response.status === 413
          ? "FILE_TOO_LARGE"
          : "INTERNAL_ERROR",
      "Something went wrong. Please try again.",
      response.status,
    );
  }
  // 204 No Content (e.g. logging out) has no body and no data.
  return (payload as { data: T } | null)?.data as T;
}
