import { describe, expect, test } from "bun:test";
import { finalizeEvent, generateSecretKey, getPublicKey, nip44, verifyEvent, type Event } from "nostr-tools";

const core = require("../js/player-sync.js") as any;

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key) };
}

function selfSigner(secret = generateSecretKey()) {
  const pubkey = getPublicKey(secret);
  const key = nip44.v2.utils.getConversationKey(secret, pubkey);
  return { pubkey, signer: { getPublicKey: async () => pubkey,
    signEvent: async (event: any) => finalizeEvent(event, secret),
    nip44Encrypt: async (_pubkey: string, plaintext: string) => nip44.v2.encrypt(plaintext, key),
    nip44Decrypt: async (_pubkey: string, ciphertext: string) => nip44.v2.decrypt(ciphertext, key) } };
}

function harness(identity = selfSigner()) {
  const events: Event[] = [], statuses: any[] = [];
  const storage = memoryStorage();
  let local: any = { periodId: 123, guesses: [], gameOver: false, hardMode: false, settingsUpdatedAt: 0, gameUpdatedAt: 0 };
  let completed = false;
  const options = {
    storage, getSigner: async () => identity.signer, verifyEvent,
    fetchEvents: async (filter: any) => events.filter((event) => event.pubkey === filter.authors[0] &&
      event.tags.some((tag) => tag[0] === "d" && filter["#d"].includes(tag[1]))),
    publishEvent: async (event: Event) => { events.push(event); return [{ relay: "wss://one.test", ok: true }, { relay: "wss://two.test", ok: true }]; },
    isServerCompleted: async () => completed,
    getLocalState: () => ({ ...local, guesses: [...local.guesses] }),
    applySettings: (preferences: any, updatedAt: number) => { local.hardMode = preferences.hardMode; local.settingsUpdatedAt = updatedAt; },
    applyGame: (state: any, updatedAt: number) => { local.guesses = [...state.guesses]; local.hardMode = state.hardMode; local.gameUpdatedAt = updatedAt; },
    onStatus: (status: any) => statuses.push(status), debounceMs: 0,
  };
  return { identity, events, statuses, storage, options, get local() { return local; }, set local(value) { local = value; },
    setCompleted(value: boolean) { completed = value; } };
}

describe("encrypted NIP-78 player sync", () => {
  test("opt-in self-encrypts settings and unfinished progress, then restores for the same npub", async () => {
    const h = harness();
    const first = core.createController(h.options);
    await first.enable();
    first.checkpointSettings(true, 100);
    first.checkpointGame(123, ["APPLE", "BRAVE"], true, 101, false);
    await first.flush();
    expect(h.events).toHaveLength(2);
    expect(h.events.map((event) => event.kind)).toEqual([30078, 30078]);
    expect(h.events.map((event) => event.tags.find((tag) => tag[0] === "d")?.[1]).sort()).toEqual([
      "word5:game:123:v1", "word5:settings:v1",
    ]);
    for (const event of h.events) {
      expect(verifyEvent(event)).toBe(true);
      expect(event.pubkey).toBe(h.identity.pubkey);
      expect(event.content).not.toContain("APPLE");
      expect(JSON.stringify(event)).not.toMatch(/nsec1|privkey|targetWord|solution/i);
    }
    h.local = { periodId: 123, guesses: [], gameOver: false, hardMode: false, settingsUpdatedAt: 0, gameUpdatedAt: 0 };
    const second = core.createController(h.options);
    await second.enable();
    expect(h.local).toMatchObject({ guesses: ["APPLE", "BRAVE"], hardMode: true, settingsUpdatedAt: 100, gameUpdatedAt: 101 });
  });

  test("disable is local and unsupported NIP-44 fails safely without publishing", async () => {
    const h = harness();
    const controller = core.createController(h.options);
    await controller.enable();
    controller.disable();
    controller.checkpointGame(123, ["APPLE"], false, 10, false);
    await controller.flush();
    expect(h.events).toHaveLength(0);
    expect(h.statuses.at(-1)).toMatchObject({ state: "disabled", enabled: false });
    const unsupported = core.createController({ ...h.options, getSigner: async () => ({
      getPublicKey: async () => h.identity.pubkey, signEvent: h.identity.signer.signEvent,
    }) });
    await expect(unsupported.enable()).rejects.toThrow("does not support NIP-44");
    const rejecting = core.createController({ ...h.options, getSigner: async () => ({ ...h.identity.signer,
      nip44Encrypt: async () => { throw new Error("remote signer rejected nip44_encrypt"); },
    }) });
    await expect(rejecting.enable()).rejects.toThrow("rejected nip44_encrypt");
    expect(h.events).toHaveLength(0);
  });

  test("rejects malformed, wrong-author, wrong-period and stale records; server completion wins", async () => {
    const h = harness();
    const encrypt = h.identity.signer.nip44Encrypt;
    const make = async (secret: Uint8Array, d: string, value: unknown, created_at: number) => finalizeEvent({ kind: 30078, created_at,
      tags: [["d", d], ["schema", "word5.encrypted-state.v1"]], content: await encrypt(h.identity.pubkey, JSON.stringify(value)) }, secret);
    h.events.push(await make(generateSecretKey(), "word5:game:123:v1", core.makeGame(123, ["APPLE"], false, 900), 9));
    h.events.push(await make(generateSecretKey(), "word5:game:wrong:v1", core.makeGame(123, ["APPLE"], false, 901), 10));
    h.events.push(await h.identity.signer.signEvent({ kind: 30078, created_at: 11,
      tags: [["d", "word5:game:123:v1"], ["schema", "word5.encrypted-state.v1"]],
      content: await encrypt(h.identity.pubkey, JSON.stringify({ broken: true })) }));
    // Use the real identity signer for records that pass author/signature checks.
    h.events.push(await h.identity.signer.signEvent({ kind: 30078, created_at: 12,
      tags: [["d", "word5:game:123:v1"], ["schema", "word5.encrypted-state.v1"]],
      content: await encrypt(h.identity.pubkey, JSON.stringify(core.makeGame(999, ["APPLE"], false, 902))) }));
    h.events.push(await h.identity.signer.signEvent({ kind: 30078, created_at: 13,
      tags: [["d", "word5:game:123:v1"], ["schema", "word5.encrypted-state.v1"]],
      content: await encrypt(h.identity.pubkey, JSON.stringify(core.makeGame(123, ["BRAVE"], true, 400))) }));
    h.local = { periodId: 123, guesses: ["APPLE"], gameOver: false, hardMode: false, settingsUpdatedAt: 0, gameUpdatedAt: 500 };
    await core.createController(h.options).enable();
    expect(h.local.guesses).toEqual(["APPLE"]);
    h.local.gameUpdatedAt = 0;
    h.setCompleted(true);
    await core.createController(h.options).enable();
    expect(h.local.guesses).toEqual(["APPLE"]);
  });

  test("strict payloads exclude answers, private keys and completed games", async () => {
    expect(core.validateGame({ schema: "word5.game.v1", periodId: 1, updatedAt: 1,
      state: { guesses: [], hardMode: false, targetWord: "APPLE" } }, 1)).toBeNull();
    expect(core.containsPrivateMaterial({ nsec: "nsec1secret" })).toBe(true);
    const h = harness();
    const controller = core.createController(h.options);
    await controller.enable();
    controller.checkpointGame(123, ["APPLE"], false, 10, true);
    await controller.flush();
    expect(h.events).toHaveLength(0);
  });
});

test("Amber init and local checkpoints wait for explicit actions; rejected proof is retryable", async () => {
  const h = harness();
  let encryptions = 0;
  const signer = { ...h.identity.signer, mode: 'amber', nip44Encrypt: async (pk: string, p: string) => {
    encryptions++; if (encryptions === 1) throw new Error('Permission cancelled'); return h.identity.signer.nip44Encrypt(pk, p);
  }};
  const c = core.createController({ ...h.options, getSigner: async () => signer });
  await c.init(); expect(encryptions).toBe(0);
  await expect(c.enable()).rejects.toThrow('Permission cancelled');
  expect(h.statuses.at(-1).state).toBe('error');
  await c.enable(); const count = encryptions;
  c.checkpointSettings(true, 100); await new Promise(r => setTimeout(r, 5));
  expect(encryptions).toBe(count); expect(h.events).toHaveLength(0);
});

test("disabling while signer resolves cannot enable or persist a late opt-in", async () => {
  const h = harness(); let release!: () => void;
  const gate = new Promise<void>(r => release = r);
  const c = core.createController({ ...h.options, getSigner: async () => { await gate; return { ...h.identity.signer, mode: 'amber' }; } });
  const work = c.enable(); c.disable(); release();
  await expect(work).rejects.toThrow();
  expect(c.isEnabled()).toBe(false);
  expect(h.storage.getItem(`word5-sync-enabled:${h.identity.pubkey}`)).toBeNull();
});

test("Amber rechecks fresh completion after decrypt and disposal invalidates a false completion response", async () => {
  for (const dispose of [false, true]) {
    const h = harness();
    h.events.push(await h.identity.signer.signEvent({ kind: 30078, created_at: 123,
      tags: [['d', 'word5:game:123:v1'], ['schema', 'word5.encrypted-state.v1']],
      content: await h.identity.signer.nip44Encrypt(h.identity.pubkey, JSON.stringify(core.makeGame(123, ['BRAVE'], false, 999))) }));
    let checks = 0, release!: () => void, reached!: () => void;
    const gate = new Promise<void>(r => release = r), second = new Promise<void>(r => reached = r);
    const c = core.createController({ ...h.options, getSigner: async () => ({ ...h.identity.signer, mode: 'amber' }),
      isServerCompleted: async () => { if (++checks === 2) { reached(); await gate; return !dispose; } return false; } });
    const work = c.enable(); await second;
    if (dispose) c.dispose(); release();
    if (dispose) await expect(work).rejects.toThrow(); else await work;
    expect(h.local.guesses).toEqual([]);
  }
});

test("signed-in default restores newer remote state before publishing; guest stays local", async () => {
  const h = harness();
  const seed = core.createController(h.options);
  await seed.enable();
  seed.checkpointSettings(true, 500);
  seed.checkpointGame(123, ['BRAVE'], true, 500, false);
  await seed.flush(); seed.dispose();
  h.storage.removeItem(`word5-sync-enabled:${h.identity.pubkey}`);
  h.local = { periodId:123, guesses:['APPLE'], gameOver:false, hardMode:false, settingsUpdatedAt:0, gameUpdatedAt:100 };
  const count = h.events.length;
  const guest = core.createController(h.options);
  await guest.init();
  expect(guest.isEnabled()).toBe(false);
  expect(h.local.guesses).toEqual(['APPLE']);
  guest.dispose();
  const signedIn = core.createController({ ...h.options, defaultEnabled:true });
  await signedIn.init();
  expect(signedIn.isEnabled()).toBe(true);
  expect(h.local.guesses).toEqual(['BRAVE']);
  expect(h.events.length).toBe(count);
  signedIn.dispose();
});

test("automatic sync never writes before restore succeeds or after account disposal", async () => {
  for (const dispose of [false, true]) {
    const h = harness();
    h.local.guesses = ['APPLE']; h.local.gameUpdatedAt = 100;
    let release!: () => void, reached!: () => void;
    const gate = new Promise<void>(r => release = r), waiting = new Promise<void>(r => reached = r);
    const controller = core.createController({ ...h.options, defaultEnabled:true,
      fetchEvents:async () => { reached(); await gate; if (!dispose) throw Error('relay unavailable'); return []; } });
    const work = controller.init(); await waiting;
    controller.checkpointGame(123, ['BRAVE'], false, 200, false);
    await controller.flush();
    expect(h.events).toHaveLength(0);
    if (dispose) controller.dispose(); release(); await work;
    expect(h.events).toHaveLength(0);
    expect(h.local.guesses).toEqual(['APPLE']);
    expect(controller.isEnabled()).toBe(false);
    if (!dispose) expect(h.statuses.at(-1)).toMatchObject({state:'error'});
  }
});

test('default sync preserves legacy preference and cannot replace undecryptable records', async () => {
  const h=harness();
  h.storage.setItem(`word5-sync-enabled:${h.identity.pubkey}`, '0');
  const seed=core.createController(h.options);await seed.enable();
  seed.checkpointGame(123,['BRAVE'],false,200,false);await seed.flush();seed.dispose();
  h.storage.setItem(`word5-sync-enabled:${h.identity.pubkey}`, '0');
  h.local.guesses=['APPLE'];h.local.gameUpdatedAt=300;
  const count=h.events.length;
  let calls=0;
  const signer={...h.identity.signer,nip44Decrypt:async (pk:string,value:string)=>{
    if (++calls>1) throw Error('fixture decrypt permission denied');
    return h.identity.signer.nip44Decrypt(pk,value);
  }};
  const controller=core.createController({...h.options,defaultEnabled:true,getSigner:async()=>signer});
  await controller.init();
  expect(h.storage.getItem(`word5-sync-enabled:${h.identity.pubkey}`)).toBe('0');
  expect(controller.isEnabled()).toBe(false);expect(h.local.guesses).toEqual(['APPLE']);
  expect(h.events.length).toBe(count);expect(h.statuses.at(-1).message).toContain('decrypt permission denied');
  controller.dispose();
});
