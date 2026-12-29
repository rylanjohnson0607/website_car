/* The export contains 21 vehicle fields, 24 values, then decoded options. */
function parseInventory(text) {
  const decode = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  let offList = false;
  return text.replace(/^\uFEFF/, '').split(/\r?\n/).map((raw, i) => {
    if (!raw.trim()) return null;
    let f = raw.split(':').map(s => decode(s.trim()));
    if (f[4] === '---NOT ON RUN LIST---' || raw.trim() === '---NOT ON RUN LIST---') {
      offList = true;
      return null;
    }
    const aid = f.lastIndexOf('AID');
    const hasLotField = aid >= 22 && aid === f.length - 2;
    const lot = !offList && hasLotField ? f[aid + 1] : '';
    if (hasLotField) f.splice(aid);
    if (f.length >= 45 || f[21] === 'SKIPPED DUE TO ERROR') {
      const minFields = f[21] === 'SKIPPED DUE TO ERROR' ? 23 : 51;
      while (f.length < minFields) f.push('N/A');
    }
    if (f[21] === 'SKIPPED DUE TO ERROR') f = [...f.slice(0,21), ...Array(24).fill('-1'), 'N/A','N/A','N/A','Valuation skipped due to error','N/A',...f.slice(22)];
    if (f.length < 51 || !/^\d{4}$/.test(f[0]) || !/^[A-HJ-NPR-Z0-9]{17}$/i.test(f[4]) || !f.slice(21,45).every(s => /^-?\d+$/.test(s))) throw new Error(`Invalid vehicle record on non-empty line ${i + 1}. Expected the colon-separated car export.`);
    return {raw, f, vin:f[4], year:+f[0], make:f[1], model:f[2], trim:f[3], miles:+f[5], private:f.slice(21,33).map(Number), trade:f.slice(33,45).map(Number), lot};
  }).filter(Boolean).map((car,index)=>({...car,index}));
}
function vehicleIssues(c) {
 const supplied = [...c.f.slice(8,10), ...c.f.slice(15,21), c.f[48]].filter(s=>!s || !/^(?:valuation )?skipped(?: due to error)?$/i.test(s));
 return [...new Set(supplied.filter(s => s && !/^(N\/A|Pending|\d+|Not provided)$/i.test(s) && (/loss|salvage|rebuilt|damage|air\s?bag|shifts? hard|hard shift|arbitration|flood|odometer|not actual|warning|mechanical|inop|does not|won.t|leak|check engine|skipped due to error/i.test(s) || s === c.f[20] && s !== 'N/A')))];
}
function lotOrder(a,b) {return a.lot && b.lot ? a.lot.localeCompare(b.lot,undefined,{numeric:true,sensitivity:'base'}) || a.index-b.index : a.lot ? -1 : b.lot ? 1 : a.index-b.index;}
function inventoryOrder(mode) {
 return (a,b) => {
  if (Boolean(a.lot) !== Boolean(b.lot)) return a.lot ? -1 : 1;
  if (mode === 'year') return b.year - a.year || a.index - b.index;
  if (mode === 'miles') return a.miles - b.miles || a.index - b.index;
  if (mode === 'value') {
   const price = c => c.trade[1] < 0 ? Infinity : c.trade[1];
   return price(a) - price(b) || a.index - b.index;
  }
  return lotOrder(a,b);
 };
}
function fairTradeRange(c) {
 const [low,mid,high]=c.trade;
 return {bottom:mid>=0?mid:low,high,usingLow:mid<0 && low>=0};
}
function valuationStatus(c) {
 if (/SKIPPED DUE TO ERROR/i.test(c.raw || '')) return 'Skipped';
 if (![...c.private,...c.trade].some(v=>v>0)) return 'Missing all values';
 if (!c.trade.slice(0,3).some(v=>v>0)) return 'Missing range';
 const range=fairTradeRange(c);
 return range.bottom>0 && range.high>0 ? '' : 'Missing range';
}
function searchKey(text) {
 return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
}
function matchesInventory(c,query) {
 const q=query.trim().toLowerCase();
 if(!q)return true;
 if(/[?*]/.test(q))return false;
 const key=searchKey(q);
 if(!key)return false;
 const lot=searchKey(c.lot);
 if(lot===key || (/^[a-z]$/.test(q) && lot.startsWith(key)))return true;
 // Match model codes independently of lot syntax. Never substring-match the lot.
 const fields=c.f.slice(0,21).map(searchKey);
 if(fields.some(f=>f.includes(key)))return true;
 if(/^[a-z][ -]+\d+$/.test(q))return false;
 const words=q.split(/\s+/).map(searchKey).filter(Boolean);
 return words.length>1 && words.every(w=>fields.some(f=>f.includes(w)) || lot===w);
}
function matchScannedVin(text,cars) {
 const normalized=String(text).toUpperCase().replace(/[^A-Z0-9]/g,'');
 return cars.find(c=>normalized.includes(c.vin.toUpperCase()));
}
function findJumpTarget(text,cars) {
 const q=text.trim().toLowerCase();if(!q)return undefined;
 return matchScannedVin(text,cars) || cars.find(c=>c.lot && searchKey(c.lot)===searchKey(q)) || [...cars].sort(lotOrder).find(c=>matchesInventory(c,q) || c.f.join(' ').toLowerCase().includes(q));
}
function matchingReference(c,reference) {
 return !!reference && reference.verifiedYearModel===true && reference.matchedYear===c.year && reference.matchedMake===c.make && reference.matchedModel===c.model;
}
function tilePhotoChoices(c,auctionRecord,reference) {
 const choices=(auctionRecord?.images || []).filter(url=>{try{const u=new URL(url);return u.protocol==='https:' && /^file\d+\.autolookout\.net$/.test(u.hostname) && !/no[_-]?(photo|image)|placeholder|default/i.test(u.pathname);}catch{return false;}}).map(image=>({image,reference:null}));
 if(matchingReference(c,reference))for(const candidate of [reference,...(reference.alternates || []).map(a=>({...reference,...a}))])try{const u=new URL(candidate.image);if(u.protocol==='https:' && !/wikimedia\.org$/.test(u.hostname) && !choices.some(p=>p.image===candidate.image))choices.push({image:candidate.image,reference:candidate});}catch{}
 return choices;
}
if (typeof module !== 'undefined') module.exports = {inventoryOrder,parseInventory,vehicleIssues,lotOrder,fairTradeRange,valuationStatus,matchesInventory,matchScannedVin,findJumpTarget,matchingReference,tilePhotoChoices};
if (typeof document !== 'undefined') {
const $ = id => document.getElementById(id);
function updateScrollTop() {
 $('scroll-top').hidden=window.scrollY<600 || document.body.classList.contains('detail-open');
}
window.addEventListener('scroll',updateScrollTop,{passive:true});
$('scroll-top').onclick=()=>window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
updateScrollTop();
const escape = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => n == null || n < 0 ? '—' : '$' + Number(n).toLocaleString('en-US');
const clean = s => s && s !== 'N/A' ? s : 'Not provided';
let cars = [], onlySaved = false, active = null, notes = {}, storageOK = true;
try { notes = JSON.parse(localStorage.getItem('auction-notes-v1') || '{}'); if (!notes || typeof notes !== 'object' || Array.isArray(notes)) notes = {}; } catch { notes = {}; storageOK = false; }
function persist() { try {localStorage.setItem('auction-notes-v1',JSON.stringify(notes));} catch { storageOK = false; $('status').textContent = 'Browser storage unavailable. Export notes before closing this page.'; } }
const note = c => notes[c.vin] || {};
const alerts = c => vehicleIssues(c).length ? `<div class="vehicle-alert" role="note"><strong>⚠ Vehicle alert</strong>${vehicleIssues(c).map(s=>`<div>${escape(s)}</div>`).join('')}<small>Values are unadjusted. Account for this issue when setting your bid.</small></div>` : '';
let backgroundScroll = 0;
function lockBackground() {
 if(document.body.classList.contains('detail-open')) return;
 backgroundScroll=window.scrollY;
 document.body.style.top=`-${backgroundScroll}px`;
 document.body.classList.add('detail-open');
 updateScrollTop();
}
function unlockBackground() {
 if(!document.body.classList.contains('detail-open'))return;
 document.body.classList.remove('detail-open');document.body.style.top='';window.scrollTo(0,backgroundScroll);
 updateScrollTop();
}
function render() {
 const query = $('search').value.toLowerCase().trim(), make = $('make').value;
 let filtered = cars.filter(c => (!make || c.make === make) && (!onlySaved || note(c).saved) && matchesInventory(c,query));
 const mode=$('sort').value;
 filtered.sort(inventoryOrder(mode));
 $('total').textContent=cars.length; $('saved-count').textContent=cars.filter(c=>note(c).saved).length;
 $('results').textContent=`${filtered.length} / ${cars.length}`; $('empty').hidden=filtered.length>0;
 $('grid').innerHTML=filtered.map(c=>`<article class="card"><div class="card-top"><span class="lot">${escape(c.lot || 'NOT ON RUN LIST')}</span><button class="star" data-save="${c.vin}" aria-label="Shortlist ${escape(c.make+' '+c.model)}" aria-pressed="${!!note(c).saved}">${note(c).saved?'★':'☆'}</button></div><div class="tile-photo" data-photo-vin="${c.vin}" data-photo-alt="${escape(c.year+' '+c.make+' '+c.model)}" aria-live="polite">Fetching images…</div><div class="card-body"><h3>${c.year} ${escape(c.make)} ${escape(c.model)}</h3><div class="trim">${escape(c.trim==='N/A'?c.f[47].replace(/ \(From .*\)/,''):c.trim)}</div><div class="specs"><span>${c.miles.toLocaleString('en-US')} mi</span><span>${escape(c.f[13])}</span><span>${escape(c.f[6])}</span></div><div class="value-line"><span>TRADE-IN · FAIR${valuationStatus(c)?'':fairTradeRange(c).usingLow?' · LOW–HIGH':' · MID–HIGH'}</span><strong>${valuationStatus(c) || `${money(fairTradeRange(c).bottom)} – ${money(fairTradeRange(c).high)}`}</strong></div>${!valuationStatus(c) && fairTradeRange(c).usingLow?'<div class="value-notice">Using low and high values due to missing midpoint.</div>':''}${alerts(c)}<div class="card-bottom"><span class="vin">VIN …${escape(c.vin.slice(-8))}</span><button class="view" data-view="${c.vin}">View car ↗</button></div>${note(c).bid || note(c).text ? '<div class="saved-tag">● Auction notes saved</div>':''}</div></article>`).join('');
 loadTilePhotos();
}
function table(values,title,issue='') {return `<div><h3>${title}</h3><table><thead><tr><th>Condition</th><th>Low</th><th>Mid</th><th>High</th></tr></thead><tbody>${['Fair','Good','Very good','Excellent'].map((s,i)=>`<tr><td>${s}</td>${values.slice(i*3,i*3+3).map(v=>`<td>${money(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>${issue}</div>`;}
function openCar(c) {
 active=c;
 const ordered=[...cars].sort(lotOrder), next=ordered[ordered.findIndex(car=>car.vin===c.vin)+1];
 const labels=['Year','Make','Model','Trim','VIN','Mileage','Exterior','Interior','Field 9','Doors','Transmission','Engine (L)','Cylinders','Drivetrain','Fuel','Field 16','Status','Field 18','Field 19','Field 20','Field 21'];
 const facts=[...c.f.slice(0,21).map((v,i)=>[labels[i],clean(v)]),...c.f.slice(45).map((v,i)=>[['Engine detail','Transmission detail','Body / style','Additional info','Drive detail','Keys','Auction','Lot'][i] || `Extra field ${i+46}`,clean(v)])];
 $('detail-content').innerHTML=`<p class="eyebrow">${escape(c.lot || 'NOT ON RUN LIST')} · ${c.year}</p><h2>${c.year} ${escape(c.make+' '+c.model)}</h2>${alerts(c)}<section class="photo-section" aria-label="Vehicle photos"><p id="photo-status" role="status">Fetching images…</p><div id="vehicle-photos" class="photo-gallery" tabindex="0" aria-label="Vehicle photos, scroll sideways"></div><a id="photo-source" class="hint" target="_blank" rel="noopener noreferrer" hidden></a></section><p class="hint">${escape(c.vin)} <button id="copy-vin">Copy VIN</button></p><div class="facts">${facts.filter(([k,v])=>v!=='Not provided' || !k.startsWith('Field')).map(([k,v])=>`<div class="fact"><span>${escape(k)}</span>${escape(v)}</div>`).join('')}</div>${alerts(c)}<div class="tables">${table(c.private,'Private party')}${table(c.trade,'Trade-in',alerts(c))}</div><p class="hint">Values are from the imported export. A dash means unavailable. No valuation date was supplied.</p><div class="next-car-row"><button id="next-car" class="view" ${next?'':'disabled'}>${next ? `Next car: ${escape(next.lot || `Car ${next.index+1}`)} · ${next.year} ${escape(next.make+' '+next.model)} →` : 'End of lot — no next car'}</button></div><h3>Your auction plan</h3><div class="note-grid"><label class="field">Maximum bid ($)<input id="bid" type="number" min="0" step="1" value="${escape(note(c).bid || '')}"></label><label class="field">Auction result<select id="outcome">${['Watching','Bidding','Bought','Passed'].map(v=>`<option ${note(c).outcome===v?'selected':''}>${v}</option>`).join('')}</select></label></div><label class="field notes-label">Inspection & notes<textarea id="notes" placeholder="Condition, repairs, fees, things to check…">${escape(note(c).text || '')}</textarea></label><p class="hint" id="save-hint">${storageOK?'Saves automatically on this device.':'Storage unavailable. Export your notes before leaving.'}</p><details><summary>Original imported record</summary><pre>${escape(c.raw)}</pre></details>`;
 for(const id of ['bid','outcome','notes']) $(id).addEventListener('input',()=>{notes[c.vin]={...note(c),bid:$('bid').value,outcome:$('outcome').value,text:$('notes').value};persist();render();if(!storageOK)$('save-hint').textContent='Storage unavailable. Export notes before leaving.';});
 $('copy-vin').onclick=async()=>{try{await navigator.clipboard.writeText(c.vin);$('copy-vin').textContent='Copied';}catch{$('copy-vin').textContent='Select VIN above to copy';}};
 $('next-car').onclick=()=>{if(next)openCar(next);};
 lockBackground();
 if(!$('detail').open) $('detail').showModal();
 $('detail-content').scrollTop=0;
 $('close').focus({preventScroll:true});
 loadPhotos(c);
}
let photoIndexPromise=null, referenceIndexPromise=null, photoGeneration=0;
function getPhotoIndex(refresh=false) {
 if(refresh)photoIndexPromise=null;
 if(!photoIndexPromise)photoIndexPromise=fetch('data/photos.json?t='+Date.now(),{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('Photo index unavailable');return r.json();}).catch(e=>{photoIndexPromise=null;throw e;});
 return photoIndexPromise;
}
function safePhotoUrl(url) {try{const u=new URL(url);return u.protocol==='https:' && /^file\d+\.autolookout\.net$/.test(u.hostname);}catch{return false;}}
function safeReferenceUrl(url) {try{const u=new URL(url);return u.protocol==='https:' && !!u.hostname && !u.username && !u.password && !/wikimedia\.org$/.test(u.hostname);}catch{return false;}}
function getReferenceIndex(refresh=false) {
 if(refresh)referenceIndexPromise=null;
 if(!referenceIndexPromise)referenceIndexPromise=fetch('data/reference-photos.json?t='+Date.now(),{cache:'no-store'}).then(r=>r.ok?r.json():{vehicles:{}}).catch(()=>({vehicles:{}}));
 return referenceIndexPromise;
}
function setTilePhoto(slot,url,reference,onFailure) {
 if(slot.dataset.photoUrl===url)return;
 slot.dataset.photoUrl=url;slot.replaceChildren();slot.classList.toggle('reference-preview',!!reference);
 const label=document.createElement('span');label.textContent='Fetching images…';slot.append(label);
 if(reference){
  const badge=document.createElement('strong');badge.className='preview-badge';badge.textContent='PREVIEW — NOT THE ACTUAL CAR';slot.append(badge);
 }
 const image=new Image();image.alt=reference?`REFERENCE ONLY — not the actual auction car. ${reference.title}`:slot.dataset.photoAlt;
 image.referrerPolicy='no-referrer';image.decoding='async';image.hidden=true;
 let finished=false;const timeout=setTimeout(()=>fail(),20000);
 const fail=()=>{if(finished)return;finished=true;clearTimeout(timeout);if(slot.dataset.photoUrl!==url)return;delete slot.dataset.photoUrl;onFailure();};
 image.onload=()=>{if(finished)return;finished=true;clearTimeout(timeout);label.remove();image.hidden=false;};image.onerror=fail;
 slot.append(image);image.src=url;
}
async function loadTilePhotos(refresh=false) {
 try {
  const [index,references]=await Promise.all([getPhotoIndex(refresh),getReferenceIndex(refresh)]);
  for(const slot of $('grid').querySelectorAll('[data-photo-vin]')) {
   const car=cars.find(c=>c.vin===slot.dataset.photoVin);
   const choices=car?tilePhotoChoices(car,index.vehicles?.[slot.dataset.photoVin],references.vehicles?.[slot.dataset.photoVin]):[];
   const empty=()=>{slot.replaceChildren();slot.classList.remove('reference-preview');delete slot.dataset.photoUrl;slot.textContent=index.error?'Images temporarily unavailable':'No image';};
   const tryPhoto=i=>{const choice=choices[i];if(choice)setTilePhoto(slot,choice.image,choice.reference,()=>tryPhoto(i+1));else empty();};
   tryPhoto(0);
  }
 }catch{for(const slot of $('grid').querySelectorAll('[data-photo-vin]'))if(!slot.querySelector('img'))slot.textContent='Images temporarily unavailable';}
}
async function loadPhotos(c) {
 const generation=++photoGeneration, gallery=$('vehicle-photos'), status=$('photo-status');
 gallery.replaceChildren();status.textContent='Fetching images…';
 try {
  const index=await getPhotoIndex();
  if(generation!==photoGeneration || active?.vin!==c.vin)return;
  if(index.error)throw new Error(index.error);
  const record=index.vehicles?.[c.vin], urls=[...new Set(record?.images || [])].filter(url=>{try{const u=new URL(url);return u.protocol==='https:' && /^file\d+\.autolookout\.net$/.test(u.hostname);}catch{return false;}});
  const source=$('photo-source');source.hidden=true;
  if(record?.source){source.href=record.source;source.textContent=record.previewOnly?'View on auction site · sign in for more photos':'View on auction site';}
  if(!urls.length){status.textContent='No image';return;}
  let loaded=0,settled=0;
  const update=()=>{if(generation!==photoGeneration)return;status.textContent=loaded ? `${loaded} photo${loaded===1?'':'s'}${settled<urls.length?' · fetching images…':''} · swipe sideways to browse` : settled===urls.length?'No image':'Fetching images…';};
  for(const [i,url] of urls.entries()) {
   const frame=document.createElement('figure'), image=new Image();frame.hidden=true;
   image.alt=`${c.year} ${c.make} ${c.model} — auction photo ${i+1}`;image.referrerPolicy='no-referrer';image.decoding='async';
   const caption=document.createElement('figcaption');caption.textContent=`Photo ${i+1} of ${urls.length}`;
   frame.append(image,caption);gallery.append(frame);
   let done=false;const timer=setTimeout(()=>finish(false),20000);
   function finish(ok){if(done)return;done=true;clearTimeout(timer);if(generation!==photoGeneration)return;settled++;if(ok){loaded++;frame.hidden=false;}else frame.remove();update();}
   image.onload=()=>finish(true);image.onerror=()=>finish(false);image.src=url;
  }
 } catch {if(generation===photoGeneration)status.textContent='Unable to fetch images. Try reopening this car.';}
}
async function load() {
 $('refresh').disabled=true;
 try {
  const response=await fetch(`data/inventory.txt?t=${Date.now()}`,{cache:'no-store'});if(!response.ok)throw new Error('Inventory download failed');const text=await response.text();
  const parsed=parseInventory(text);if(!parsed.length)throw new Error('Inventory is empty');cars=parsed;
  const selected=$('make').value;$('make').innerHTML='<option value="">All makes</option>'+[...new Set(cars.map(c=>c.make))].sort().map(m=>`<option value="${escape(m)}">${escape(m)}</option>`).join('');$('make').value=selected;
  let updated='';try{const meta=await fetch('data/updated.json?t='+Date.now());if(meta.ok)updated=JSON.parse(await meta.text()).updatedAt;}catch{}
  $('status').textContent=`${cars.length} cars loaded · ${updated?'List updated '+new Date(updated).toLocaleString():'Shared inventory · Refresh checks for updates'}`;
  render();
 }catch(e){$('status').textContent=`${e.message}. ${cars.length?'Showing previous inventory.':'Check data/inventory.txt in your repository.'}`;}
 finally{$('refresh').disabled=false;}
}
for(const id of ['search','make','sort']) $(id).addEventListener(id==='search'?'input':'change',render);
$('shortlist').onclick=()=>{onlySaved=!onlySaved;$('shortlist').setAttribute('aria-pressed',onlySaved);render();};
$('grid').onclick=e=>{const b=e.target.closest('button');if(!b)return;const c=cars.find(c=>c.vin===(b.dataset.save||b.dataset.view));if(!c)return;if(b.dataset.save){notes[c.vin]={...note(c),saved:!note(c).saved};persist();render();}else openCar(c);};
$('close').onclick=()=>$('detail').close();
$('detail').addEventListener('close',unlockBackground);
$('detail').addEventListener('click',e=>{if(e.target===$('detail')){const r=$('detail').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('detail').close();}});
$('refresh').onclick=load;
$('export').onclick=()=>{const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),notes},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='auction-notes.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
let scanControls=null, scanStream=null, scanGeneration=0, scannerLoad=null, nativeTimer=null;
function stopScan() {
 scanGeneration++;
 clearTimeout(nativeTimer);nativeTimer=null;
 if(scanControls){scanControls.stop();scanControls=null;}
 if(scanStream){scanStream.getTracks().forEach(t=>t.stop());scanStream=null;}
 $('scan-video').srcObject=null;$('start-camera').disabled=false;
}
function loadScanner() {
 if(window.ZXingBrowser)return Promise.resolve(window.ZXingBrowser);
 if(!scannerLoad)scannerLoad=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src='vendor/zxing-browser.min.js';
  script.onload=()=>resolve(window.ZXingBrowser);script.onerror=()=>{scannerLoad=null;script.remove();reject(new Error('Scanner could not load. Enter the VIN below.'));};document.head.append(script);
 });
 return scannerLoad;
}
function acceptScan(text) {
 const c=matchScannedVin(text,cars);
 if(!c){$('scan-status').textContent='No matching VIN in this run list. Check the label or enter the VIN below.';return false;}
 stopScan();$('scanner').close();unlockBackground();
 jumpToCar(c);
 return true;
}
function jumpToCar(c) {
 $('jump-status').textContent='';
 $('search').value='';$('make').value='';onlySaved=false;$('shortlist').setAttribute('aria-pressed','false');$('sort').value='lot';render();
 const tile=$('grid').querySelector(`[data-view="${c.vin}"]`).closest('.card');
 tile.scrollIntoView({block:'center'});tile.classList.add('scan-match');tile.querySelector('.view').focus({preventScroll:true});
 $('status').textContent=`Jumped to: ${c.lot || 'Unassigned lot'} · ${c.year} ${c.make} ${c.model}`;
}
function jumpFromBox(){const c=findJumpTarget($('jump-input').value,cars);$('jump-input').value='';if(c)jumpToCar(c);else $('jump-status').textContent='No matching car in this run list.';}
$('jump-button').onclick=jumpFromBox;
$('jump-input').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();jumpFromBox();}});
$('jump-input').addEventListener('input',()=>{$('jump-status').textContent='';});
$('scan').onclick=()=>{stopScan();$('scan-vin').value='';lockBackground();$('scanner').showModal();$('start-camera').click();};
$('close-scanner').onclick=()=>$('scanner').close();
$('scanner').addEventListener('close',()=>{stopScan();unlockBackground();});
$('find-vin').onclick=()=>acceptScan($('scan-vin').value);
$('scan-vin').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();acceptScan(e.target.value);}});
function vinReader(ZX) {
 // ZXing DecodeHintType.TRY_HARDER = 3. Search more rows and rotated 1D labels.
 const reader=new ZX.BrowserMultiFormatReader(new Map([[3,true]]),{delayBetweenScanAttempts:150,delayBetweenScanSuccess:350,tryPlayVideoTimeout:10000});
 reader.possibleFormats=[ZX.BarcodeFormat.CODE_39,ZX.BarcodeFormat.CODE_93,ZX.BarcodeFormat.CODE_128,ZX.BarcodeFormat.QR_CODE,ZX.BarcodeFormat.DATA_MATRIX,ZX.BarcodeFormat.PDF_417,ZX.BarcodeFormat.ITF];
 return reader;
}
async function nativeScan(generation) {
 if(!window.BarcodeDetector)return;
 try {
  const supported=await BarcodeDetector.getSupportedFormats();
  const formats=['code_39','code_93','code_128','qr_code','data_matrix','pdf417','itf'].filter(f=>supported.includes(f));
  if(!formats.length || generation!==scanGeneration)return;
  const detector=new BarcodeDetector({formats});
  const detect=async()=>{
   if(generation!==scanGeneration)return;
   try{if($('scan-video').readyState>=2){const results=await detector.detect($('scan-video'));for(const r of results){if(generation!==scanGeneration)return;if(acceptScan(r.rawValue))return;}}}catch{}
   if(generation===scanGeneration)nativeTimer=setTimeout(detect,250);
  };detect();
 }catch{}
}
$('start-camera').onclick=async()=>{
 stopScan();const generation=scanGeneration;$('start-camera').disabled=true;$('scan-status').textContent='Starting camera…';
 try {
  if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera unavailable. Use a barcode photo or enter the VIN below.');
  const ZX=await loadScanner();if(generation!==scanGeneration)return;
  const device=$('camera-select').value;
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{...(device?{deviceId:{exact:device}}:{facingMode:{ideal:'environment'}}),width:{ideal:1920},height:{ideal:1080}}});
  if(generation!==scanGeneration){stream.getTracks().forEach(t=>t.stop());return;}scanStream=stream;
  const track=stream.getVideoTracks()[0],capabilities=track.getCapabilities?.() || {};
  if(capabilities.focusMode?.includes('continuous'))try{await track.applyConstraints({advanced:[{focusMode:'continuous'}]});}catch{}
  if(generation!==scanGeneration)return;
  const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
  if(generation!==scanGeneration)return;
  $('camera-select').innerHTML=devices.map((d,i)=>`<option value="${escape(d.deviceId)}">${escape(d.label || `Camera ${i+1}`)}</option>`).join('');$('camera-select').value=track.getSettings().deviceId || '';
  $('camera-choice').hidden=devices.length<2;
  $('scan-status').textContent='Scanning… Hold the full barcode flat in view, avoid glare, and try 6–12 inches away. Switch cameras if the label is blurry.';
  const reader=vinReader(ZX);
  nativeScan(generation);
  const controls=await reader.decodeFromStream(stream,$('scan-video'),result=>{if(result && generation===scanGeneration)acceptScan(result.getText());});
  if(generation!==scanGeneration)controls.stop();else scanControls=controls;
 } catch(e) {if(generation===scanGeneration){stopScan();$('scan-status').textContent=e.name==='NotAllowedError'?'Camera permission denied. Allow camera access, use a barcode photo, or enter the VIN below.':e.message;}}
};
$('scan-photo').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;stopScan();const generation=scanGeneration;
 const url=URL.createObjectURL(file);$('scan-status').textContent='Reading barcode photo…';
 try{const ZX=await loadScanner();if(generation!==scanGeneration)return;const result=await vinReader(ZX).decodeFromImageUrl(url);if(generation===scanGeneration)acceptScan(result.getText());}
 catch{if(generation===scanGeneration)$('scan-status').textContent='Could not read a VIN barcode. Try a sharper, closer photo or enter the VIN below.';}
 finally{URL.revokeObjectURL(url);e.target.value='';}
};
$('camera-select').onchange=()=>$('start-camera').click();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadTilePhotos(true);if(!$('scanner').open)return;if(document.hidden){stopScan();$('scan-status').textContent='Camera paused.';}else $('start-camera').click();});
setInterval(()=>{if(!document.hidden)loadTilePhotos(true);},60000);
let rebuildTimer=null;
const rebuildApi='https://api.github.com/repos/rylanjohnson0607/website_car/actions';
function endRebuild(message){clearTimeout(rebuildTimer);$('full-refresh-status').textContent=message;$('full-refresh').disabled=false;$('import-list').disabled=false;}
async function watchRebuild(request,started,event='workflow_dispatch') {
 try {
  const marker=await fetch('data/refresh-status.json?t='+Date.now(),{cache:'no-store'});
  if(marker.ok && (await marker.json()).request===request){
   photoIndexPromise=null;referenceIndexPromise=null;photoGeneration++;
   await load();await loadTilePhotos(true);endRebuild('Full refresh complete. Inventory and photo links reloaded.');return;
  }
 }catch{}
 try {
  const response=await fetch(`${rebuildApi}/workflows/pages.yml/runs?event=${event}&per_page=20&t=${Date.now()}`,{cache:'no-store'});
  if(response.ok){
   const run=(await response.json()).workflow_runs?.find(run=>run.display_title?.includes(request));
   if(run){
    $('refresh-run').href=run.html_url;$('refresh-run').hidden=false;
    if(run.status==='completed'){
     if(run.conclusion!=='success'){endRebuild('Rebuild failed. The previous site is still available. Open progress for details.');return;}
     photoIndexPromise=null;referenceIndexPromise=null;photoGeneration++;
     await load();await loadTilePhotos(true);
     endRebuild('Full refresh complete. Inventory and photo links reloaded.');return;
    }
    $('full-refresh-status').textContent=run.status==='queued'?'Server rebuild queued…':'Server is rebuilding inventory and photo links…';
   }
  }
 }catch{}
 if(Date.now()-started>20*60*1000){endRebuild('Still waiting for completion. Check rebuild progress before starting another request.');return;}
 rebuildTimer=setTimeout(()=>watchRebuild(request,started,event),8000);
}
$('full-refresh').onclick=()=>{
 $('refresh-error').textContent='';$('refresh-ack').checked=false;$('refresh-token').value='';
 $('refresh-cancel').disabled=false;$('refresh-submit').disabled=false;
 lockBackground();$('refresh-confirm').showModal();
};
$('refresh-cancel').onclick=()=>$('refresh-confirm').close();
$('refresh-confirm').addEventListener('close',()=>{$('refresh-token').value='';$('refresh-ack').checked=false;unlockBackground();});
$('refresh-form').onsubmit=async event=>{
 event.preventDefault();if(!$('refresh-form').reportValidity())return;
 const token=$('refresh-token').value.trim();if(!token){$('refresh-error').textContent='Enter a GitHub admin token.';return;}
 const request=crypto.randomUUID(),started=Date.now();
 $('refresh-token').value='';$('refresh-submit').disabled=true;$('refresh-cancel').disabled=true;$('full-refresh').disabled=true;$('import-list').disabled=true;
 $('refresh-error').textContent='';$('full-refresh-status').textContent='Requesting server rebuild…';
 $('refresh-run').href='https://github.com/rylanjohnson0607/website_car/actions';$('refresh-run').hidden=false;
 try {
  const response=await fetch(`${rebuildApi}/workflows/pages.yml/dispatches`,{method:'POST',headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','Content-Type':'application/json'},body:JSON.stringify({ref:'main',inputs:{reset_photos:true,refresh_request:request}})});
  if(!response.ok){
   $('refresh-error').textContent=response.status===401||response.status===403?'GitHub rejected this token. It needs Actions: write access to website_car.':`GitHub could not start the rebuild (HTTP ${response.status}).`;
   $('refresh-submit').disabled=false;$('refresh-cancel').disabled=false;endRebuild('Rebuild not started.');return;
  }
  $('refresh-confirm').close();$('full-refresh-status').textContent='Server rebuild requested. Waiting for GitHub…';watchRebuild(request,started);
 }catch{
  $('refresh-confirm').close();$('full-refresh-status').textContent='Connection interrupted; checking whether GitHub accepted the request…';watchRebuild(request,started);
 }
};
$('import-list').onclick=()=>{$('import-message').textContent='';$('import-token').value='';lockBackground();$('import-dialog').showModal();};
$('import-close').onclick=()=>$('import-dialog').close();
$('import-dialog').addEventListener('close',()=>{$('import-token').value='';unlockBackground();});
$('import-dialog').addEventListener('cancel',event=>{if($('import-apply').disabled)event.preventDefault();});
$('import-file').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 if(file.size>5_000_000){$('import-message').textContent='Choose a text file under 5 MB.';return;}
 try{$('import-text').value=await file.text();$('import-message').textContent=`Loaded ${file.name}. Check the text, then replace the shared list.`;}catch{$('import-message').textContent='Could not read that file.';}
};
$('import-apply').onclick=async()=>{
 const text=$('import-text').value;let parsed;
 try{if(new TextEncoder().encode(text).length>5_000_000)throw new Error('The list must be under 5 MB.');parsed=parseInventory(text);if(!parsed.length)throw new Error('The car list is empty.');}
 catch(e){$('import-message').textContent=e.message;return;}
 const token=$('import-token').value.trim();if(!token){$('import-message').textContent='Enter a GitHub token with Contents: write to replace the shared list.';return;}
 if(!$('import-confirm').checked){$('import-message').textContent='Check the confirmation box to replace the shared list for everyone.';return;}
 const request=crypto.randomUUID(),started=Date.now();
 $('import-token').value='';$('import-apply').disabled=true;$('import-close').disabled=true;$('full-refresh').disabled=true;$('import-list').disabled=true;$('import-message').textContent=`Publishing ${parsed.length} cars…`;
 const api='https://api.github.com/repos/rylanjohnson0607/website_car';
 const call=async(path,method='GET',body)=>{
  const response=await fetch(api+path,{method,headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  if(!response.ok)throw new Error(response.status===401||response.status===403?'GitHub rejected the token. It needs Contents: write access to website_car.':response.status===409||response.status===422?'The repository changed or GitHub rejected the update. Check the list and try again.':`GitHub request failed (HTTP ${response.status}).`);
  return response.status===204?{}:response.json();
 };
 let publishing=false;
 try {
  const head=(await call('/git/ref/heads/main')).object.sha;
  const commit=await call('/git/commits/'+head);
  const configFile=await call('/contents/config.json?ref='+head);
  const config=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(configFile.content.replace(/\s/g,'')),c=>c.charCodeAt(0))));
  config.pastebinUrl='';config.dataSource='upload';
  const entries=[];
  for(const [path,content] of [['data/inventory.txt',text],['config.json',JSON.stringify(config,null,2)+'\n'],['data/updated.json',JSON.stringify({updatedAt:new Date().toISOString(),vehicles:parsed.length,source:'upload'})]]){
   const blob=await call('/git/blobs','POST',{content,encoding:'utf-8'});entries.push({path,mode:'100644',type:'blob',sha:blob.sha});
  }
  const tree=await call('/git/trees','POST',{base_tree:commit.tree.sha,tree:entries});
  const next=await call('/git/commits','POST',{message:`[inventory-import] ${request}`,tree:tree.sha,parents:[head]});
  publishing=true;await call('/git/refs/heads/main','PATCH',{sha:next.sha,force:false});
  $('import-dialog').close();$('import-text').value='';$('import-file').value='';$('import-confirm').checked=false;
  $('full-refresh').disabled=true;$('full-refresh-status').textContent=`Uploaded ${parsed.length} cars. Server rebuilding for everyone…`;
  watchRebuild(request,started,'push');
 }catch(e){$('full-refresh').disabled=false;$('import-list').disabled=false;$('import-message').textContent=publishing?`${e.message} If your connection dropped, check GitHub Actions before submitting again.`:e.message;}
 finally{$('import-apply').disabled=false;$('import-close').disabled=false;}
};
load();
}
