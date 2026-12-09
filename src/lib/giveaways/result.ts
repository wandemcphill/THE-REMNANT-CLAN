export function giveawayEnterMessage(result: { replayed?: boolean } | null | undefined): string {
  if (result?.replayed) return "You are already entered in this giveaway.";
  return "Entry locked in. +10 loyalty points awarded.";
}

export function giveawayDrawMessage(result: {
  winners_selected?: number;
  replayed?: boolean;
} | null | undefined): string {
  const count = result?.winners_selected ?? 0;
  const people = count === 1 ? "person" : "people";
  if (result?.replayed) {
    return `This draw was already finished. ${count} ${people} won.`;
  }
  return `The draw is finished. ${count} ${people} won.`;
}
