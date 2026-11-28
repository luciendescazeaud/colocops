// Les anciennes annonces de vannes sont conservées en base et masquées à la lecture.
export function isRetiredFeedEntry(entry) {
  return entry?.kind === "gag" ||
    (entry?.kind === "badge" && typeof entry.txt === "string" && entry.txt.includes("Gardien du lore"));
}
