import { NextRequest, NextResponse } from 'next/server';

import { getEnv } from '@/src/config/env.server';
import { buildIdpLoginUrl } from '@/src/server/auth/idp';
import {
  applyPortalSessionCookie,
  getOptionalSession,
} from '@/src/server/auth/session';
import type { AuthSession } from '@/src/server/auth/types';
import { listEntityChoices } from '@/src/server/entity/entity-choices';
import { scenarioSessionFields } from '@/src/server/entity/entity-scenarios';
import { logger } from '@/src/server/logger';
import { warmBackendPermissionCache } from '@/src/server/permissions/backend-permissions';
import { hydrateSurfaceCapabilities } from '@/src/server/permissions/surface-capabilities';
import { hydratePortalUserSettings } from '@/src/server/user-settings/backend';

export const dynamic = 'force-dynamic';

function parseSources(raw: string | null): Array<'core' | 'gd' | 'notification'> {
  const hasRaw = Boolean(raw);
  logger.debug('Parse entity sources', { hasRaw });
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(
          (x): x is 'core' | 'gd' | 'notification' =>
            x === 'core' || x === 'gd' || x === 'notification',
        )
      : [];
  } catch (error) {
    logger.error('Parse entity sources failed', {
      reason: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}

/**
 * One scenario of one entity (DOMAIN-VISION §3.6), the entity named by its RecordKey only. The choice must be one of
 * the user's own (the backends' company list): title, sources, scenario and acts come from there, never from the URL.
 * Without a scenario id the entity's only scenario is bound; an unknown entity or scenario binds nothing.
 */
async function bindChoice(session: AuthSession, entityRecordKey: string, scenarioIdRaw: string | null) {
  const company = (await listEntityChoices(session)).find((c) => c.entityRecordKey === entityRecordKey);
  if (!company) return null;
  const wanted = scenarioIdRaw ? Number.parseInt(scenarioIdRaw, 10) : NaN;
  const scenario = Number.isNaN(wanted) ? (company.scenarios.length === 1 ? company.scenarios[0] : undefined) : company.scenarios.find((x) => x.scenarioId === wanted);
  logger.debug('Bind session scenario', { requested: Number.isNaN(wanted) ? null : wanted, scenarios: company.scenarios.length, bound: scenario?.scenarioId ?? null });
  // a session is bound to one scenario: a company with scenarios needs one of them
  if (company.scenarios.length && !scenario) return null;
  return {
    entityRecordKey: company.entityRecordKey,
    entityTitle: company.entityTitle,
    entityBackends: company.sources,
    entityChoices: undefined,
    ...scenarioSessionFields(scenario),
  };
}

export async function GET(request: NextRequest) {
  const session = await getOptionalSession();
  logger.debug('Entity select GET', { hasSession: Boolean(session) });
  if (!session) {
    return NextResponse.redirect(new URL(buildIdpLoginUrl('/entity')), 302);
  }

  const entityRecordKey = request.nextUrl.searchParams.get('entityRecordKey') ?? '';
  const returnUrl = request.nextUrl.searchParams.get('returnUrl') ?? '/entity';

  const safeReturnUrl =
    returnUrl.startsWith('/') && !returnUrl.startsWith('//')
      ? returnUrl
      : '/entity';

  logger.debug('Entity select GET inputs', { hasEntityKey: Boolean(entityRecordKey), safeReturnUrl });

  const bound = entityRecordKey ? await bindChoice(session, entityRecordKey, request.nextUrl.searchParams.get('scenarioId')) : null;
  if (!bound) {
    logger.debug('Decision: invalid entity selection => redirect', {
      safeReturnUrl,
    });
    const { appBaseUrl } = getEnv();
    return NextResponse.redirect(new URL(safeReturnUrl, appBaseUrl), 302);
  }

  const sessionWithEntity = { ...session, ...bound };

  const backendPermissionIds = await warmBackendPermissionCache(
    sessionWithEntity,
    bound.entityBackends,
  );

  const sessionWithPermissions = {
    ...sessionWithEntity,
    backendPermissionIds,
  };

  const sessionWithUserSettings = await hydratePortalUserSettings(
    sessionWithPermissions,
  );

  const surfaceCapabilities = await hydrateSurfaceCapabilities(sessionWithUserSettings);

  const nextSession = {
    ...sessionWithUserSettings,
    surfaceCapabilities,
  };

  const { appBaseUrl } = getEnv();

  const response = NextResponse.redirect(new URL(safeReturnUrl, appBaseUrl), 302);
  applyPortalSessionCookie(response, nextSession, 60 * 60 * 12);
  return response;
}

export async function POST(request: NextRequest) {
  const session = await getOptionalSession();
  logger.debug('Entity select POST', { hasSession: Boolean(session) });

  const form = await request.formData();
  const entityRecordKeyRaw = form.get('entityRecordKey');
  const returnUrlRaw = form.get('returnUrl');
  const scenarioIdRaw = form.get('scenarioId');

  if (!session) {
    return NextResponse.redirect(new URL(buildIdpLoginUrl('/entity')), 302);
  }

  const entityRecordKey = typeof entityRecordKeyRaw === 'string' ? entityRecordKeyRaw : '';
  const returnUrl = typeof returnUrlRaw === 'string' ? returnUrlRaw : '';
  const safeReturnUrl =
    returnUrl.startsWith('/') && !returnUrl.startsWith('//')
      ? returnUrl
      : '/entity';

  const bound = entityRecordKey ? await bindChoice(session, entityRecordKey, typeof scenarioIdRaw === 'string' ? scenarioIdRaw : null) : null;
  if (!bound) {
    logger.debug('Decision: invalid entity selection => redirect', {
      destination: safeReturnUrl,
    });
    const { appBaseUrl } = getEnv();
    return NextResponse.redirect(new URL(safeReturnUrl, appBaseUrl), 302);
  }

  const sessionWithEntity = { ...session, ...bound };

  const backendPermissionIds = await warmBackendPermissionCache(
    sessionWithEntity,
    bound.entityBackends,
  );

  const sessionWithPermissions = {
    ...sessionWithEntity,
    backendPermissionIds,
  };

  const sessionWithUserSettings = await hydratePortalUserSettings(
    sessionWithPermissions,
  );

  const surfaceCapabilities = await hydrateSurfaceCapabilities(sessionWithUserSettings);

  const nextSession = {
    ...sessionWithUserSettings,
    surfaceCapabilities,
  };

  const { appBaseUrl } = getEnv();

  const response = NextResponse.redirect(new URL(safeReturnUrl, appBaseUrl), 302);
  applyPortalSessionCookie(response, nextSession, 60 * 60 * 12);
  return response;
}
