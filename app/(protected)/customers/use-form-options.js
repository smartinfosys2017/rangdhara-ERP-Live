'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { apiFetch } from '@/lib/api';

export const getApiList = (result) => {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.data)) return result.data;
  if (Array.isArray(result?.data?.data)) return result.data.data;
  if (Array.isArray(result?.results)) return result.results;
  return [];
};

async function fetchAllPages(firstUrl, buildNextUrl, fetcher = apiFetch) {
  const firstRes = await fetcher(firstUrl);
  if (!firstRes.ok) return [];
  const firstJson = await firstRes.json().catch(() => ({}));
  const items = getApiList(firstJson);
  const totalPages = Number(firstJson?.pagination?.totalPages) || 1;

  if (totalPages <= 1 || !buildNextUrl) return items;

  const restRequests = Array.from({ length: totalPages - 1 }, (_, i) =>
    fetcher(buildNextUrl(i + 2))
      .then((res) => (res.ok ? res.json().catch(() => ({})) : {}))
      .then(getApiList)
      .catch(() => [])
  );
  const restPages = await Promise.all(restRequests);
  return items.concat(...restPages);
}

const FormOptionsContext = createContext(null);

export function FormOptionsProvider({ children }) {
  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [countries, setCountries] = useState([]);
  const [currencies, setCurrencies] = useState([]);
  const [roles, setRoles] = useState([]);
  const [sources, setSources] = useState([]);
  const [loading, setLoading] = useState(true);

  const [statesByCountry, setStatesByCountry] = useState({});
  const [loadingStates, setLoadingStates] = useState({});
  const inFlightStateRef = useRef(new Set());
  const loadedStateRef = useRef(new Set());
  const statesByCountryRef = useRef({});
  statesByCountryRef.current = statesByCountry;

  // All dropdown queries are sorted ascending by name in the database query.
  useEffect(() => {
    let cancelled = false;

    async function loadAll() {
      setLoading(true);
      try {
        const [deptList, posList, countryList, currencyList, roleList, sourceList] =
          await Promise.all([
            fetchAllPages(
              '/api/hr/departments?limit=100&sort=name&dir=asc',
              (page) => `/api/hr/departments?page=${page}&limit=100&sort=name&dir=asc`
            ).catch(() => []),
            fetchAllPages(
              '/api/hr/Position?limit=100&sort=positionName&dir=asc',
              (page) => `/api/hr/Position?page=${page}&limit=100&sort=positionName&dir=asc`
            ).catch(() => []),
            fetchAllPages(
              '/api/countries?page=1&limit=100&sort=name&dir=asc',
              (page) => `/api/countries?page=${page}&limit=100&sort=name&dir=asc`
            ).catch(() => []),
            fetchAllPages(
              '/api/finance/currencies?page=1&limit=1000&sort=name&dir=asc',
              (page) => `/api/finance/currencies?page=${page}&limit=1000&sort=name&dir=asc`
            ).catch(() => []),
            apiFetch('/api/user-management/roles/select')
              .then((res) => (res.ok ? res.json().catch(() => []) : []))
              .then(getApiList)
              .catch(() => []),
            fetchAllPages(
              '/api/leads/sources?page=1&limit=100&sort=name&dir=asc',
              (page) => `/api/leads/sources?page=${page}&limit=100&sort=name&dir=asc`
            ).catch(() => []),
          ]);

        if (cancelled) return;

        setDepartments(deptList);
        setDesignations(posList);
        setCountries(countryList);
        setCurrencies(currencyList);
        setRoles(roleList);
        setSources(sourceList);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadAll();

    return () => {
      cancelled = true;
    };
  }, []);

  const countryLookup = useMemo(() => {
    const map = new Map();
    countries.forEach((c) => {
      const id = String(c.id);
      if (c.id) map.set(id.toLowerCase(), id);
      if (c.name) map.set(String(c.name).trim().toLowerCase(), id);
      if (c.iso2) map.set(String(c.iso2).trim().toLowerCase(), id);
      if (c.iso3) map.set(String(c.iso3).trim().toLowerCase(), id);
    });
    return map;
  }, [countries]);

  const resolveCountryId = useCallback(
    (countryValue) => {
      if (!countryValue) return '';
      return countryLookup.get(String(countryValue).trim().toLowerCase()) || '';
    },
    [countryLookup]
  );

  const ensureStatesLoaded = useCallback(
    async (countryValue) => {
      if (!countryValue) return [];
      const resolvedId = resolveCountryId(countryValue);
      const cacheKey = resolvedId || String(countryValue).trim();
      if (!cacheKey) return [];

      if (loadedStateRef.current.has(cacheKey) || inFlightStateRef.current.has(cacheKey)) {
        return statesByCountryRef.current[cacheKey] || [];
      }

      inFlightStateRef.current.add(cacheKey);
      setLoadingStates((prev) => ({ ...prev, [cacheKey]: true }));

      try {
        const param = resolvedId
          ? `countryId=${encodeURIComponent(resolvedId)}`
          : `country=${encodeURIComponent(String(countryValue).trim())}`;
        const res = await fetch(`/api/states?${param}&limit=1000`);
        const json = res.ok ? await res.json().catch(() => ({})) : {};
        const mapped = getApiList(json).map((s) => ({
          value: s.name,
          label: s.name,
          code: s.code || '',
          id: s.id,
        }));

        loadedStateRef.current.add(cacheKey);
        setStatesByCountry((prev) => ({
          ...prev,
          [cacheKey]: mapped,
        }));
        return mapped;
      } catch {
        return [];
      } finally {
        inFlightStateRef.current.delete(cacheKey);
        setLoadingStates((prev) => ({ ...prev, [cacheKey]: false }));
      }
    },
    [resolveCountryId]
  );

  const getStateOptions = useCallback(
    (countryValue) => {
      if (!countryValue) return [];
      const key = resolveCountryId(countryValue) || String(countryValue).trim();
      return statesByCountry[key] || [];
    },
    [resolveCountryId, statesByCountry]
  );

  const isStatesLoading = useCallback(
    (countryValue) => {
      if (!countryValue) return false;
      const key = resolveCountryId(countryValue) || String(countryValue).trim();
      return Boolean(loadingStates[key]);
    },
    [resolveCountryId, loadingStates]
  );

  const options = useMemo(() => {
    const departmentOptions = departments.map((d) => ({
      value: String(d.id),
      label: d.name || `Department #${d.id}`,
      name: d.name || '',
    }));

    const designationOptions = designations.map((p) => {
      const baseName = p.positionName || p.name || `Position #${p.id}`;
      const label =
        p.departmentName && p.departmentName !== '-'
          ? `${baseName} (${p.departmentName})`
          : baseName;
      return {
        value: String(p.id),
        label,
        name: baseName,
      };
    });

    const countryOptions = countries.map((c) => ({
      value: String(c.id),
      label: c.name,
      name: c.name,
      iso2: c.iso2,
      iso3: c.iso3,
      phoneCode: c.phoneCode || '',
    }));

    const codeMap = new Map();
    countries.forEach((c) => {
      const raw = String(c.phoneCode || '').trim();
      if (!raw) return;
      const code = raw.startsWith('+') ? raw : `+${raw}`;
      if (!codeMap.has(code)) {
        codeMap.set(code, { value: code, names: [c.name] });
      } else {
        codeMap.get(code).names.push(c.name);
      }
    });
    if (!codeMap.has('+91')) {
      codeMap.set('+91', { value: '+91', names: ['India'] });
    }
    const phoneCodeOptions = Array.from(codeMap.values()).map((entry) => ({
      value: entry.value,
      label: `${entry.value} (${entry.names.slice(0, 2).join(', ')}${entry.names.length > 2 ? ', ...' : ''})`,
    }));

    const currencyOptions = currencies.map((c) => ({
      value: String(c.id),
      label: c.symbol ? `${c.name} (${c.symbol})` : c.name,
      name: c.name,
    }));

    const roleOptions = roles.map((r) => ({
      value: String(r.id),
      label: r.name,
    }));

    const sourceOptions = sources
      .filter((s) => s?.name)
      .map((s) => ({
        value: String(s.name),
        label: s.name,
        id: String(s.id),
        name: s.name,
      }));

    return {
      departments,
      designations,
      countries,
      currencies,
      roles,
      sources,
      departmentOptions,
      designationOptions,
      countryOptions,
      phoneCodeOptions,
      currencyOptions,
      roleOptions,
      customerGroupOptions: [],
      sourceOptions,
      loading,
      statesByCountry,
      ensureStatesLoaded,
      getStateOptions,
      isStatesLoading,
      resolveCountryId,
    };
  }, [
    departments,
    designations,
    countries,
    currencies,
    roles,
    sources,
    loading,
    statesByCountry,
    ensureStatesLoaded,
    getStateOptions,
    isStatesLoading,
    resolveCountryId,
  ]);

  return <FormOptionsContext.Provider value={options}>{children}</FormOptionsContext.Provider>;
}

export function useFormOptions() {
  const ctx = useContext(FormOptionsContext);
  if (!ctx) {
    throw new Error('useFormOptions must be used inside <FormOptionsProvider>');
  }
  return ctx;
}
