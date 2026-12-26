// Legacy demo seed helper disabled for ordinary user isolation (Product Decision D1).
// Populated demo data is served exclusively from the backend SQLite demo outlets
// (OUT-DEMO-OWNER / OUT-DEMO-ADMIN) after authenticated login.

export async function seedIfEmpty(): Promise<void> {
  // Intentionally a no-op to prevent cross-account demo leakage in browser IndexedDB.
  return
}
