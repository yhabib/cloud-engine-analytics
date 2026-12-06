// Detecting an expired Internet Identity session. Pure, so it runs in Node.

// The texts of an expired session:
// - the agent (`IdentityInvalidErrorCode`): "This identity has expired due this application's security policy. ..."
// - the replica, for a delegation or an ingress expiry: "Invalid delegation: ... expired", "Specified ingress_expiry ... is out of range".
const EXPIRED = [
  /\bidentity has expired\b/i,
  /\bdelegation\b[^\n]{0,120}\b(expired|expiry|expiration)\b/i,
  /\b(expired|expiry|expiration)\b[^\n]{0,120}\bdelegation\b/i,
  /\bingress[ _]expiry\b[^\n]{0,120}\b(expired|invalid|out of range)\b/i,
  /\b(expired|invalid)\b[^\n]{0,40}\bingress[ _]expiry\b/i,
];

export function isSessionExpired(error: unknown): boolean {
  const text = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return EXPIRED.some((re) => re.test(text));
}

// The same client, where a failed call also tells `onFailure`. Results and errors pass through unchanged.
export function watchClient<T extends object>(client: T, onFailure: (error: unknown) => void): T {
  return new Proxy(client, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        let result: unknown;
        try {
          result = value.apply(target, args);
        } catch (error) {
          onFailure(error);
          throw error;
        }
        if (result instanceof Promise) {
          result.catch((error: unknown) => onFailure(error));
        }
        return result;
      };
    },
  });
}
