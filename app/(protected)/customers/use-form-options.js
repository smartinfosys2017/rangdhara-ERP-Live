'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { SOURCE_OPTIONS } from './constants';

export const getApiList = (result) => {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.data)) return result.data;
  if (Array.isArray(result?.data?.data)) return result.data.data;
  if (Array.isArray(result?.results)) return result.results;
  return [];
};

async function fetchAllPages(firstUrl, buildNextUrl, fetcher = fetch) {
  const firstRes = await fetcher(firstUrl);
  if (!firstRes.ok) return [];
  const firstJson = await firstRes.json().catch(() => ({}));
  const items = [...getApiList(firstJson)];
  const totalPages = Number(firstJson?.pagination?.totalPages) || 1;

  if (totalPages > 1 && buildNextUrl) {
    const restRequests = [];
    for (let page = 2; page <= totalPages; page += 1) {
      restRequests.push(
        fetcher(buildNextUrl(page))
          .then((res) => (res.ok ? res.json().catch(() => ({})) : {}))
          .then((json) => getApiList(json))
          .catch(() => [])
      );
    }
    const restPages = await Promise.all(restRequests);
    restPages.forEach((pageItems) => {
      items.push(...pageItems);
    });
  }

  return items;
}

const FormOptionsContext = createContext(null);

export function FormOptionsProvider({ children }) {
  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [countries, setCountries] = useState([]);
  const [currencies, setCurrencies] = useState([]);
  const [roles, setRoles] = useState([]);
  const [customerGroups, setCustomerGroups] = useState([]);
  const [sources, setSources] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function loadAll() {
      setLoading(true);
      try {
        const [
          deptList,
          posList,
          countryList,
          currencyList,
          roleList,
          //groupList,
          //sourceList,
        ] = await Promise.all([
          fetchAllPages(
            '/api/hr/departments?limit=100&sort=name&dir=asc',
            (page) => `/api/hr/departments?page=${page}&limit=100&sort=name&dir=asc`
          ).catch(() => []),
          fetchAllPages(
            '/api/hr/Position?limit=100&sort=name&dir=asc',
            (page) => `/api/hr/Position?page=${page}&limit=100&sort=name&dir=asc`
          ).catch(() => []),
          fetchAllPages(
            '/api/countries?page=1&limit=100&sort=name&dir=asc',
            (page) => `/api/countries?page=${page}&limit=100&sort=name&dir=asc`
          ).catch(() => []),
          fetchAllPages(
            '/api/finance/currencies?page=1&limit=1000&sort=id&dir=desc',
            (page) => `/api/finance/currencies?page=${page}&limit=1000&sort=id&dir=desc`
          ).catch(() => []),
          apiFetch('/api/user-management/roles/select')
            .then((res) => (res.ok ? res.json().catch(() => []) : []))
            .then((json) => getApiList(json))
            .catch(() => []),
          // fetchAllPages(
          //   '/api/customer_group?page=1&limit=100&sort=name&dir=asc',
          //   (page) => `/api/customer_group?page=${page}&limit=100&sort=name&dir=asc`
          // ).catch(() => []),
          // fetchAllPages(
          //   '/api/leads/sources?page=1&limit=100&sort=name&dir=asc',
          //   (page) => `/api/leads/sources?page=${page}&limit=100&sort=name&dir=asc`
          // ).catch(() => []),
        ]);

        if (cancelled) return;

        setDepartments(deptList);
        setDesignations(posList);
        setCountries(countryList);
        setCurrencies(currencyList);
        setRoles(roleList);
        //setCustomerGroups(groupList);
        //setSources(sourceList);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadAll();

    return () => {
      cancelled = true;
    };
  }, []);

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

    const customerGroupOptions = customerGroups.map((g) => ({
      value: String(g.id),
      label: g.name,
    }));

    const sourceOptions =
      sources.length > 0
        ? sources
            .filter((s) => s?.name)
            .map((s) => ({
              value: String(s.name),
              label: s.name,
            }))
        : SOURCE_OPTIONS;

    return {
      departments,
      designations,
      countries,
      currencies,
      roles,
      customerGroups,
      sources,
      departmentOptions,
      designationOptions,
      countryOptions,
      phoneCodeOptions,
      currencyOptions,
      roleOptions,
      customerGroupOptions,
      sourceOptions,
      loading,
    };
  }, [departments, designations, countries, currencies, roles, customerGroups, sources, loading]);

  return <FormOptionsContext.Provider value={options}>{children}</FormOptionsContext.Provider>;
}

export function useFormOptions() {
  const ctx = useContext(FormOptionsContext);
  if (!ctx) {
    throw new Error('useFormOptions must be used inside <FormOptionsProvider>');
  }
  return ctx;
}
