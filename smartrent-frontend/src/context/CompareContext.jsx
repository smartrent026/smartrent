import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { API_BASE } from '../utils/apiConfig';
import { showToast } from '../utils/toast';

const STORAGE_KEY = 'smartrent-compare-ids';
export const MAX_COMPARE_ITEMS = 3;

const CompareContext = createContext({
  compareIds: [],
  compareItems: [],
  isCompared: () => false,
  toggleCompare: () => {},
  removeCompare: () => {},
  clearCompare: () => {}
});

function readStoredCompareIds() {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((id) => String(id).trim())
      .filter((id, idx, arr) => id && arr.indexOf(id) === idx)
      .slice(0, MAX_COMPARE_ITEMS);
  } catch {
    return [];
  }
}

export function CompareProvider({ children }) {
  const [compareIds, setCompareIds] = useState(readStoredCompareIds);
  const [previewMap, setPreviewMap] = useState({});
  const attemptedIdsRef = useRef(new Set());

  useEffect(() => {
    try {
      if (compareIds.length > 0) {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(compareIds));
      } else {
        window.sessionStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [compareIds]);

  // Backfill lightweight previews when sessionStorage has IDs on reload
  useEffect(() => {
    const missingIds = compareIds.filter((id) => !attemptedIdsRef.current.has(id));
    if (missingIds.length === 0) return;

    missingIds.forEach((id) => attemptedIdsRef.current.add(id));

    let cancelled = false;
    fetch(`${API_BASE}/properties/compare?ids=${encodeURIComponent(missingIds.join(','))}`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled || !data.success || !Array.isArray(data.data?.properties)) return;
        const foundProps = data.data.properties;
        const foundSet = new Set(foundProps.map((p) => String(p._id)));

        setPreviewMap((prev) => {
          const next = { ...prev };
          for (const prop of foundProps) {
            next[prop._id] = {
              _id: prop._id,
              title: prop.title,
              price: prop.price,
              location: prop.location,
              image: prop.images?.[0] || ''
            };
          }
          return next;
        });

        const staleIds = missingIds.filter((id) => !foundSet.has(id));
        if (staleIds.length > 0) {
          setCompareIds((prev) => prev.filter((id) => !staleIds.includes(id)));
        }
      })
      .catch(() => {
        // silent backfill failure; full /compare page handles fetch errors cleanly
      });

    return () => {
      cancelled = true;
    };
  }, [compareIds]);

  const isCompared = useCallback(
    (propertyId) => Boolean(propertyId && compareIds.includes(String(propertyId))),
    [compareIds]
  );

  const toggleCompare = useCallback(
    (property) => {
      const id = property?._id ? String(property._id) : String(property || '');
      if (!id) return;

      if (compareIds.includes(id)) {
        attemptedIdsRef.current.delete(id);
        setCompareIds((prev) => prev.filter((item) => item !== id));
        return;
      }

      if (compareIds.length >= MAX_COMPARE_ITEMS) {
        showToast(`You can compare up to ${MAX_COMPARE_ITEMS} properties at a time.`, 'error');
        return;
      }

      if (property && typeof property === 'object') {
        attemptedIdsRef.current.add(id);
        setPreviewMap((prev) => ({
          ...prev,
          [id]: {
            _id: id,
            title: property.title || 'Property',
            price: property.price,
            location: property.location || '',
            image: property.images?.[0] || ''
          }
        }));
      }
      setCompareIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    },
    [compareIds]
  );

  const removeCompare = useCallback((propertyId) => {
    const id = String(propertyId || '');
    attemptedIdsRef.current.delete(id);
    setCompareIds((prev) => prev.filter((item) => item !== id));
  }, []);

  const clearCompare = useCallback(() => {
    attemptedIdsRef.current.clear();
    setCompareIds([]);
  }, []);

  const compareItems = compareIds.map(
    (id) => previewMap[id] || { _id: id, title: 'Selected property', price: null, location: '', image: '' }
  );

  return (
    <CompareContext.Provider
      value={{ compareIds, compareItems, isCompared, toggleCompare, removeCompare, clearCompare }}
    >
      {children}
    </CompareContext.Provider>
  );
}

export function useCompare() {
  return useContext(CompareContext);
}
