import 'server-only';

import ledger from '@/src/portal/evidence/apis/api-id-ledger.json';
import { getEnv } from '@/src/config/env.server';
import type { BackendName } from '@/src/server/auth/types';
import { BackendApiError } from '@/src/server/errors';
import { buildBasicAuthorizationHeaders } from '@/src/server/backend/request-headers';
import { logger } from '@/src/server/logger';

/**
 * Boot-time API registry: each backend's live `/api/info/Get` (Basic client auth, no login), loaded once when the
 * server starts (instrumentation.ts) and retried on first use when a backend was down.
 *
 * API ids never change (Hamid, 2026-12-03): the first three digits are the endpoint (backend) id, the rest the same
 * for the same API in every backend. The portal was derived on the ids in S1's ledger
 * (`evidence/apis/api-id-ledger.json`), so an endpoint is resolved by its id: the route the backend serves under that
 * id now. An id the backend no longer serves is refused with a clear error, never guessed from the path.
 */

type BackendApis = { byId: Map<string, string>; loadedAt: number | null; error: string | null };
type Registry = { backends: Partial<Record<BackendName, BackendApis>>; loading: Promise<void> | null };

const LEDGER_SOURCE: Record<BackendName, string> = { gd: 'gd', core: 'core', notification: 'ntf' };
const BACKENDS: BackendName[] = ['gd', 'core', 'notification'];
const RETRY_MS = 60_000;
const FETCH_MS = 8_000;

const ledgerSources = (ledger as { sources?: Record<string, Record<string, string>> }).sources ?? {};
const globalRegistry = globalThis as typeof globalThis & { __portalApiRegistry?: Registry };
const registry: Registry = (globalRegistry.__portalApiRegistry ??= { backends: {}, loading: null });

const routeOf = (url: string) => url.replace(/^\/api\/[^/]+\//, '').replace(/^\//, '');

function baseUrl(backend: BackendName): string {
  const env = getEnv();
  if (backend === 'gd') return env.gdBackendBaseUrl;
  if (backend === 'core') return env.coreBackendBaseUrl;
  return env.notificationBackendBaseUrl;
}

async function loadBackend(backend: BackendName): Promise<void> {
  const url = `${baseUrl(backend).replace(/\/$/, '')}/api/info/Get`;
  try {
    const res = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json', ...buildBasicAuthorizationHeaders() }, signal: AbortSignal.timeout(FETCH_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { list?: { id?: number | string; url?: string }[] };
    const byId = new Map<string, string>();
    for (const e of body.list ?? []) if (e.id != null && e.url) byId.set(String(e.id), e.url);
    registry.backends[backend] = { byId, loadedAt: Date.now(), error: null };

    // what moved since the portal was derived: a ledger id not served, or served for another route
    const book = ledgerSources[LEDGER_SOURCE[backend]] ?? {};
    const moved = Object.entries(book).filter(([route, id]) => byId.has(id) ? routeOf(byId.get(id) as string) !== route : true);
    logger.info('API registry loaded', { backend, apis: byId.size, ledgerRoutes: Object.keys(book).length, notServedOrMoved: moved.length });
    if (moved.length) logger.warn('API ids the portal was derived on are not served as derived', { backend, sample: moved.slice(0, 10).map(([route, id]) => `${route}=${id}`) });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    registry.backends[backend] = { byId: registry.backends[backend]?.byId ?? new Map(), loadedAt: registry.backends[backend]?.loadedAt ?? null, error: `${message} @ ${Date.now()}` };
    logger.error('API registry load failed', { backend, url, error: message });
  }
}

/** Load every backend's API list (instrumentation.ts calls this once at server start). Never throws. */
export async function loadApiRegistry(): Promise<void> {
  registry.loading ??= Promise.all(BACKENDS.map(loadBackend)).then(() => undefined).finally(() => { registry.loading = null; });
  await registry.loading;
}

async function ensureLoaded(backend: BackendName): Promise<BackendApis | undefined> {
  const b = registry.backends[backend];
  const failedAt = b?.error ? Number(b.error.split('@ ').pop()) : null;
  if (!b || (b.loadedAt === null && failedAt !== null && Date.now() - failedAt > RETRY_MS)) await loadBackend(backend);
  return registry.backends[backend];
}

/**
 * The live path of a derived endpoint, resolved by its ledger id. A path not in the ledger is returned unchanged
 * (logged); an id the backend no longer serves is a 502 naming the id, so the operator sees the id rule broke.
 */
export async function resolveApiPath(backend: BackendName, path: string): Promise<string> {
  const route = routeOf(path);
  const id = ledgerSources[LEDGER_SOURCE[backend]]?.[route];
  if (!id) {
    logger.warn('Endpoint not in the API id ledger: called by path', { backend, path });
    return path;
  }
  const apis = await ensureLoaded(backend);
  if (!apis?.loadedAt) {
    logger.warn('API registry unavailable: called by the derived path', { backend, path, id, error: apis?.error ?? null });
    return path;
  }
  const live = apis.byId.get(id);
  if (!live) throw new BackendApiError(`API ${id} (${route}) is not served by ${backend}: API ids must not change`, 502, backend);
  if (routeOf(live) !== route) logger.warn('API id now serves another route', { backend, id, derived: route, live: routeOf(live) });
  return live;
}

/** Snapshot for diagnostics. */
export function apiRegistryStatus(): Record<string, { apis: number; loadedAt: number | null; error: string | null }> {
  return Object.fromEntries(Object.entries(registry.backends).map(([k, v]) => [k, { apis: v?.byId.size ?? 0, loadedAt: v?.loadedAt ?? null, error: v?.error ?? null }]));
}
