export function patchJanuaryInstagramReach(code) {
  if (code.includes("const januaryInstagramReach =")) return code;

  function replaceOnce(before, after) {
    const index = code.indexOf(before);
    if (index < 0 || code.indexOf(before, index + before.length) >= 0) {
      throw new Error(`Unexpected Instagram collector code near ${before.slice(0, 70)}`);
    }
    code = code.slice(0, index) + after + code.slice(index + before.length);
  }

  replaceOnce("  igById[parsed.id]=parsed;", `  const reachMetric = value.insights?.data?.find(metric => metric.name === 'reach');
  const rawReach = reachMetric?.total_value?.value ?? reachMetric?.values?.[0]?.value;
  const numericReach = typeof rawReach === 'number' || typeof rawReach === 'string' && /^\\d+$/.test(rawReach)
    ? Number(rawReach) : null;
  parsed.measuredReach = Number.isSafeInteger(numericReach) && numericReach >= 0
    ? numericReach : igById[parsed.id]?.measuredReach ?? null;
  igById[parsed.id]=parsed;`);

  replaceOnce("  const latest=history[history.length-1];", `  const instagramReel = post.platform === 'Instagram' && post.type === 'reel' && post.timing_eligible;
  const actualDate = instagramReel ? new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date(post.published_at)) : '';
  const januaryInstagramReach = actualDate.startsWith('2027-01-');
  const mediaId = post.instagram_canonical_media_id;
  if (januaryInstagramReach) {
    post.published_date = actualDate;
    post.reach = igById[mediaId]?.measuredReach ?? null;
    post.result = post.reach;
    post.result_metric = 'Reach';
    post.visibility_available = post.reach !== null;
    post.denominator = post.reach;
    post.engagement_rate = post.reach > 0 ? post.engagements / post.reach * 100 : null;
  } else if (instagramReel && String(post.published_date).startsWith('2027-01-')) {
    post.published_date = actualDate;
  }
  const sameMetric = entry => !januaryInstagramReach || entry.metric === 'Reach' && entry.media_id === mediaId;
  const valid = entry => entry && entry.published_at === post.published_at && sameMetric(entry) ? entry : null;
  const captureLabel = januaryInstagramReach ? {metric: 'Reach', media_id: mediaId} : {};
  const captureValue = januaryInstagramReach ? post.reach : num(post.result);
  const latest = januaryInstagramReach ? history.findLast(valid) : history[history.length - 1];`);

  replaceOnce("history.push({at:snapshotNow,schema:2,", "history.push({...captureLabel,at:snapshotNow,schema:2,");
  replaceOnce("result:num(post.result),engagements:num(post.engagements)", "result:captureValue,engagements:num(post.engagements)");
  replaceOnce("item.schema===2&&item.published_at===post.published_at&&item.post_age_days", "item.schema===2&&valid(item)&&item.post_age_days");
  replaceOnce("const sample=point=>({platform:post.platform,", "const sample=point=>({...captureLabel,platform:post.platform,");
  replaceOnce("if(day&&!snapshotState.timing_24h_samples_v1[key])", "if(day&&(!snapshotState.timing_24h_samples_v1[key]||januaryInstagramReach&&!valid(snapshotState.timing_24h_samples_v1[key])))");
  replaceOnce("if(week&&!snapshotState.timing_v2_samples[key])", "if(week&&(!snapshotState.timing_v2_samples[key]||januaryInstagramReach&&!valid(snapshotState.timing_v2_samples[key])))");
  replaceOnce("  const valid=entry=>entry&&entry.published_at===post.published_at?entry:null;\n", "");
  return code;
}
