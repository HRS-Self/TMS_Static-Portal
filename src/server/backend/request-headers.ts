import 'server-only';

import { getEnv } from '@/src/config/env.server';
import type { AuthSession, BackendName } from '@/src/server/auth/types';
import { logger } from '@/src/server/logger';
import sessionScope from '@/src/portal/derivation/session-scope.json';

/** the federal backend (S6 session scope), as the runtime names backends */
const federalBackend: BackendName = sessionScope.backend === 'ntf' ? 'notification' : (sessionScope.backend as BackendName);

function basicAuthorization(): string {
  const env = getEnv();
  return `Basic ${Buffer.from(`${env.myClientId}:${env.myClientSecret}`, 'utf8').toString('base64')}`;
}

export function buildBasicAuthorizationHeaders(): Record<string, string> {
  return { Authorization: basicAuthorization() };
}

/**
 * The single session entity id. Entities are GD-master, replicated to Core/NTF with the
 * SAME id, so one id is valid for every backend (no per-backend map).
 */
/** The session entity's RecordKey (sent as x-entity-guid); entity ids are backend-local and never sent. */
export function getEntityKey(session: AuthSession): string | undefined {
  return typeof session.entityRecordKey === 'string' && session.entityRecordKey.trim() !== ''
    ? session.entityRecordKey
    : undefined;
}

/**
 * Headers for a backend/gateway call. Auth model (2026-06-17, see
 * docs memory auth-entity-resolution-flow): always Basic client auth + `x-access-key`
 * (the user's IDP token — the ONLY identity mode; legacy `x-user-id`/`x-user-guid` are
 * retired). `x-entity-guid` carries the session entity's RecordKey on every call unless the
 * endpoint opts out (entity-agnostic APIs; IDP never needs it); never `x-entity-id` (ids differ per backend).
 */
export function buildBackendRequestHeaders({
  backend,
  session,
  includeEntityId = true,
}: {
  backend?: BackendName;
  session: AuthSession;
  includeEntityId?: boolean;
}): Record<string, string> {
  const headers: Record<string, string> = { ...buildBasicAuthorizationHeaders() };
  if (session.idpToken) headers['x-access-key'] = session.idpToken;
  // The backend `aaa` guard requires a user-identity header on Basic endpoints (requiredHeaders
  // includes 'x-user-id'; the guard accepts EITHER x-user-id or x-user-guid). The IDP gives us
  // only the user's RecordKey (GUID) — no numeric id — and the guard resolves the local user by
  // guid, matching the same RecordKey x-access-key carries. So send x-user-guid (never x-user-id:0).
  if (session.userRecordKey) headers['x-user-guid'] = session.userRecordKey;

  // the entity by its RecordKey only (AAA: x-entity-guid and x-entity-id are one header; ids differ per backend)
  const entityKey = includeEntityId ? getEntityKey(session) : undefined;
  if (entityKey) headers['x-entity-guid'] = entityKey;
  // one scenario of one entity: the scenario id is the federal backend's own, so it narrows calls to that backend only
  if (entityKey && backend && backend === federalBackend && typeof session.scenarioId === 'number' && session.scenarioId > 0) {
    headers[sessionScope.scenarioHeader] = String(session.scenarioId);
  }

  logger.debug('Build backend request headers', {
    hasAccessKey: Boolean(session.idpToken),
    includeEntityId,
    hasEntityKey: Boolean(entityKey),
  });
  return headers;
}
