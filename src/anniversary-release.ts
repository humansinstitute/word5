export const ANNIVERSARY_UNLOCK = "2026-12-06T00:00:00.000Z";
export const BIRTHDAY_END = "2026-12-13T00:00:00.000Z";
const unlockMs = Date.parse(ANNIVERSARY_UNLOCK);

export function anniversaryAvailability(now = Date.now()) {
  return { available: now >= unlockMs, birthdayAvailable: now >= unlockMs && now < Date.parse(BIRTHDAY_END), birthdayEnd: BIRTHDAY_END, unlockAt: ANNIVERSARY_UNLOCK, serverTime: new Date(now).toISOString() };
}

// Apply before static routing, including the downloadable snapshot and direct HTML.
export function anniversaryReleaseResponse(path: string, now = Date.now()): Response | null {
  const status = anniversaryAvailability(now);
  const headers = { "cache-control": "no-store" };
  if (path === "/api/anniversary-status") return Response.json(status, {headers});
  const recap = /^\/anniversary(?:\.html|\/|$)/.test(path) ||
    /^\/api\/anniversary(?:\/|$)/.test(path) || path === "/assets/word5-anniversary-2026.json";
  if (recap && !status.available) return Response.json({error:"Your year in Word5 opens on 6 December 2026 at 00:00 UTC.", ...status}, {status:404, headers});
  return null;
}
