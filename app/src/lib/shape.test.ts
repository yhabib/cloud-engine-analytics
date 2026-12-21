import { beforeEach, expect, test, vi } from "vitest";

function memory(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
  };
}

// A new module for each test: the sign-in state starts unknown.
async function open(search = "?id=shop") {
  vi.resetModules();
  vi.stubGlobal("location", { pathname: "/site/", search });
  vi.stubGlobal("innerWidth", 1440);
  return import("./shape.ts");
}

beforeEach(() => vi.stubGlobal("sessionStorage", memory()));

test("nothing is written before the sign-in state is known", async () => {
  const shape = await open();
  shape.writeShape(4);
  expect(sessionStorage.length).toBe(0);
});

test("a shape comes back for the same address, width and identity", async () => {
  let shape = await open();
  shape.shapeOwner("alice");
  shape.writeShape({ rows: 4 });
  expect(shape.readShape(false)).toEqual({ rows: 4 });
  // A reload: the identity is not known yet, and the flag of the last visit decides.
  shape = await open();
  expect(shape.readShape(true)).toEqual({ rows: 4 });
  expect(shape.readShape(false)).toBeNull();
  vi.stubGlobal("innerWidth", 390);
  expect(shape.readShape(true)).toBeNull();
  expect((await open("?id=other")).readShape(true)).toBeNull();
});

test("sign-out and another identity remove the shapes of a signed-in visitor", async () => {
  for (const next of [null, "bob"]) {
    const shape = await open();
    shape.shapeOwner("alice");
    shape.writeShape(4);
    sessionStorage.setItem("other", "kept");
    shape.shapeOwner(next);
    expect(shape.readShape(true)).toBeNull();
    expect(sessionStorage.length).toBe(1);
    expect(sessionStorage.getItem("other")).toBe("kept");
  }
});

test("a guest shape is not used after sign-in", async () => {
  const shape = await open("?id=landing");
  shape.shapeOwner(null);
  shape.writeShape(2);
  expect(shape.readShape(false)).toBe(2);
  shape.shapeOwner("alice");
  expect(shape.readShape(true)).toBeNull();
});

test("broken or closed storage gives no shape", async () => {
  const shape = await open();
  sessionStorage.setItem("shape:/site/?id=shop", "{not json");
  expect(shape.readShape(false)).toBeNull();
  vi.stubGlobal("sessionStorage", undefined);
  expect(shape.readShape(false)).toBeNull();
  shape.shapeOwner(null);
  shape.writeShape(1);
});

test("a shape that was measured before a sign-out is not written after it", async () => {
  const shape = await open();
  shape.shapeOwner("alice");
  const state = shape.shapeState();
  shape.shapeOwner(null);
  shape.writeShape(4, state);
  expect(sessionStorage.length).toBe(0);
});
