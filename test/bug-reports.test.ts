import {test,expect} from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Database} from 'bun:sqlite';
import {finalizeEvent,generateSecretKey,getPublicKey} from 'nostr-tools';
import {BugReports} from '../src/bug-reports';
import {operatorHash} from '../src/operator-authorization';
const base='https://fixture.example/word5/', owner=generateSecretKey(),support=generateSecretKey(),other=generateSecretKey();
const create=(id=crypto.randomUUID())=>({clientRequestId:id,title:'<img src=x onerror=alert(1)>',description:'Private problem',context:{client:'web',version:'fixture',periodId:20000}});
function auth(action:string,body:any,key=owner,change:(e:any)=>void=()=>{},raw=JSON.stringify(body)){
 const e:any={kind:27235,created_at:Math.floor(Date.now()/1000),content:'',tags:[['u',base+'api/bug-reports/'+action],['method','POST'],['payload',operatorHash(raw)],['nonce',crypto.randomUUID()]]};change(e);
 return new Request('http://untrusted-host/api/bug-reports/'+action,{method:'POST',headers:{authorization:'Nostr '+Buffer.from(JSON.stringify(finalizeEvent(e,key))).toString('base64')},body:raw});
}
const fixture=()=>new BugReports(new Database(':memory:'),base,[getPublicKey(support)]);
const call=(s:BugReports,a:string,b:any,k=owner)=>s.handle(auth(a,b,k),a);
test('persist reports and messages, idempotent retries and revision conflict are atomic',async()=>{
 const s=fixture(),b=create(),a=await call(s,'create',b);expect(a.report.revision).toBe(1);expect(a.report.messages).toEqual([]);
 const reopened=new BugReports(s.db,base,[getPublicKey(support)]);expect((await call(reopened,'get',{reportId:a.report.id})).report.description).toBe('Private problem');
 expect((await call(s,'create',b)).report.id).toBe(a.report.id);
 await expect(call(s,'create',{...b,title:'changed'})).rejects.toThrow('different content');
 const reply={reportId:a.report.id,clientRequestId:crypto.randomUUID(),body:'Support question'};
 const r=await call(s,'reply',reply,support);expect(r.report.messages[0].authorRole).toBe('support');expect(r.report.revision).toBe(2);
 expect((await call(s,'reply',reply,support)).report.messages.length).toBe(1);
 await expect(call(s,'update',{reportId:a.report.id,clientRequestId:crypto.randomUUID(),expectedRevision:1,status:'fixed',body:'should rollback'},support)).rejects.toThrow('changed');
 const closed=await call(s,'update',{reportId:a.report.id,clientRequestId:crypto.randomUUID(),expectedRevision:2,status:'closed',body:'Resolved'},support);expect(closed.report.revision).toBe(3);
 expect((await call(s,'reply',{...reply,clientRequestId:crypto.randomUUID(),body:'Please reopen'})).report.messages.at(-1).authorRole).toBe('player');
 s.db.close();
});
test('owner isolation, support authority and bounded summaries',async()=>{
 const s=fixture(),a=await call(s,'create',create());
 await expect(call(s,'get',{reportId:a.report.id},other)).rejects.toThrow('unavailable');
 for(const action of ['reply','update'])await expect(call(s,action,{reportId:a.report.id,clientRequestId:crypto.randomUUID(),body:'no',expectedRevision:1,status:'fixed'},other)).rejects.toThrow();
 await expect(call(s,'update',{reportId:a.report.id,clientRequestId:crypto.randomUUID(),expectedRevision:1,status:'fixed'})).rejects.toThrow('Support access');
 await expect(call(s,'list',{scope:'all'})).rejects.toThrow('Support access');
 expect((await call(s,'list',{},other)).reports).toEqual([]);
 const mine=await call(s,'list',{});expect(mine.reports[0].ownerPubkey).toBeUndefined();expect(mine.reports[0].description).toBeUndefined();
 expect((await call(s,'list',{scope:'all'},support)).reports[0].ownerPubkey).toBe(getPublicKey(owner));
 await call(s,'create',create());const p=await call(s,'list',{limit:1});expect(p.nextCursor).toBeString();const q=await call(s,'list',{limit:1,cursor:p.nextCursor});expect(q.reports[0].id).not.toBe(p.reports[0].id);expect(q.nextCursor).toBeNull();
 for(const options of [{limit:100},{cursor:'x'},{status:'secret'}])await expect(call(s,'list',options)).rejects.toThrow();s.db.close();
});
test('exact authentication URL hash kind timestamp signature tags and replay',async()=>{
 const s=fixture(),b=create();
 const changes=[(e:any)=>e.tags[0][1]='https://evil.example/api/bug-reports/create',(e:any)=>e.tags[1][1]='GET',(e:any)=>e.tags[2][1]='0'.repeat(64),(e:any)=>e.tags.push(['u',base]),(e:any)=>e.tags.push(['extra','value']),(e:any)=>e.created_at-=120,(e:any)=>e.kind=1,(e:any)=>e.content='secret'];
 for(const change of changes)await expect(s.handle(auth('create',b,owner,change),'create')).rejects.toThrow('authentication');
 const req=auth('create',b),again=req.clone();await s.handle(req,'create');await expect(s.handle(again,'create')).rejects.toThrow('Replayed');
 const invalid=auth('create',create()),header=JSON.parse(Buffer.from(invalid.headers.get('authorization')!.slice(6),'base64').toString());header.sig='0'.repeat(128);invalid.headers.set('authorization','Nostr '+Buffer.from(JSON.stringify(header)).toString('base64'));await expect(s.handle(invalid,'create')).rejects.toThrow('authentication');
 expect((s.db.query('SELECT count(*) n FROM bug_reports').get() as any).n).toBe(1);s.db.close();
});
test('context and text are bounded; body cannot collect arbitrary extra fields',async()=>{
 const s=fixture();for(const b of [{...create(),title:'a'.repeat(121)},{...create(),description:'a'.repeat(6001)},{...create(),context:{client:'web',version:'v',periodId:1,guesses:['SECRET']}},{...create(),context:{client:'web',version:'v',periodId:-1}},{...create(),privateChat:'SECRET'}])await expect(call(s,'create',b)).rejects.toThrow();
 await expect(s.handle(auth('create',{},owner,()=>{},'x'.repeat(32769)),'create')).rejects.toThrow('large');s.db.close();
});

test('file database survives close and reopen; records remain outside chat pruning',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'word5-reports-test-'));try{
  const path=join(dir,'fixture.sqlite'),db=new Database(path),s=new BugReports(db,base,[getPublicKey(support)]),a=await call(s,'create',create());db.close();
  const db2=new Database(path),reopened=new BugReports(db2,base,[getPublicKey(support)]);
  expect((await call(reopened,'get',{reportId:a.report.id})).report.description).toBe('Private problem');db2.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('unicode maximum fields fit byte bounds, exact routes and secure configured origins',async()=>{
 const s=fixture();expect((await call(s,'create',{...create(),title:'字'.repeat(120),description:'字'.repeat(6000)})).ok).toBe(true);
 const req=auth('list',{}),bad=new Request('http://untrusted-host/api/bug-reports/list?all=true',req);await expect(s.handle(bad,'list')).rejects.toThrow('Not found');
 await expect(s.handle(new Request('http://untrusted-host/api/bug-reports/extra/list',auth('list',{})),'list')).rejects.toThrow('Not found');
 expect(()=>new BugReports(s.db,'http://public.example/')).toThrow('Invalid');s.db.close();
});

test('optional nonce and broker capability tags are bounded and not reviewer authority',async()=>{
 const s=fixture();expect((await s.handle(auth('list',{},owner,e=>e.tags.pop()),'list')).reviewer).toBe(false);
 expect((await s.handle(auth('list',{},owner,e=>e.tags.push(['wm-session-capability','session','capability','request'])),'list')).reviewer).toBe(false);
 await expect(s.handle(auth('list',{scope:'all'},owner,e=>e.tags.push(['wm-session-capability','session','capability','request'])),'list')).rejects.toThrow('Support access');
 for(const tag of [['wm-session-capability','x'],['wm-session-capability','','capability','request'],['wm-session-capability','x'.repeat(1025),'capability','request']])await expect(s.handle(auth('list',{},owner,e=>e.tags.push(tag)),'list')).rejects.toThrow('authentication');s.db.close();
});
test('real server exposes private report routes, marker and no-store authorization boundary',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'word5-reports-server-')),probe=Bun.serve({port:0,fetch:()=>new Response()});const port=probe.port!;probe.stop(true);
 const publicBase='http://127.0.0.1:'+port+'/';
 const child=Bun.spawn([process.execPath,'--no-env-file','run','src/server.ts'],{cwd:join(import.meta.dir,'..'),env:{PATH:process.env.PATH!,HOME:dir,PORT:String(port),WORD5_DB_PATH:join(dir,'test.sqlite'),WORD5_RELAYS:' ',GAMESTR_RELAYS:' ',WORD5_BUG_REPORT_PUBLIC_BASE:publicBase},stdout:'ignore',stderr:'pipe'});
 try{
  let health:any;for(let i=0;i<200;i++){try{const r=await fetch(publicBase+'api/health');if(r.ok){health=await r.json();break;}}catch{}await Bun.sleep(50);}
  if(!health){child.kill();await child.exited;throw new Error('Fixture server startup failed: '+await new Response(child.stderr).text());}expect(health.bugReports).toBe('20261202-1');
  const b=create(),raw=JSON.stringify(b),url=publicBase+'api/bug-reports/create',e=finalizeEvent({kind:27235,created_at:Math.floor(Date.now()/1000),content:'',tags:[['u',url],['method','POST'],['payload',operatorHash(raw)]]},owner);
  const r=await fetch(url,{method:'POST',headers:{authorization:'Nostr '+Buffer.from(JSON.stringify(e)).toString('base64')},body:raw});expect(r.status).toBe(200);expect((await r.json()).report.title).toBe(b.title);expect(r.headers.get('cache-control')).toBe('no-store');expect(r.headers.get('vary')).toBe('Authorization');
  const unauth=await fetch(publicBase+'api/bug-reports/list',{method:'POST',body:'{}'});expect(unauth.status).toBe(400);expect(unauth.headers.get('cache-control')).toBe('no-store');expect(JSON.stringify(await unauth.json())).not.toContain('Private problem');
  expect((await fetch(publicBase+'api/bug-reports/list?x=1',{method:'POST',body:'{}'})).status).toBe(404);
 }finally{child.kill();await child.exited;rmSync(dir,{recursive:true,force:true});}
},20000);
