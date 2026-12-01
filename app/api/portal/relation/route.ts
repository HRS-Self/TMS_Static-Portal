import { NextRequest, NextResponse } from 'next/server';

import type { PortalSurfaceId } from '@/src/portal/chrome/portal-chrom-surface-registry.config';
import relationContracts from '@/src/portal/derivation/s4/spc-relation-contracts.json';
import { getOptionalSession } from '@/src/server/auth/session';
import { executeSurfaceWriter } from '@/src/server/portal/surface-data-writer';
import { resolveSurfaceBackend, toBackendName } from '@/src/server/portal/surface-list-loader';
import { logger } from '@/src/server/logger';

export const dynamic = 'force-dynamic';

type RelationEndpoint = { action?: string; method?: string; path?: string; backend?: string; mode: string; note?: string; invitedActEnum?: number | null; visibilityScope?: string };
type RelationContract = {
  kind: 'bridge' | 'child';
  junctionTable: string;
  parentFk: string | null;
  relatedEntity?: string;
  relatedFk?: string;
  relatedHasRootSurface?: boolean;
  assignableListSource?: string;
  assignableSurfaceKey?: string | null;
  sensitiveLinkage?: boolean;
  assignEndpoint?: RelationEndpoint;
  unassignEndpoint?: RelationEndpoint;
  adminBackdoor?: RelationEndpoint;
};

/**
 * Assign / Unassign a relation family record (the layer-2 picker + the relation grid's row action).
 * Write path (S4-14, PERMIT-WORLD §6): the cell's recipe Assign/Unassign where the evidence has one; for an
 * actor↔actor link without one, the invitation (answered 409 `invitation_required`: the client sends it through
 * /api/portal/invite with kind `relate`); the junction /Set only as the SYSTEM ADMIN backdoor (op `backdoor-*`,
 * after an admin verified a system error). A scoped junction keeps recipe → Set (mode `set` / `set-softdelete`).
 */
export async function POST(request: NextRequest) {
  const session = await getOptionalSession();
  if (!session) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as {
    surfaceId?: string;
    area?: string;
    op?: 'assign' | 'unassign' | 'backdoor-assign' | 'backdoor-unassign';
    parentId?: string | number;
    relatedId?: string | number;
    junctionRowId?: string | number;
  };

  const surfaceId = String(body.surfaceId ?? '') as PortalSurfaceId;
  const contract = (relationContracts as Record<string, RelationContract>)[`${surfaceId}::${body.area}`];
  if (!contract || contract.kind !== 'bridge' || !contract.parentFk || !contract.relatedFk) {
    return NextResponse.json({ error: 'no_relation', surfaceId, area: body.area }, { status: 404 });
  }
  const backdoor = body.op === 'backdoor-assign' || body.op === 'backdoor-unassign';
  const op = body.op === 'unassign' || body.op === 'backdoor-unassign' ? 'unassign' : 'assign';

  if (backdoor && (!contract.adminBackdoor || !session.isSystemAdmin)) {
    return NextResponse.json({ error: 'forbidden', message: 'The Set backdoor is for a SYSTEM ADMIN who verified a system error.' }, { status: 403 });
  }
  const endpoint = backdoor
    ? { ...contract.adminBackdoor!, mode: op === 'unassign' ? 'set-softdelete' : 'set' }
    : op === 'assign' ? contract.assignEndpoint : contract.unassignEndpoint;
  if (!backdoor && endpoint?.mode === 'invite') {
    return NextResponse.json(
      { error: 'invitation_required', message: 'This link is created on approval of an invitation.', invite: { area: body.area, requesteeActEnum: endpoint.invitedActEnum ?? null } },
      { status: 409 },
    );
  }
  if (!endpoint || endpoint.mode === 'PLACEHOLDER' || !endpoint.path) {
    return NextResponse.json({ error: 'no_endpoint', message: endpoint?.note ?? 'no endpoint for this relation' }, { status: 501 });
  }

  // capability projection (defense-in-depth; the backend is the real gate)
  const snapshot = session.surfaceCapabilities?.[surfaceId];
  const capFlag = op === 'assign' ? 'canCreate' : 'canUpdate';
  if (snapshot && snapshot[capFlag] === false) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const pk = contract.parentFk;
  const rk = contract.relatedFk;
  let payload: Record<string, unknown>;
  if (op === 'assign') {
    payload = { [pk]: body.parentId, [rk]: body.relatedId };
  } else if (endpoint.mode === 'set-softdelete') {
    payload = body.junctionRowId != null
      ? { Id: body.junctionRowId, RecordDeleted: true }
      : { [pk]: body.parentId, [rk]: body.relatedId, RecordDeleted: true };
  } else {
    payload = { [pk]: body.parentId, [rk]: body.relatedId };
  }

  // the junction is written in its own write home (S4: the endpoint carries it), not always the surface's backend
  const backend = endpoint.backend ? toBackendName(endpoint.backend) : resolveSurfaceBackend(surfaceId);
  try {
    const result = await executeSurfaceWriter<unknown>({
      session,
      writer: { surfaceId, buttonId: op, backend, method: 'POST', path: endpoint.path, includeEntityId: true },
      body: JSON.stringify(payload),
      contentType: 'application/json',
    });
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error('Relation write failed', { surfaceId, area: body.area, op, reason: message });
    return NextResponse.json({ error: 'relation_failed', message }, { status: 502 });
  }
}
