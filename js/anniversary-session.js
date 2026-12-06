// Read the game identity without creating a guest key on a shared recap.
(() => {
  const key = "spiders.nostr.player.v1";
  const getPlayer = () => {
    try { return JSON.parse(localStorage.getItem(key)) || null; }
    catch { return null; }
  };
  // Amber's validated callback returns the current player. Preserve the same
  // session contract as the game, including manual returns and resumed tabs.
  const identity = player => player?.linked_pubkey || player?.pubkey;
  const updatePlayer = player => {
    const current = getPlayer();
    // Recap returns can update the same session, never reconnect a signed-out
    // viewer or replace an account/mode selected while approval was pending.
    if (!current || !player || identity(current) !== identity(player) || current.auth_mode !== player.auth_mode) return current;
    if (player) localStorage.setItem(key, JSON.stringify(player));
    window.dispatchEvent(new Event("player-ready"));
    return player;
  };
  const session = { getPlayer, updatePlayer, whenReady: null };
  window.NostrSession = session;
  session.whenReady = Promise.resolve().then(async () => {
    const player = getPlayer();
    if (!player) return null;
    const restored = await window.AmberSigner.restore(player);
    if (JSON.stringify(getPlayer()) !== JSON.stringify(player)) return getPlayer();
    return updatePlayer(restored);
  });
})();
