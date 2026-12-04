// Fully isolated browser acceptance: real signed follows, all relay transport intercepted.
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { Anniversary } from "../src/anniversary";
import {
  generateSecretKey,
  getPublicKey,
  finalizeEvent,
  nip19,
} from "nostr-tools";
const { chromium } = await import(
  process.env.WORD5_PLAYWRIGHT_MODULE || "playwright"
);
const root = resolve(import.meta.dir, ".."),
  service = new Anniversary(
    await Bun.file(resolve(root, "assets/word5-anniversary-2026.json")).json(),
  );
const secret = generateSecretKey(),
  owner = getPublicKey(secret),
  pete = "npub1jss47s4fvv6usl7tn6yp5zamv2u60923ncgfea0e6thkza5p7c3q0afmzy",
  friend = service.recap(pete).twin.player;
const follows = finalizeEvent(
  {
    kind: 3,
    created_at: Math.floor(Date.now() / 1000),
    tags: [
      ["p", friend.pubkey],
      ["p", "d".repeat(64)],
    ],
    content: "",
  },
  secret,
);
const bundle = await Bun.build({
  entrypoints: [resolve(root, "node_modules/nostr-tools/lib/esm/index.js")],
  target: "browser",
});
if (!bundle.success) throw Error("tools fixture build failed");
const moduleText = await bundle.outputs[0].text();
const server = Bun.serve({
  port: 0,
  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === "/tools.js")
      return new Response(moduleText, {
        headers: { "content-type": "text/javascript" },
      });
    if (u.pathname === "/api/anniversary/roster")
      return Response.json({ players: service.roster });
    if (u.pathname === "/api/anniversary/compare")
      return Response.json(
        service.comparison(
          u.searchParams.get("player")!,
          u.searchParams.get("friend")!,
        ),
      );
    if (u.pathname === "/api/anniversary") {
      try {
        return Response.json(service.recap(u.searchParams.get("player")!));
      } catch (e) {
        return Response.json({ error: e.message }, { status: 400 });
      }
    }
    const file = resolve(
      root,
      u.pathname.startsWith("/anniversary")
        ? "anniversary.html"
        : u.pathname.slice(1),
    );
    if (!file.startsWith(root + "/")) return new Response("", { status: 404 });
    return new Response(Bun.file(file), {
      headers: {
        "content-type": file.endsWith(".js")
          ? "text/javascript"
          : file.endsWith(".css")
            ? "text/css"
            : "text/html",
      },
    });
  },
});
const browser = await chromium.launch({
  headless: true,
  ...(process.env.WORD5_BROWSER_EXECUTABLE
    ? { executablePath: process.env.WORD5_BROWSER_EXECUTABLE }
    : {}),
});
mkdirSync(resolve(root, "tmp/docs/handoffs/anniversary"), { recursive: true });
function check(ok: unknown, label: string) {
  if (!ok) throw Error(label);
  console.log("PASS " + label);
}
try {
  for (const width of [390, 1366]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      acceptDownloads: true,
    });
    await context.route("**/*", (r) =>
      r.request().url().startsWith("https://esm.sh/")
        ? r.fulfill({
            contentType: "text/javascript",
            body: `export * from '${server.url}tools.js';export class SimplePool{querySync(relays,f){return new Promise(resolve=>setTimeout(()=>resolve(f.kinds[0]===3?window.__follows:[]),f.kinds[0]===3?(window.__delayFollows||0):0))}close(){}publish(relays,e){window.__publications.push(e);return relays.map(()=>Promise.resolve('fixture accepted'))}}`,
          })
        : r.request().url().startsWith(String(server.url))
          ? r.continue()
          : r.fulfill({ status: 404, body: "" }),
    );
    await context.routeWebSocket(/.*/, (socket) => socket.close());
    await context.addInitScript(
      ({ owner, follows }) => {
        window.__follows = [follows];
        window.__publications = [];
        if (!sessionStorage.getItem("signedOut"))
          localStorage.setItem(
            "spiders.nostr.player.v1",
            JSON.stringify({
              auth_mode: "nip07",
              linked_pubkey: owner,
              pubkey: owner,
            }),
          );
        window.nostr = {
          getPublicKey: async () => owner,
          signEvent: async () => {
            throw Error("Test only: signing cancelled");
          },
        };
      },
      { owner, follows },
    );
    const page = await context.newPage(),
      errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${server.url}anniversary`);
    await page.locator("#story:not([hidden])").waitFor();
    check(page.url().endsWith(nip19.npubEncode(owner)), "entry automatically opens signed-in account");
    check(await page.locator("#profileForm").isHidden(), "signed-in entry needs no npub form");
    await page.evaluate((key) => {
      const player = JSON.parse(localStorage.getItem("spiders.nostr.player.v1"));
      player.linked_pubkey = key;
      localStorage.setItem("spiders.nostr.player.v1", JSON.stringify(player));
      window.dispatchEvent(new StorageEvent("storage", {key:"spiders.nostr.player.v1"}));
    }, friend.pubkey);
    await page.waitForURL(`**/anniversary/${friend.npub}`);
    check(page.url().endsWith(friend.npub), "account switch updates own recap using linked identity");
    await page.evaluate((key) => {
      const player = JSON.parse(localStorage.getItem("spiders.nostr.player.v1"));
      player.linked_pubkey = key;
      localStorage.setItem("spiders.nostr.player.v1", JSON.stringify(player));
    }, owner);
    await page.goto(`${server.url}anniversary/${pete}`);
    await page.locator("#story:not([hidden])").waitFor();
    check(
      (await page.locator("#playerName").textContent())?.length,
      "direct npub route",
    );
    await page.reload();
    await page.locator("#story:not([hidden])").waitFor();
    await page.keyboard.press("ArrowRight");
    check(
      (await page.locator("#slide").textContent())?.includes("167"),
      "real public recap",
    );
    await page.locator('[data-slide="4"]').click();
    check(
      (await page.locator("#slide").textContent())?.includes("45 of 105"),
      "real automatic twin",
    );
    await page.locator('[data-slide="5"]').click();
    await page.locator("#loadFollows").click();
    await page.locator(".friend").waitFor();
    check(
      (await page.locator(".friend").count()) === 1,
      "verified follows intersect recorded roster only",
    );
    await page.locator("#friendSearch").fill("no such profile");
    check(
      (await page.locator("#friends").textContent())?.includes("No matching"),
      "friend search empty",
    );
    await page.locator("#friendSearch").fill(friend.name);
    await page.locator(".friend").click();
    await page.waitForFunction(() =>
      document
        .getElementById("friendComparison")
        .textContent.includes("105 shared puzzles"),
    );
    check(
      (await page.locator("#friendComparison").textContent())?.includes(
        "105 shared puzzles",
      ),
      "select real friend comparison",
    );
    await page.screenshot({
      path: resolve(root, `tmp/docs/handoffs/anniversary/compare-${width}.png`),
      fullPage: true,
    });
    // A late follows response must not touch a detached slide or leak another account's list.
    await page.evaluate(() => {
      sessionStorage.clear();
      window.__delayFollows = 350;
    });
    await page.locator("#loadFollows").click();
    await page.locator('[data-slide="6"]').click();
    await page.waitForTimeout(500);
    check(!errors.length, "late follows response after navigation is harmless");
    await page.locator("#shareText").fill("Edited anniversary post");
    page.once("dialog", (d) => d.dismiss());
    await page.locator("#publish").click();
    check(
      (await page.evaluate(() => window.__publications)).length === 0,
      "cancel posts nothing",
    );
    page.once("dialog", (d) => d.accept());
    await page.locator("#publish").click();
    await page.waitForFunction(() =>
      document
        .getElementById("shareStatus")
        .textContent.includes("signing cancelled"),
    );
    check(
      (await page.evaluate(() => window.__publications)).length === 0,
      "signer cancellation posts nothing",
    );
    const downloaded = page.waitForEvent("download");
    await page.locator("#image").click();
    check(
      (await downloaded).suggestedFilename() === "word5-year-2026.png",
      "share card export",
    );
    check(
      !(await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      )),
      "no horizontal overflow " + width,
    );
    check(!errors.length, "no runtime errors " + width);
    await page.goto(
      `${server.url}anniversary/${nip19.npubEncode("e".repeat(64))}`,
    );
    await page.locator("#story:not([hidden])").waitFor();
    await page.locator("#next").click();
    check(
      (await page.locator("#slide").textContent())?.includes(
        "haven’t recovered",
      ),
      "missing history honest",
    );
    await page.goto(`${server.url}anniversary/npub1invalid`);
    await page.waitForFunction(() =>
      document.getElementById("loadStatus").textContent.includes("valid"),
    );
    check(await page.locator("#loader").isVisible(), "invalid npub error");
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.setItem("signedOut", "1");
    });
    await page.goto(`${server.url}anniversary`);
    await page.locator("#recapSignIn:not([hidden])").waitFor();
    check(await page.locator("#otherPlayer").isVisible(), "signed-out entry offers sign-in and optional public lookup");
    check(await page.locator("#npub").isHidden(), "signed-out entry does not demand an npub");
    await page.goto(`${server.url}anniversary/${pete}`);
    await page.locator("#story:not([hidden])").waitFor();
    check(
      await page.evaluate(
        () => localStorage.getItem("spiders.nostr.player.v1") === null,
      ),
      "signed-out recap creates no key",
    );
    await page.screenshot({
      path: resolve(root, `tmp/docs/handoffs/anniversary/intro-${width}.png`),
      fullPage: true,
    });
    await page.locator('[data-slide="5"]').click();
    check(
      await page.locator("#loadFollows").isDisabled(),
      "signed-out follows explained",
    );
    await context.close();
  }
} finally {
  await browser.close();
  server.stop(true);
}
