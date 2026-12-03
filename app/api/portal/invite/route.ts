import { NextRequest, NextResponse } from 'next/server';

import relationContracts from '@/src/portal/derivation/s4/spc-relation-contracts.json';
import requestTypes from '@/src/portal/derivation/request-types.overlay.json';
import { getOptionalSession } from '@/src/server/auth/session';
import { executeSurfaceWriter } from '@/src/server/portal/surface-data-writer';
import { toBackendName } from '@/src/server/portal/surface-list-loader';
import { logger } from '@/src/server/logger';

export const dynamic = 'force-dynamic';

// Governed entrance & sensitive linkage go through a REQUEST (H_RequestBases/Set), never a direct
// create/link (invite policy Rules 1/2/5). `kind:'invite'` = invite a Layer-1 user (e.g. a Driver);
// `kind:'link'` = request to link a user to an entity/role/actor. The RequestType int is domain
// config (request-types.overlay.json); when unset we refuse honestly (Rule 7) rather than submit a
// mis-typed request.
const REQUEST_BASES_PATH = '/api/v5-m1/request-bases/Set';

export async function POST(request: NextRequest) {
  const session = await getOptionalSession();
  if (!session) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as {
    kind?: 'invite' | 'link' | 'relate';
    surfaceId?: string;
    area?: string;
    invitee?: Record<string, unknown>;
    parentId?: string | number;
    relatedId?: string | number;
    /** relate: the invitation recipe's own fields (GD actor-onboarding.invite request DTO) */
    scenarioId?: number;
    requesterActEnum?: number;
    userId?: number;
    email?: string;
    scheduleId?: number;
    wholeWindow?: boolean;
    expiryUtc?: string;
  };

  // S4-14 relate: an actor↔actor link is created on approval of an invitation (PERMIT-WORLD §6). The relation
  // contract names the recipe endpoint and the invitee's act (the other end's); the inviter acts in its own act.
  if (body.kind === 'relate') {
    type Ep = { path?: string; backend?: string; mode: string; invitedActEnum?: number | null };
    const rc = (relationContracts as Record<string, { assignEndpoint?: Ep }>)[`${body.surfaceId}::${body.area}`];
    const ep = rc?.assignEndpoint;
    if (!ep || ep.mode !== 'invite' || !ep.path || ep.invitedActEnum == null) {
      return NextResponse.json({ error: 'no_invitation', message: 'This relation is not created through an invitation.' }, { status: 404 });
    }
    if (body.scenarioId == null || (body.userId == null && !body.email)) {
      return NextResponse.json({ error: 'bad_request', message: 'scenarioId and the invitee (userId and/or email) are required.' }, { status: 400 });
    }
    const payload = {
      requesteeActEnum: ep.invitedActEnum,
      scenarioId: body.scenarioId,
      ...(body.requesterActEnum != null ? { requesterActEnum: body.requesterActEnum } : {}),
      ...(body.userId != null ? { userId: body.userId } : {}),
      ...(body.email ? { email: body.email } : {}),
      ...(body.scheduleId != null ? { scheduleId: body.scheduleId } : {}),
      ...(body.wholeWindow != null ? { wholeWindow: body.wholeWindow } : {}),
      ...(body.expiryUtc ? { expiryUtc: body.expiryUtc } : {}),
    };
    try {
      const result = await executeSurfaceWriter<unknown>({
        session,
        writer: { surfaceId: body.surfaceId ?? 'relate', buttonId: 'relate', backend: toBackendName(ep.backend ?? 'gd'), method: 'POST', path: ep.path, includeEntityId: true },
        body: JSON.stringify(payload),
        contentType: 'application/json',
      });
      return NextResponse.json({ ok: true, result });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error('Relate invitation failed', { surfaceId: body.surfaceId, area: body.area, reason: message });
      return NextResponse.json({ error: 'request_failed', message }, { status: 502 });
    }
  }

  const kind = body.kind === 'link' ? 'link' : 'invite';
  const cfgKey = kind === 'link' ? 'sensitiveLink' : 'inviteUser';
  const requestType = (requestTypes as unknown as Record<string, number | null>)[cfgKey];
  if (requestType == null) {
    return NextResponse.json(
      {
        error: 'not_configured',
        message: `RequestType for "${cfgKey}" is not configured. Set the H_RequestBases.RequestType int in src/portal/derivation/request-types.overlay.json (invite policy Rule 7 — we do not submit a mis-typed request).`,
      },
      { status: 501 },
    );
  }

  const payload = {
    RequesterUserId: session.userId,
    // the requester's entity reaches the backend as x-entity-guid (entity ids are backend-local; never sent)
    RequestType: requestType,
    MetaData: JSON.stringify({
      kind,
      surfaceId: body.surfaceId,
      area: body.area,
      invitee: body.invitee,
      parentId: body.parentId,
      relatedId: body.relatedId,
    }),
  };

  try {
    const result = await executeSurfaceWriter<unknown>({
      session,
      writer: { surfaceId: body.surfaceId ?? 'request', buttonId: kind, backend: 'gd', method: 'POST', path: REQUEST_BASES_PATH, includeEntityId: true },
      body: JSON.stringify(payload),
      contentType: 'application/json',
    });
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error('Invite/request failed', { kind, reason: message });
    return NextResponse.json({ error: 'request_failed', message }, { status: 502 });
  }
}
