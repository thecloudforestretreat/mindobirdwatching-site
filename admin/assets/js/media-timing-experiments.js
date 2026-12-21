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
    var at = Date.parse(post.published_at);
    if (!Number.isFinite(at)) return "";
    var parts = Object.fromEntries(eastern.formatToParts(at).map(function (part) {return [part.type,part.value];}));
    var date = parts.year+"-"+parts.month+"-"+parts.day, time = assignedTime(format,date);
    if (!time || post.scheduled_date!==date) return "";
    var delay = minutes(parts.hour+":"+parts.minute)-minutes(time);
    return delay>=0 && delay<=15 ? date : "";
  }

  function measurement(rows, field, minimumAge) {
    var values = rows.filter(function (row) {
      return Number.isFinite(row.measurement_age_days) && row.measurement_age_days>=minimumAge &&
        typeof row[field]==="number" && Number.isFinite(row[field]) && row[field]>=0;
    }).map(function (row) {return row[field];}).sort(function (a,b) {return a-b;});
    var middle = Math.floor(values.length/2);
    return {count:values.length,median:values.length?(values.length%2?values[middle]:(values[middle-1]+values[middle])/2):null};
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

  var api = {assignedTime:assignedTime,slots:slots,summarize:summarize};
  if (typeof module==="object" && module.exports) module.exports = api;
  root.MBWMediaTimingExperiments = api;
})(typeof globalThis!=="undefined"?globalThis:this);
