/* The export contains 21 vehicle fields, 24 values, then decoded options. */
function parseInventory(text) {
  const decode = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  return text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(s => s.trim() && !s.includes('---NOT ON RUN LIST---')).map((raw, i) => {
    let f = raw.split(':').map(s => decode(s.trim()));
    if (f[21] === 'SKIPPED DUE TO ERROR') f = [...f.slice(0,21), ...Array(24).fill('-1'), 'N/A','N/A','N/A','Valuation skipped due to error','N/A',...f.slice(22)];
    if (f.length < 51 || !/^\d{4}$/.test(f[0]) || !/^[A-HJ-NPR-Z0-9]{17}$/i.test(f[4]) || !f.slice(21,45).every(s => /^-?\d+$/.test(s))) throw new Error(`Invalid vehicle record on non-empty line ${i + 1}. Expected the colon-separated car export.`);
    return {raw, f, vin:f[4], year:+f[0], make:f[1], model:f[2], trim:f[3], miles:+f[5], private:f.slice(21,33).map(Number), trade:f.slice(33,45).map(Number), lot:f[52] || '', index:i};
  });
}
if (typeof module !== 'undefined') module.exports = {parseInventory};
if (typeof document !== 'undefined') {
const $ = id => document.getElementById(id);
const escape = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => n == null || n < 0 ? '—' : '$' + Number(n).toLocaleString('en-US');
const clean = s => s && s !== 'N/A' ? s : 'Not provided';
let cars = [], onlySaved = false, active = null, notes = {}, storageOK = true;
try { notes = JSON.parse(localStorage.getItem('auction-notes-v1') || '{}'); if (!notes || typeof notes !== 'object' || Array.isArray(notes)) notes = {}; } catch { notes = {}; storageOK = false; }
function persist() { try {localStorage.setItem('auction-notes-v1',JSON.stringify(notes));} catch { storageOK = false; $('status').textContent = 'Browser storage unavailable. Export notes before closing this page.'; } }
const note = c => notes[c.vin] || {};
function render() {
 const query = $('search').value.toLowerCase().trim(), make = $('make').value;
 let filtered = cars.filter(c => (!make || c.make === make) && (!onlySaved || note(c).saved) && `${c.f.slice(0,21).join(' ')} ${c.lot}`.toLowerCase().includes(query));
 const mode=$('sort').value;
 filtered.sort((a,b) => mode==='year' ? b.year-a.year : mode==='miles' ? a.miles-b.miles : mode==='value' ? (a.private[1]<0?Infinity:a.private[1])-(b.private[1]<0?Infinity:b.private[1]) : a.index-b.index);
 $('total').textContent=cars.length; $('saved-count').textContent=cars.filter(c=>note(c).saved).length;
 $('results').textContent=`${filtered.length} / ${cars.length}`; $('empty').hidden=filtered.length>0;
 $('grid').innerHTML=filtered.map(c=>`<article class="card"><div class="card-top"><span class="lot">${escape(c.lot || `CAR ${c.index+1}`)} <span class="year">/ ${c.year}</span></span><button class="star" data-save="${c.vin}" aria-label="Shortlist ${escape(c.make+' '+c.model)}" aria-pressed="${!!note(c).saved}">${note(c).saved?'★':'☆'}</button></div><div class="card-body"><h3>${escape(c.make)} ${escape(c.model)}</h3><div class="trim">${escape(c.trim==='N/A'?c.f[47].replace(/ \(From .*\)/,''):c.trim)}</div><div class="specs"><span>${c.miles.toLocaleString('en-US')} mi</span><span>${escape(c.f[13])}</span><span>${escape(c.f[6])}</span></div><div class="value-line"><span>PRIVATE PARTY · FAIR</span><strong>${money(c.private[0])} – ${money(c.private[2])}</strong></div><div class="card-bottom"><span class="vin">VIN …${escape(c.vin.slice(-8))}</span><button class="view" data-view="${c.vin}">View car ↗</button></div>${note(c).bid || note(c).text ? '<div class="saved-tag">● Auction notes saved</div>':''}</div></article>`).join('');
}
function table(values,title) {return `<div><h3>${title}</h3><table><thead><tr><th>Condition</th><th>Low</th><th>Mid</th><th>High</th></tr></thead><tbody>${['Fair','Good','Very good','Excellent'].map((s,i)=>`<tr><td>${s}</td>${values.slice(i*3,i*3+3).map(v=>`<td>${money(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;}
function openCar(c) {
 active=c;
 const labels=['Year','Make','Model','Trim','VIN','Mileage','Exterior','Interior','Field 9','Doors','Transmission','Engine (L)','Cylinders','Drivetrain','Fuel','Field 16','Status','Field 18','Field 19','Field 20','Field 21'];
 const facts=[...c.f.slice(0,21).map((v,i)=>[labels[i],clean(v)]),...c.f.slice(45).map((v,i)=>[['Engine detail','Transmission detail','Body / style','Additional info','Drive detail','Keys','Auction','Lot'][i] || `Extra field ${i+46}`,clean(v)])];
 $('detail-content').innerHTML=`<p class="eyebrow">${escape(c.lot || `CAR ${c.index+1}`)} · ${c.year}</p><h2>${escape(c.make+' '+c.model)}</h2><p class="hint">${escape(c.vin)} <button id="copy-vin">Copy VIN</button></p><div class="facts">${facts.filter(([k,v])=>v!=='Not provided' || !k.startsWith('Field')).map(([k,v])=>`<div class="fact"><span>${escape(k)}</span>${escape(v)}</div>`).join('')}</div><div class="tables">${table(c.private,'Private party')}${table(c.trade,'Trade-in')}</div><p class="hint">Values are from the imported export. A dash means unavailable. No valuation date was supplied.</p><h3>Your auction plan</h3><div class="note-grid"><label class="field">Maximum bid ($)<input id="bid" type="number" min="0" step="1" value="${escape(note(c).bid || '')}"></label><label class="field">Auction result<select id="outcome">${['Watching','Bidding','Bought','Passed'].map(v=>`<option ${note(c).outcome===v?'selected':''}>${v}</option>`).join('')}</select></label></div><label class="field notes-label">Inspection & notes<textarea id="notes" placeholder="Condition, repairs, fees, things to check…">${escape(note(c).text || '')}</textarea></label><p class="hint" id="save-hint">${storageOK?'Saves automatically on this device.':'Storage unavailable. Export your notes before leaving.'}</p><details><summary>Original imported record</summary><pre>${escape(c.raw)}</pre></details>`;
 for(const id of ['bid','outcome','notes']) $(id).addEventListener('input',()=>{notes[c.vin]={...note(c),bid:$('bid').value,outcome:$('outcome').value,text:$('notes').value};persist();render();if(!storageOK)$('save-hint').textContent='Storage unavailable. Export notes before leaving.';});
 $('copy-vin').onclick=async()=>{try{await navigator.clipboard.writeText(c.vin);$('copy-vin').textContent='Copied';}catch{$('copy-vin').textContent='Select VIN above to copy';}};
 $('detail').showModal();
}
async function load() {
 $('refresh').disabled=true;
 try {
  const response=await fetch(`data/inventory.txt?t=${Date.now()}`,{cache:'no-store'});if(!response.ok)throw new Error('Inventory download failed');
  const text=await response.text(), parsed=parseInventory(text);if(!parsed.length)throw new Error('Inventory is empty');cars=parsed;
  const selected=$('make').value;$('make').innerHTML='<option value="">All makes</option>'+[...new Set(cars.map(c=>c.make))].sort().map(m=>`<option value="${escape(m)}">${escape(m)}</option>`).join('');$('make').value=selected;
  let updated='';try{const meta=await fetch('data/updated.json?t='+Date.now());if(meta.ok)updated=JSON.parse(await meta.text()).updatedAt;}catch{}
  $('status').textContent=`${cars.length} cars loaded · ${updated?'Feed synced '+new Date(updated).toLocaleString():'Included inventory · Refresh checks for updates'}`;
  render();
 }catch(e){$('status').textContent=`${e.message}. ${cars.length?'Showing previous inventory.':'Check data/inventory.txt in your repository.'}`;}
 finally{$('refresh').disabled=false;}
}
for(const id of ['search','make','sort']) $(id).addEventListener(id==='search'?'input':'change',render);
$('shortlist').onclick=()=>{onlySaved=!onlySaved;$('shortlist').setAttribute('aria-pressed',onlySaved);render();};
$('grid').onclick=e=>{const b=e.target.closest('button');if(!b)return;const c=cars.find(c=>c.vin===(b.dataset.save||b.dataset.view));if(!c)return;if(b.dataset.save){notes[c.vin]={...note(c),saved:!note(c).saved};persist();render();}else openCar(c);};
$('close').onclick=()=>$('detail').close();
$('detail').addEventListener('click',e=>{if(e.target===$('detail')){const r=$('detail').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('detail').close();}});
$('refresh').onclick=load;
$('export').onclick=()=>{const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),notes},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='auction-notes.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
load();
}
