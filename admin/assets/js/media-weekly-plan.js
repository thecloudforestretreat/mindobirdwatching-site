(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MBWWeeklyPlan=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 var kinds=['reel','carousel','review','reel','review','carousel','reel'];
 var labels={reel:'Reel',carousel:'Carousel',review:'Guest review'};
 function kind(item){return item.guestReview||String(item.raw&&item.raw.source||'').indexOf('guest_review:')===0?'review':item.type;}
 function assess(date,items,loaded){
  var weekday=new Date(date+'T12:00:00Z').getUTCDay(),expected=kinds[weekday];
  if(!expected)return null;
  var feed=items.filter(function(x){return x.date===date&&['reel','carousel'].includes(x.type)&&!['rejected','cancelled','archived','trash'].includes(String(x.raw&&x.raw.status||x.status||'').toLowerCase());});
  var matches=feed.filter(function(x){return kind(x)===expected;}),known=Boolean(loaded&&loaded.reels&&loaded.carousels);
  return {date:date,kind:expected,label:labels[expected],known:known,missing:known&&!matches.length,needsReview:matches.some(function(x){return !['upcoming','published'].includes(x.status);}),offPlan:known?feed.filter(function(x){return kind(x)!==expected;}).length:0,extra:Math.max(0,matches.length-1),count:matches.length};
 }
 function monthly(month,items,loaded,today){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new Error('Choose a valid planning month.');
  var first=new Date(month+'-01T12:00:00Z'),last=new Date(first);last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);
  var known=Boolean(loaded&&loaded.reels&&loaded.carousels),start=month+'-01'>today?month+'-01':today,horizon=new Date(start+'T12:00:00Z');horizon.setUTCDate(horizon.getUTCDate()+6);var horizonKey=horizon.toISOString().slice(0,10);
  var valid=items.filter(function(x){return ['reel','carousel'].includes(x.type)&&String(x.date||'').slice(0,7)===month&&!['rejected','cancelled','archived','trash'].includes(String(x.raw&&x.raw.status||x.status||'').toLowerCase());});
  var groups=['reel','carousel','review'].map(function(type){return {kind:type,label:labels[type],known:known,target:0,covered:0,published:0,scheduled:0,awaitingApproval:0,extras:0,gaps:[],extraItems:[]};});
  function published(x){return x.coveragePublished===undefined?x.status==='published':x.coveragePublished;}
  function ready(x){return (x.coverageReady===undefined?x.status==='upcoming':x.coverageReady)&&!x.coverageOverdue;}
  for(var day=1;day<=last.getUTCDate();day++){
   var date=month+'-'+String(day).padStart(2,'0'),expected=kinds[new Date(date+'T12:00:00Z').getUTCDay()],g=groups.find(function(x){return x.kind===expected;});g.target++;
   var matching=valid.filter(function(x){return x.date===date&&kind(x)===expected;}),done=matching.find(published),scheduled=matching.find(function(x){return ready(x)&&date>=today;});
   if(done||scheduled){g.covered++;if(done)g.published++;else g.scheduled++;}
   else {var status=date<today?'earlier':matching.some(function(x){return x.coverageOverdue;})?'overdue':matching.some(function(x){return x.status==='review';})?'approval':matching.length?'attention':'missing';g.gaps.push({date:date,status:status,items:matching});}
  }
  groups.forEach(function(g){
   var own=valid.filter(function(x){return kind(x)===g.kind;});
   g.awaitingApproval=own.filter(function(x){return !published(x)&&x.status==='review';}).length;
   own.forEach(function(x){var expected=kinds[new Date(x.date+'T12:00:00Z').getUTCDay()];if(expected!==g.kind){g.extraItems.push(x);return;}var same=own.filter(function(y){return y.date===x.date;}).sort(function(a,b){return Number(published(b))-Number(published(a))||Number(ready(b))-Number(ready(a));});if(same.indexOf(x)>0)g.extraItems.push(x);});g.extras=g.extraItems.length;
   // Inventory counts every loaded monthly post, independent of weekday or slot coverage.
   g.loaded=own.length;
   g.published=own.filter(published).length;
   g.scheduled=own.filter(function(x){return !published(x)&&ready(x)&&x.date>=today;}).length;
   g.needsAttention=own.filter(function(x){return !published(x)&&!(ready(x)&&x.date>=today)&&x.status!=='review';}).length;
   g.upcomingGaps=g.gaps.filter(function(x){return x.date>=today;});
   g.needed=g.upcomingGaps.length;
   g.upcomingTarget=0;for(var day=1;day<=last.getUTCDate();day++){var date=month+'-'+String(day).padStart(2,'0');if(date>=today&&kinds[new Date(date+'T12:00:00Z').getUTCDay()]===g.kind)g.upcomingTarget++;}
   g.percent=g.upcomingTarget?Math.round((g.upcomingTarget-g.needed)/g.upcomingTarget*100):100;
   g.earlier=g.gaps.filter(function(x){return x.date<today;}).length;
   var urgent=g.upcomingGaps.some(function(x){return x.status==='overdue'||(x.date>=start&&x.date<=horizonKey);});
   // Future months use their opening week, so an empty month is never shown as in range.
   g.status=!known?'unknown':!g.needed?'full':urgent?'low':'range';
   g.statusLabel={unknown:'Refresh needed',full:g.upcomingTarget?'Fully scheduled':'Month complete',low:'Low',range:'In range'}[g.status];
   g.reason=!known?'Both queues must refresh to confirm coverage.':!g.needed?(g.upcomingTarget?'All remaining dates are covered.':'No upcoming dates in this month.'):g.status==='low'?'A required slot in the next planning week needs work.':'The next planning week is covered; later slots need work.';
  });
  return {month:month,known:known,groups:groups};
 }
 return {assess:assess,monthly:monthly};
});
