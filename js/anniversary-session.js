// Read the existing game identity without creating a new guest key on a shared recap.
(() => {
  const getPlayer = () => {
    try {
      return (
        JSON.parse(localStorage.getItem("spiders.nostr.player.v1")) || null
      );
    } catch {
      return null;
    }
  };
  window.NostrSession = { getPlayer, whenReady: Promise.resolve(getPlayer()) };
})();
