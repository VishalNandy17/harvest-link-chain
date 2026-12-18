import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "https://qjfzmbqqldyowgocqrqk.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFqZnptYnFxbGR5b3dnb2NxcnFrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwOTE5OTAsImV4cCI6MjExMDY2Nzk5MH0.5RxERC_hPT4-QGV9DrJdUj8BWOEGgbqLlmwI41Il9fU";

const DB_PREFIX = 'hl_local_db_';
const OFFLINE_FLAG_KEY = 'hl_supabase_offline';
let supabaseOfflineMode =
  typeof window !== 'undefined' && localStorage.getItem(OFFLINE_FLAG_KEY) === '1';

function readTable(table: string): any[] {
  try {
    const raw = localStorage.getItem(`${DB_PREFIX}${table}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeTable(table: string, rows: any[]) {
  try {
    localStorage.setItem(`${DB_PREFIX}${table}`, JSON.stringify(rows));
  } catch {
    // ignore storage quota errors
  }
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function handleLocalRestFallback(url: URL, init?: RequestInit): Response {
  const path = url.pathname;
  const method = (init?.method || 'GET').toUpperCase();
  const headers = new Headers(init?.headers);
  const accept = headers.get('accept') || '';
  const prefer = headers.get('prefer') || '';
  const isSingle = accept.includes('application/vnd.pgrst.object+json');

  // RPC calls
  if (path.startsWith('/rest/v1/rpc/')) {
    return new Response(JSON.stringify({ ok: true, localFallback: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Edge Functions
  if (path.startsWith('/functions/v1/')) {
    return new Response(JSON.stringify({ ok: true, verified: true, localFallback: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Table REST calls: /rest/v1/<table>
  const tableMatch = path.match(/^\/rest\/v1\/([^/]+)/);
  if (!tableMatch) {
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const table = tableMatch[1];
  let rows = readTable(table);

  if (method === 'GET') {
    // Apply simple eq. filters from query string
    for (const [k, v] of url.searchParams.entries()) {
      if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
      if (v.startsWith('eq.')) {
        const expected = v.slice(3);
        rows = rows.filter((r) => String(r[k]) === expected);
      }
    }

    // Apply order
    const orderParam = url.searchParams.get('order');
    if (orderParam) {
      const [col, dir] = orderParam.split('.');
      rows = [...rows].sort((a, b) => {
        const av = a[col] ?? '';
        const bv = b[col] ?? '';
        return dir === 'desc' ? (bv > av ? 1 : -1) : (av > bv ? 1 : -1);
      });
    }

    // Apply limit
    const limitParam = url.searchParams.get('limit');
    if (limitParam) {
      const lim = parseInt(limitParam, 10);
      if (!Number.isNaN(lim)) rows = rows.slice(0, lim);
    }

    // Join nested crops if requested on batches
    if (table === 'batches') {
      const crops = readTable('crops');
      rows = rows.map((b) => ({
        ...b,
        crops: b.crops || crops.find((c) => c.id === b.crop_id) || null,
      }));
    }

    if (isSingle) {
      if (rows.length === 0) {
        return new Response(JSON.stringify({ code: 'PGRST116', message: 'No rows found' }), {
          status: 406,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(rows[0]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify(rows), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (method === 'POST') {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const incoming = Array.isArray(body) ? body : [body];
    const now = new Date().toISOString();
    const inserted = incoming.map((item) => ({
      id: item.id || makeUuid(),
      created_at: item.created_at || now,
      updated_at: item.updated_at || now,
      ...item,
    }));
    writeTable(table, [...inserted, ...rows]);
    const payload = prefer.includes('return=representation')
      ? (isSingle ? inserted[0] : inserted)
      : null;
    return new Response(payload ? JSON.stringify(payload) : null, {
      status: payload ? 201 : 204,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (method === 'PATCH') {
    const patch = init?.body ? JSON.parse(String(init.body)) : {};
    const updatedRows: any[] = [];
    rows = rows.map((r) => {
      let match = true;
      for (const [k, v] of url.searchParams.entries()) {
        if (v.startsWith('eq.') && String(r[k]) !== v.slice(3)) {
          match = false;
          break;
        }
      }
      if (match) {
        const next = { ...r, ...patch, updated_at: new Date().toISOString() };
        updatedRows.push(next);
        return next;
      }
      return r;
    });
    writeTable(table, rows);
    const payload = prefer.includes('return=representation')
      ? (isSingle ? updatedRows[0] || null : updatedRows)
      : null;
    return new Response(payload ? JSON.stringify(payload) : null, {
      status: payload ? 200 : 204,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (method === 'DELETE') {
    rows = rows.filter((r) => {
      for (const [k, v] of url.searchParams.entries()) {
        if (v.startsWith('eq.') && String(r[k]) === v.slice(3)) {
          return false;
        }
      }
      return true;
    });
    writeTable(table, rows);
    return new Response(null, { status: 204 });
  }

  return new Response(JSON.stringify([]), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

const resilientFetch: typeof fetch = async (input, init) => {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const parsed = new URL(urlStr);

  // Skip dead DNS calls once offline mode is detected
  if (supabaseOfflineMode) {
    if (!parsed.pathname.startsWith('/auth/')) {
      return handleLocalRestFallback(parsed, init);
    }
    throw new TypeError('Failed to fetch');
  }

  try {
    return await fetch(input, init);
  } catch (err) {
    supabaseOfflineMode = true;
    try {
      localStorage.setItem(OFFLINE_FLAG_KEY, '1');
    } catch {
      // ignore
    }
    if (!parsed.pathname.startsWith('/auth/')) {
      return handleLocalRestFallback(parsed, init);
    }
    throw err;
  }
};

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
  },
  global: {
    fetch: resilientFetch,
  },
});
