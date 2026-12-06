// Fully isolated browser acceptance: real signed follows, all relay transport intercepted.
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { anniversaryReleaseResponse } from "../src/anniversary-release";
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
const mount = process.env.WORD5_TEST_MOUNT || "/";
const server = Bun.serve({
  port: 0,
  async fetch(req) {
    const u = new URL(req.url);
    if (mount !== "/" && u.pathname.startsWith(mount)) u.pathname = "/" + u.pathname.slice(mount.length);
    const gate = anniversaryReleaseResponse(u.pathname, Date.parse("2026-12-06T00:00:00Z"));
    if (gate) return gate;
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
const appUrl = new URL(mount, server.url);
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
    let uploadMode = "ok", uploadAttempts = 0;
    const imageBytes = new Map<string, Buffer>();
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      acceptDownloads: true,
    });
    await context.route("**/*", (r) =>
      r.request().url().startsWith("https://esm.sh/")
        ? r.fulfill({
            contentType: "text/javascript",
            body: `export * from '${server.url}tools.js';export class SimplePool{querySync(relays,f){return new Promise(resolve=>setTimeout(()=>resolve(f.kinds[0]===3?window.__follows:[]),f.kinds[0]===3?(window.__delayFollows||0):0))}close(){}publish(relays,e){window.__publications.push(e);return relays.map(()=>window.__relayFail?Promise.reject(Error('fixture offline')):Promise.resolve('fixture accepted'))}}`,
          })
        : r.request().url().startsWith(String(server.url))
          ? r.continue()
          : r.fulfill({ status: 404, body: "" }),
    );
    await context.route("https://blossom.primal.net/**", async route => {
      const request = route.request();
      if(request.method() === "PUT") {
        uploadAttempts++;
        const encoded = request.headers().authorization.slice(6);
        check(encoded === Buffer.from(Buffer.from(encoded, 'base64')).toString('base64'), 'actual HTTP upload uses standard padded base64');
        const auth = JSON.parse(Buffer.from(encoded, 'base64').toString());
        check(auth.kind === 24242 && auth.pubkey === owner, "upload auth bound to active signer");
        const bytes = request.postDataBuffer()!;
        const hash = new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
        check(auth.tags.some(tag => tag[0] === 'x' && tag[1] === hash), "upload auth binds exact PNG");
        check(auth.tags.some(tag => tag[0] === 'server' && tag[1] === 'blossom.primal.net'), "upload auth binds server domain");
        if(uploadMode === "failure") return route.fulfill({status:500,body:"fixture failure"});
        const url = `https://blossom.primal.net/${hash}.png`;
        imageBytes.set(url, bytes);
        return route.fulfill({contentType:'application/json',body:JSON.stringify({url,sha256:uploadMode === 'mismatch' ? 'a'.repeat(64) : hash,size:bytes.length,type:'image/png',uploaded:Math.floor(Date.now()/1000)})});
      }
      const bytes = imageBytes.get(request.url());
      return route.fulfill({status:bytes ? 200 : 404,contentType:'image/png',body:bytes || ''});
    });
    await context.exposeFunction('fixtureSign', unsigned => finalizeEvent(unsigned,secret));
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
    await page.goto(`${appUrl}anniversary`);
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
    await page.goto(`${appUrl}anniversary/${pete}`);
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
    await page.locator("#shareCard canvas").waitFor();
    check((await page.locator("#shareCard canvas").getAttribute("aria-label"))?.includes("Word5 twin"), "share card includes stats and twin");
    const birthdayDraft = await page.locator("#shareText").inputValue();
    check(birthdayDraft.startsWith("Happy Birthday #word5 !\n\nMost common guesses ") && birthdayDraft.includes("Almost lost (guess 6)") && birthdayDraft.includes("Win rate") && birthdayDraft.includes("My Word5 twin: nostr:") && birthdayDraft.includes(page.url()), "exact birthday opening preserves statistics twin mention and recap link");
    await page.screenshot({path:resolve(root, `tmp/docs/handoffs/anniversary/card-${width}.png`),fullPage:true});
    // Production DOM handler must respond before a signer handshake resolves.
    await page.clock.install();
    await page.evaluate(() => { window.nostr.getPublicKey = () => new Promise(resolve => { window.__resolveHandshake = resolve; }); });
    page.once("dialog", d => d.accept());
    await page.locator("#publish").click();
    await page.waitForTimeout(150);
    check(/Connecting|signer|Waiting/.test(await page.locator("#shareStatus").textContent()) &&
      !(await page.locator("#shareStatus").textContent()).includes("Nothing is uploaded"),
      "confirmed tap immediately explains pending signer handshake");
    check(await page.locator('#publish').isDisabled(), 'pending handshake locks duplicate posting');
    await page.clock.fastForward(30001);
    await page.waitForFunction(() => document.getElementById('shareStatus').textContent.includes('did not return an account'));
    check(await page.locator('#publish').isEnabled(), 'readiness timeout permits actionable retry');
    await page.evaluate(owner => window.__resolveHandshake(owner), owner);
    await page.waitForTimeout(50);
    check(uploadAttempts === 0 && !(await page.evaluate(() => window.__publications.length)), 'late signer readiness after timeout cannot upload or post');
    await page.clock.resume();

    await page.reload();
    await page.locator("#story:not([hidden])").waitFor();
    await page.locator('[data-slide="6"]').click();
    await page.locator("#shareCard canvas").waitFor();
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
    check(uploadAttempts === 0, "preview download and cancelled/signing-rejected post upload nothing");
    await page.evaluate(() => { window.nostr.signEvent = window.fixtureSign; });
    uploadMode = "failure";
    page.once("dialog", d => d.accept()); await page.locator("#publish").click();
    await page.waitForFunction(() => document.getElementById("shareStatus").textContent.includes("upload failed"));
    check((await page.evaluate(() => window.__publications)).length === 0, "failed upload never posts text alone");
    check(await page.locator("#shareText").inputValue() === "Edited anniversary post", "upload failure preserves edited draft");
    uploadMode = "mismatch";
    page.once("dialog", d => d.accept()); await page.locator("#publish").click();
    await page.waitForFunction(() => document.getElementById("shareStatus").textContent.includes("mismatched"));
    check((await page.evaluate(() => window.__publications)).length === 0, "mismatched image never posts");
    uploadMode = "ok";
    await page.evaluate(() => { window.__relayFail = true; });
    page.once("dialog", d => d.accept()); await page.locator("#publish").click();
    await page.waitForFunction(() => document.getElementById("shareStatus").textContent.includes("No relay"));
    const attempts = uploadAttempts;
    await page.evaluate(() => { window.__relayFail = false; });
    page.once("dialog", d => d.accept()); await page.locator("#publish").click();
    await page.waitForFunction(() => document.getElementById("shareStatus").textContent.includes("Posted with your card"));
    check(uploadAttempts === attempts, "relay retry reuses verified upload");
    const posts = await page.evaluate(() => window.__publications);
    check(posts.length === 2 && posts[0].id === posts[1].id, "relay retry uses same signed post");
    check(posts[1].tags.some(tag => tag[0] === 'p' && tag[1] === friend.pubkey), 'post tags twin pubkey');
    check(posts[1].content.includes(`nostr:${friend.npub}`), 'post mentions twin even with edited draft');
    const meta = posts[1].tags.find(tag => tag[0] === 'imeta');
    check(posts[1].content.startsWith('Edited anniversary post') && posts[1].content.includes(page.url()) && posts[1].content.includes(meta.find(value => value.startsWith('url ')).slice(4)), "post includes edited text recap link and exact image URL");
    check(meta.includes('m image/png') && meta.includes('dim 1200x630'), "image metadata provides type and dimensions");
    page.once("dialog", d => d.accept()); await page.locator("#publish").click();
    await page.waitForFunction(() => document.getElementById("shareStatus").textContent.includes("Already posted"));
    check((await page.evaluate(() => window.__publications)).length === 2 && uploadAttempts === attempts, "successful identical post is not duplicated");
    check(
      !(await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      )),
      "no horizontal overflow " + width,
    );
    check(!errors.length, "no runtime errors " + width);
    await page.goto(
      `${appUrl}anniversary/${nip19.npubEncode("e".repeat(64))}`,
    );
    await page.locator("#story:not([hidden])").waitFor();
    await page.locator("#next").click();
    check(
      (await page.locator("#slide").textContent())?.includes(
        "haven’t recovered",
      ),
      "missing history honest",
    );
    await page.locator('[data-slide="6"]').click();
    await page.locator('#shareCard canvas').waitFor();
    check((await page.locator('#shareCard canvas').getAttribute('aria-label'))?.includes('Still waiting'), 'card honestly handles no twin');
    await page.goto(`${appUrl}anniversary/npub1invalid`);
    await page.waitForFunction(() =>
      document.getElementById("loadStatus").textContent.includes("valid"),
    );
    check(await page.locator("#loader").isVisible(), "invalid npub error");
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.setItem("signedOut", "1");
    });
    await page.goto(`${appUrl}anniversary`);
    await page.locator("#recapSignIn:not([hidden])").waitFor();
    check(await page.locator("#otherPlayer").isVisible(), "signed-out entry offers sign-in and optional public lookup");
    check(await page.locator("#npub").isHidden(), "signed-out entry does not demand an npub");
    await page.goto(`${appUrl}anniversary/${pete}`);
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
    // Actual Amber bridge, callback and session adapter; disposable signatures only.
    page.setDefaultTimeout(5000);

    await page.evaluate(owner => {
      // Keep init-script seeding disabled so the real Amber session survives navigation.
      localStorage.setItem("spiders.nostr.player.v1", JSON.stringify({auth_mode:"amber",linked_pubkey:owner,pubkey:owner}));
    }, owner);

    await page.goto(`${appUrl}anniversary/${nip19.npubEncode(owner)}`);

    await page.locator("#story:not([hidden])").waitFor();
    await page.locator('[data-slide="6"]').click();
    await page.waitForFunction(() => document.querySelector('#shareCard canvas')?.width === 1200);

    const amberErrors: string[] = [];
    page.on("pageerror", e => amberErrors.push(e.message));
    page.once("dialog", d => d.accept()); await page.locator("#publish").click();

    await page.locator('#amberRequest').waitFor({timeout:5000}).catch(async error => { await page.screenshot({path:resolve(root,'tmp/docs/handoffs/recap18/web-amber-failure.png'),fullPage:true}); console.log('Amber entry status:',await page.locator('#shareStatus').textContent()); throw error; });
    await page.getByRole('button',{name:'Return result manually',exact:true}).click();
    const request = await page.evaluate(() => JSON.parse(localStorage.getItem('word5-amber-pending-v1')));
    check(request?.type === 'sign_event' && request.event.kind === 24242, 'real recap handler invokes Amber upload approval');
    const signed = finalizeEvent(request.event, secret);
    await page.evaluate(({id,event}) => { location.hash = `amber-state=${encodeURIComponent(id)}&amber-result=${encodeURIComponent(JSON.stringify(event))}`; }, {id:request.id,event:signed});
    await page.waitForTimeout(500);
    check(!amberErrors.length, 'Amber callback integrates with recap session without runtime error');
    check(await page.evaluate(() => !!window.NostrSession.updatePlayer), 'recap supplies real Amber session update contract');
    await page.locator('#amberRequest').waitFor();
    await page.getByRole('button',{name:'Return result manually',exact:true}).click();
    const postRequest = await page.evaluate(() => JSON.parse(localStorage.getItem('word5-amber-pending-v1')));
    check(postRequest.event.kind === 1, 'verified card advances to real Amber post approval');
    const returnedPost = finalizeEvent(postRequest.event, secret);
    const returnPage = await context.newPage(), returnErrors: string[] = [];
    returnPage.on('pageerror', e => returnErrors.push(e.message));
    await returnPage.goto(page.url().split('#')[0] + `#amber-state=${postRequest.id}&amber-result=${encodeURIComponent(JSON.stringify(returnedPost))}`);
    await returnPage.waitForFunction(() => !location.hash && !!localStorage.getItem('word5-amber-returned-v1'));
    check(!returnErrors.length, 'fresh recap page restores actual Amber callback');
    check(await returnPage.evaluate(() => window.__publications.length === 0), 'restored signature never automatically publishes');
    await returnPage.close();
    await page.getByRole('button', {name:'Cancel',exact:true}).click();
    check(await page.evaluate(() => {
      const previous = window.NostrSession.getPlayer();
      localStorage.removeItem('spiders.nostr.player.v1');
      window.NostrSession.updatePlayer(previous);
      return window.NostrSession.getPlayer() === null;
    }), 'late recap session update cannot reconnect a signed-out account');
    await context.close();
  }
} finally {
  await browser.close();
  server.stop(true);
}
