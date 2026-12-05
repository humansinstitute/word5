// Exercise the actual application server behind the production strip-prefix proxy.
// Clock injection is confined to child processes; production has no clock override.
import { resolve, join } from 'node:path';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
const root=resolve(import.meta.dir,'..'), evidence=join(root,'tmp/docs/handoffs/production-release');
mkdirSync(evidence,{recursive:true});
const temp=mkdtempSync(join(tmpdir(),'word5-release-test-'));
const {chromium}=await import(process.env.WORD5_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.WORD5_BROWSER_EXECUTABLE});
const bundle=await Bun.build({entrypoints:[join(root,'node_modules/nostr-tools/lib/esm/index.js')],target:'browser'});
if(!bundle.success)throw Error('fixture build failed');
const tools=await bundle.outputs[0].text();
const pete='npub1jss47s4fvv6usl7tn6yp5zamv2u60923ncgfea0e6thkza5p7c3q0afmzy';
function check(ok:any,label:string){if(!ok)throw Error(label);console.log('PASS',label);}
try {
 for(const [label,time,available] of [['before','2026-12-05T23:59:59.999Z',false],['at','2026-12-06T00:00:00.000Z',true],['after','2026-12-06T00:00:00.001Z',true],['ended','2026-12-13T00:00:00.000Z',true]] as const){
  const clock=join(temp,`${label}.ts`);await Bun.write(clock,`Date.now=()=>${Date.parse(time)};`);
  const reserve=Bun.serve({port:0,fetch:()=>new Response('')});const port=reserve.port;reserve.stop(true);
  const child=Bun.spawn([process.execPath,'--preload',clock,'src/server.ts'],{cwd:root,env:{PATH:process.env.PATH!,PORT:String(port),WORD5_DB_PATH:join(temp,`${label}.sqlite`),WORD5_RELAYS:',',GAMESTR_RELAYS:','},stdout:Bun.file(join(evidence,`server-${label}.log`)),stderr:Bun.file(join(evidence,`server-${label}-error.log`))});
  const upstream=`http://127.0.0.1:${port}`;
  const proxy=Bun.serve({port:0,fetch(req){const url=new URL(req.url);if(!url.pathname.startsWith('/word5/'))return new Response('Outside mount',{status:404});return fetch(upstream+url.pathname.slice(6)+url.search,{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:req.body});}});
  try {
   let ready=false;for(let n=0;n<100;n++){try{if((await fetch(upstream+'/api/health')).ok){ready=true;break;}}catch{}await Bun.sleep(100);}
   check(ready,`${label} actual server ready`);
   for(const mount of ['/', '/word5/']){
    const base=mount==='/'?upstream+'/':String(proxy.url)+'word5/';
    const status=await (await fetch(base+'api/anniversary-status')).json();check(status.available===available,`${label} ${mount} status`);
    for(const path of ['anniversary','anniversary/','anniversary.html',`anniversary/${pete}`,`api/anniversary?player=${pete}`,'api/anniversary/roster',`api/anniversary/compare?player=${pete}&friend=${pete}`,'assets/word5-anniversary-2026.json','%61nniversary.html','assets/%77ord5-anniversary-2026.json']){
     const r=await fetch(base+path);check(r.status===(available?200:404),`${label} ${mount}${path} status ${r.status}`);if(!available)check(r.headers.get('cache-control')==='no-store','locked response not cacheable');
    }
    check((await fetch(base+'api/day')).ok,'game API remains available');
    for(const width of [390,1366]){
     const context=await browser.newContext({viewport:{width,height:900}});
     await context.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.request().url().startsWith('https://esm.sh/')?r.fulfill({contentType:'text/javascript',body:tools}):r.fulfill({status:404,body:''}));
     await context.routeWebSocket(/.*/,s=>s.close());
     // A client already in year 2099 still cannot reveal locked entries.
     await context.addInitScript(()=>{Date.now=()=>4070908800000;});
     const page=await context.newPage();
     await page.goto(base);await page.waitForTimeout(600);
     check((await page.locator('[data-anniversary-entry]').count())===(available?2:0),`${label} ${mount} ${width}px ribbon and account entries`);
     check(await page.locator('#birthdayRibbon').isVisible()===(available && label!=='ended'),'birthday ribbon visible during birthday week only');
     if(available){
      check(await page.locator('[data-anniversary-entry]').first().evaluate((el:any)=>el.href)===(base+'anniversary'),'entry preserves mount');
      await page.goto(base+`anniversary/${pete}`);await page.waitForSelector('#story:not([hidden])');
      check(page.url()===base+`anniversary/${pete}`,'recap canonical link preserves mount');
      check(await page.locator('header a').first().evaluate((el:any)=>el.href)===base,'close link preserves mount');
      check(await page.evaluate(()=>!![...document.styleSheets].find(sheet=>sheet.href?.includes('anniversary.css'))),'recap CSS loaded');
      await page.reload();await page.waitForSelector('#story:not([hidden])');
     }
     check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow');
     await page.screenshot({path:join(evidence,`${label}-${mount==='/'?'root':'word5'}-${width}.png`),fullPage:true});
     await context.close();
    }
   }
  } finally {proxy.stop(true);child.kill();await child.exited;}
 }
} finally {await browser.close();rmSync(temp,{recursive:true,force:true});}
