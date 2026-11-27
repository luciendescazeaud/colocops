// La case saisie dans Mes soirs reste indépendante d'une réponse au dîner.
function eveningChange(mode, value, s, f, before) {
  if (mode === "calendar" || mode === "legacyCalendar") {
    if (mode === "calendar" && (!value || (value === "X") !== (s === "non"))) s = "";
    return { s, f: value, before: null };
  }
  if (mode === "legacyDinner" && before === null) return { s: value, f, before };
  if (!value) return { s: "", f: before ?? f, before: null };
  before ??= f;
  const present = "L" + (before.includes("S") ? "S" : "") + (before.includes("A") ? "A" : "");
  return { s: value, f: value === "non" ? "X" : present, before };
}

export { eveningChange };
