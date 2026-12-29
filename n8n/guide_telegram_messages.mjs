const tourTypes = {
  half_day: ["Half-day birding / Avistamiento de medio día", "#MBWHalfDay"],
  full_day: ["Full-day birding / Avistamiento de día completo", "#MBWFullDay"],
  custom_private: ["Private birding / Avistamiento privado", "#MBWPrivateTour"],
  multi_day: ["Multi-day birding / Avistamiento de varios días", "#MBWMultiDay"],
};

const cleanLine = value => String(value ?? "").replace(/\s+/g, " ").trim();
const escape = value => cleanLine(value).replace(/[&<>]/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;"}[c]));

export function guideReceiptMessage(checklist, receipt) {
  const guide = escape(checklist.guideName);
  const date = escape(receipt.tour_date);
  const count = escape(receipt.species_count);
  const reference = escape(receipt.recap_id);
  const reply = [
    "Hola, " + guide + ". Tu lista de avistamientos quedó guardada.",
    "Fecha del tour: " + date,
    "Especies registradas: " + count,
    "Referencia: " + reference,
    "Gracias por enviarla.",
  ].join("\n");
  return [
    "<b>Guide checklist saved</b>",
    "Guide: " + guide, "Tour date: " + date, "Species: " + count,
    "Recap: <code>" + reference + "</code>",
    checklist.bookingReference ? "Booking assignment: " + escape(checklist.bookingReference) : "Booking assignment missing. Link the checklist before preparing a guest email.",
    "WhatsApp confirmation for the guide (Spanish)",
    "<pre>" + reply + "</pre>",
  ].join("\n");
}

export function guestChecklistMessages(checklist, receipt) {
  const birds = checklist.species;
  if (!Array.isArray(birds) || !birds.length || birds.length !== Number(receipt.species_count)) return [];
  const [duration, tag] = tourTypes[checklist.tourType] ?? ["Birding tour / Tour de avistamiento", "#MBWBirding"];
  const date = escape(receipt.tour_date);
  const route = escape(checklist.routeName);
  const heading = [
    "MINDO BIRD WATCHING",
    "Birds recorded / Aves registradas",
    duration,
    "Tour date / Fecha: " + date,
    ...(route ? ["Route / Ruta: " + route] : []),
    birds.length + " species / especies",
  ].join("\n");
  const lines = [...birds].sort((a,b) =>
    cleanLine(a.englishName || a.spanishName || a.speciesCode)
      .localeCompare(cleanLine(b.englishName || b.spanishName || b.speciesCode), "en")
  ).map((bird, index) => {
    const names = [escape(bird.englishName), escape(bird.spanishName)].filter(Boolean);
    const label = [...new Set(names)].join(" / ") || escape(bird.speciesCode);
    const observation = bird.seen_or_heard === "heard" ? " · heard / oída"
      : bird.seen_or_heard === "seen_and_heard" ? " · seen and heard / vista y oída" : "";
    const quantity = Number(bird.quantity) > 1 ? " ×" + escape(bird.quantity) : "";
    return (index+1) + ". " + label + quantity + observation;
  });

  // Budget includes HTML expansion. Keep each numbered species line intact.
  const budget = 3100 - heading.length;
  const parts = [];
  let part = "";
  for (const line of lines) {
    if (part && part.length + line.length + 1 > budget) {
      parts.push(part);
      part = "";
    }
    part += (part ? "\n" : "") + line;
  }
  if (part) parts.push(part);
  return parts.map((body,index) => {
    const partLabel = parts.length > 1 ? " · " + (index+1) + "/" + parts.length : "";
    const note = index === parts.length-1
      ? "\n\nWild birds vary by day and route. / Las aves observadas varían según el día y la ruta." : "";
    return [
      "<b>Guest WhatsApp checklist</b> " + tag + partLabel,
      "<pre>" + heading + (partLabel ? "\nList part / Parte" + partLabel : "") + "\n\n" + body + note + "</pre>",
    ].join("\n");
  });
}
