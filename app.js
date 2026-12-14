(() => {
  'use strict';
  const KEY = 'suivi-recoltes-local-v1';
  const $ = id => document.getElementById(id);
  const seed = window.RECOLTES_SEED;
  const pretty = n => (n / 1000).toLocaleString('fr-FR',{minimumFractionDigits:0, maximumFractionDigits:3}) + ' kg';
  const gramsPretty = n => n >= 1000 ? pretty(n) : n.toLocaleString('fr-FR') + ' g';
  const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const localDate = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const displayDate = iso => iso.split('-').reverse().join('/');
  function harvestDate(){
    const raw=$('harvest-date').value.trim();
    const parts=raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)||raw.match(/^(\d{2})(\d{2})(\d{4})$/);
    if(!parts)return null;
    const [,d,m,y]=parts;
    const iso=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');
    if(iso<'2018-01-01'||iso>'2199-12-31')return null;
    const date=new Date(iso+'T00:00:00Z');
    return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===iso?iso:null;
  }
  const readableDate = value => { const [y,m,d]=value.split('-').map(Number); return new Date(y,m-1,d).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}); };
  const clone = obj => JSON.parse(JSON.stringify(obj));
  let state;
  let editingId = null;
  let activeView = 'saisie';
  let selectedWeek = null;
  const WEEK_MS = 7 * 86400000;

  function isValidState(data){
    return data && data.app === 'suivi-recoltes' && data.format === 1 &&
      Array.isArray(data.archive) && Array.isArray(data.entries) && Array.isArray(data.products) &&
      data.archive.every(r => Number.isInteger(r.year) && r.year >= 2018 && r.year < 2200 && typeof r.product === 'string' && Number.isSafeInteger(r.grams) && r.grams >= 0) &&
      data.entries.every(r => typeof r.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && typeof r.product === 'string' && Number.isSafeInteger(r.grams) && r.grams > 0) &&
      data.products.every(p => typeof p.id === 'string' && p.id.length < 100 && typeof p.label === 'string' && p.label.length < 100) &&
      (data.yearNotes === undefined || (data.yearNotes && typeof data.yearNotes === 'object' && !Array.isArray(data.yearNotes) &&
        Object.entries(data.yearNotes).every(([y,note]) => /^\d{4}$/.test(y) && Number(y)>=2018 && Number(y)<2200 && typeof note==='string' && note.length<=2000)));
  }
  function loadData(){
    const stored = localStorage.getItem(KEY);
    if (!stored) return {...clone(seed),yearNotes:{}};
    try { const data=JSON.parse(stored); if(!isValidState(data)) throw new Error('Format non reconnu');
      // Les produits nouvellement livrés restent accessibles après mise à jour de l'application.
      for(const p of seed.products) if(!data.products.some(x=>x.id===p.id)) data.products.push(clone(p));
      if(!data.archive.length) data.archive=clone(seed.archive);
      data.yearNotes ||= {}; // Compatibilité des données locales V1.0/V1.1
      return data;
    } catch(e){ alert('La sauvegarde locale est illisible. Un catalogue vierge sera chargé. Ne supprimez pas votre fichier de sauvegarde Drive.'); return {...clone(seed),yearNotes:{}}; }
  }
  let stored=localStorage.getItem(KEY);
  function store(imported=false){
    if(stored!==localStorage.getItem(KEY)){alert('Modifications dans une autre fenêtre. Recharge cette page avant toute saisie.');return false}
    try { const raw=JSON.stringify(state);
    if(imported)window.dispatchEvent(new Event('pauseHarvest'));
    localStorage.setItem(KEY, raw);stored=raw;
    window.dispatchEvent(new Event('harvestChange'));return true; }
    catch(e){ alert('Impossible d’enregistrer sur cet appareil. Vérifiez l’espace libre et sauvegardez vos données.'); return false; }
  }
  function notify(message, isError=false){ const el=$('notice');el.textContent=message;el.hidden=false;el.classList.toggle('error',isError); }
  function productName(id){return state.products.find(x=>x.id===id)?.label ?? id;}
  function productsSorted(){return [...state.products].sort((a,b)=>a.label.localeCompare(b.label,'fr'));}
  function optionHtml(id,label){return `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`;}
  function populateProducts(){
    const prev=$('harvest-product').value;
    $('harvest-product').innerHTML=productsSorted().map(p=>optionHtml(p.id,p.label)).join('');
    if(state.products.some(p=>p.id===prev)) $('harvest-product').value=prev;
    else $('harvest-product').value='TOMATES';
    const jp=$('journal-product').value; const sp=$('stats-product').value;
    $('journal-product').innerHTML=optionHtml('','Tous les produits')+productsSorted().map(p=>optionHtml(p.id,p.label)).join('');
    $('stats-product').innerHTML=productsSorted().map(p=>optionHtml(p.id,p.label)).join('');
    $('journal-product').value=jp && state.products.some(p=>p.id===jp) ? jp : '';
    $('stats-product').value=sp && state.products.some(p=>p.id===sp) ? sp : 'TOMATES';
    $('quick-products').innerHTML=['TOMATES','FRAISES','COURGETTES','FIGUES','CITRONS','ORANGES','CONCOMBRES','PAMPLEMOUSSES','CLEMENTINES'].filter(id=>state.products.some(x=>x.id===id)).map(id=>`<button type="button" data-quick="${escapeHtml(id)}">${escapeHtml(productName(id))}</button>`).join('');
    $('product-count').textContent=`${state.products.length} produits.`;
    $('product-catalog').innerHTML=productsSorted().map(p=>`<span>${escapeHtml(p.label)}</span>`).join('');
    markQuick();
  }
  function markQuick(){document.querySelectorAll('[data-quick]').forEach(b=>b.classList.toggle('is-selected',b.dataset.quick===$('harvest-product').value));}
  function availableYears(){ const years=new Set([...seed.archive,...state.archive].map(r=>r.year)); years.add(2026); years.add(new Date().getFullYear()); state.entries.forEach(x=>years.add(Number(x.date.slice(0,4)))); Object.keys(state.yearNotes||{}).forEach(y=>years.add(Number(y))); return [...years].sort((a,b)=>a-b); }
  function populateYears(){
    for(const id of ['journal-year','stats-year']){
      const original=$(id).value || '2026';
      $(id).innerHTML=availableYears().map(y=>optionHtml(String(y),y)).join('');
      $(id).value=availableYears().some(y=>String(y)===original) ? original : '2026';
    }
  }
  function entriesForDate(date){return state.entries.filter(e=>e.date===date).sort((a,b)=>b.createdAt?.localeCompare(a.createdAt||'')||0);}
  function entryMarkup(e){return `<div class="entry-row"><span class="entry-name">${escapeHtml(productName(e.product))}</span><span class="entry-weight">${escapeHtml(gramsPretty(e.grams))}</span><span class="entry-actions"><button type="button" class="icon-button" data-edit="${escapeHtml(e.id)}" title="Modifier" aria-label="Modifier la pesée">✎</button><button type="button" class="icon-button" data-delete="${escapeHtml(e.id)}" title="Supprimer" aria-label="Supprimer la pesée">×</button></span></div>`;}
  function renderDay(){
    const date=harvestDate();
    if(!date){
      $('daily-title').textContent='Récoltes du jour';
      $('daily-summary').textContent='';
      $('daily-entries').textContent='Saisissez une date valide pour voir les pesées.';
      return;
    }
    const rows=entriesForDate(date);
    $('daily-title').textContent=`Récoltes du ${date.split('-').reverse().join('/')}`;
    $('daily-summary').textContent=pretty(rows.reduce((s,r)=>s+r.grams,0));
    $('daily-entries').innerHTML=rows.length?rows.map(entryMarkup).join(''):'<div class="empty">Aucune pesée enregistrée à cette date.</div>';
  }
  function renderJournal(){
    const year=Number($('journal-year').value); const product=$('journal-product').value;
    const filtered=state.entries.filter(r=>Number(r.date.slice(0,4))===year&&(!product||r.product===product)).sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt?.localeCompare(a.createdAt||'')||0);
    $('journal-summary').innerHTML=`<p class="journal-total">${filtered.length} pesée${filtered.length>1?'s':''} · ${pretty(filtered.reduce((s,x)=>s+x.grams,0))}</p>`;
    if(!filtered.length){$('journal-list').innerHTML='<div class="empty">Aucune récolte quotidienne pour cette sélection.<br>Les anciens totaux Excel sans date sont consultables dans les statistiques.</div>';return;}
    const groups=new Map(); for(const e of filtered){if(!groups.has(e.date))groups.set(e.date,[]);groups.get(e.date).push(e);}
    $('journal-list').innerHTML=[...groups].map(([day,records])=>`<div class="day-block"><div class="day-heading"><span>${escapeHtml(readableDate(day))}</span><span>${escapeHtml(pretty(records.reduce((s,x)=>s+x.grams,0)))}</span></div>${records.map(e=>`<div class="journal-row">${entryMarkup(e)}</div>`).join('')}</div>`).join('');
  }
  function aggregate(){
    const byYear=new Map();
    const add=(year,product,grams)=>{if(!byYear.has(year))byYear.set(year,new Map());const byProduct=byYear.get(year);byProduct.set(product,(byProduct.get(product)||0)+grams);};
    const archived=new Map();
    for(const r of state.archive){
      add(r.year,r.product,r.grams);
      if(!archived.has(r.year))archived.set(r.year,new Set());
      if(r.grams>0)archived.get(r.year).add(r.product);
    }
    for(const r of state.entries){
      const year=Number(r.date.slice(0,4));
      // Une ressaisie d'une archive peut être partielle. Ne pas l'ajouter au total Excel du même produit.
      if(!archived.get(year)?.has(r.product))add(year,r.product,r.grams);
    }
    return byYear;
  }

  const MONTHS=['Janv.','Févr.','Mars','Avr.','Mai','Juin','Juil.','Août','Sept.','Oct.','Nov.','Déc.'];
  const kilos=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3});
  const amountCell=n=>n?kilos.format(n/1000):'—';
  function annualReport(year){
    const products=new Map(), months=Array(12).fill(0);
    let dated=0, archived=0;
    const rowFor=id=>{
      if(!products.has(id))products.set(id,{label:productName(id),months:Array(12).fill(0),dated:0,archived:0});
      return products.get(id);
    };
    for(const e of state.entries){
      if(Number(e.date.slice(0,4))!==year)continue;
      const month=Number(e.date.slice(5,7))-1;
      if(month<0||month>11||!Number.isInteger(month))continue;
      const r=rowFor(e.product);
      r.months[month]+=e.grams;r.dated+=e.grams;months[month]+=e.grams;dated+=e.grams;
    }
    for(const e of state.archive){
      if(e.year!==year||!e.grams)continue;
      rowFor(e.product).archived+=e.grams;archived+=e.grams;
    }
    return {products:[...products.values()].sort((a,b)=>a.label.localeCompare(b.label,'fr')),months,dated,archived};
  }
  function renderAnnualPrint(year){
    const r=annualReport(year), mixed=r.dated>0&&r.archived>0;
    const note=mixed?'Les totaux Excel non datés sont montrés à part. Ils ne sont pas ajoutés aux saisies, qui peuvent reprendre les mêmes récoltes.'
      :r.archived?'Le fichier Excel ne fournit que des totaux annuels. Aucune quantité ne peut être attribuée à un mois sans saisie datée.'
      :'Seules les pesées datées de cette année sont comptées.';
    $('annual-print-summary').textContent=r.dated?`${year} · ${pretty(r.dated)} saisis par mois${mixed?' · archives séparées':''}`:
      r.archived?`${year} · ${pretty(r.archived)} dans les archives Excel, sans détail mensuel`:`${year} · aucune récolte enregistrée`;
    const cells=(row,isTotal=false)=>{
      const tag=isTotal?'th':'td';
      const cell=(n,c='')=>`<${tag}${c?' class="'+c+'"':''}>${amountCell(n)}</${tag}>`;
      return `<tr><th scope="row">${escapeHtml(row.label)}</th>${row.months.map(n=>cell(n)).join('')}${cell(r.dated?row.dated:row.archived,'annual-sum')}${mixed?cell(row.archived,'archive-sum'):''}</tr>`;
    };
    $('annual-print').innerHTML=`<header><p>Suivi Récoltes</p><h1>Bilan annuel ${year}</h1><p>Quantités en kg · ${note}</p></header>`+(r.products.length?
      `<table><thead><tr><th scope="col">Produit</th>${MONTHS.map(m=>`<th scope="col">${m}</th>`).join('')}<th scope="col" class="annual-sum">${mixed?'Total saisi':'Total annuel'}</th>${mixed?'<th scope="col" class="archive-sum">Total Excel</th>':''}</tr></thead><tbody>${r.products.map(row=>cells(row)).join('')}</tbody><tfoot>${cells({...r,label:'Total de l’année'},true)}</tfoot></table>`
      :'<p>Aucune récolte enregistrée pour cette année.</p>');
    $('print-annual').disabled=!r.products.length;
  }
  // Notes d'une année : conservées dans le même état local et dans les sauvegardes JSON.
  function renderObservation(year){
    $('observation-title').textContent=`Observation de l'année ${year}`;
    $('year-observation').value=state.yearNotes[String(year)]||'';
    $('observation-status').textContent='Enregistrement automatique · inclus dans la sauvegarde JSON.';
  }
  function updateObservation(){
    const year=String($('stats-year').value);
    const before=state.yearNotes[year];
    const note=$('year-observation').value;
    if(note)state.yearNotes[year]=note;else delete state.yearNotes[year];
    if(!store()){
      if(before === undefined)delete state.yearNotes[year];else state.yearNotes[year]=before;
      $('observation-status').textContent='Enregistrement impossible : vos modifications ne sont pas sauvegardées.';
    }else{
      $('observation-status').textContent='✓ Observation enregistrée sur cet appareil.';
    }
  }
  // Regroupement lundi-dimanche (jour civil) ; les semaines limitrophes
  // ne comptent que les récoltes appartenant à l'année sélectionnée.
  function calendarWeeks(year,product){
    const first=Date.UTC(year,0,1), last=Date.UTC(year,11,31);
    const monday=first-((new Date(first).getUTCDay()+6)%7)*86400000;
    const count=Math.floor((last-monday)/WEEK_MS)+1;
    const weekly=Array.from({length:count},(_,index)=>({index,grams:0,start:monday+index*WEEK_MS}));
    for(const e of state.entries){
      if(e.product!==product||Number(e.date.slice(0,4))!==year)continue;
      const [y,m,d]=e.date.split('-').map(Number);
      const ms=Date.UTC(y,m-1,d);
      const index=Math.floor((ms-monday)/WEEK_MS);
      if(index>=0&&index<count)weekly[index].grams+=e.grams;
    }
    return weekly;
  }
  function formatWeekDate(ms){
    return new Date(ms).toLocaleDateString('fr-FR',{day:'numeric',month:'short',timeZone:'UTC'});
  }
  function selectWeek(index,weeks){
    const week=weeks[index];if(!week)return;
    selectedWeek=index;
    document.querySelectorAll('[data-week]').forEach(el=>el.classList.toggle('is-selected',Number(el.dataset.week)===index));
    $('weekly-selection').textContent=`Du ${formatWeekDate(week.start)} au ${formatWeekDate(week.start+6*86400000)} : ${gramsPretty(week.grams)} récoltés`;
  }
  function renderWeekly(year,product){
    $('weekly-title').textContent=`${productName(product)} · production par semaine en ${year}`;
    const entries=state.entries.filter(e=>e.product===product&&Number(e.date.slice(0,4))===year);
    const yearTotal=entries.reduce((sum,e)=>sum+e.grams,0);
    $('weekly-year-total').textContent=year>=2026?pretty(yearTotal):'';
    if(year<2026){
      $('weekly-chart').innerHTML='<div class="weekly-empty">Les récoltes de 2018 à 2025 ne sont pas datées dans le fichier Excel. Leur total annuel est conservé, mais une évolution semaine par semaine ne peut pas être calculée.</div>';
      $('weekly-selection').textContent='';
      $('weekly-help').hidden=true;
      return;
    }
    $('weekly-help').hidden=false;
    const weeks=calendarWeeks(year,product);
    const maxData=Math.max(0,...weeks.map(w=>w.grams));
    const max=Math.max(1,maxData);
    // Colonnes fines : 52 ou 53 barres restent visibles sans défilement horizontal.
    const columns=weeks.map(w=>{
      const pct=w.grams?Math.max(2,Math.round(w.grams/max*100)):2;
      const tooltip=`${formatWeekDate(w.start)} – ${formatWeekDate(w.start+6*86400000)} : ${gramsPretty(w.grams)}`;
      return `<button type="button" class="weekly-column" data-week="${w.index}" aria-label="${escapeHtml(tooltip)}" title="${escapeHtml(tooltip)}"><span class="weekly-bar ${w.grams?'':'weekly-zero'}" style="height:${pct}%"></span></button>`;
    }).join('');
    const months=['Jan','Fév','Mar','Avr','Mai','Juin','Juil','Août','Sep','Oct','Nov','Déc'];
    $('weekly-chart').innerHTML=`<div class="weekly-scale"><span>${escapeHtml(maxData?gramsPretty(maxData):'0 kg')}</span><span>0</span></div><div class="weekly-plot"><div class="weekly-columns" style="--weeks:${weeks.length}">${columns}</div><div class="weekly-months">${months.map(m=>`<span>${m}</span>`).join('')}</div></div>`;
    // Ouvrir sur la dernière semaine ayant une récolte, ou la première semaine.
    if(selectedWeek===null||selectedWeek>=weeks.length)selectedWeek=Math.max(0,weeks.findLastIndex(w=>w.grams>0));
    selectWeek(selectedWeek,weeks);
  }
  function renderStats(){
    const year=Number($('stats-year').value), product=$('stats-product').value;
    const agg=aggregate();
    renderObservation(year);
    renderAnnualPrint(year);
    renderWeekly(year,product);
    const data=agg.get(year)||new Map();
    const total=[...data.values()].reduce((a,b)=>a+b,0);
    const grandTotal=[...agg.values()].flatMap(x=>[...x.values()]).reduce((a,b)=>a+b,0);
    const tops=[...data].filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
    const latestYear=state.archive.some(r=>r.year===year&&r.grams>0)?'Archives Excel et saisies sans doublon':'Saisie quotidienne';
    $('stats-cards').innerHTML=`<div class="metric"><small>Récoltes ${year}</small><strong>${escapeHtml(pretty(total))}</strong><span>${latestYear}</span></div><div class="metric"><small>Total depuis 2018</small><strong>${escapeHtml(pretty(grandTotal))}</strong><span>Toutes les années</span></div><div class="metric"><small>Produit n°1 en ${year}</small><strong>${tops.length?escapeHtml(productName(tops[0][0])):'—'}</strong><span>${tops.length?escapeHtml(pretty(tops[0][1])):'Pas encore de récolte'}</span></div>`;
    const ymax=Math.max(0,...availableYears().map(y=>(agg.get(y)||new Map()).get(product)||0));
    $('chart-title').textContent=`${productName(product)} · évolution annuelle`;
    $('chart').innerHTML=availableYears().map(y=>{
      const n=(agg.get(y)||new Map()).get(product)||0;const px=ymax>0?Math.max(3,Math.round(n/ymax*165)):2;
      return `<div class="chart-item ${y===year?'selected':''}" title="${y} : ${escapeHtml(gramsPretty(n))}"><div class="chart-value">${n?escapeHtml((n/1000).toLocaleString('fr-FR',{maximumFractionDigits:1})):'—'}</div><div class="chart-bar-space"><div class="chart-bar ${n?'':'chart-zero'}" style="height:${px}px"></div></div><div class="chart-year">${y}</div></div>`;
    }).join('');
    const biggest=tops[0]?.[1]||1;
    $('annual-table').innerHTML=tops.length?tops.map(([id,grams])=>`<div class="stat-row"><div><span>${escapeHtml(productName(id))}</span><div class="bar-inline"><span style="width:${Math.round(grams/biggest*100)}%"></span></div></div><strong>${escapeHtml(pretty(grams))}</strong></div>`).join(''):'<div class="empty">Pas encore de récoltes cette année.</div>';
    const annual=availableYears().map(y=>[y,[...(agg.get(y)||new Map()).values()].reduce((a,b)=>a+b,0)]);
    const maxY=Math.max(...annual.map(x=>x[1]),1);
    $('yearly-totals').innerHTML=annual.map(([y,v])=>`<div class="stat-row"><div><span>${y}</span><div class="bar-inline"><span style="width:${Math.round(v/maxY*100)}%"></span></div></div><strong>${escapeHtml(pretty(v))}</strong></div>`).join('');
  }
  function renderAll(){populateYears();renderDay();renderJournal();renderStats();}
  function showView(name){
    activeView=name;if(name==='bilan')dashboard();
    $('notice').hidden=true;
    $('notice').textContent='';
    document.querySelectorAll('.view').forEach(v=>v.hidden=v.id!==`view-${name}`);
    document.querySelectorAll('.nav-btn').forEach(b=>b.classList.toggle('is-active',b.dataset.view===name));
    if(name==='saisie')renderDay();if(name==='journal')renderJournal();if(name==='stats')renderStats();
    window.scrollTo({top:0,behavior:'instant'});
  }
  function cancelEdit(){editingId=null;$('submit-entry').textContent='+ Ajouter la récolte';$('cancel-edit').hidden=true;$('harvest-weight').value='';}
  function editRecord(id){
    const record=state.entries.find(x=>x.id===id);if(!record)return;
    editingId=id; $('harvest-date').value=displayDate(record.date);$('harvest-product').value=record.product;
    $('harvest-weight').value=$('harvest-unit').value==='kg' ? String(record.grams/1000).replace('.',',') : String(record.grams);
    $('submit-entry').textContent='✓ Enregistrer la modification';$('cancel-edit').hidden=false;
    markQuick();showView('saisie');$('harvest-weight').focus();
  }
  function deleteRecord(id){
    const record=state.entries.find(x=>x.id===id);if(!record)return;
    if(!confirm(`Supprimer ${gramsPretty(record.grams)} de ${productName(record.product)} du ${record.date.split('-').reverse().join('/')} ?`))return;
    const before=clone(state);state.entries=state.entries.filter(x=>x.id!==id);
    if(!store()){state=before;return;}
    selectedWeek=null;if(editingId===id)cancelEdit();renderAll();notify('Pesée supprimée. Les statistiques ont été recalculées.');
  }
  function saveEntry(event){
    event.preventDefault();const date=harvestDate(), product=$('harvest-product').value;
    const amount=Number($('harvest-weight').value.replace(/\s/g,'').replace(',','.'));
    const grams=Math.round(amount*($('harvest-unit').value==='kg'?1000:1));
    if(!date){notify('Saisissez une date valide à partir de 2018, au format JJ/MM/AAAA.',true);$('harvest-date').focus();return;}
    $('harvest-date').value=displayDate(date);
    if(!state.products.some(p=>p.id===product)||!Number.isSafeInteger(grams)||grams<=0||grams>100000000){notify('Indiquez une quantité positive valide, en grammes ou en kilogrammes.',true);return;}
    const before=clone(state);
    if(editingId){const r=state.entries.find(x=>x.id===editingId);if(r){r.date=date;r.product=product;r.grams=grams;}}
    else state.entries.push({id:`r-${Date.now()}-${Math.random().toString(36).slice(2,9)}`,date,product,grams,createdAt:new Date().toISOString()});
    if(!store()){state=before;return;}
    const updated=Boolean(editingId);selectedWeek=null;cancelEdit();renderAll();markQuick();
    notify(`${updated?'Pesée corrigée':'Récolte ajoutée'} : ${gramsPretty(grams)} de ${productName(product)}. Total et statistiques actualisés.`);
    $('harvest-weight').focus();
  }
  function downloadFile(blob,filename){
    const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=filename;
    document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  function makeBackup(){
    const payload={...state,exportedAt:new Date().toISOString()};
    const filename=`recoltes-sauvegarde-${localDate()}.json`;
    return {file: new File([JSON.stringify(payload,null,2)],filename,{type:'application/json'}),filename};
  }
  function backupDownload(){const {file,filename}=makeBackup();downloadFile(file,filename);notify('Copie JSON téléchargée. Conservez-la dans votre Google Drive.');}
  async function backupShare(){
    const {file}=makeBackup();
    if(navigator.canShare && navigator.canShare({files:[file]}) && navigator.share){
      try {await navigator.share({title:'Sauvegarde Suivi Récoltes',files:[file]});notify('Partage lancé. Vérifiez que le fichier est bien enregistré sur Drive.');return;}
      catch(e){if(e.name==='AbortError')return;}
    }
    backupDownload();
    notify('Partage direct indisponible. Le fichier JSON a été téléchargé : enregistrez-le dans Drive.');
  }
  async function restoreFile(event){
    const file=event.target.files?.[0];if(!file)return;
    if(file.size>10*1024*1024){notify('Ce fichier dépasse la taille prévue pour une sauvegarde.',true);event.target.value='';return;}
    try{
      const imported=JSON.parse(await file.text());
      if(!isValidState(imported))throw new Error('Cette sauvegarde n’appartient pas à Suivi Récoltes.');
      if(!confirm(`Restaurer ${imported.entries.length} pesée(s) quotidiennes, ${imported.archive.length} lignes historiques et ${Object.keys(imported.yearNotes||{}).length} observation(s) annuelle(s) ?\n\nToutes les saisies ET observations actuellement présentes sur cet appareil seront remplacées. Continuez ?`))return;
      for(const p of seed.products) if(!imported.products.some(x=>x.id===p.id)) imported.products.push(clone(p));
      const previous=state;state={app:'suivi-recoltes',format:1,archive:imported.archive,entries:imported.entries,products:imported.products,yearNotes:imported.yearNotes||{}};
      if(!store(true)){state=previous;return;}
      selectedWeek=null;cancelEdit();populateProducts();renderAll();notify('Sauvegarde restaurée. Historique et statistiques recalculés.');
    }catch(e){notify(`Restauration impossible : ${e.message}`,true);}
    finally{event.target.value='';}
  }
  function addProduct(){
    const entered=prompt('Nom du nouveau produit (ex. haricots verts) :'); if(entered===null)return;
    const name=entered.replace(/\s+/g,' ').trim();if(!name||name.length>70){notify('Indiquez un nom entre 1 et 70 caractères.',true);return;}
    const id=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
    if(state.products.some(p=>p.id===id)){ $('harvest-product').value=id;markQuick();showView('saisie');notify('Ce produit figure déjà dans le catalogue.');return; }
    state.products.push({id,label:name[0].toUpperCase()+name.slice(1)});
    if(!store()){state.products.pop();return;}
    populateProducts();$('harvest-product').value=id;markQuick();renderAll();showView('saisie');notify(`${name} ajouté au catalogue. Vous pouvez saisir sa première récolte.`);
  }
  function bind(){
    document.querySelector('.nav').addEventListener('click', e=>{const b=e.target.closest('[data-view]');if(b)showView(b.dataset.view);});
    $('entry-form').addEventListener('submit',saveEntry);
    $('harvest-date').addEventListener('change',()=>{const date=harvestDate();if(date)$('harvest-date').value=displayDate(date);renderDay();});
    $('harvest-product').addEventListener('change',markQuick);
    $('cancel-edit').addEventListener('click',cancelEdit);
    $('quick-products').addEventListener('click',e=>{const button=e.target.closest('[data-quick]');if(button){$('harvest-product').value=button.dataset.quick;markQuick();$('harvest-weight').focus();}});
    for(const id of ['daily-entries','journal-list']) $(id).addEventListener('click',e=>{const edit=e.target.closest('[data-edit]');const del=e.target.closest('[data-delete]');if(edit)editRecord(edit.dataset.edit);if(del)deleteRecord(del.dataset.delete);});
    $('journal-year').addEventListener('change',renderJournal);$('journal-product').addEventListener('change',renderJournal);
    $('stats-year').addEventListener('change',()=>{selectedWeek=null;renderStats();});$('stats-product').addEventListener('change',()=>{selectedWeek=null;renderStats();});
    $('print-annual').addEventListener('click',()=>{renderAnnualPrint(Number($('stats-year').value));window.print();});
    $('year-observation').addEventListener('input',updateObservation);
    $('weekly-chart').addEventListener('click',e=>{const btn=e.target.closest('[data-week]');if(btn)selectWeek(Number(btn.dataset.week),calendarWeeks(Number($('stats-year').value),$('stats-product').value));});
    $('share-backup').addEventListener('click',backupShare);
    $('restore-backup').addEventListener('click',()=>$('restore-file').click());
    $('restore-file').addEventListener('change',restoreFile);$('add-product').addEventListener('click',addProduct);
  }
  let cum=false,expanded=false,month=null;
  function dashboard(){
    const now=new Date(),yy=now.getFullYear(),years=[...new Set([yy-1,yy,...state.entries.map(e=>Number(e.date.slice(0,4)))])].sort((a,b)=>a-b);
    for(const id of ['aYear','bYear']){
      const el=$(id),prev=+el.value;
      el.replaceChildren(...years.map(y=>new Option(y,y)));
      el.value=years.includes(prev)?prev:yy-(id==='aYear'?1:0);
      el.onchange=()=>{month=null;dashboard()};
    }
    const a=+$('aYear').value,b=+$('bYear').value,range=$('range16').value;
    const sel=$('crop16'),prev=sel.value;
    sel.replaceChildren(new Option('Tous les produits',''),...productsSorted().map(p=>new Option(p.label,p.id)));
    if(state.products.some(p=>p.id===prev))sel.value=prev;
    const k=sel.value,first=range==='summer'?5:0,end=range==='summer'?9:range==='today'?now.getMonth()+1:range==='closed'?now.getMonth():12;
    const names='Janvier Février Mars Avril Mai Juin Juillet Août Septembre Octobre Novembre Décembre'.split(' ');
    const kg=g=>(g/1000).toLocaleString('fr-FR'),signed=g=>(g>0?'+':'')+kg(g),sum=x=>x.reduce((s,n)=>s+n,0);
    const values=y=>{
      const rows=Array(12).fill(0),rank=new Map();let last='';
      for(const e of state.entries){
        if(+e.date.slice(0,4)!==y)continue;
        if(e.date>last)last=e.date;
        const i=+e.date.slice(5,7)-1;
        if(i<first||i>=end||(range==='today'&&e.date.slice(5)>localDate().slice(5)))continue;
        rank.set(e.product,(rank.get(e.product)||0)+e.grams);
        if(!k||k===e.product)rows[i]+=e.grams;
      }
      return {x:rows.slice(first,end),total:sum(rows),rank:[...rank].sort((p,q)=>q[1]-p[1]),last:last?displayDate(last):'aucune'};
    };
    const A=values(a),B=values(b),delta=B.total-A.total;
    const pct=A.total?(delta/A.total).toLocaleString('fr-FR',{style:'percent',maximumFractionDigits:1,signDisplay:'exceptZero'}):'—';
    $('tot16').innerHTML=[a+' · kg',b+' · kg','Évolution'].map((t,i)=>'<div><small>'+t+'</small><b>'+[kg(A.total),kg(B.total),pct][i]+'</b></div>').join('');
    $('coverage16').textContent='Dernières pesées du jardin · '+A.last+' / '+B.last+'. Écart sur la période · '+signed(delta)+' kg.';
    $('caption16').textContent=(k?productName(k):'Toutes les récoltes')+' · kg';
    const convert=x=>cum?x.map((v,i)=>sum(x.slice(0,i+1))):x,u=convert(A.x),v=convert(B.x);
    const raw=Math.max(40,...u,...v)/4,base=10**Math.floor(Math.log10(raw)),step=base*[1,2,2.5,5,10].find(n=>n*base>=raw);
    const plot=$('chart16');plot.replaceChildren();
    for(let i=0;i<5;i++)plot.insertAdjacentHTML('beforeend','<div class="tick16" style="bottom:'+i*25+'%"><span>'+kg(i*step)+'</span></div>');
    function choose(i){
      month=i;plot.querySelectorAll('button').forEach((el,j)=>el.classList.toggle('active',i===j));
      $('detail16').textContent=(cum?'Cumul · ':'')+names[first+i]+' · '+signed(v[i]-u[i])+' kg\n'+a+' · '+kg(u[i])+' kg   /   '+b+' · '+kg(v[i])+' kg';
    }
    u.forEach((g,i)=>{
      const el=document.createElement('button'),name=names[first+i];el.setAttribute('aria-label',name+' · '+kg(g)+' et '+kg(v[i])+' kg');
      el.innerHTML='<i style="height:'+25*g/step+'%"></i><i style="height:'+25*v[i]/step+'%"></i><span>'+name.slice(0,innerWidth<620&&u.length>6?1:3)+'</span>';
      el.onclick=()=>choose(i);plot.append(el);
    });
    if(u.length)choose(month!==null&&month<u.length?month:cum?u.length-1:v.indexOf(Math.max(...v)));
    else $('detail16').textContent='Aucun mois complet cette année.';
    const best=x=>x.total?names[first+x.x.indexOf(Math.max(...x.x))]+' · '+kg(Math.max(...x.x))+' kg':'Aucune pesée';
    $('best16').textContent=a+' · '+best(A)+'\n'+b+' · '+best(B);
    $('notes16').textContent=[...new Set([a,b])].filter(y=>state.yearNotes[y]).map(y=>y+' · '+state.yearNotes[y]).join('\n');
    $('rankTitle').textContent='Classement du jardin · '+b;
    $('rank16').textContent=B.rank.length?'':'Aucune pesée pour cette période.';
    B.rank.slice(0,expanded?undefined:5).forEach(([id,g])=>{
      const el=document.createElement('button');el.innerHTML='<b>'+kg(g)+' kg</b>'+escapeHtml(productName(id))+'<i style="width:'+100*g/B.rank[0][1]+'%"></i>';
      el.onclick=()=>{sel.value=id;sel.onchange();$('filters16').scrollIntoView()};$('rank16').append(el);
    });
    $('more16').hidden=B.rank.length<=5;$('more16').textContent=expanded?'Réduire':'Voir les '+B.rank.length+' produits';
    $('more16').onclick=()=>{expanded=!expanded;dashboard()};
    $('costLabel').textContent=(k?productName(k):'Tout le jardin')+' · '+b+' · '+kg(B.total)+' kg';
    const price=$('cost16');price.oninput=()=>{$('value16').textContent=price.valueAsNumber>=0?(price.valueAsNumber*B.total/1000).toLocaleString('fr-FR',{style:'currency',currency:'EUR'}):'—'};price.oninput();
    sel.onchange=()=>{price.value='';month=null;dashboard()};
    $('range16').onchange=()=>{month=null;dashboard()};
    for(const [id,flag] of [['month16',false],['cum16',true]]){
      $(id).classList.toggle('on',cum===flag);$(id).onclick=()=>{cum=flag;month=null;dashboard()};
    }
    $('clearDash').onclick=()=>{cum=expanded=false;month=null;sel.value=price.value='';$('range16').value='full';$('aYear').value=yy-1;$('bYear').value=yy;dashboard()};
  }
  function start(){
    if(!seed){alert('Impossible de charger les données historiques.');return;}
    state=loadData();$('harvest-date').value=displayDate(localDate());populateProducts();populateYears();bind();renderAll();
    if('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }
  start();
  window.initHarvestDrive?.({read:()=>clone(state),valid:isValidState,key:KEY,
    ready:()=>!editingId&&!$('harvest-weight').value&&!['harvest-date','harvest-weight','year-observation','harvest-product','versions'].includes(document.activeElement?.id)&&stored===localStorage.getItem(KEY),
    receive:d=>{
      const raw=JSON.stringify(d);localStorage.setItem(KEY,raw);stored=raw;state=d;
      selectedWeek=null;populateProducts();renderAll();if(activeView==='bilan')dashboard();
    },apply:d=>{localStorage.setItem(KEY,JSON.stringify(d));location.reload()}});
})();
