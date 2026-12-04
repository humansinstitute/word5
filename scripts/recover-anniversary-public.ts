// Bounded, read-only public relay recovery. Writes evidence only to an explicit directory.
// No signer, production database, private sync kinds, relay EVENT writes or solution payloads.
import { resolve, join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Database } from 'bun:sqlite';
import { nip19, validateEvent, verifyEvent, getEventHash } from 'nostr-tools';
import { SocialHistory, normalizePublicScoreEvent } from '../src/social-history';
import { acceptedOutcomes } from '../src/reconciliation';
import { normalizeScores } from '../src/anniversary';
const out = process.argv[2];
if (!out) throw Error('Usage: bun scripts/recover-anniversary-public.ts <isolated-evidence-directory>');
mkdirSync(out,{recursive:true});
const snapshot = await Bun.file('assets/word5-anniversary-2026.json').json();
const from = Math.floor(Date.parse(snapshot.from)/1000), cutoff = Math.floor(Date.parse(snapshot.cutoff)/1000);
const pete = nip19.decode('npub1jss47s4fvv6usl7tn6yp5zamv2u60923ncgfea0e6thkza5p7c3q0afmzy').data as string;
const coverage:any[] = [], events = new Map<string,any>(), rejected:Record<string,number>={};
function query(relay:string, filters:any[]):Promise<{events:any[],status:string}> {
 return new Promise(done=>{
  const rows:any[]=[];let finished=false;const ws=new WebSocket(relay);
  const finish=(status:string)=>{if(finished)return;finished=true;clearTimeout(timer);ws.close();done({events:rows,status});};
  const timer=setTimeout(()=>finish('timeout'),8000);
  ws.onopen=()=>ws.send(JSON.stringify(['REQ','recovery',...filters]));
  ws.onmessage=message=>{try{const m=JSON.parse(String(message.data));if(m[0]==='EVENT'&&m[1]==='recovery'&&rows.length<6000)rows.push(m[2]);if(m[0]==='EOSE')finish('eose');if(m[0]==='CLOSED')finish('closed:'+String(m[2]).slice(0,160));}catch{}};
  ws.onerror=()=>finish('connection-error');ws.onclose=()=>finish('closed');
 });
}
const relays=new Set(['wss://relay.damus.io','wss://nos.lol','wss://relay.snort.social','wss://relay.primal.net','wss://main.relay.gamestr.io','wss://relay.nostr.band','wss://nostr.wine','wss://offchain.pub']);
for(const relay of ['wss://relay.damus.io','wss://nos.lol']){
 const r=await query(relay,[{kinds:[10002],authors:[pete],limit:3}]);
 coverage.push({relay,discovery:true,status:r.status,received:r.events.length});
 for(const e of r.events)if(validateEvent(e)&&verifyEvent(e)&&getEventHash(e)===e.id)for(const t of e.tags)if(t[0]==='r'&&/^wss:\/\//.test(t[1])&&relays.size<12)relays.add(t[1]);
}
await Promise.all([...relays].map(async relay=>{
 for(let since=from;since<=cutoff;since+=30*86400){
  const end=Math.min(cutoff,since+30*86400-1);let until=end;
  for(let page=0;page<3;page++){
   const r=await query(relay,[{kinds:[1,5555],'#t':['word5','Word5','WORD5'],since,until,limit:2000},{kinds:[1,5555],authors:[pete],since,until,limit:2000}]);
   coverage.push({relay,since,until,page,status:r.status,received:r.events.length});
   for(const event of r.events){try{normalizePublicScoreEvent(event);events.set(event.id,event);}catch(e){const reason=String((e as Error).message);rejected[reason]=(rejected[reason]||0)+1;}}
   if(r.status!=='eose'||r.events.length<2000)break;
   const oldest=Math.min(...r.events.map(e=>e.created_at));if(oldest<=since||oldest>=until)break;until=oldest-1;
  }
 }
 console.log('relay complete',relay);
}));
const db=new Database(join(out,'recovery.sqlite'));
db.exec('CREATE TABLE raw_events(event_id TEXT PRIMARY KEY,pubkey TEXT,kind INTEGER,created_at INTEGER,event_json TEXT); CREATE TABLE player_stats_snapshots(event_id TEXT PRIMARY KEY,pubkey TEXT,period_id INTEGER,stats_json TEXT)');
const history=new SocialHistory(db);
const bootstrap=history.bootstrap(resolve('assets/word5-social-history.ndjson.gz'));
const baseline=acceptedOutcomes(db,Date.parse(snapshot.cutoff),true);
let inserted=0;for(const event of events.values())if(history.archive(event,'anniversary-public-recovery',[...relays]).inserted)inserted++;
const accepted=acceptedOutcomes(db,Date.parse(snapshot.cutoff),true);
const recovered=normalizeScores(accepted.outcomes,Math.floor(from/86400),Math.floor(cutoff/86400));
const existing=new Map(snapshot.rows.map((r:any)=>[`${r.pubkey}:${r.periodId}`,r]));let conflictsWithSnapshot=0,added=0;
for(const r of recovered){const key=`${r.pubkey}:${r.periodId}`,old:any=existing.get(key);if(old&&old.result!==r.result){conflictsWithSnapshot++;continue;}if(!old){existing.set(key,r);added++;}}
// Do not refresh profile metadata or the campaign cutoff during score recovery.
const candidate={...snapshot,rows:normalizeScores([...existing.values()] as any,Math.floor(from/86400),Math.floor(cutoff/86400))};
const counts=(rows:any[])=>({outcomes:rows.length,players:new Set(rows.map(r=>r.pubkey)).size,pete:rows.filter(r=>r.pubkey===pete).length});
const report={from:snapshot.from,cutoff:snapshot.cutoff,relays:[...relays],coverage,rejected,verifiedUniqueEvents:events.size,inserted,bootstrap,isolatedBefore:counts(baseline.outcomes),isolatedAfter:counts(accepted.outcomes),before:counts(snapshot.rows),after:counts(candidate.rows),added,canonicalConflicts:accepted.conflicts,conflictsWithSnapshot,profilesBefore:Object.keys(snapshot.profiles).length,profilesAfter:Object.keys(candidate.profiles).length,limits:'12 relays maximum, 30-day windows, 3 pages/window, 2000/filter/page, 8s request timeout; tag and Pete-author queries only. Relay retention, untagged non-Pete posts and timestamp pagination ties prevent completeness claims. Raw retained events are validated public kinds 1/5555 only; no private sync.'};
writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2));
writeFileSync(join(out,'candidate.json'),JSON.stringify(candidate));
writeFileSync(join(out,'verified-public-events.ndjson'),[...events.values()].map(event=>JSON.stringify({event})).join('\n'));
db.close();console.log(JSON.stringify({...report,coverage:coverage.length,canonicalConflicts:accepted.conflicts.length}));
