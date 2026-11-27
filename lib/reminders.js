// Rappels planifiés de ColocOps, selon la disponibilité et les choix de l’appareil.
export const hasAvailability = flags => /[LSX]/.test(flags || "");

export function missingSoirs(cal, p, first, tonight = "") {
  let missing = 0;
  for (let d = first; d < 7; d++) {
    if (!hasAvailability(cal[`${p}|${d}`]) && !(d === first && tonight)) missing++;
  }
  return missing;
}

export function dinnerReminder(ctx) {
  if (ctx.dinner || hasAvailability(ctx.availability)) return null;
  return { title: "Tu dînes à la coloc ce soir ?", body: "Indique ta dispo dans Ce soir à la coloc.", url: "/#coloc" };
}

export function planningReminder(ctx) {
  if (!ctx.missing) return null;
  const body = ctx.missing === 1 ? "Il te reste un soir à renseigner." : `Il te reste ${ctx.missing} soirs à renseigner.`;
  return { title: "Remplis tes soirs", body: body + " Le board attend ton planning.", url: "/#semaine/soirs" };
}

// Une notification par appareil, avec seulement les rappels cochés et encore utiles.
export function dailyReminder(types, context) {
  const chores = [];
  if (context.day === 4 && context.task) chores.push(context.task + " cette semaine.");
  if (context.day === 6 && context.sdb && !context.sdbDone) chores.push(context.sdb + " à faire.");
  const messages = [
    types.includes("dinner") && dinnerReminder(context),
    types.includes("planning") && planningReminder(context),
    types.includes("chores") && chores.length && {
      title: "Ménage de la semaine", body: chores.join(" "), url: "/#semaine"
    }
  ].filter(Boolean);
  if (messages.length < 2) return messages[0] || null;
  return { title: "Tes rappels de la coloc", body: messages.map(message => message.body).join(" "),
    url: messages.some(message => message.url.startsWith("/#semaine")) ? "/#semaine" : "/#coloc" };
}
