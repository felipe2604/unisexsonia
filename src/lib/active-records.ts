export function visibleRecords<T extends { active: boolean }>(records: T[], showInactive: boolean): T[] {
  return showInactive ? records : records.filter((record) => record.active);
}
