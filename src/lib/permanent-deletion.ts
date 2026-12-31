export type DeletionResult = "deleted" | "not_found" | "protected" | "referenced";

export async function deleteUnreferencedRecord(store: {
  lock: () => Promise<{ protected: boolean } | null>;
  hasReferences: () => Promise<boolean>;
  remove: () => Promise<void>;
  audit: () => Promise<void>;
}): Promise<DeletionResult> {
  const record = await store.lock();
  if (!record) return "not_found";
  if (record.protected) return "protected";
  if (await store.hasReferences()) return "referenced";
  await store.remove();
  await store.audit();
  return "deleted";
}
