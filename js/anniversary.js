const $ = (id) => document.getElementById(id),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const RELAYS = [
  "wss://relay.damus.io",
  "wss://nos.lol",
  "wss://relay.primal.net",
];
const identity = () => {
  const p = window.NostrSession?.getPlayer();
  return p?.linked_pubkey || p?.pubkey || null;
};
let recap,
  index = 0,
  roster = [],
  friend = null,
  followState = null,
  shareText = "",
  toolsPromise,
  generation = 0,
  openRequest = 0;
const tools = () =>
  (toolsPromise ||= import("https://esm.sh/nostr-tools@2.10.4?bundle"));
const api = async (path) => {
  const r = await fetch(path);
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "Could not load recap");
  return d;
};
const safePicture = (s) => {
  try {
    const u = new URL(s);
    return u.protocol === "https:" && !u.username && !u.password ? u.href : "";
  } catch {
    return "";
  }
};
function avatar(p) {
  return `<span class="avatar" data-avatar="${p.pubkey}">${safePicture(p.picture) ? `<img src="${esc(p.picture)}" alt="${esc(p.name)} avatar" referrerpolicy="no-referrer">` : '<span aria-label="No profile picture">👤</span>'}</span>`;
}
function pair(a, b) {
  return `<div class="pair"><div class="person">${avatar(a)}<strong data-name="${a.pubkey}">${esc(a.name)}</strong></div><span aria-hidden="true">×</span><div class="person">${avatar(b)}<strong data-name="${b.pubkey}">${esc(b.name)}</strong></div></div>`;
}
function comparison(c) {
  return `${pair(c.player, c.friend)}<p class="sub">${c.shared} shared puzzles</p><div class="stats"><div><b>${c.ahead}</b><span>${esc(c.player.name)} used fewer guesses</span></div><div><b>${c.same}</b><span>Same result</span></div><div><b>${c.behind}</b><span>${esc(c.friend.name)} used fewer guesses</span></div></div>${!c.shared ? "<p>No shared puzzles in the recorded period yet.</p>" : ""}`;
}
function slides() {
  return [
    () =>
      `<h1>One word a day.<br><em>You kept coming back.</em></h1>${avatar(recap.player)}<p>A year of small daily challenges. Here’s ${esc(recap.player.name)}’s part in it.</p>`,
    () =>
      recap.games
        ? `<div class="big">${recap.wins}</div><h2>wins shared on Nostr.</h2><p>${recap.games} recorded games in this recap. Every one a reason to come back for the next word.</p>`
        : "<h2>A story still to be written.</h2><p>We haven’t recovered public Word5 results for this profile in the recap period. Playing without sharing is still playing.</p>",
    () =>
      `<h2>How the words<br><em>fell into place.</em></h2><p>Guesses used in ${recap.games} recovered public games.</p><div class="chart">${Object.entries(
        recap.distribution,
      )
        .map(
          ([k, n]) =>
            `<div class="bar ${n === Math.max(...Object.values(recap.distribution)) && n ? "best" : ""}"><label>${k}</label><div style="width:${Math.max(8, (n / Math.max(1, ...Object.values(recap.distribution))) * 85)}%">${n}</div></div>`,
        )
        .join("")}</div>`,
    () =>
      `<h2>Down to the<br><em>last guess.</em></h2><div class="big">${recap.distribution["6"]}</div><p class="sub">sixth-guess escapes.</p><p>${recap.distribution["6"] ? "One row left. One more chance. The word landed just in time." : "No sixth-guess wins in the recovered games. There are plenty of ways to find the word."}</p>`,
    () =>
      recap.twin
        ? `<h2>Your Word5 twin.</h2>${pair(recap.player, recap.twin.player)}<p class="sub">Same result on <em>${recap.twin.same} of ${recap.twin.shared}</em> shared puzzles.</p><p class="note">Closest by same-result rate among ${recap.eligible} eligible recorded players. At least 30 shared puzzles; this is a resemblance in results, not a measure of skill.</p>`
        : "<h2>Your Word5 twin.</h2><p>No close match to show yet. We need at least 30 shared puzzles with another recorded player.</p>",
    () =>
      `<h2>Compare with<br><em>a friend.</em></h2><p id="friendStatus" role="status"></p><button id="loadFollows">Load people I follow</button><div id="picker" hidden><label for="friendSearch">Search your follows who played Word5</label><input id="friendSearch" type="search" placeholder="Name or npub"><div id="friends"></div></div><div id="friendComparison"></div>`,
    () =>
      `<h2>A small daily ritual.<br><em>Worth sharing.</em></h2><p>Thanks for showing up and playing. Word5 wouldn’t be the same without its players.</p><label for="shareText">Your Nostr post</label><textarea id="shareText">${esc(shareText)}</textarea><div class="actions"><button id="publish">Post to Nostr…</button><button id="copy">Copy link</button><button id="image">Save card</button></div><p id="shareStatus" role="status">Review your text, then approve posting with your signer. Nothing is posted automatically.</p>`,
  ];
}
function render() {
  const list = slides();
  $("slide").innerHTML = list[index]();
  $("position").textContent = `${index + 1} / ${list.length}`;
  $("prev").disabled = index === 0;
  $("next").textContent = index === list.length - 1 ? "Replay ↻" : "Next →";
  $("dots").innerHTML = list
    .map(
      (_, i) =>
        `<button class="${i === index ? "active" : ""}" aria-label="Slide ${i + 1}" aria-current="${i === index ? "step" : "false"}" data-slide="${i}"></button>`,
    )
    .join("");
  $("dots")
    .querySelectorAll("button")
    .forEach((b) => (b.onclick = () => show(+b.dataset.slide)));
  $("slide")
    .querySelectorAll("img")
    .forEach(
      (img) =>
        (img.onerror = () => {
          img.parentElement.textContent = "👤";
        }),
    );
  if (index === 5) setupFriends();
  if (index === 6) setupShare();
  void hydrateProfiles();
}
function show(n) {
  generation++;
  if ($("shareText")) shareText = $("shareText").value;
  index = Math.max(0, Math.min(slides().length - 1, n));
  render();
}
async function open(value) {
  const request = ++openRequest;
  generation++;
  $("loadStatus").textContent = "Loading your year…";
  try {
    const loaded = await api(
      "/api/anniversary?player=" + encodeURIComponent(value),
    );
    if (request !== openRequest) return;
    recap = loaded;
    history.replaceState(null, "", "/anniversary/" + recap.player.npub);
    $("loader").hidden = true;
    $("story").hidden = false;
    $("playerName").textContent = recap.player.name;
    $("about").textContent =
      `${recap.source} Period: ${recap.from.slice(0, 10)} through ${recap.cutoff.slice(0, 10)}, captured ${recap.cutoff}. ${recap.recordedPlayers} recorded profiles. No solution words or private synced games are used.`;
    shareText = `My year in Word5: ${recap.wins} wins in ${recap.games} recorded games. One word a day.\n${location.href}\n#Word5`;
    index = 0;
    friend = null;
    followState = null;
    render();
  } catch (e) {
    if (request === openRequest) $("loadStatus").textContent = e.message;
  }
}
$("profileForm").onsubmit = (e) => {
  e.preventDefault();
  ownAccount = false;
  open($("npub").value.trim());
};
$("mine").onclick = () =>
  identity()
    ? open(identity())
    : ($("loadStatus").textContent =
        "Sign in to Word5 to open your recap automatically.");
$("prev").onclick = () => show(index - 1);
$("next").onclick = () => show(index === 6 ? 0 : index + 1);
document.addEventListener("keydown", (e) => {
  if (/INPUT|TEXTAREA/.test(e.target.tagName) || !recap) return;
  if (e.key === "ArrowRight") show(index + 1);
  if (e.key === "ArrowLeft") show(index - 1);
  if (e.key === "Escape") location.href = "/";
});
async function getFollows(pk) {
  const key = "word5-anniversary-follows:" + pk;
  try {
    const cached = JSON.parse(sessionStorage.getItem(key));
    if (cached?.at > Date.now() - 300000) return cached.keys;
  } catch {}
  const { SimplePool, verifyEvent } = await tools(),
    pool = new SimplePool();
  try {
    const events = await pool.querySync(RELAYS, {
      kinds: [3],
      authors: [pk],
      limit: 1,
    });
    const event = events
      .filter((e) => e.pubkey === pk && e.kind === 3 && verifyEvent(e))
      .sort(
        (a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id),
      )[0];
    if (!event)
      throw Error(
        "No public follows list was returned. Try again, or check that your profile publishes one.",
      );
    const keys = [
      ...new Set(
        event.tags
          .filter((t) => t[0] === "p" && /^[0-9a-f]{64}$/.test(t[1]))
          .map((t) => t[1]),
      ),
    ];
    sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), keys }));
    return keys;
  } finally {
    pool.close(RELAYS);
  }
}
function setupFriends() {
  const pk = identity(),
    version = generation,
    current = () => generation === version && index === 5 && identity() === pk;
  $("friendStatus").textContent = pk
    ? "Uses the signed-in viewer’s public Nostr follows, even when viewing someone else’s recap."
    : "Open Word5 and sign in to choose from your own follows. You can still view the recap and automatic twin.";
  $("loadFollows").disabled = !pk;
  $("loadFollows").onclick = async () => {
    const button = $("loadFollows");
    button.disabled = true;
    $("friendStatus").textContent = "Loading your public follows…";
    try {
      const [keys, data] = await Promise.all([
        getFollows(pk),
        roster.length
          ? Promise.resolve({ players: roster })
          : api("/api/anniversary/roster"),
      ]);
      if (!current()) {
        if (generation === version && index === 5)
          $("friendStatus").textContent =
            "Account changed. Reload the recap to use the current account’s follows.";
        return;
      }
      roster = data.players;
      const allowed = new Set(keys);
      followState = roster.filter(
        (p) => p.pubkey !== recap.player.pubkey && allowed.has(p.pubkey),
      );
      $("friendStatus").textContent = followState.length
        ? `${followState.length} ${followState.length === 1 ? "person you follow has" : "people you follow have"} results in this snapshot.`
        : "No people in your public follows have recorded Word5 results at this cutoff.";
      $("picker").hidden = !followState.length;
      renderFriends();
    } catch (e) {
      if (current()) $("friendStatus").textContent = e.message;
    } finally {
      if (button.isConnected) button.disabled = !pk;
    }
  };
  if (followState) {
    $("picker").hidden = !followState.length;
    renderFriends();
  }
  if (friend) $("friendComparison").innerHTML = comparison(friend);
  $("friendSearch").oninput = renderFriends;
}
function renderFriends() {
  const query = $("friendSearch").value.toLowerCase(),
    matches = (followState || []).filter((p) =>
      (p.name + " " + p.npub).toLowerCase().includes(query),
    );
  $("friends").innerHTML =
    matches
      .slice(0, 40)
      .map(
        (p) =>
          `<button class="friend" data-pk="${p.pubkey}">${avatar(p)}<span><strong data-name="${p.pubkey}">${esc(p.name)}</strong><small>${p.games} recorded games · ${esc(p.npub.slice(0, 15))}…</small></span></button>`,
      )
      .join("") || "<p>No matching people.</p>";
  void hydrateProfiles();
  $("friends")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = async () => {
          const version = generation,
            pk = identity(),
            base = recap.player.pubkey;
          try {
            const result = await api(
              `/api/anniversary/compare?player=${recap.player.pubkey}&friend=${b.dataset.pk}`,
            );
            if (
              generation !== version ||
              index !== 5 ||
              identity() !== pk ||
              recap.player.pubkey !== base
            )
              return;
            friend = result;
            $("friendComparison").innerHTML = comparison(result);
            $("friendComparison")
              .querySelectorAll("img")
              .forEach(
                (i) => (i.onerror = () => (i.parentElement.textContent = "👤")),
              );
            void hydrateProfiles();
          } catch (e) {
            if (generation === version && index === 5 && identity() === pk)
              $("friendStatus").textContent = e.message;
          }
        }),
    );
}
function setupShare() {
  const version = generation,
    status = (text) => {
      if (generation === version && index === 6 && $("shareStatus"))
        $("shareStatus").textContent = text;
    };
  $("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      status("Recap link copied.");
    } catch {
      status("Copy this link: " + location.href);
    }
  };
  $("image").onclick = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 630;
    const c = canvas.getContext("2d");
    c.fillStyle = "#121213";
    c.fillRect(0, 0, 1200, 630);
    c.fillStyle = "#c4b5fd";
    c.font = "bold 28px system-ui";
    c.fillText("YOUR YEAR IN WORD5 · 2026", 70, 90);
    c.fillStyle = "#fff";
    c.font = "bold 46px system-ui";
    c.fillText(recap.player.name.slice(0, 35), 70, 175);
    c.fillStyle = "#fb923c";
    c.font = "bold 130px system-ui";
    c.fillText(String(recap.wins), 70, 335);
    c.fillStyle = "#fff";
    c.font = "40px system-ui";
    c.fillText("wins shared on Nostr", 70, 400);
    c.fillStyle = "#a7a7b4";
    c.font = "22px system-ui";
    c.fillText(
      "Recovered public games · snapshot " + recap.cutoff.slice(0, 10),
      70,
      485,
    );
    c.fillText("One word a day. You kept coming back.", 70, 550);
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "word5-year-2026.png";
    a.click();
    status("Card downloaded. Attach it yourself if you want it in your post.");
  };
  $("publish").onclick = async () => {
    const button = $("publish"),
      pk = identity();
    if (!pk) {
      status("Sign in through Word5 first to post with your own identity.");
      return;
    }
    const content = $("shareText").value.trim();
    if (!content) {
      status("Write a post first.");
      return;
    }
    if (
      !confirm(
        "Publish this text publicly to Nostr with your signed-in account?",
      )
    )
      return;
    button.disabled = true;
    let pool;
    try {
      const signer = await window.NostrSigners.getActiveSigner();
      if (
        generation !== version ||
        index !== 6 ||
        (await signer.getPublicKey()) !== pk ||
        identity() !== pk
      )
        throw Error("Signer account changed. Please retry.");
      const { SimplePool, verifyEvent } = await tools();
      const unsigned = {
        kind: 1,
        created_at: Math.floor(Date.now() / 1000),
        tags: [
          ["t", "Word5"],
          ["r", location.href],
        ],
        content,
      };
      const event = await signer.signEvent(unsigned);
      if (
        event.pubkey !== pk ||
        event.content !== content ||
        JSON.stringify(event.tags) !== JSON.stringify(unsigned.tags) ||
        event.kind !== 1 ||
        event.created_at !== unsigned.created_at ||
        !verifyEvent(event) ||
        identity() !== pk ||
        generation !== version ||
        index !== 6
      )
        throw Error(
          "Signer returned a different or invalid event. Nothing was published.",
        );
      pool = new SimplePool();
      const results = await Promise.allSettled(pool.publish(RELAYS, event));
      const count = results.filter((r) => r.status === "fulfilled").length;
      if (!count) throw Error("No relay accepted the post.");
      status(
        `Posted: ${count} relay${count === 1 ? "" : "s"} accepted your post.`,
      );
    } catch (e) {
      status(e.message);
    } finally {
      pool?.close(RELAYS);
      button.disabled = false;
    }
  };
}
const selected = location.pathname.match(/^\/anniversary\/([^/]+)\/?$/)?.[1];
let ownAccount = !selected;
let currentAccount;
function openCurrentAccount() {
  if (!ownAccount) return;
  const account = identity();
  if (account === currentAccount && account) return;
  currentAccount = account;
  if (account) {
    $("profileForm").hidden = true;
    $("otherPlayer").hidden = true;
    $("mine").hidden = true;
    $("recapSignIn").hidden = true;
    void open(account);
  } else {
    ++openRequest; ++generation; recap = null;
    $("story").hidden = true; $("loader").hidden = false;
    $("otherPlayer").hidden = false; $("profileForm").hidden = false;
    $("mine").hidden = true; $("recapSignIn").hidden = false;
    $("loadStatus").textContent = "Sign in to Word5 to open your recap automatically.";
  }
}
if (selected) open(decodeURIComponent(selected));
else Promise.resolve(window.NostrSession?.whenReady).then(openCurrentAccount);
window.addEventListener("player-ready", openCurrentAccount);
window.addEventListener("storage", event => {
  if (event.key === "spiders.nostr.player.v1" || event.key === null) openCurrentAccount();
});

const profileCache = new Map(),
  profilePending = new Set();
async function hydrateProfiles() {
  const keys = [
    ...new Set(
      [...document.querySelectorAll("[data-avatar]")].map(
        (e) => e.dataset.avatar,
      ),
    ),
  ].slice(0, 42);
  // Successful and absent profiles are cached for this page. Only visible identities are queried.
  const needed = keys.filter(
    (k) => !profileCache.has(k) && !profilePending.has(k),
  );
  for (const pk of needed) profilePending.add(pk);
  if (needed.length) {
    let pool;
    try {
      const { SimplePool, verifyEvent } = await tools();
      pool = new SimplePool();
      const events = await pool.querySync(RELAYS, {
        kinds: [0],
        authors: needed,
        limit: needed.length,
      });
      for (const pk of needed) {
        const e = events
          .filter((e) => e.kind === 0 && e.pubkey === pk && verifyEvent(e))
          .sort(
            (a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id),
          )[0];
        let p = null;
        try {
          const raw = JSON.parse(e.content);
          p = {
            name: String(raw.display_name || raw.name || "").slice(0, 64),
            picture: safePicture(raw.picture),
          };
        } catch {}
        profileCache.set(pk, p);
      }
    } catch {
    } finally {
      pool?.close(RELAYS);
      for (const pk of needed) profilePending.delete(pk);
    }
  }
  for (const pk of keys) {
    const p = profileCache.get(pk);
    if (!p) continue;
    document.querySelectorAll(`[data-name="${pk}"]`).forEach((e) => {
      if (p.name) e.textContent = p.name;
    });
    if (p.picture)
      document.querySelectorAll(`[data-avatar="${pk}"]`).forEach((e) => {
        if (e.querySelector("img")?.src === p.picture) return;
        const img = document.createElement("img");
        img.src = p.picture;
        img.alt = (p.name || "Nostr profile") + " avatar";
        img.referrerPolicy = "no-referrer";
        img.onerror = () => {
          e.textContent = "👤";
        };
        e.replaceChildren(img);
      });
  }
}
