'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

// Same list-unwrapping used on the company-info settings page
export const getApiList = (result) => {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.data)) return result.data;
  if (Array.isArray(result?.data?.data)) return result.data.data;
  if (Array.isArray(result?.results)) return result.results;
  return [];
};

function useApiList(load, errorMessage) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await load();
        if (!res.ok) throw new Error(errorMessage);
        const json = await res.json();
        if (!cancelled) setList(getApiList(json));
      } catch (error) {
        console.error(errorMessage, error);
        if (!cancelled) toast.error(error?.message || errorMessage, { position: 'top-center' });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { list, loading };
}

export function useCountries() {
  const { list, loading } = useApiList(
    () => fetch('/api/countries?page=1&limit=100&sort=name&dir=asc'),
    'Failed to load countries.'
  );
  return { countries: list, loading };
}

export function useRoles() {
  const { list, loading } = useApiList(
    () => apiFetch('/api/user-management/roles/select'),
    'Failed to load roles.'
  );
  return { roles: list, loading };
}
