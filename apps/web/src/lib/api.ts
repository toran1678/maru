export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function attemptTokenRefresh(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

const SKIP_REFRESH_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/setup",
  "/api/auth/refresh",
  "/api/auth/status",
]);

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {}
): Promise<T> {
  const { skipAuthRefresh, headers, body, ...rest } = options;

  const requestInit: RequestInit = {
    ...rest,
    credentials: "include",
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body,
  };

  let response = await fetch(path, requestInit);

  if (
    response.status === 401 &&
    !skipAuthRefresh &&
    !SKIP_REFRESH_PATHS.has(path)
  ) {
    const refreshed = await attemptTokenRefresh();
    if (refreshed) {
      response = await fetch(path, requestInit);
    }
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      (data as { message?: string } | null)?.message ??
      "요청을 처리하지 못했습니다.";
    throw new ApiError(response.status, message);
  }

  return data as T;
}

