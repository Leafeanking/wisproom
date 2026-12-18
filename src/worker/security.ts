const LOCAL_DEV_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function isAllowedPartyOrigin(
  requestUrl: string,
  originHeader: string | null
): boolean {
  if (originHeader === null) {
    return true;
  }
  let reqUrl: URL;
  let origUrl: URL;
  try {
    reqUrl = new URL(requestUrl);
    origUrl = new URL(originHeader);
  } catch {
    return false;
  }
  if (origUrl.host === reqUrl.host) {
    return true;
  }
  return (
    LOCAL_DEV_HOSTS.has(origUrl.hostname) &&
    LOCAL_DEV_HOSTS.has(reqUrl.hostname)
  );
}

export const PARENT_CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; frame-src 'self' blob: data:; connect-src 'self' wss: https://api.openai.com https://openrouter.ai https://api.anthropic.com https://generativelanguage.googleapis.com http://localhost:11434 http://127.0.0.1:11434 https://cdn.jsdelivr.net https://esm.sh https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

export const SANDBOX_CSP =
  "default-src 'self' blob: data: https://esm.sh; script-src 'self' 'wasm-unsafe-eval' blob: https://esm.sh; style-src 'self' 'unsafe-inline' blob: https://esm.sh; img-src 'self' data: blob: https:; font-src 'self' data: https:; worker-src 'self' blob:; connect-src 'self' https://esm.sh; object-src 'none'; base-uri 'self'; frame-ancestors 'self'";

export function withSecurityHeaders(response: Response, csp: string): Response {
  const headers = new Headers(response.headers);
  headers.set("Content-Security-Policy", csp);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  headers.delete("Cross-Origin-Opener-Policy");
  headers.delete("Cross-Origin-Embedder-Policy");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
