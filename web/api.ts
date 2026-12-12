export async function api<T = unknown>(
  path: string,
  method = "GET",
  body?: unknown,
) {
  const r = await fetch("/api/" + path, {
    method,
    headers: method === "GET" ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) {
    if (r.status === 401 && path !== "login" && path!=="member-login")
      window.dispatchEvent(new Event("signed-out"));
    throw Error(
      ((await r.json().catch(() => ({}))) as { error?: string }).error ??
        "Connection failed",
    );
  }
  return r.json() as Promise<T>;
}
