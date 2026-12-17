// Patch new intake defaults and explicit missing-platform recovery without
// changing existing schedules, approvals, receipts or retry limits.
export function patchReelPlatformDefaults(code) {
  for (const field of ['post_to_instagram','post_to_facebook','post_on_youtube']) {
    code=code.replace(`\n      ${field}: truthy(input.${field}),`,`\n      ${field}: clean(input.${field}) === '' ? true : truthy(input.${field}),`);
  }
  const marker="  // Explicit recovery destinations are opt-in; never infer a new platform on retry.";
  if (!code.includes(marker)) {
    const anchor="if (action === 'publish_overdue') {\n";
    if(!code.includes(anchor)) throw new Error('Protected overdue recovery action is missing.');
    code=code.replace(anchor,anchor+`${marker}
  if (body.platforms !== undefined) {
    if (!Array.isArray(body.platforms) || !body.platforms.length || body.platforms.some(platform => !['instagram','facebook','youtube'].includes(platform))) return response(false, 'Choose supported recovery destinations.');
    const requested = new Set(body.platforms);
    for (const [platform,field] of [['instagram','post_to_instagram'],['facebook','post_to_facebook'],['youtube','post_on_youtube']]) row[field] = requested.has(platform);
    // Validate exact saved copy and existing approval before any queue write.
    try { validateReelForPublishing(row); }
    catch (error) { return response(false, String(error.message || error)); }
  }
`);
  }
  return code;
}
