export const activityChoices = new Set(["Canyoning", "Waterfall Tour", "Chocolate Tour", "Coffee Tour", "Ziplining", "Frog Concert", "Private Insect & Macro Wildlife Search", "Butterfly Tour", "Mountain Biking", "Nature Walk", "Trail Running", "Tubing", "Quad Tour", "Orchid Garden Tour", "Horseback Riding", "Double Extreme Swing", "Sky Bike / Sky Ride", "Paintball"]);

// Link explicit form choices to catalog products. Broad requests stay unassigned.
const productsByChoice = new Map([
  ["jewels of the morning forest", "MBW004"],
  ["cock-of-the-rock dawn tour", "MBW005"],
  ["quest for five toucans", "MBW006"],
  ["night walk", "MBW016"],
  ["mindo night walk", "MBW016"],
  ["caminata nocturna", "MBW016"],
  ["waterfall tour", "MBW013"],
  ["waterfall hike", "MBW013"],
  ["chocolate tour", "MBW011"],
  ["coffee tour", "MBW012"],
  ["ziplining", "MBW014"],
  ["frog concert", "ACT010"],
  ["private insect & macro wildlife search", "ACT021"],
  ["butterfly tour", "MBW015"],
  ["mountain biking", "ACT017"],
  ["tubing", "ACT011"],
  ["quad tour", "ACT004"],
  ["orchid garden tour", "ACT009"],
  ["horseback riding", "ACT016"],
  ["double extreme swing", "ACT018"],
  ["paintball", "ACT015"],
  ["canyoning", "ACT013"],
]);

export function productForFormChoice(value) {
  return productsByChoice.get(String(value ?? "").trim().toLowerCase()) || "";
}
