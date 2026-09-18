// Only opaque event IDs are stored in this tab, scoped to the signed-in user.
// Closing an alert never acknowledges or deletes the server/device record.
export function dismissedFalls(storage, uid) {
  const key = `careflow.closed-falls.v1:${uid}`;
  let ids = [];
  const valid = id => typeof id === 'string' && /^[A-Za-z0-9:_-]{1,160}$/.test(id);
  try { const data = JSON.parse(storage?.getItem(key) || '[]'); if (Array.isArray(data)) ids = data.filter(valid).slice(-200); } catch {/* Storage may be blocked or corrupt. */}
  const seen = new Set(ids);
  return {
    has: id => seen.has(id),
    add(id) {
      if (!uid || !valid(id)) return;
      seen.delete(id); seen.add(id);
      while (seen.size > 200) seen.delete(seen.values().next().value);
      try { storage?.setItem(key, JSON.stringify([...seen])); } catch {/* In-memory dismissal still works. */}
    },
  };
}
