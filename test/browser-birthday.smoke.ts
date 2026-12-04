// Optional browser acceptance test. Every API and relay write is recorded locally.
import { resolve } from 'node:path';
import { generateSecretKey, getPublicKey, nip19 } from 'nostr-tools';
const { chromium } = await import(process.env.WORD5_PLAYWRIGHT_MODULE || 'playwright');
const root=resolve(import.meta.dir,'..'), secret=generateSecretKey(), owner=getPublicKey(secret), otherSecret=generateSecretKey();
const period=Math.floor(Date.now()/86400000), publications:any[]=[];
let failLink = true;
const bundle=await Bun.build({entrypoints:[resolve(root,'node_modules/nostr-tools/lib/esm/index.js')],target:'browser'});
if(!bundle.success) throw Error(String(bundle.logs));
const moduleText=await bundle.outputs[0].text();


const server=Bun.serve({port:0,async fetch(req){const u=new URL(req.url);
 if(u.pathname==='/tools.js')return new Response(moduleText,{headers:{'content-type':'text/javascript'}});
 if(u.pathname==='/api/player-history')return Response.json({ok:true,contract:'word5.calculation.v1',pubkey:req.method==='POST'?(await req.json()).event.pubkey:u.searchParams.get('pubkey'),periodId:period,completed:false,lastPuzzle:0,lastPeriodId:0,coveredPeriods:[],distribution:[0,0,0,0,0,0],stats:{played:0,won:0,streak:0,maxStreak:0}});
 if(u.pathname==='/api/completion/status')return Response.json({ok:true,periodId:period,completed:false});
 if(u.pathname==='/api/completion')return Response.json({ok:true,submission:{points:2}});
 if(u.pathname==='/api/publication'){publications.push((await req.json()).event);return Response.json(failLink?{ok:false,error:'offline fixture'}:{ok:true},{status:failLink?503:200});}
 if(u.pathname.startsWith('/api/'))return Response.json({ok:true,rows:[],rooms:[],messages:[],count:0});
 const path=resolve(root,u.pathname==='/'?'index.html':u.pathname.slice(1));if(!path.startsWith(root+'/'))return new Response('',{status:404});
 return new Response(Bun.file(path),{headers:{'content-type':path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.html')?'text/html':'text/plain'}});
}});
const browser=await chromium.launch({headless:true,...(process.env.WORD5_BROWSER_EXECUTABLE?{executablePath:process.env.WORD5_BROWSER_EXECUTABLE}:{})});
const check=(ok:unknown,label:string)=>{if(!ok)throw Error(label);console.log('PASS '+label)};
try {
 for(const viewport of [{width:390,height:844},{width:1366,height:900}]) {
  failLink = true;
  const context=await browser.newContext({viewport});
  await context.route('**/*',r=>r.request().url().startsWith('https://esm.sh/')?r.fulfill({contentType:'text/javascript',body:`export * from '${server.url}tools.js';export class SimplePool{querySync(){return Promise.resolve([])}close(){}subscribeMany(){return {close(){}}}publish(relays,event){window.__events=(window.__events||[]).concat([event]);return relays.map(()=>Promise.resolve('local fixture'))}}`}):r.request().url().startsWith(String(server.url))?r.continue():r.fulfill({body:'',contentType:'text/javascript'}));
  await context.route('https://**/*',r=>r.request().url().startsWith('https://esm.sh/')?r.fallback():r.abort());
  await context.routeWebSocket(/.*/,socket=>socket.close());
  const page=await context.newPage(),errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
  await page.goto(String(server.url));await page.waitForFunction(()=>Boolean((window as any).Word5App?.recordCompletedScore));
  check(await page.locator('#board .tile').count()===30,'first visit loads board');
  await page.locator('#helpBtn').click();await page.keyboard.type('APPLE');
  check(await page.locator('#board .tile').first().textContent()==='','help dialog blocks game typing');
  await page.keyboard.press('Escape');check(await page.locator('#helpModal').isHidden(),'Escape closes help');
  await page.locator('[data-key="C"]').click();await page.keyboard.type('R');
  check((await page.locator('#board').textContent())?.includes('CR'),'physical typing works after clicking onscreen key');
  await page.locator('#dismissBirthday').click();await page.reload();await page.waitForFunction(()=>Boolean((window as any).Word5App?.recordCompletedScore));
  check(await page.locator('#birthdayRibbon').isHidden(),'birthday dismissal persists');
  await page.locator('#nostrAvatarBubble').click();
  check(await page.locator('#loginNostrBtn').isVisible()&&await page.locator('#keysNewPlayerBtn').isHidden(),'guest menu has one sign-in action');
  check((await page.locator('#playerSyncStatus').textContent())?.includes('Guest'),'guest remains local');
  await page.locator('#loginNostrBtn').click();check(await page.locator('#loginOptAnon').isVisible()&&await page.locator('#loginOptNsec').isHidden(),'sign-in choices collapse behind disclosure');
  await page.keyboard.press('Escape');
  const player={auth_mode:'session',privkey:Buffer.from(secret).toString('hex'),pubkey:owner,npub:nip19.npubEncode(owner),nsec:nip19.nsecEncode(secret),imported_at:Date.now()};
  const game={owner,periodId:period,guesses:['AUDIO','TROUT','FOCUS','HOKUM','MOGUL'],gameOver:true,won:true,stats:{played:1,won:1,streak:1,maxStreak:1}};
  await page.evaluate(({player,game})=>{localStorage.setItem('spiders.nostr.player.v1',JSON.stringify(player));localStorage.setItem(`words-game:${player.pubkey}`,JSON.stringify(game));localStorage.removeItem('words-game')},{player,game});
  await page.reload();await page.locator('#resultModal.visible').waitFor();
  check((await page.locator('#playerSyncStatus').textContent())?.includes('sync on'),'signed-in sync starts without opt-in');
  check(await page.locator('#retryScoreBtn').isHidden(),'successful save hides retry');
  const postBox=await page.locator('#postNostrBtn').boundingBox(),chatBox=await page.locator('#discussGame').boundingBox();
  check(postBox&&chatBox&&postBox.y<chatBox.y,'primary Post appears before secondary Chat');
  await page.evaluate(()=>document.getElementById('scoreStatus')!.textContent='Could not sign this score: permission cancelled');
  await page.locator('#retryScoreBtn').waitFor();check(await page.locator('#retryScoreBtn').isVisible(),'signer rejection exposes retry');
  check(await page.evaluate(async()=>String((await import('https://esm.sh/nostr-tools@2?bundle')).SimplePool).includes('__events')),'recording transport verified before public confirmation');
  await page.locator('#postNostrBtn').click();await page.locator('#nostrPostConfirmModal.visible').waitFor();await page.keyboard.press('Escape');
  check(await page.locator('#nostrPostConfirmModal').isHidden(),'Escape cancels post confirmation');
  check(await page.locator('#postNostrBtn').evaluate(el=>el===document.activeElement),'cancel returns focus to primary action');
  check(await page.evaluate(()=>!(window as any).__events?.some((e:any)=>e.kind===1)),'cancel never posts a public result');
  await page.locator('#postNostrBtn').click();await page.locator('#nostrPostConfirmBtn').click();
  await page.waitForFunction(()=>document.getElementById('postNostrBtn')?.textContent==='Retry score link');
  await page.waitForFunction(()=>document.getElementById('scoreStatus')?.textContent?.includes('points recorded'));
  failLink = false;
  await page.locator('#postNostrBtn').click();
  await page.waitForFunction(()=>document.getElementById('postNostrBtn')?.textContent==='Posted to Nostr');
  check(true,'pending score link retries to honest Posted state');
  check(await page.evaluate(()=>((window as any).__events||[]).filter((e:any)=>e.kind===1).length===1),'explicit confirmation posts exactly once to recording transport');
  await page.screenshot({path:resolve(root,`tmp/docs/handoffs/birthday-results-${viewport.width}.png`)});
  await page.locator('#resultClose').click();check(await page.locator('#resultModal').isHidden(),'results have a usable Close action');
  await page.evaluate(nsec=>(window as any).NostrSession.importNsec(nsec),nip19.nsecEncode(otherSecret));
  await page.waitForFunction(()=>document.getElementById('reopenResultBtn')?.hidden);
  check(await page.evaluate(owner=>JSON.parse(localStorage.getItem(`words-game:${owner}`)!).guesses.length===5,owner),'switching account preserves original game');
  await page.locator('#nostrAvatarBubble').click();check(await page.locator('#loginNostrBtn').isHidden()&&await page.locator('#keysNewPlayerBtn').isVisible(),'signed-in menu has one switch-account action');
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'layout fits viewport');
  check(errors.length===0,'no browser runtime errors: '+errors.join('; '));await context.close();
 }
 check(publications.length===4&&publications[0].id===publications[1].id&&publications[2].id===publications[3].id,'link retry reuses same signed post in isolated API');
} finally {await browser.close();server.stop(true)}
