import { expect, test } from 'bun:test';
import { anniversaryAvailability, anniversaryReleaseResponse, ANNIVERSARY_UNLOCK } from '../src/anniversary-release';
import { getCurrentPeriodId, getGameNumberForPeriod, getDateForPeriod } from '../src/word5';
const boundary=Date.parse(ANNIVERSARY_UNLOCK);
test('anniversary opens exactly at the UTC game 793 rollover',()=>{
 for(const [delta,available,puzzle] of [[-1,false,792],[0,true,793],[1,true,793]] as const){
  const now=boundary+delta;
  expect(anniversaryAvailability(now).available).toBe(available);
  expect(getGameNumberForPeriod(getCurrentPeriodId(now))).toBe(puzzle);
 }
 expect(getCurrentPeriodId(boundary)).toBe(20793);
 expect(getDateForPeriod(20793)).toBe('2026-12-06');
 // December 6 already locally in Perth and UTC+14 is still locked before UTC rollover.
 expect(anniversaryAvailability(Date.parse('2026-12-06T00:00:00+14:00')).available).toBe(false);
 expect(anniversaryAvailability(Date.parse('2026-12-06T00:00:00+08:00')).available).toBe(false);
});
test('every recap route and raw snapshot stays unavailable with no cached denial',async()=>{
 for(const path of ['/anniversary','/anniversary/','/anniversary/npub1example','/anniversary.html','/api/anniversary','/api/anniversary/compare','/api/anniversary/roster','/assets/word5-anniversary-2026.json']){
  const denied=anniversaryReleaseResponse(path,boundary-1)!;
  expect(denied.status).toBe(404);expect(denied.headers.get('cache-control')).toBe('no-store');
  expect(await denied.text()).not.toContain('distribution');
  expect(anniversaryReleaseResponse(path,boundary)).toBeNull();
  expect(anniversaryReleaseResponse(path,boundary+1)).toBeNull();
 }
 for(const path of ['/','/index.html','/social.html','/chat.html','/api/day','/api/player-history','/assets/birthday-preview.css'])expect(anniversaryReleaseResponse(path,boundary-1)).toBeNull();
 const status=anniversaryReleaseResponse('/api/anniversary-status',boundary-1)!;
 expect(status.headers.get('cache-control')).toBe('no-store');
 expect(await status.json()).toEqual({available:false,birthdayAvailable:false,birthdayEnd:"2026-12-13T00:00:00.000Z",unlockAt:ANNIVERSARY_UNLOCK,serverTime:new Date(boundary-1).toISOString()});
});

test('birthday banner stays for exactly one UTC week while recap remains open',()=>{
 expect(anniversaryAvailability(Date.parse('2026-12-05T23:59:59.999Z')).birthdayAvailable).toBe(false);
 for(const instant of ['2026-12-06T00:00:00.000Z','2026-12-07T12:00:00.000Z','2026-12-12T23:59:59.999Z'])expect(anniversaryAvailability(Date.parse(instant)).birthdayAvailable).toBe(true);
 const after=anniversaryAvailability(Date.parse('2026-12-13T00:00:00.000Z'));
 expect(after.birthdayAvailable).toBe(false);expect(after.available).toBe(true);
});
