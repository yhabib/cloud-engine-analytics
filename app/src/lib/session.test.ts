import { describe, expect, it, vi } from "vitest";
import { isSessionExpired, watchClient } from "./session.ts";

const AGENT = "This identity has expired due this application's security policy. Please refresh your authentication.";

describe("isSessionExpired", () => {
  it("is true for the agent's expired-identity text", () => {
    expect(isSessionExpired(new Error(AGENT))).toBe(true);
    expect(isSessionExpired(new Error(`The Replica returned an error: ${AGENT}`))).toBe(true);
    expect(isSessionExpired(AGENT.toUpperCase())).toBe(true);
  });
  it("is true for the replica's expired delegation", () => {
    expect(isSessionExpired(new Error("Invalid delegation: Delegation has expired"))).toBe(true);
    expect(isSessionExpired(new Error("Specified ingress_expiry not within expected range"))).toBe(false);
    expect(isSessionExpired(new Error("Invalid ingress expiry: expired"))).toBe(true);
  });
  it("is false for other errors", () => {
    for (const text of ["not authorized", "not an owner", "unknown site: x", "Failed to fetch"]) {
      expect(isSessionExpired(new Error(text))).toBe(false);
    }
    expect(isSessionExpired(undefined)).toBe(false);
    expect(isSessionExpired({})).toBe(false);
  });
});

describe("watchClient", () => {
  const client = {
    ok: async (n: number) => n + 1,
    fail: async () => {
      throw new Error("boom");
    },
    name: "client",
  };

  it("passes results and plain properties through", async () => {
    const onFailure = vi.fn();
    const watched = watchClient(client, onFailure);
    await expect(watched.ok(1)).resolves.toBe(2);
    expect(watched.name).toBe("client");
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("rethrows the same error and tells onFailure once", async () => {
    const error = new Error("expired");
    const onFailure = vi.fn();
    const watched = watchClient({ fail: async () => Promise.reject(error) }, onFailure);
    await expect(watched.fail()).rejects.toBe(error);
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure).toHaveBeenCalledWith(error);
  });
});
