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

test("Monday cadence adds four 1 PM slots across eight Monday-to-Sunday weeks", () => {
  const weeks = timing.cadenceWeeks();
  assert.deepEqual(weeks.map(week => week.date), [
    "2027-01-04","2027-01-11","2027-01-18","2027-01-25",
    "2027-02-01","2027-02-08","2027-02-15","2027-02-22"
  ]);
  assert.deepEqual(weeks.map(week => week.dates.length), [4,3,4,3,4,3,4,3]);
  assert.deepEqual(weeks.filter(week => timing.cadenceTime(week.date)).map(week => week.date),
    ["2027-01-04","2027-01-18","2027-02-01","2027-02-15"]);
  assert.deepEqual(weeks[0].dates, ["2027-01-04","2027-01-06","2027-01-09","2027-01-10"]);
  assert.equal(timing.cadenceTime("2027-02-28"), "");
  assert.equal(timing.cadenceTime("2027-03-01"), "");
});

test("cadence reads real 24-hour and seven-day captures separately on every destination", () => {
  const [four,three] = timing.cadenceWeeks();
  const rows = ["Instagram","Facebook","YouTube"].flatMap(platform =>
    [four,three].flatMap(week => week.dates.map(date => ({
      type:"reel", platform, content_id:date, timing_eligible:true,
      published_at:date+"T18:04:00Z", scheduled_date:date,
      normalized_24h_total:date===four.date?0:100, normalized_7d_total:200, measurement_age_days:8
    }))));
  const result = timing.cadenceResults(rows);
  for (const platform of result) {
    const [test,baseline] = platform.arms;
    assert.deepEqual(test.day.weekly, {count:1,median:300});
    assert.deepEqual(test.week.weekly, {count:1,median:800});
    assert.deepEqual(baseline.week.weekly, {count:1,median:600});
    assert.equal(test.day.core.median,100);
    assert.equal(test.day.core.count,3);
    assert.equal(platform.mondays[0].day,0);
    assert.equal(platform.mondays[0].week,200);
    assert.equal(platform.mondays[1].week,null);
  }
  const changed = rows.map(row => {
    if (row.platform==="Facebook" && row.content_id===four.date)
      return {...row,published_at:four.date+"T22:00:00Z"};
    if (row.platform==="Instagram" && row.content_id===three.dates[2])
      return {...row,normalized_7d_total:null,reach:99999};
    return row;
  });
  changed.push({...rows.find(row => row.platform==="YouTube"), content_id:"unexpected", scheduled_date:"2027-01-07", published_at:"2027-01-07T18:00:00Z"});
  const [instagram,facebook,youtube] = timing.cadenceResults(changed);
  assert.equal(instagram.arms[1].day.weekly.count,1);
  assert.equal(instagram.arms[1].week.weekly.count,0);
  assert.equal(facebook.arms[0].week.weekly.count,0);
  assert.equal(facebook.mondays[0].day,null);
  assert.equal(youtube.arms[0].day.weekly.count,0);
  assert.equal(youtube.mondays[0].day,0);
});
