export function recapShareStats(recap) {
  const counts = [1,2,3,4,5,6].map(n => Number(recap.distribution?.[n] || 0));
  const max = Math.max(...counts);
  const common = max ? counts.flatMap((count,i) => count === max ? [i+1] : []).join(' / ') : '—';
  const percent = n => recap.games ? Math.round(n / recap.games * 100) + '%' : '—';
  return { common, almostLost:percent(counts[5]), winRate:percent(recap.wins) };
}
// Code-drawn public recap card. No private game state or remote images are read.
export function drawRecapCard(recap, document = globalThis.document) {
  const canvas = document.createElement('canvas');
  canvas.width = 1200; canvas.height = 630;
  const c = canvas.getContext('2d');
  const text = (value, x, y, maxWidth, size, color = '#fff', weight = '700') => {
    c.fillStyle = color;
    do { c.font = `${weight} ${size}px system-ui`; size--; } while(c.measureText(String(value)).width > maxWidth && size > 16);
    c.fillText(String(value), x, y, maxWidth);
  };
  c.fillStyle = '#121213'; c.fillRect(0, 0, 1200, 630);
  c.fillStyle = '#9333ea'; c.fillRect(0, 0, 12, 630);
  text('YOUR YEAR IN WORD5 · 2026', 64, 65, 1070, 27, '#c4b5fd');
  text(recap.player.name, 64, 135, 1070, 46);
  const summary = recapShareStats(recap);
  const stats = [[summary.common, 'most common guesses'], [summary.almostLost, 'almost lost · guess 6'], [summary.winRate, 'win rate']];
  stats.forEach(([value,label], i) => {
    const x = 64 + i * 360;
    c.fillStyle = '#25212c'; c.fillRect(x, 175, 336, 135);
    text(value, x + 22, 244, 292, 60, '#fb923c');
    text(label, x + 22, 284, 292, 23, '#d4d0dc', '500');
  });
  text('YOUR WORD5 TWIN', 64, 370, 1070, 23, '#c4b5fd');
  if (recap.twin) {
    text(recap.twin.player.name, 64, 425, 1070, 40);

  } else {
    text('Still waiting for your match', 64, 425, 1070, 38);

  }

  text('One word a day. A year of showing up.', 64, 595, 1070, 23, '#c4b5fd');
  const alt = `${recap.player.name}'s year in Word5: most common guesses ${summary.common}, almost lost (guess 6) ${summary.almostLost}, win rate ${summary.winRate}.${recap.twin ? ` Word5 twin: ${recap.twin.player.name}.` : ' Still waiting for your match.'}`;
  return { canvas, alt, width:1200, height:630 };
}
export const pngBlob = canvas => new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('Could not generate share card.')), 'image/png'));
export async function sha256(blob) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), b => b.toString(16).padStart(2,'0')).join('');
}
export function verifySignedEvent(event, unsigned, pubkey, verifyEvent) {
  if (event.pubkey !== pubkey || event.kind !== unsigned.kind || event.created_at !== unsigned.created_at || event.content !== unsigned.content || JSON.stringify(event.tags) !== JSON.stringify(unsigned.tags) || !verifyEvent(event)) throw Error('Signer returned a different or invalid event. Nothing was published.');
}
// BUD-02/BUD-11: scoped upload token and exact public-byte verification.
export async function uploadRecapCard({ blob, hash, signer, pubkey, verifyEvent, assertCurrent, fetch: request = globalThis.fetch }) {
  assertCurrent();
  const now = Math.floor(Date.now()/1000), server = 'https://blossom.primal.net';
  const unsigned = {kind:24242,created_at:now - 1,tags:[['t','upload'],['x',hash],['server','blossom.primal.net'],['expiration',String(now+300)]],content:'Upload public Word5 recap share card'};
  const auth = await signer.signEvent(unsigned);
  assertCurrent(); verifySignedEvent(auth,unsigned,pubkey,verifyEvent);
  // Blossom Authorization uses standard padded base64; base64url is rejected by Primal.
  const encoded = btoa(JSON.stringify(auth));
  const response = await request(server+'/upload',{method:'PUT',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000),headers:{Authorization:'Nostr '+encoded,'Content-Type':'image/png','X-SHA-256':hash},body:blob});
  assertCurrent();
  if(!response.ok) throw Error(`Card upload failed (${response.status}). Nothing was posted. Retry to try again.`);
  const descriptor = await response.json(); assertCurrent();
  let url;
  try {url = new URL(descriptor.url);} catch {throw Error('Blossom returned an invalid image URL. Nothing was posted.');}
  if(descriptor.sha256!==hash || descriptor.size!==blob.size || descriptor.type!=='image/png' || url.protocol!=='https:' || url.username || url.password || url.hash || !url.pathname.endsWith('/'+hash+'.png')) throw Error('Blossom returned mismatched image details. Nothing was posted.');
  const stored = await request(url.href,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)});
  assertCurrent();
  if(!stored.ok || new URL(stored.url || url.href).protocol!=='https:' || stored.headers.get('content-type')?.split(';')[0]!=='image/png') throw Error('Could not verify the uploaded image. Nothing was posted.');
  const publicBlob = await stored.blob(); assertCurrent();
  if(publicBlob.size !== blob.size || await sha256(publicBlob)!==hash) throw Error('Uploaded image bytes did not match the preview. Nothing was posted.');
  assertCurrent();
  return {url:url.href,hash,size:blob.size,type:'image/png'};
}
