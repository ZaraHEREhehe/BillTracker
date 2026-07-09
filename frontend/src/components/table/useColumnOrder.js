import { useState, useCallback, useEffect } from 'react';

/**
 * Persists a table's column order in sessionStorage (per-tab, cleared when the
 * session ends) so a drag-and-drop reorder survives navigating away and back
 * within the same browser session, without leaking into other users' sessions.
 *
 * `columnIds` is the canonical/default order (also the source of truth for
 * which columns exist — stored orders are filtered against it so a stale
 * sessionStorage entry from a previous build never hides/loses a column).
 */
export default function useColumnOrder(storageKey, columnIds) {
  const [order, setOrder] = useState(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (!raw) return columnIds;
      const stored = JSON.parse(raw).filter(id => columnIds.includes(id));
      const missing = columnIds.filter(id => !stored.includes(id));
      return stored.length ? [...stored, ...missing] : columnIds;
    } catch {
      return columnIds;
    }
  });

  // If the set of available columns changes (e.g. a role-gated column
  // appears/disappears), reconcile without losing the user's custom order.
  useEffect(() => {
    setOrder(prev => {
      const kept = prev.filter(id => columnIds.includes(id));
      const missing = columnIds.filter(id => !kept.includes(id));
      return missing.length ? [...kept, ...missing] : (kept.length === prev.length ? prev : kept);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columnIds.join('|')]);

  const moveColumn = useCallback((activeId, overId) => {
    setOrder(prev => {
      const from = prev.indexOf(activeId);
      const to   = prev.indexOf(overId);
      if (from === -1 || to === -1 || from === to) return prev;
      const next = prev.slice();
      next.splice(from, 1);
      next.splice(to, 0, activeId);
      try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* ignore quota errors */ }
      return next;
    });
  }, [storageKey]);

  const resetOrder = useCallback(() => {
    try { sessionStorage.removeItem(storageKey); } catch { /* ignore */ }
    setOrder(columnIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, columnIds.join('|')]);

  return [order, moveColumn, resetOrder];
}
