/** SWR-compatible GET fetcher */
export async function fetcher<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const error = new Error(`API error ${res.status}`) as Error & { status: number };
    error.status = res.status;
    throw error;
  }
  return res.json() as Promise<T>;
}

/** POST/PUT/PATCH/DELETE fetcher for mutations.
 *  On non-2xx, throws `Error & { status: number; detail?: string }`. The
 *  `detail` is parsed from FastAPI's `{ "detail": "..." }` envelope so callers
 *  can surface the server-provided message verbatim. */
export async function mutationFetcher<T>(
  url: string,
  {
    method = "POST",
    body,
  }: { method?: string; body?: unknown }
): Promise<T> {
  // FormData (multipart upload) passes through untouched: no JSON.stringify and
  // no Content-Type header, so the browser sets the multipart boundary itself.
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const res = await fetch(url, {
    method,
    headers: body !== undefined && !isFormData ? { "Content-Type": "application/json" } : undefined,
    body: body === undefined ? undefined : isFormData ? (body as FormData) : JSON.stringify(body),
  });
  if (!res.ok) {
    let detail: string | undefined;
    try {
      const payload = (await res.json()) as { detail?: unknown };
      if (typeof payload?.detail === "string") detail = payload.detail;
    } catch {
      // Response had no JSON body (e.g. plain "Internal Server Error" text).
    }
    const error = new Error(detail ?? `API error ${res.status}`) as Error & {
      status: number;
      detail?: string;
    };
    error.status = res.status;
    error.detail = detail;
    throw error;
  }
  if (res.status === 204) return undefined as unknown as T;
  return res.json() as Promise<T>;
}

/**
 * Multipart upload fetcher. Sends a single file as `FormData` — the browser sets
 * the `multipart/form-data` boundary automatically, so we must NOT set
 * `Content-Type` manually. Returns the parsed JSON response.
 */
export async function uploadFetcher<T>(url: string, file: File): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(url, { method: "POST", body: form });
  if (!res.ok) {
    const error = new Error(`API error ${res.status}`) as Error & { status: number };
    error.status = res.status;
    throw error;
  }
  return res.json() as Promise<T>;
}
