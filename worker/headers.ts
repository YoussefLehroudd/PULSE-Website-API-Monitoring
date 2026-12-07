const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export function validHeaders(input: unknown): input is Record<string, string> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const entries = Object.entries(input);
  return (
    entries.length <= 8 &&
    entries.every(
      ([name, v]) =>
        /^(authorization|accept|accept-language|x-api-key|x-request-id|x-client-id|x-monitor-[a-z0-9-]{1,40})$/i.test(
          name,
        ) &&
        typeof v === "string" &&
        /^[\x20-\x7e]{1,768}$/.test(v),
    ) &&
    new Set(entries.map(([k]) => k.toLowerCase())).size === entries.length
  );
}
async function aes(secret: string) {
  return crypto.subtle.importKey("raw", bytes(secret), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
export async function seal(
  headers: Record<string, string>,
  secret: string,
  id: string,
  url: string,
) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(id + " " + url) },
    await aes(secret),
    enc.encode(JSON.stringify(headers)),
  );
  return b64(iv) + "." + b64(new Uint8Array(data));
}
export async function unseal(
  cipher: string,
  secret: string,
  id: string,
  url: string,
): Promise<Record<string, string>> {
  const [iv, data] = cipher.split(".");
  return JSON.parse(
    new TextDecoder().decode(
      await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: bytes(iv),
          additionalData: enc.encode(id + " " + url),
        },
        await aes(secret),
        bytes(data),
      ),
    ),
  );
}
