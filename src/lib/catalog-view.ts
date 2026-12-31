export type CatalogView = "cards" | "list";
export type NameOrder = "asc" | "desc";

const nameCollator = new Intl.Collator("es", { sensitivity: "base", numeric: true });

export function sortByName<T extends { name: string }>(records: T[], order: NameOrder): T[] {
  const direction = order === "asc" ? 1 : -1;
  return [...records].sort((a, b) => direction * nameCollator.compare(a.name, b.name));
}
