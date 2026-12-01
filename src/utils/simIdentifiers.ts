import type { SimCard } from "../types";

type SimIdentifier = Pick<
  SimCard,
  "id" | "phoneNumber" | "internalImsi" | "imsi"
>;

/** Shared lookup for manual input and CSV in the group and SIM-code pickers. */
export function resolveSimIdentifiers(
  input: string,
  sims: readonly SimIdentifier[],
) {
  const identifiers = [...new Set(input.split(/[\s,;]+/).filter(Boolean))];
  const identifierToId = new Map<string, string>();
  for (const sim of sims) {
    identifierToId.set(sim.phoneNumber, sim.id);
    const internalImsi = sim.internalImsi ?? sim.imsi?.slice(-10);
    if (internalImsi) identifierToId.set(internalImsi, sim.id);
  }

  const simIds = new Set<string>();
  const notFound: string[] = [];
  for (const identifier of identifiers) {
    const id = identifierToId.get(identifier);
    if (id) simIds.add(id);
    else notFound.push(identifier);
  }
  return { simIds: [...simIds], notFound };
}

/** Remove matching SIMs from a draft selection without changing other members. */
export function removeSimIdentifiers(
  input: string,
  sims: readonly SimIdentifier[],
  selectedIds: readonly string[],
) {
  const { simIds, notFound } = resolveSimIdentifiers(input, sims);
  const selected = new Set(selectedIds);
  const removed = new Set(simIds.filter((id) => selected.has(id)));
  return {
    remainingIds: selectedIds.filter((id) => !removed.has(id)),
    removedCount: removed.size,
    notSelectedCount: simIds.length - removed.size,
    notFound,
  };
}
