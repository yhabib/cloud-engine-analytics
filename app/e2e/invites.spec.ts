import type { Page } from "@playwright/test";
import { expect, step, test } from "./helpers.ts";

const section = (page: Page) => page.locator("#access-section");

// Makes an invite in Settings as the owner and gives the link.
async function makeInvite(page: Page, role: "owner" | "viewer", site?: string): Promise<string> {
  await page.goto("/settings/");
  const box = section(page);
  await box.getByRole("button", { name: "Invite a person" }).click();
  await expect(box.getByLabel("Role")).toBeFocused();
  if (role === "viewer") {
    await box.getByLabel("Role").selectOption("viewer");
    await box.getByLabel("Site").selectOption(site ?? "shop");
  }
  await box.getByRole("button", { name: "Create link" }).click();
  const link = (await box.locator("[data-invite-new] [data-snippet]").innerText()).trim();
  expect(link).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/#invite=[0-9a-f]{32}$/);
  return link;
}

// The next loads are of a person with no access (and of nobody, if signedOut).
async function asGuest(page: Page, signedOut = false) {
  await page.evaluate((out) => {
    localStorage.setItem("e2e-viewer", "");
    localStorage.setItem("e2e-no-public-sites", "1");
    if (out) localStorage.setItem("e2e-signed-out", "1");
  }, signedOut);
}

test("Settings: an owner makes, copies, lists and revokes invite links", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/settings/");
  const box = section(page);
  // With no open invite, the list and its head do not show.
  await expect(box.getByRole("heading", { name: "People" })).toBeVisible();
  await expect(box.locator("[data-invites]")).toHaveCount(0);
  await expect(box.getByRole("heading", { name: "Open invites" })).toHaveCount(0);
  await expect(box.getByText("No open invites.")).toHaveCount(0);
  let link = "";
  await step(page, "make an owner link", async () => {
    link = await makeInvite(page, "owner");
    await expect(box.locator("[data-invite-new]")).toContainText("Copy this link now");
    await expect(box.locator("[data-invite-new]")).toContainText(/Owner\. It ends on \d+ \w+ \d{4}/);
    await box.locator("[data-invite-new]").getByRole("button", { name: "Copy" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
    await expect(box.getByRole("heading", { name: "Open invites" })).toBeVisible();
    await expect(box.locator("[data-invites] tbody tr")).toHaveCount(1);
    await expect(box.locator("[data-invites] tbody tr")).toContainText("Owner");
    // The list never shows the secret.
    await expect(box.locator("[data-invites]")).not.toContainText(link.split("=")[1]);
    await box.getByRole("button", { name: "Done" }).click();
    await expect(box.locator("[data-invite-new]")).toHaveCount(0);
  });
  await step(page, "make a viewer link and revoke the first", async () => {
    await box.getByRole("button", { name: "Invite a person" }).click();
    await box.getByLabel("Role").selectOption("viewer");
    await box.getByLabel("Site").selectOption("shop");
    await box.getByRole("button", { name: "Create link" }).click();
    await expect(box.locator("[data-invites] tbody tr")).toHaveCount(2);
    await expect(box.locator("[data-invites] tbody tr").nth(1)).toContainText("Viewer of shop");
    await expect(box.getByRole("button", { name: /^Revoke the invite for a viewer of shop, ends / })).toBeVisible();
    await box.getByRole("button", { name: /^Revoke the invite for an owner, ends / }).click();
    await expect(box.locator("[data-invites] tbody tr")).toHaveCount(1);
    await expect(box.locator("[data-invites] tbody tr")).toContainText("Viewer of shop");
  });
  await step(page, "the revoked link does not work", async () => {
    await asGuest(page);
    await page.goto(link);
    await page.getByRole("button", { name: "Accept the invite" }).click();
    await expect(page.locator('[data-invite="dead"]')).toContainText("This invite link does not work.");
  });
});

for (const width of [1440, 390]) {
  test(`a viewer invite, ${width} px: sign in, accept, and the site opens`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const link = await makeInvite(page, "viewer", "shop");
    await asGuest(page, true);
    const block = page.locator("[data-invite]");
    await step(page, "open the link signed out", async () => {
      await page.goto(link);
      await expect(block).toContainText("You have an invite to this dashboard.");
      await expect(block.locator("[data-invite-text]")).toContainText("Sign in with Internet Identity.");
      // The secret left the address bar at once.
      expect(page.url()).not.toContain("invite");
      expect(page.url()).not.toContain(link.split("=")[1]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
    await step(page, "sign in and accept with the keyboard", async () => {
      await block.getByRole("button", { name: "Sign in" }).focus();
      await page.keyboard.press("Enter");
      const accept = block.getByRole("button", { name: "Accept the invite" });
      await expect(accept).toBeVisible();
      // The sign-in of the stub lasts for one page. The next page is signed in too.
      await page.evaluate(() => localStorage.removeItem("e2e-signed-out"));
      await accept.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/site\/\?id=shop$/);
      await expect(page.locator("#plot")).toBeVisible();
    });
    await step(page, "the link is used, and the secret is not kept", async () => {
      expect(await page.evaluate(() => sessionStorage.getItem("invite"))).toBeNull();
      await page.goto(link);
      await page.getByRole("button", { name: "Accept the invite" }).click();
      const dead = page.locator('[data-invite="dead"]');
      await expect(dead).toContainText("A link works one time, and it ends after 7 days.");
      await dead.getByRole("button", { name: "Go to the sites" }).click();
      await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
    });
  });
}

test("an owner invite: accept, and the sites open with the owner tools", async ({ page }) => {
  const link = await makeInvite(page, "owner");
  await asGuest(page);
  await page.goto(link);
  await expect(page.locator("[data-invite-text]")).toContainText("Accept the invite to give access");
  // A reload before the accept keeps the invite, and the address stays clean.
  await page.reload();
  expect(page.url()).not.toContain("invite");
  await page.getByRole("button", { name: "Accept the invite" }).click();
  await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
  await expect(page.locator("[data-add-site]")).toBeVisible();
  await expect(page.locator("[data-invite]")).toHaveCount(0);
});

test("an invite: Not now closes it, and a wrong link shows the sites page", async ({ page }) => {
  const link = await makeInvite(page, "owner");
  await asGuest(page);
  await page.goto(link);
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.locator('[data-owner-setup="invite"]')).toBeVisible();
  await page.reload();
  await expect(page.locator("[data-invite]")).toHaveCount(0);
  // A fragment that is not a secret is no invite.
  await page.goto("/#invite=nope");
  await expect(page.locator("[data-invite]")).toHaveCount(0);
  await expect(page.locator('[data-owner-setup="invite"]')).toBeVisible();
});

test("the owner who made a link opens it: the link is not used", async ({ page }) => {
  const link = await makeInvite(page, "viewer", "shop");
  await page.goto(link);
  await page.getByRole("button", { name: "Accept the invite" }).click();
  const kept = page.locator('[data-invite="kept"]');
  await expect(kept).toContainText("You made this invite link.");
  await expect(kept).toContainText("it still works for one other person");
  await kept.getByRole("button", { name: "Go to the sites" }).click();
  await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
  await page.goto("/settings/");
  await expect(section(page).locator("[data-invites] tbody tr")).toHaveCount(1);
});

test("an invite link that is pasted in the open page works, and the address is clean", async ({ page }) => {
  const link = await makeInvite(page, "owner");
  await asGuest(page);
  await page.goto("/");
  await expect(page.locator('[data-owner-setup="invite"]')).toBeVisible();
  // Only the fragment changes: the page does not load again.
  await page.evaluate((hash) => {
    location.hash = hash;
  }, new URL(link).hash);
  await expect(page.locator("[data-invite]")).toContainText("You have an invite to this dashboard.");
  expect(page.url()).not.toContain("invite");
  await page.getByRole("button", { name: "Accept the invite" }).click();
  await expect(page.locator("[data-add-site]")).toBeVisible();
});

test("an accept whose reply is lost: the second try sees the access and opens the sites", async ({ page }) => {
  const link = await makeInvite(page, "viewer", "shop");
  await asGuest(page);
  await page.goto(link);
  await page.evaluate(() => localStorage.setItem("e2e-lose-reply", "1"));
  const block = page.locator("[data-invite]");
  await block.getByRole("button", { name: "Accept the invite" }).click();
  await expect(block.getByRole("alert")).toContainText("The invite was not accepted");
  await block.getByRole("button", { name: "Accept the invite" }).click();
  await expect(page.locator('[data-site-card="shop"]')).toBeVisible();
  await expect(page.locator("[data-invite]")).toHaveCount(0);
});

test("Settings: a revoke of the new invite removes its link from the page", async ({ page }) => {
  await makeInvite(page, "owner");
  const box = section(page);
  await expect(box.locator("[data-invite-new]")).toBeVisible();
  await box.getByRole("button", { name: /^Revoke the invite for an owner/ }).click();
  await expect(box.locator("[data-invites]")).toHaveCount(0);
  await expect(box.getByRole("heading", { name: "Open invites" })).toHaveCount(0);
  await expect(box.locator("[data-invite-new]")).toHaveCount(0);
});

test("a new link that is pasted on a dead link starts a new accept step", async ({ page }) => {
  const used = await makeInvite(page, "owner");
  const fresh = await makeInvite(page, "viewer", "shop");
  await page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem("e2e-invites") ?? "[]");
    localStorage.setItem("e2e-invites", JSON.stringify(list.slice(1)));
  });
  await asGuest(page);
  await page.goto(used);
  await page.getByRole("button", { name: "Accept the invite" }).click();
  await expect(page.locator('[data-invite="dead"]')).toBeVisible();
  await page.evaluate((hash) => {
    location.hash = hash;
  }, new URL(fresh).hash);
  await expect(page.locator('[data-invite="ask"]')).toBeVisible();
  await page.getByRole("button", { name: "Accept the invite" }).click();
  await expect(page).toHaveURL(/\/site\/\?id=shop$/);
});

test("a dead link after a lost reply, with a public site: the page says that the result is not known", async ({
  page,
}) => {
  const link = await makeInvite(page, "viewer", "shop");
  // A guest who reads the public site only.
  await page.evaluate(() => localStorage.setItem("e2e-viewer", ""));
  await page.goto(link);
  await page.evaluate(() => {
    localStorage.setItem("e2e-lose-reply", "1");
    localStorage.setItem("e2e-lose-only", "1");
  });
  const block = page.locator("[data-invite]");
  await block.getByRole("button", { name: "Accept the invite" }).click();
  await expect(block.getByRole("alert")).toContainText("The invite was not accepted");
  // An owner revoked the link in the meantime.
  await page.evaluate(() => localStorage.setItem("e2e-invites", "[]"));
  await block.getByRole("button", { name: "Accept the invite" }).click();
  const maybe = page.locator('[data-invite="maybe"]');
  await expect(maybe).toContainText("The invite can be used already.");
  await maybe.getByRole("button", { name: "Go to the sites" }).click();
  await expect(page.locator('[data-site-card="landing"]')).toBeVisible();
  await expect(page.locator('[data-site-card="shop"]')).toHaveCount(0);
});

test("a dead link after a lost reply, with no public site: the link does not work", async ({ page }) => {
  const link = await makeInvite(page, "viewer", "shop");
  await asGuest(page);
  await page.goto(link);
  await page.evaluate(() => {
    localStorage.setItem("e2e-lose-reply", "1");
    localStorage.setItem("e2e-lose-only", "1");
  });
  const block = page.locator("[data-invite]");
  await block.getByRole("button", { name: "Accept the invite" }).click();
  await expect(block.getByRole("alert")).toContainText("The invite was not accepted");
  await page.evaluate(() => localStorage.setItem("e2e-invites", "[]"));
  await block.getByRole("button", { name: "Accept the invite" }).click();
  await expect(page.locator('[data-invite="dead"]')).toBeVisible();
});
