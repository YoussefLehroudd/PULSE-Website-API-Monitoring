export const inspectionLimit = 16384;
export async function boundedText(res: Response, limit = inspectionLimit) {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw Error("Inspection limit exceeded");
      chunks.push(value);
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  const body = new Uint8Array(size);
  let off = 0;
  for (const chunk of chunks) {
    body.set(chunk, off);
    off += chunk.length;
  }
  return new TextDecoder().decode(body);
}
export function matches(body: string, text: string, rule: string) {
  if (text && !body.includes(text)) return false;
  if (!rule) return true;
  try {
    let v = JSON.parse(body);
    if (rule === "$") return true;
    for (const k of rule.split(".")) {
      if (!v || typeof v !== "object" || !Object.hasOwn(v, k)) return false;
      v = v[k];
    }
    return true;
  } catch {
    return false;
  }
}
