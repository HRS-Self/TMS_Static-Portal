import 'server-only';

import { redirect } from 'next/navigation';

import type { AuthSession } from '@/src/server/auth/types';
import { listEntityChoices } from '@/src/server/entity/entity-choices';
import { logger } from '@/src/server/logger';

export function hasActiveEntity(
  session: Pick<AuthSession, 'entityRecordKey' | 'entityTitle' | 'entityBackends'>,
): boolean {
  return Boolean(
    typeof session.entityRecordKey === 'string' &&
      session.entityRecordKey.trim() !== '' &&
      session.entityTitle &&
      session.entityBackends?.length,
  );
}

export async function ensureEntityScope(
  session: AuthSession,
  returnUrl: string,
): Promise<void> {
  const needsEntity = !hasActiveEntity(session);

  logger.debug('Ensure entity scope', {
    returnUrl,
    needsEntity,
    hasEntityKey: Boolean(session.entityRecordKey),
    hasEntityTitle: Boolean(session.entityTitle),
    hasEntityBackends: Boolean(session.entityBackends?.length),
  });

  if (!needsEntity) {
    return;
  }

  const choices = await listEntityChoices(session);

  logger.debug('Entity choices loaded', {
    returnUrl,
    choicesCount: choices.length,
  });

  if (choices.length === 1 && choices[0].scenarios.length <= 1) {
    const only = choices[0];
    const params = new URLSearchParams();
    params.set('entityRecordKey', only.entityRecordKey);
    params.set('entityTitle', only.entityTitle);
    params.set('sources', JSON.stringify(only.sources));
    if (only.scenarios.length === 1) params.set('scenarioId', String(only.scenarios[0].scenarioId));
    params.set('returnUrl', returnUrl);
    redirect(`/api/entity/select?${params.toString()}`);
  }

  const params = new URLSearchParams();
  params.set('returnUrl', returnUrl);
  redirect(`/entity?${params.toString()}`);
}
