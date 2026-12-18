/** Import the authenticated transactional receipt already sent by the Amazon form. */
function isAmazonQaReceipt_(receipt) {
  const name = receipt.firstName + " " + receipt.lastName;
  return /^mindobirdwatching\+amazonqa(?:[-._][a-z0-9]+)*@gmail\.com$/.test(receipt.email) ||
      (receipt.email === "mindobirdwatching@gmail.com" && /^ga4\s+qa(?:\s|$)/i.test(name));
}

function parseAmazonFormReceipt_(plainBody, rawEmail) {
  const rawHeaders = rawEmail.split(/\r?\n\r?\n/, 1)[0].replace(/\r?\n[ \t]+/g, " ");
  const auth = rawHeaders.match(/^Authentication-Results:\s*mx\.google\.com;(.*)$/im);
  if (!auth || !/\bdkim=pass\s+header\.i=@experiencetheamazon\.com(?=\s|;|$)/i.test(auth[1]) ||
      !/\bdmarc=pass\b[^;]*\bheader\.from=experiencetheamazon\.com(?=\s|;|$)/i.test(auth[1])) return null;
  const body = plainBody.replace(/\r\n?/g, "\n");
  const fields = /^First name: ([^\n]+)\nLast name: ([^\n]+)\nEmail: ([^\n]+)\nLanguage: (en|es)\nCountry: ([^\n]+)\nTravelers: ([^\n]*)\nPhone: ([^\n]*)\nStart date: (\d{4}-\d{2}-\d{2})\nEnd date: (\d{4}-\d{2}-\d{2})\n\n([\s\S]*?)\n\nConsent: inquiry response only(?:\n|$)/.exec(body);
  if (!fields) return null;
  const [, firstName, lastName, email, language, destination, guests, phone, start, end, message] = fields;
  const replyTo = rawHeaders.match(/^Reply-To:\s*(.*)$/im);
  const address = replyTo?.[1].match(/<([^<>]+)>/)?.[1] || replyTo?.[1].trim();
  const contact = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) || address?.toLowerCase() !== contact || end < start) return null;
  const sheetText = value => /^[=+@-]/.test(value.trim()) ? "'" + value.trim() : value.trim();
  return {
    firstName: sheetText(firstName), lastName: sheetText(lastName), email: contact,
    phoneRaw: phone.trim(), requestedDateText: start === end ? start : start + " to " + end,
    guestCountText: guests.trim(), messageQuestions: sheetText(message),
    internalNotes: "Experience The Amazon form. Destination: " + destination.trim() + ". Language: " + language + ". Consent: inquiry response only."
  };
}

function routeAmazonFormReceipts_(ss, alreadyRouted, startedAt, maxMillis, stats) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(500)) return;
  // Earlier inquiries are retained in email or the referral hub and excluded from this new intake.
  const firstReceipt = Date.parse("2026-12-16T15:16:00Z");
  const sourceTab = "amazon_form_receipts";
  let qaSkipped = 0;
  try {
    const threads = GmailApp.search('in:anywhere -in:trash -in:spam newer_than:14d from:info@experiencetheamazon.com subject:"Amazon trip inquiry"', 0, 100);
    const messages = GmailApp.getMessagesForThreads(threads).reduce((all, group) => all.concat(group), []);
    for (const message of messages) {
      if (Date.now() - startedAt >= maxMillis) { stats.stopped = true; break; }
      const id = "amazon-gmail:" + message.getId();
      const key = "record:" + sourceTab + ":" + id;
      if (alreadyRouted[key] || message.getDate().getTime() < firstReceipt || message.isInTrash() ||
          !/^Amazon trip inquiry · /.test(message.getSubject()) ||
          !/^(?:[^<>]*<)?info@experiencetheamazon\.com>?$/i.test(message.getFrom().trim())) continue;
      const receipt = parseAmazonFormReceipt_(message.getPlainBody(), message.getRawContent());
      if (!receipt) { stats.skipped++; continue; }
      if (isAmazonQaReceipt_(receipt)) {
        alreadyRouted[key] = true;
        qaSkipped++;
        continue;
      }
      routeSubmissionToCrm_(Object.assign(receipt, {
        sourceType: "site_amazon_inquiry", sourceTab: sourceTab, sourceRecordId: id,
        sourcePage: "https://experiencetheamazon.com/contact/", sourceContactAt: message.getDate().toISOString(),
        tourType: "Amazon trip inquiry", interestCategory: "Amazon trip inquiry", serviceType: "Custom"
      }), ss);
      alreadyRouted[key] = true;
      stats.imported++;
    }
    if (qaSkipped) console.info("Amazon QA receipts excluded: " + qaSkipped);
  } catch (error) {
    console.error("Amazon CRM receipt import failed", error.name);
  } finally {
    lock.releaseLock();
  }
}
