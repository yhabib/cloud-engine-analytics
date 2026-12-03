const KEY = "icpboard_sid";
let fallback: string | undefined;

export function getSessionId(
  getStorage: () => Pick<Storage, "getItem" | "setItem">,
): string {
  try {
    const s = getStorage();
    const id = s.getItem(KEY);
    if (id) return id;
    fallback ||= newId();
    s.setItem(KEY, fallback);
    return fallback;
  } catch {
    return (fallback ||= newId());
  }
}

function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
