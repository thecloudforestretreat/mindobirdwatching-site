(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MBWWeeklyPlan=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 var kinds=['reel','carousel','review','reel','story','carousel','reel'];
 var labels={reel:'Reel',carousel:'Carousel',review:'Guest review',story:'Optional review Story'};
 function kind(item){return item.guestReview||String(item.raw&&item.raw.source||'').indexOf('guest_review:')===0?'review':item.type;}
 function assess(date,items,loaded){
  var weekday=new Date(date+'T12:00:00Z').getUTCDay(),expected=kinds[weekday];
  if(!expected)return null;
  var feed=items.filter(function(x){return x.date===date&&['reel','carousel'].includes(x.type)&&!['rejected','cancelled','archived','trash'].includes(String(x.raw&&x.raw.status||x.status||'').toLowerCase());});
  var matches=feed.filter(function(x){return kind(x)===expected;}),known=Boolean(loaded&&loaded.reels&&loaded.carousels),optional=expected==='story';
  return {date:date,kind:expected,label:labels[expected],optional:optional,known:known,missing:known&&!optional&&!matches.length,needsReview:matches.some(function(x){return !['upcoming','published'].includes(x.status);}),offPlan:known?feed.filter(function(x){return kind(x)!==expected;}).length:0,extra:Math.max(0,matches.length-1),count:matches.length};
 }
 return {assess:assess};
});
