(function (root) {
  "use strict";
  var designs = {
    reel: {
      start:"2027-01-04", weekdays:[3,6,0], times:["12:00","14:00"],
      platforms:["Instagram","YouTube"], metric:{Instagram:"Reach",YouTube:"Views"}
    },
    carousel: {
      start:"2026-12-28", weekdays:[1,5], times:["15:10","16:10"],
      skip:["2027-01-01","2027-01-08"],
      platforms:["Instagram","Facebook"], metric:{Instagram:"Reach",Facebook:"Media views"}
    }
  };
  var days = 86400000, testLength = 42;
  var eastern = new Intl.DateTimeFormat("en-CA", {
    timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",hourCycle:"h23"
  });

  var cadence = {start:"2027-01-04", weeks:8, time:"13:00", coreDays:[2,5,6]};
  var cadencePlatforms = {Instagram:"Reach",Facebook:"Media views",YouTube:"Views"};

  function calendarDate(start, offset) {
    return new Date(Date.parse(start)+offset*days).toISOString().slice(0,10);
  }

  function cadenceWeeks() {
    return Array.from({length:cadence.weeks}, function (_, index) {
      var date=calendarDate(cadence.start,index*7), withMonday=index%2===0;
      return {
        date:date,
        withMonday:withMonday,
        dates:(withMonday?[0].concat(cadence.coreDays):cadence.coreDays).map(function (offset) {
          return calendarDate(date,offset);
        })
      };
    });
  }

  function cadenceTime(date) {
    return cadenceWeeks().some(function (week) { return week.withMonday && week.date===date; }) ? cadence.time : "";
  }

  function assignedTime(format, date) {
    var design = designs[format], timestamp = Date.parse(date+"T00:00:00Z");
    if (!design || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0,10)!==date) return "";
    var offset = (timestamp-Date.parse(design.start))/days;
    var weekday = design.weekdays.indexOf(new Date(timestamp).getUTCDay());
    if (offset<0 || offset>=testLength || weekday<0 || design.skip?.includes(date)) return "";
    return design.times[(Math.floor(offset/7)+weekday)%2];
  }

  function slots(format) {
    var design = designs[format];
    return Array.from({length:testLength}, function (_,offset) {
      var date = new Date(Date.parse(design.start)+offset*days).toISOString().slice(0,10);
      return {date:date,time:assignedTime(format,date)};
    }).filter(function (slot) {return slot.time;});
  }

  function minutes(time) {
    var parts = time.split(":").map(Number);
    return parts[0]*60+parts[1];
  }

  function publishedSlot(post, format, platform) {
    if (post.type!==format || post.platform!==platform || post.timing_eligible!==true) return "";
    if (format==="carousel" && (/^CAR-GUEST-/i.test(post.content_id||"") || /^Guest Notes\b/i.test(post.title||""))) return "";
    var actual=publicationTime(post);
    if (!actual) return "";
    var time=assignedTime(format,actual.date);
    if (!time || post.scheduled_date!==actual.date) return "";
    return nearTime(actual.time,time) ? actual.date : "";
  }

  function publicationTime(post) {
    var at=Date.parse(post.published_at);
    if (!Number.isFinite(at)) return null;
    var parts=Object.fromEntries(eastern.formatToParts(at).map(function (part) { return [part.type,part.value]; }));
    return {date:parts.year+"-"+parts.month+"-"+parts.day,time:parts.hour+":"+parts.minute};
  }

  function nearTime(actual, planned) {
    var delay=minutes(actual)-minutes(planned);
    return delay>=0 && delay<=15;
  }

  function capture(row, field, minimumAge) {
    return row && Number.isFinite(row.measurement_age_days) && row.measurement_age_days>=minimumAge &&
      Number.isFinite(row[field]) && row[field]>=0 ? row[field] : null;
  }

  function statistics(values) {
    values=values.filter(Number.isFinite).sort(function (a,b) { return a-b; });
    var middle=Math.floor(values.length/2);
    return {count:values.length,median:values.length?(values.length%2?values[middle]:(values[middle-1]+values[middle])/2):null};
  }

  function measurement(rows, field, minimumAge) {
    return statistics(rows.map(function (row) { return capture(row,field,minimumAge); }));
  }

  function summarize(posts) {
    return Object.entries(designs).map(function (entry) {
      var format = entry[0], design = entry[1];
      return {format:format, platforms:design.platforms.map(function (platform) {
        var byDate = new Map();
        posts.forEach(function (post) {
          var date = publishedSlot(post,format,platform);
          if (!date || !post.content_id) return;
          if (!byDate.has(date)) byDate.set(date,new Map());
          byDate.get(date).set(post.content_id,post);
        });
        var arms = design.times.map(function (time) {
          var rows = [];
          byDate.forEach(function (day,date) {
            if (day.size===1 && assignedTime(format,date)===time) rows.push(day.values().next().value);
          });
          return {time:time,published:rows.length,
            day:measurement(rows,"normalized_24h_total",1),week:measurement(rows,"normalized_7d_total",7)};
        });
        return {platform:platform,metric:design.metric[platform],arms:arms};
      })};
    });
  }

  function cadenceResults(posts) {
    var weeks=cadenceWeeks();
    return Object.entries(cadencePlatforms).map(function ([platform,metric]) {
      var byDate=new Map();
      posts.forEach(function (post) {
        if (post.type!=="reel" || post.platform!==platform || !post.content_id) return;
        var actual=publicationTime(post);
        if (!actual) return;
        if (!byDate.has(actual.date)) byDate.set(actual.date,new Map());
        byDate.get(actual.date).set(post.content_id,{post:post,actual:actual});
      });

      var observations=weeks.map(function (week) {
        var dates=Array.from({length:7},function (_,offset) { return calendarDate(week.date,offset); });
        var extras=dates.some(function (date) { return !week.dates.includes(date) && byDate.has(date); });
        var rows=week.dates.map(function (date) {
          var items=byDate.get(date);
          if (items?.size!==1) return null;
          var entry=items.values().next().value;
          if (entry.post.timing_eligible!==true || entry.post.scheduled_date!==date ||
              (date===week.date && !nearTime(entry.actual.time,cadence.time))) return null;
          return entry.post;
        });
        return {week:week,rows:rows,eligible:!extras && rows.every(Boolean)};
      });

      function compare(withMonday,field,age) {
        var totals=[],core=[];
        observations.filter(function (entry) {
          return entry.eligible && entry.week.withMonday===withMonday;
        }).forEach(function (entry) {
          var values=entry.rows.map(function (row) { return capture(row,field,age); });
          if (values.includes(null)) return;
          totals.push(values.reduce(function (total,value) { return total+value; },0));
          core.push(...(withMonday?values.slice(1):values));
        });
        return {weekly:statistics(totals),core:statistics(core)};
      }

      return {
        platform:platform,metric:metric,
        mondays:observations.filter(function (entry) { return entry.week.withMonday; }).map(function (entry) {
          return {date:entry.week.date,
            day:capture(entry.rows[0],"normalized_24h_total",1),
            week:capture(entry.rows[0],"normalized_7d_total",7)};
        }),
        arms:[true,false].map(function (withMonday) {
          return {withMonday:withMonday,
            day:compare(withMonday,"normalized_24h_total",1),
            week:compare(withMonday,"normalized_7d_total",7)};
        })
      };
    });
  }

  var api = {assignedTime:assignedTime,slots:slots,summarize:summarize,
    cadenceTime:cadenceTime,cadenceWeeks:cadenceWeeks,cadenceResults:cadenceResults};
  if (typeof module==="object" && module.exports) module.exports = api;
  root.MBWMediaTimingExperiments = api;
})(typeof globalThis!=="undefined"?globalThis:this);
