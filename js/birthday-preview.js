// Shared presentation only. No events, identities or remote data are created here.
(() => {
  const ribbon = document.getElementById('birthdayRibbon');
  if (ribbon) {
    ribbon.hidden = true;
    document.getElementById('dismissBirthday').onclick = () => {
      ribbon.hidden = true; localStorage.setItem('word5-birthday-preview-dismissed', '1');
    };
  }
  // Only the server decides when the recap is available. Local clocks never unlock it.
  let recapTimer;
  async function refreshRecapAvailability() {
    clearTimeout(recapTimer);
    try {
      const response = await fetch('api/anniversary-status', {cache:'no-store'});
      if (!response.ok) { if(ribbon) ribbon.hidden=true; return; }
      const availability = await response.json();
      if (ribbon) ribbon.hidden = !availability.birthdayAvailable || localStorage.getItem('word5-birthday-preview-dismissed') === '1';
      recapTimer=setTimeout(refreshRecapAvailability, 60000);
      if (availability.available) {
        if (document.querySelector('[data-anniversary-entry]')) return;
        const link=document.createElement('a');link.href='anniversary';link.textContent='Your year in Word5 →';link.className='nav-link';link.dataset.anniversaryEntry='';link.style.cssText='color:#fdba74;font-weight:700;margin-right:12px';
        (ribbon || document.querySelector('.header-right'))?.prepend(link);
        const menu=document.getElementById('nostrAvatarDropdown');if(menu){const item=link.cloneNode(true);item.style.cssText='display:block;padding:12px;color:#fdba74;font-weight:700';menu.append(item);}
      } else {
        document.querySelectorAll('[data-anniversary-entry]').forEach(link=>link.remove());
        const delay=Date.parse(availability.unlockAt)-Date.parse(availability.serverTime);
        recapTimer=setTimeout(refreshRecapAvailability, Math.max(1000,Math.min(60000,delay)));
      }
    } catch { if(ribbon) ribbon.hidden=true; /* Fail closed when server status is unavailable. */ }
  }
  void refreshRecapAvailability();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshRecapAvailability();});
  const closeResult = () => document.getElementById('resultModal')?.classList.remove('visible');
  document.getElementById('resultClose')?.addEventListener('click', closeResult);
  const score = document.getElementById('scoreStatus'), retry = document.getElementById('retryScoreBtn');
  if (score && retry) {
    const update = () => { retry.hidden = !/pending|failed|error|not saved|unavailable|could not sign/i.test(score.textContent); };
    new MutationObserver(update).observe(score, { childList:true,subtree:true,characterData:true }); update();
  }
  // Preserve every Players surface while naming the choices by their purpose.
  const labels = {social:'Posts',follows:'Duels',top:'Streaks',scores:'Scores',league:'Leagues'};
  document.querySelectorAll('[data-tab]').forEach(el => { if (labels[el.dataset.tab]) el.textContent = labels[el.dataset.tab]; });
  document.querySelectorAll('.app-version').forEach(el => { el.textContent = 'Word5 20261205-release-4'; });
  const header = document.querySelector('.header-right');
  if (header && !document.getElementById('helpBtn')) {
    const help = document.createElement('a');help.href='index.html#help';help.className='nav-link';help.textContent='?';help.setAttribute('aria-label','How to play');header.append(help);
  }
  if (location.hash === '#help') document.getElementById('helpModal')?.classList.add('visible');
  // Apply dialog semantics and keyboard handling to existing modal implementations.
  const ids = ['resultModal','nostrPostConfirmModal','helpModal','keysModal','streakModal','profileModal','loginChooserModal','nsecLoginModal','bunkerModal'];
  const open = el => el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
  let top = null, returnFocus = new WeakMap();
  function refresh() {
    const visible = ids.map(id => document.getElementById(id)).filter(open);
    visible.forEach(el => {
      const card = el.firstElementChild;
      if (card && !card.hasAttribute('role')) { card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');card.setAttribute('aria-label',card.querySelector('h2,h3')?.textContent || el.id.replace('Modal','')); }
    });
    const next = visible.sort((a,b) => (Number(getComputedStyle(a).zIndex)||0)-(Number(getComputedStyle(b).zIndex)||0)).at(-1);
    if (next === top) return;
    const previous = top; top = next;
    if (previous && !open(previous)) {
      const target = returnFocus.get(previous);
      if (open(target)) target.focus?.();
      // Existing confirmation handlers restore their opener synchronously.
      if (next?.contains(document.activeElement)) return;
    }
    if (next) {
      returnFocus.set(next, document.activeElement);
      [...next.querySelectorAll('button,input,summary')].find(el => !el.disabled && open(el))?.focus();
    }
  }
  new MutationObserver(refresh).observe(document.body,{subtree:true,attributes:true,attributeFilter:['class','style']});
  document.addEventListener('keydown',e => {
    if (!top) return;
    if(e.key==='Escape') {
      e.preventDefault();e.stopImmediatePropagation();
      const close = top.querySelector('#nostrPostCancelBtn,button[id$="Close"],button[id$="CloseBtn"],#resultClose');
      close?.click();
    } else if(e.key==='Tab') {
      const targets = [...top.querySelectorAll('button,a[href],input,textarea,summary,[tabindex="0"]')].filter(el => !el.disabled && open(el));
      if(!targets.length)return;
      const first=targets[0], last=targets.at(-1);
      if(e.shiftKey && (document.activeElement===first || !top.contains(document.activeElement))) { e.preventDefault();last.focus(); }
      else if(!e.shiftKey && (document.activeElement===last || !top.contains(document.activeElement))) { e.preventDefault();first.focus(); }
    }
  },true);
  refresh();
})();
