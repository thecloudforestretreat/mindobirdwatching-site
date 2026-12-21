const test = require("node:test");
const assert = require("node:assert/strict");
const timing = require("../admin/assets/js/media-timing-experiments.js");

test("time arms alternate within each posting weekday and leave Guest Review days free", () => {
  assert.equal(timing.assignedTime("carousel","2026-12-28"),"15:10");
  assert.equal(timing.assignedTime("carousel","2027-01-04"),"16:10");
  for (const date of ["2026-12-29","2026-12-31","2027-01-01","2027-01-08","2027-02-08","2027-02-30"])
    assert.equal(timing.assignedTime("carousel",date),"");
  assert.equal(timing.assignedTime("reel","2026-12-23"),"");
  assert.equal(timing.assignedTime("reel","2027-01-06"),"12:00");
  assert.equal(timing.assignedTime("reel","2027-01-13"),"14:00");
  for (const [format,total] of [["carousel",5],["reel",9]]) {
    const slots = timing.slots(format), counts = new Map();
    for (const {time} of slots) counts.set(time,(counts.get(time)||0)+1);
    assert.deepEqual([...counts.values()],[total,total]);
  }
});

test("results use the actual Eastern publication window and measured 24-hour and 7-day values", () => {
  const reel = {
    type:"reel",platform:"Instagram",timing_eligible:true,content_id:"r1",
    published_at:"2027-01-06T17:01:00Z",scheduled_date:"2027-01-06",
    normalized_24h_total:0,normalized_7d_total:21,measurement_age_days:8
  };
  const carousel = {
    ...reel,type:"carousel",platform:"Facebook",content_id:"c1",
    published_at:"2027-01-04T21:11:00Z",scheduled_date:"2027-01-04",
    normalized_24h_total:60,normalized_7d_total:null
  };
  const result = timing.summarize([
    reel, {...reel,platform:"YouTube",measurement_age_days:2}, {...reel,platform:"Facebook"},
    {...reel,content_id:"late",published_at:"2027-01-06T17:40:00Z"},
    {...reel,content_id:"shifted",scheduled_date:"2027-01-05"},
    carousel,{...carousel,content_id:"CAR-GUEST-123"}
  ]);
  assert.deepEqual(result[0].platforms[0].arms[0],{
    time:"12:00",published:1,day:{count:1,median:0},week:{count:1,median:21}
  });
  assert.equal(result[0].platforms[1].arms[0].week.count,0);
  assert.deepEqual(result[1].platforms[1].arms[1],{
    time:"16:10",published:1,day:{count:1,median:60},week:{count:0,median:null}
  });
  assert.equal(timing.summarize([reel,{...reel,content_id:"other"}])[0].platforms[0].arms[0].published,0);
});
