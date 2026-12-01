(function () {
  'use strict';
  const VERSION='20261202-1', STORAGE='word5-report-draft-v1:', STAGE='word5-report-signing-v1';
  const player=()=>window.NostrSession?.getPlayer?.();
  const identity=()=>{const p=player();return p&&(p.auth_mode!=='session'||p.imported_at)?p.linked_pubkey||p.pubkey:null;};
  const binding=()=>`${identity()||''}:${player()?.auth_mode||''}`;
  let account=binding(),generation=0,busy=false,selected=null,cursor=null,scope='mine',reviewer=false,pendingMutation=null;
  const style=document.createElement('style');style.textContent=`#bugReportsDialog{font:16px Arial,sans-serif;overflow-wrap:anywhere;box-sizing:border-box;background:#121213;color:#eee;border:1px solid #565758;border-radius:12px;width:min(94vw,620px);max-height:90dvh;padding:20px}#bugReportsDialog::backdrop{background:#000b}#bugReportsDialog input,#bugReportsDialog textarea,#bugReportsDialog select{box-sizing:border-box;width:100%;background:#242426;color:#fff;border:1px solid #818384;border-radius:5px;padding:10px;font:inherit;margin:6px 0 12px}#bugReportsDialog textarea{min-height:110px;resize:vertical}#bugReportsDialog button{font:inherit;cursor:pointer;background:#9333ea;color:#fff;border:0;border-radius:5px;padding:10px 14px;margin:4px 6px 4px 0}#bugReportsDialog button:disabled{opacity:.5;cursor:wait}#bugReportsDialog p{line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}#bugReportsDialog label{display:block}#bugReportsDialog h2{margin-top:0}#bugReportFeedback{min-height:24px;color:#f7d76a}#bugReportThread article{border-top:1px solid #565758;padding:8px 0}#bugReportList button{display:block;width:100%;text-align:left;background:#343538}#bugReportsDialog .bug-close{float:right;background:#565758}`;document.head.append(style);
  const dialog=document.createElement('dialog');dialog.id='bugReportsDialog';dialog.setAttribute('aria-labelledby','bugReportHeading');
  // Constant markup only. All server/player text below uses textContent.
  dialog.innerHTML=`<button type="button" class="bug-close" id="bugReportClose" aria-label="Close bug reports">Close</button><h2 id="bugReportHeading">Report a bug</h2><p>Private reports go to Word5 support. Support replies are labelled Support. Reports are not published to Nostr relays.</p><p id="bugReportLogin" hidden>Log in to Nostr from the game menu to submit and view your private reports.</p><p id="bugReportFeedback" role="status" aria-live="polite"></p><section id="bugReportAccount"><button type="button" id="bugReportRetry" hidden>Retry pending submission unchanged</button><form id="bugReportForm"><label>Title<input id="bugReportTitle" maxlength="120" required></label><label>What happened?<textarea id="bugReportDescription" maxlength="6000" required></textarea></label><p id="bugReportDisclosure"></p><p>Include only information you want support to read. Do not include passwords, keys or private chat.</p><button id="bugReportSubmit" type="submit">Submit report</button></form><hr><h3>My reports</h3><button type="button" id="bugReportRefresh">Refresh reports</button><button type="button" id="bugReportAll" hidden>Show all reports (support)</button><div id="bugReportList"></div><button type="button" id="bugReportMore" hidden>More reports</button><section id="bugReportDetail" hidden><h3 id="bugReportDetailTitle"></h3><p id="bugReportStatus"></p><p id="bugReportOriginal"></p><div id="bugReportThread"></div><form id="bugReportReplyForm"><label>Add information or ask support<textarea id="bugReportReply" maxlength="4000" required></textarea></label><button type="submit">Send reply</button></form></section></section>`;
  document.body.append(dialog);const $=id=>document.getElementById(id);
  const menu=$('menuDonateBtn');if(!menu)return;
  const entry=document.createElement('button');entry.className='nostr-btn';entry.id='menuBugReportBtn';entry.textContent='Report a bug';menu.before(entry);
  const context=()=>({client:'web',version:VERSION,periodId:Math.floor(Date.now()/86400000)});
  function feedback(message){$('bugReportFeedback').textContent=message;}
  function saveDraft(){if(!identity())return;try{sessionStorage.setItem(STORAGE+identity(),JSON.stringify({title:$('bugReportTitle').value,description:$('bugReportDescription').value,reply:$('bugReportReply').value,reportId:selected?.id||null,pendingMutation}));}catch{}}
  function restoreDraft(){let d=null;try{d=JSON.parse(sessionStorage.getItem(STORAGE+identity())||'null');}catch{}$('bugReportTitle').value=d?.title||'';$('bugReportDescription').value=d?.description||'';$('bugReportReply').value='';pendingMutation=d?.pendingMutation||null;$('bugReportRetry').hidden=!pendingMutation;return d;}
  function reset(){generation++;account=binding();busy=false;selected=null;cursor=null;reviewer=false;scope='mine';pendingMutation=null;$('bugReportList').replaceChildren();$('bugReportThread').replaceChildren();$('bugReportDetail').hidden=true;$('bugReportForm').hidden=false;$('bugReportMore').hidden=true;$('bugReportAll').hidden=true;$('bugReportAccount').hidden=!identity();$('bugReportLogin').hidden=!!identity();restoreDraft();feedback('');setBusy(false);}
  function check(run,owner){if(run!==generation||binding()!==owner||!identity())throw new Error('Account changed. Open reports with the current account.');}
  function setBusy(value){busy=value;dialog.querySelectorAll('button:not(#bugReportClose),input,textarea').forEach(el=>el.disabled=value);}
  async function request(action,body,resume){
    const run=generation,owner=account,pubkey=identity();check(run,owner);
    const signer=await window.NostrSigners.getActiveSigner();check(run,owner);if(await signer.getPublicKey()!==pubkey)throw new Error('Signer account changed; log in again.');check(run,owner);
    const url=new URL('api/bug-reports/'+action,new URL('.',location.href)).href,raw=JSON.stringify(body);
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),b=>b.toString(16).padStart(2,'0')).join('');
    const template=resume&&Date.now()-resume.created_at*1000<60000?resume:{kind:27235,created_at:Math.floor(Date.now()/1000),content:'',tags:[['u',url],['method','POST'],['payload',hash],['nonce',crypto.randomUUID()]]};
    if(signer.mode==='amber')sessionStorage.setItem(STAGE,JSON.stringify({pubkey,action,body,template}));
    const event=await signer.signEvent(template);check(run,owner);
    if(event.pubkey!==pubkey)throw new Error('Signer returned a different account.');
    // Once HTTP starts, retry must use fresh authentication, retaining mutation ID.
    sessionStorage.removeItem(STAGE);
    if(pendingMutation&&pendingMutation.id===body.clientRequestId){pendingMutation.uncertain=true;saveDraft();}
    const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Nostr '+btoa(JSON.stringify(event))},body:raw,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});check(run,owner);
    const result=await response.json();check(run,owner);if(!response.ok||!result.ok){const error=new Error(result.error||'Report request failed');error.definitive=[400,401,403,404,413,422,429].includes(response.status);throw error;}return result;
  }
  async function perform(action,body,resume){
    if(busy)return;const run=generation,previouslyUncertain=!!pendingMutation?.uncertain;setBusy(true);feedback('Waiting for signing and server confirmation…');
    try{const result=await request(action,body,resume);if(run!==generation)return;
      if(action==='list'){reviewer=result.reviewer;$('bugReportAll').hidden=!reviewer;if(!body.cursor)$('bugReportList').replaceChildren();for(const r of result.reports){const button=document.createElement('button');button.type='button';button.textContent=`${r.title} · ${r.status.replaceAll('_',' ')}`;button.onclick=()=>perform('get',{reportId:r.id});$('bugReportList').append(button);}cursor=result.nextCursor;$('bugReportMore').hidden=!cursor;feedback(result.reports.length?'Reports refreshed.':'No reports found.');}
      else {showReport(result.report);if(action==='create'&&$('bugReportTitle').value===body.title&&$('bugReportDescription').value===body.description){$('bugReportTitle').value='';$('bugReportDescription').value='';}if(action==='reply'&&$('bugReportReply').value===body.body)$('bugReportReply').value='';if(action==='create'||action==='reply'){pendingMutation=null;$('bugReportRetry').hidden=true;saveDraft();}feedback(action==='get'?'Report refreshed.':'Saved by Word5 support server.');}
    }catch(error){if(run===generation){sessionStorage.removeItem(STAGE);if(pendingMutation&&pendingMutation.id===body.clientRequestId&&pendingMutation.action===action&&!previouslyUncertain&&(!pendingMutation.uncertain||error.definitive)){pendingMutation=null;$('bugReportRetry').hidden=true;}saveDraft();feedback((error.message||'Could not connect')+'. Your draft is kept; retry when ready.');}}
    finally{if(run===generation)setBusy(false);}
  }
  function showReport(r){selected=r;$('bugReportForm').before($('bugReportDetail'));$('bugReportForm').hidden=true;$('bugReportDetail').hidden=false;$('bugReportDetailTitle').textContent=r.title;$('bugReportStatus').textContent=`Status: ${r.status.replaceAll('_',' ')} · Updated ${new Date(r.updatedAt).toLocaleString()}`;$('bugReportOriginal').textContent=r.description;$('bugReportThread').replaceChildren();for(const m of r.messages){const article=document.createElement('article'),label=document.createElement('strong'),p=document.createElement('p');label.textContent=`${m.authorRole==='support'?'Support':'Player'} · ${new Date(m.createdAt).toLocaleString()}`;p.textContent=m.body;article.append(label,p);$('bugReportThread').append(article);}const d=restoreDraft();$('bugReportReply').value=d?.reportId===r.id?d.reply||'':'';}
  function mutation(action,body){
    if(pendingMutation){
      const same=action===pendingMutation.action&&(action==='create'?body.title===pendingMutation.body.title&&body.description===pendingMutation.body.description:body.reportId===pendingMutation.body.reportId&&body.body===pendingMutation.body.body);
      if(same){perform(action,{clientRequestId:pendingMutation.id,...pendingMutation.body});return;}
      feedback('A previous submission may have reached the server. Use Retry pending submission unchanged to confirm it before sending different content.');return;
    }
    pendingMutation={action,body,id:crypto.randomUUID(),uncertain:false};$('bugReportRetry').hidden=false;saveDraft();perform(action,{clientRequestId:pendingMutation.id,...body});
  }
  $('bugReportRetry').onclick=()=>{if(pendingMutation)perform(pendingMutation.action,{clientRequestId:pendingMutation.id,...pendingMutation.body});};
  entry.onclick=()=>{if(binding()!==account)reset();$('bugReportDisclosure').textContent=`Automatically included: client web, version ${VERSION}, puzzle period ${context().periodId}. No guesses, backups, chat or screenshots are collected.`;$('bugReportAccount').hidden=!identity();$('bugReportLogin').hidden=!!identity();dialog.showModal();};
  $('bugReportClose').onclick=()=>dialog.close();dialog.addEventListener('close',saveDraft);
  $('bugReportForm').onsubmit=e=>{e.preventDefault();mutation('create',{title:$('bugReportTitle').value,description:$('bugReportDescription').value,context:context()});};
  $('bugReportReplyForm').onsubmit=e=>{e.preventDefault();if(selected)mutation('reply',{reportId:selected.id,body:$('bugReportReply').value});};
  $('bugReportRefresh').onclick=()=>{if(selected)perform('get',{reportId:selected.id});else perform('list',{scope});};
  $('bugReportMore').onclick=()=>perform('list',{scope,cursor});
  $('bugReportAll').onclick=()=>{selected=null;$('bugReportDetail').hidden=true;scope=scope==='mine'?'all':'mine';$('bugReportAll').textContent=scope==='mine'?'Show all reports (support)':'Show my reports';perform('list',{scope});};
  const back=document.createElement('button');back.type='button';back.textContent='Back to reports';back.onclick=()=>{saveDraft();selected=null;$('bugReportDetail').hidden=true;$('bugReportForm').hidden=false;perform('list',{scope});};$('bugReportDetail').prepend(back);
  for(const id of ['bugReportTitle','bugReportDescription','bugReportReply'])$(id).addEventListener('input',saveDraft);
  window.addEventListener('player-ready',()=>{if(binding()!==account)reset();});window.addEventListener('storage',()=>{if(binding()!==account)reset();});
  reset();
  window.NostrSession?.whenReady?.then(()=>{if(binding()!==account)reset();let stage=null;try{stage=JSON.parse(sessionStorage.getItem(STAGE)||'null');}catch{}if(stage?.pubkey===identity()&&['create','list','get','reply'].includes(stage.action)){entry.click();perform(stage.action,stage.body,stage.template);}});
})();
