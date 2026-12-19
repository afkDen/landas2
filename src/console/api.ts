import { api } from '../account/api';
import type { Geometry } from 'geojson';

/** What the console API returns (server/console). No field here can name or point to a person. */
export type Stage = 'open' | 'scheduled' | 'checking' | 'still_there' | 'resolved';
export type Area = { code: string; name: string; level: string; demo: boolean; parent: string | null; mapped: boolean };
export type Cell = {
  id: string;
  bounds: [number, number, number, number];
  people: number;
  level: 1 | 2 | 3;
  top: string;
  place: string | null;
};
export type Barrier = {
  id: string;
  hazard: string;
  place: string | null;
  lon: number;
  lat: number;
  confirmedOn: string | null;
  stage: Stage;
  note: string | null;
  photo: string | null;
};
export type AreaView = {
  area: { code: string; name: string; demo: boolean; mapped: boolean; box: [number, number, number, number] | null; outline: Geometry | null };
  since: string;
  until: string;
  cells: Cell[];
  hidden: number;
  barriers: Barrier[];
};
export type AreaList = { areas: Area[]; minPeople: number; categories: string[] };

export const getAreas = () => api<AreaList>('GET', '/api/console/areas');
export const getArea = (code: string, category: string) =>
  api<AreaView>('GET', `/api/console/areas/${encodeURIComponent(code)}${category === 'all' ? '' : `?category=${encodeURIComponent(category)}`}`);
export const repair = (id: string, action: 'schedule' | 'done', note?: string) =>
  api<{ ok: true }>('POST', '/api/console/repairs', { id, action, ...(note ? { note } : {}) });

/** Downloads an export through fetch, so a refusal shows as a plain message instead of a page of JSON. */
export async function downloadExport(code: string, kind: 'csv' | 'pdf'): Promise<boolean> {
  const res = await fetch(`/api/console/areas/${encodeURIComponent(code)}/export.${kind}`, {
    credentials: 'same-origin',
    cache: 'no-store',
  }).catch(() => null);
  if (!res?.ok) return false;
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? `landas-evidence.${kind}`;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

// Admin
export type Grant = { handle: string; role: string; psgcCode: string | null; area: string | null; demo: boolean };
export type AdminArea = { code: string; name: string; level: string; demo: boolean; mapped: boolean; parent: string | null };
export type AuditEntry = { id: string; actor_id: string | null; role: string | null; action: string; target: string | null; at: string };
export const getGrants = () => api<{ grants: Grant[] }>('GET', '/api/admin/roles');
export const findAreas = (q: string) => api<{ areas: AdminArea[] }>('GET', `/api/admin/jurisdictions?q=${encodeURIComponent(q)}`);
export const getAudit = (before?: string) =>
  api<{ entries: AuditEntry[]; chainIntact: boolean }>('GET', `/api/admin/audit-log${before ? `?before=${before}` : ''}`);
export const changeGrant = (method: 'POST' | 'DELETE', body: { handle: string; role: string; psgcCode: string | null }) =>
  api<{ ok: true }>(method, '/api/admin/roles', body);
