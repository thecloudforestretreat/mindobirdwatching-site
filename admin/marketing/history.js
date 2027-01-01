(() => {
  const byId = key => document.getElementById('archive'+key);
  const archive = document.getElementById('growthArchive');
  const selected = byId('Selected'), compare = byId('Compare'), view = byId('View');
  const status = byId('Status'), refresh = byId('Refresh'), output = byId('Output');
  const date = v => new Date(v).toLocaleString('en-US',{
    timeZone:'America/Guayaquil',dateStyle:'medium',timeStyle:'short'
  });
  const label = s => s.month+' · '+(s.slot.endsWith('initial')?'Initial':'Revised');
  const format = (v,type='number') => {
    if (!Number.isFinite(v)) return '—';
    if (type==='pp') return (v*100).toFixed(1)+' pp';
    if (type==='rate') return (v*100).toFixed(1)+'%';
    return v.toLocaleString('en-US',type==='usd'?{style:'currency',currency:'USD'}:{});
  };
  const element = (tag,text) => {
    const node=document.createElement(tag);
    node.textContent=text;
    return node;
  };
  let items=[],loaded=false;
  const get = select => items.find(s=>s.slot===select.value);
  function comparisons(previous) {
    const a=get(selected), others=items.filter(s=>s!==a);
    compare.replaceChildren(new Option('None',''),...others.map(s=>new Option(label(s),s.slot)));
    const match=others.find(s=>s.slot===previous) || others.find(s=>s.month===a.month) ||
      others.find(s=>s.month<a.month && s.slot.slice(7)===a.slot.slice(7));
    compare.value=previous===''?'':match?.slot||'';
    draw();
  }
  function draw() {
    const a=get(selected), b=get(compare);
    output.replaceChildren();
    for (const s of [a,b].filter(Boolean)) {
      const diff=Number.isFinite(s.feedCount)?s.feedCount-s.guest.Inquiries:null;
      output.append(element('p',label(s)+' · captured '+date(s.asOf)+' · '+
        (diff===null?'Feed unavailable':diff===0?'CRM and feed agree':'Feed minus CRM: '+diff)));
    }
    const box=document.createElement('div'),table=document.createElement('table');
    box.style.overflow='auto';
    table.style.cssText='width:100%;white-space:nowrap;text-align:left';
    box.append(table);
    output.append(box);
    function row(values,tag='td'){
      const tr=table.insertRow();
      for(const value of values){
        const cell=element(tag,value);
        cell.style.cssText='padding:8px 16px 8px 0;border-bottom:1px solid #ddd';
        tr.append(cell);
      }
    }
    row(b?['Metric',label(a),label(b),'Difference','Growth']:['Metric',label(a)],'th');
    function metric(name,read,type){
      const x=read(a), y=b&&read(b), valid=Number.isFinite(x)&&Number.isFinite(y);
      const cells=[name,format(x,type)];
      if(b) cells.push(format(y,type),format(valid?x-y:null,type==='rate'?'pp':type),
        !valid||type==='rate'||y<=0?'—':format((x-y)/y,'rate'));
      row(cells);
    }
    if(view.value==='results'){
      for(const key of ['Inquiries','Wins','Win rate','Open inquiries','Completed','Lost','Verified','Verified rate','Reference present'])
        metric(key,s=>s.guest[key],key.endsWith('rate')?'rate':'number');
      for(const [key,fields] of Object.entries({
        website:{totalUsers:'Users',sessions:'Sessions',engagedSessions:'Engaged sessions',engagementRate:'Engagement rate'},
        ads:{spend:'Meta spend',impressions:'Meta impressions',clicks:'Clicks',link_clicks:'Link clicks',landing_page_views:'Landing views'},
        accounting:{paid_invoices:'Paid invoices',amount_received:'Received',refunds:'Refunds',mbw_gross_actual:'Gross actual',mbw_profit_accrual:'Accrued profit'}
      })) for(const [field,name] of Object.entries(fields)){
        metric(name,s=>{const v=s[key]?.[field];return v==null||v===''?null:Number(v)},
          field==='engagementRate'?'rate':field==='spend'||key==='accounting'&&field!=='paid_invoices'?'usd':'number');
      }
    } else {
      const groups=s=>s?.[view.value]||[];
      const labels=new Set([...groups(a),...groups(b)].map(r=>r.label));
      if(!labels.size) row(['No recorded channels']);
      for(const name of labels) for(const key of ['Inquiries','Wins','Win rate']){
        metric(name+' · '+key,s=>groups(s).find(r=>r.label===name)?.[key],key==='Win rate'?'rate':'number');
      }
    }
    output.append(element('p','Difference = selected minus comparison. Rates use percentage points. A dash indicates missing data or a comparison without a valid baseline. Financials are business-wide USD totals.'));
  }
  async function load(){
    if(refresh.disabled)return;
    refresh.disabled=true;
    byId('Choices').hidden=true;
    status.textContent='Loading saved months…';
    try{
      const response=await fetch('/api/admin/growth-history',{cache:'no-store'});
      if(!response.ok)throw Error();
      const data=await response.json();
      if(!data.ok||!Array.isArray(data.entries))throw Error();
      items=data.entries.sort((x,y)=>y.slot.localeCompare(x.slot));
      if(!items.length){
        status.textContent='No saved months yet. The first scheduled capture covers December 2026. Check again after January 1, 2027 at 7:15 AM Ecuador time.';
      }else{
        const current=selected.value, other=compare.value;
        selected.replaceChildren(...items.map(s=>new Option(label(s),s.slot)));
        if(items.some(s=>s.slot===current))selected.value=current;
        comparisons(current?other:undefined);
        status.textContent=items.length+' saved · newest '+label(items[0]);
        byId('Choices').hidden=false;
      }
      loaded=true;
    }catch{
      loaded=false;
      status.textContent='Could not load snapshot history. Refresh history to retry. Live results remain available above.';
    }finally{refresh.disabled=false}
  }
  archive.ontoggle=()=>{if(archive.open&&!loaded)load()};
  refresh.onclick=load;
  selected.onchange=()=>comparisons();
  compare.onchange=view.onchange=draw;
  if(archive.open)load();
})();
