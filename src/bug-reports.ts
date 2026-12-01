import {randomUUID} from 'node:crypto';
import type {Database} from 'bun:sqlite';
import {getEventHash,validateEvent,verifyEvent} from 'nostr-tools';
import {operatorHash,readOperatorRequest} from './operator-authorization';
export const BUG_REPORTS_BUILD='20261202-1';
export const REVIEWERS=['ffdc30446bede234446a69124bae94cdbddebf24f0abee4a5cabfc1124313c2e','94215f42a96335c87fcb9e881a0bbb62b9a795519e109cf5f9d2ef617681f622'];
export const STATUSES=['open','investigating','needs_info','fixed','closed'];
export class ReportError extends Error {constructor(message:string,readonly status=400){super(message);}}
const fail=(message:string,status=400):never=>{throw new ReportError(message,status);};
const text=(v:any,max:number)=>typeof v==='string'&&v.trim().length>0&&v.length<=max?v.trim():fail('Invalid text');
const identifier=(v:any)=>typeof v==='string'&&/^[a-zA-Z0-9_-]{8,80}$/.test(v)?v:fail('Invalid identifier');
export class BugReports {
  readonly base:string;
  constructor(readonly db:Database,base:string,readonly reviewers=REVIEWERS){
    const u=new URL(base);if((u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))||u.search||u.hash||u.username||u.password)throw new Error('Invalid bug reports public base');
    this.base=u.href.endsWith('/')?u.href:u.href+'/';
    if(reviewers.some(p=>! /^[0-9a-f]{64}$/.test(p)))throw new Error('Invalid report reviewer configuration');
    db.exec(`CREATE TABLE IF NOT EXISTS bug_reports(id TEXT PRIMARY KEY,owner TEXT NOT NULL,title TEXT NOT NULL,description TEXT NOT NULL,context TEXT NOT NULL,status TEXT NOT NULL,revision INTEGER NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS bug_reports_owner ON bug_reports(owner,created,id);
    CREATE TABLE IF NOT EXISTS bug_report_messages(id TEXT PRIMARY KEY,report TEXT NOT NULL,actor TEXT NOT NULL,role TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS bug_report_messages_report ON bug_report_messages(report,created,id);
    CREATE TABLE IF NOT EXISTS bug_report_mutations(owner TEXT NOT NULL,request TEXT NOT NULL,hash TEXT NOT NULL,report TEXT NOT NULL,PRIMARY KEY(owner,request));
    CREATE TABLE IF NOT EXISTS bug_report_auth(id TEXT PRIMARY KEY,owner TEXT NOT NULL,received INTEGER NOT NULL);`);
  }
  async handle(req:Request,action:string,now=Date.now()){
    if(new URL(req.url).pathname!=='/api/bug-reports/'+action||new URL(req.url).search)fail('Not found',404);
    if(!['create','list','get','reply','update'].includes(action))fail('Not found',404);
    const {event:original,raw}=await readOperatorRequest(req,32768);
    const e=JSON.parse(JSON.stringify(original));
    const tags=new Map<string,string>();
    if(!e||!Array.isArray(e.tags)||e.tags.length>5)fail('Invalid authentication',401);
    for(const t of e.tags){if(!Array.isArray(t)||tags.has(t[0])||!['u','method','payload','nonce','wm-session-capability'].includes(t[0])||t.some((v:any)=>typeof v!=='string')||(t[0]==='wm-session-capability'?(t.length!==4||t.slice(1).some((v:string)=>!v.length||v.length>1024)):t.length!==2))fail('Invalid authentication',401);tags.set(t[0],t[1]);}
    if(!validateEvent(e)||e.kind!==27235||e.content!==''||!Number.isSafeInteger(e.created_at)||Math.abs(e.created_at*1000-now)>60000||getEventHash(e)!==e.id||!verifyEvent(e)||tags.get('u')!==new URL('api/bug-reports/'+action,this.base).href||tags.get('method')!=='POST'||tags.get('payload')!==operatorHash(raw))fail('Invalid authentication',401);
    const db=this.db;
    db.query('DELETE FROM bug_report_auth WHERE received<?').run(now-120000);
    if(db.query('SELECT 1 FROM bug_report_auth WHERE id=?').get(e.id))fail('Replayed authentication',409);
    const globalCount=db.query('SELECT count(*) n FROM bug_report_auth').get() as any;
    if(globalCount.n>=10000)fail('Request capacity reached; retry shortly',429);
    const n=db.query('SELECT count(*) n FROM bug_report_auth WHERE owner=? AND received>?').get(e.pubkey,now-60000) as any;
    if(n.n>=60)fail('Too many requests; try again in a minute',429);
    db.query('INSERT INTO bug_report_auth VALUES(?,?,?)').run(e.id,e.pubkey,now);
    let b:any;try{b=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{fail('Invalid JSON');}
    if(!b||typeof b!=='object'||Array.isArray(b))fail('Invalid body');
    return db.transaction(()=>this.execute(e.pubkey,action,b,now))();
  }
  private execute(actor:string,action:string,b:any,now:number):any {
    const db=this.db,reviewer=this.reviewers.includes(actor);
    const row=(id:string)=>{const r=db.query('SELECT * FROM bug_reports WHERE id=?').get(id) as any;if(!r||(!reviewer&&r.owner!==actor))fail('Report unavailable',404);return r;};
    const summary=(r:any)=>({id:r.id,title:r.title,status:r.status,revision:r.revision,createdAt:r.created,updatedAt:r.updated,...(reviewer?{ownerPubkey:r.owner}:{})});
    const full=(r:any)=>({...summary(r),ownerPubkey:r.owner,description:r.description,context:JSON.parse(r.context),messages:(db.query('SELECT id,role,body,created FROM bug_report_messages WHERE report=? ORDER BY created,id').all(r.id) as any[]).map(m=>({id:m.id,authorRole:m.role,body:m.body,createdAt:m.created}))});
    const fields:Record<string,string[]>= {create:['clientRequestId','title','description','context'],list:['scope','limit','cursor','status'],get:['reportId'],reply:['reportId','clientRequestId','body'],update:['reportId','clientRequestId','expectedRevision','status','body']};
    if(Object.keys(b).some(k=>!fields[action].includes(k)))fail('Unknown field');
    if(action==='list'){
      const scope=b.scope??'mine',limit=b.limit??20;if(!['mine','all'].includes(scope)||!Number.isInteger(limit)||limit<1||limit>50||(b.status!==undefined&&!STATUSES.includes(b.status)))fail('Invalid list options');
      if(scope==='all'&&!reviewer)fail('Support access required',403);
      let cursor:any=null;if(b.cursor!==undefined){try{if(typeof b.cursor!=='string'||b.cursor.length>256)throw 0;cursor=JSON.parse(Buffer.from(b.cursor,'base64url').toString());if(!Array.isArray(cursor)||cursor.length!==2||!Number.isSafeInteger(cursor[0]))throw 0;identifier(cursor[1]);}catch{fail('Invalid cursor');}}
      const rows=db.query(`SELECT * FROM bug_reports WHERE (?1='all' OR owner=?2) AND (?3 IS NULL OR status=?3) AND (?4 IS NULL OR created<?4 OR (created=?4 AND id<?5)) ORDER BY created DESC,id DESC LIMIT ?6`).all(scope,actor,b.status??null,cursor?.[0]??null,cursor?.[1]??null,limit+1) as any[];
      const page=rows.slice(0,limit),last=page.at(-1);return {ok:true,reports:page.map(summary),nextCursor:rows.length>limit?Buffer.from(JSON.stringify([last.created,last.id])).toString('base64url'):null,reviewer};
    }
    if(action==='get')return {ok:true,report:full(row(identifier(b.reportId))),reviewer};
    const request=identifier(b.clientRequestId),hash=operatorHash(JSON.stringify({action,...b}));
    const prior=db.query('SELECT * FROM bug_report_mutations WHERE owner=? AND request=?').get(actor,request) as any;
    if(prior){if(prior.hash!==hash)fail('Request ID already used with different content',409);return {ok:true,report:full(row(prior.report))};}
    const mutations=db.query('SELECT count(*) n FROM bug_report_mutations WHERE owner=?').get(actor) as any;
    if(mutations.n>=25000)fail('Support request quota reached',429);
    let r:any;
    if(action==='create'){
      const title=text(b.title,120),description=text(b.description,6000),c=b.context;
      if(!c||Object.keys(c).sort().join(',')!=='client,periodId,version'||!['web','android'].includes(c.client)||typeof c.version!=='string'||c.version.length<1||c.version.length>80||!Number.isSafeInteger(c.periodId)||c.periodId<0)fail('Invalid context');
      const quota=db.query('SELECT count(*) n FROM bug_reports WHERE owner=?').get(actor) as any;
      if(quota.n>=100)fail('Report limit reached; reply to an existing report',429);
      const id=randomUUID();db.query('INSERT INTO bug_reports VALUES(?,?,?,?,?,?,?,?,?)').run(id,actor,title,description,JSON.stringify(c),'open',1,now,now);r=row(id);
    }else{
      r=row(identifier(b.reportId));if(action==='update'&&!reviewer)fail('Support access required',403);
      if(action==='update'&&(!STATUSES.includes(b.status)||!Number.isSafeInteger(b.expectedRevision)))fail('Invalid status or revision');
      if(action==='update'&&r.revision!==b.expectedRevision)fail('Report changed; refresh and retry',409);
      const body=action==='reply'||b.body!==undefined?text(b.body,4000):null;
      if(body){const count=db.query('SELECT count(*) n FROM bug_report_messages WHERE report=?').get(r.id) as any;if(count.n>=200)fail('Conversation limit reached',429);db.query('INSERT INTO bug_report_messages VALUES(?,?,?,?,?,?)').run(randomUUID(),r.id,actor,reviewer?'support':'player',body,now);}
      db.query('UPDATE bug_reports SET status=?,revision=revision+1,updated=? WHERE id=?').run(action==='update'?b.status:r.status,now,r.id);r=row(r.id);
    }
    db.query('INSERT INTO bug_report_mutations VALUES(?,?,?,?)').run(actor,request,hash,r.id);
    return {ok:true,report:full(r)};
  }
}
