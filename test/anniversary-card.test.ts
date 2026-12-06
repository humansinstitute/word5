import {test,expect} from 'bun:test';
import {generateSecretKey,getPublicKey,finalizeEvent,verifyEvent} from 'nostr-tools';
import {sha256,uploadRecapCard} from '../js/anniversary-card.js';
const secret=generateSecretKey(),pubkey=getPublicKey(secret),blob=new Blob(['fixture card PNG bytes'],{type:'image/png'});
async function fixture(mode='ok') {
 const hash=await sha256(blob),calls:any[]=[],url=`https://blossom.primal.net/${hash}.png`;
 let active=true;
 const signer={signEvent:async (event:any)=>finalizeEvent(event,secret)};
 const request=async (target:string,options:any={})=>{
  calls.push({target,options});
  if(options.method==='PUT') {
   const encoded=options.headers.Authorization.slice(6);
   expect(encoded).toMatch(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/);
   expect(encoded).toBe(Buffer.from(Buffer.from(encoded,'base64')).toString('base64'));
   const auth=JSON.parse(Buffer.from(encoded,'base64').toString());
   expect(verifyEvent(auth)).toBe(true);expect(auth.kind).toBe(24242);
   expect(auth.tags).toContainEqual(['server','blossom.primal.net']);expect(auth.tags).toContainEqual(['x',hash]);
   expect(await sha256(options.body)).toBe(hash);
   if(mode==='account')active=false;
   if(mode==='failure')return new Response('',{status:500});
   return Response.json({url:mode==='url'?'http://unsafe.example/card.png':url,sha256:mode==='hash'?'a'.repeat(64):hash,size:blob.size,type:'image/png'});
  }
  return new Response(mode==='bytes'?'altered':blob,{headers:{'content-type':'image/png'}});
 };
 return {hash,calls,url,run:()=>uploadRecapCard({blob,hash,signer,pubkey,verifyEvent,assertCurrent:()=>{if(!active)throw Error('account changed')},fetch:request})};
}
test('recap upload binds auth/hash/server and reads back exact public card before success',async()=>{
 const f=await fixture();expect(await f.run()).toMatchObject({url:f.url,hash:f.hash,size:blob.size});expect(f.calls).toHaveLength(2);
});
for(const mode of ['failure','hash','url','bytes','account'])test('recap upload rejects '+mode+' without successful attachment',async()=>{
 const f=await fixture(mode);await expect(f.run()).rejects.toThrow();expect(f.calls.length).toBe(mode==='bytes'?2:1);
});
test('recap upload rejects altered signer event before any external write',async()=>{
 let calls=0;const hash=await sha256(blob);
 await expect(uploadRecapCard({blob,hash,pubkey,verifyEvent,signer:{signEvent:async e=>finalizeEvent({...e,content:'different'},secret)},assertCurrent:()=>{},fetch:async()=>{calls++;throw Error('must not write')}})).rejects.toThrow('invalid event');expect(calls).toBe(0);
});

test('account change during upload approval prevents the upload',async()=>{
 let active=true,calls=0;const hash=await sha256(blob);
 await expect(uploadRecapCard({blob,hash,pubkey,verifyEvent,signer:{signEvent:async event=>{active=false;return finalizeEvent(event,secret)}},assertCurrent:()=>{if(!active)throw Error('account changed')},fetch:async()=>{calls++;throw Error('must not write')}})).rejects.toThrow('account changed');expect(calls).toBe(0);
});

test('share percentages use all recorded games and modal guesses preserve ties',async()=>{
 const {recapShareStats}=await import('../js/anniversary-card.js');
 expect(recapShareStats({games:10,wins:8,distribution:{3:3,4:3,6:2,X:2}})).toEqual({common:'3 / 4',almostLost:'20%',winRate:'80%'});
 expect(recapShareStats({games:0,wins:0,distribution:{}})).toEqual({common:'—',almostLost:'—',winRate:'—'});
 expect(recapShareStats({games:2,wins:0,distribution:{X:2}})).toEqual({common:'—',almostLost:'0%',winRate:'0%'});
});
