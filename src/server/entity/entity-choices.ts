import 'server-only';

import type { AuthSession } from '@/src/server/auth/types';
import { getBackends } from '@/src/server/backend';
import sessionScope from '@/src/portal/derivation/session-scope.json';
import { describeScenarios, type EntityScenario } from '@/src/server/entity/entity-scenarios';
import { logger } from '@/src/server/logger';

export type EntityChoice = {
      /** The entity's RecordKey: its only cross-backend identity (ids differ per backend and are never used). */
      entityRecordKey: string;
      /** Display title for the entity. */
      entityTitle: string;
      /** Which backends report this entity for the user. */
      sources: Array<'core' | 'gd' | 'notification'>;
      /** The enrolment this choice binds (one scenario of one entity); absent when the entity has none. */
      /** the scenarios the company takes part in (the federal backend's ids); the session binds one of them */
      scenarios: EntityScenario[];
};

type RawEntity = { entityRecordKey?: string; entityTitle?: string; localEntityId?: number; scenarios: Array<{ scenarioId: number; permittedActs: number[] }> };

function normalizeEntities(
      input: unknown,
): RawEntity[] {
      const isArray = Array.isArray(input);
      logger.debug('Normalize backend entities', { isArray });
      if (!isArray) return [];
      return input
            .filter(
                  (item): item is Record<string, unknown> =>
                        typeof item === 'object' && item !== null,
            )
            .map((item) => {
                  const rk = item['entityRecordKey'];
                  const localId = item['entityId'];
                  const entityTitle = item['entityTitle'];
                  const scenarios = Array.isArray(item['scenarios']) ? (item['scenarios'] as unknown[]) : [];
                  return {
                        entityRecordKey: typeof rk === 'string' && rk.trim() ? rk : undefined,
                        entityTitle: typeof entityTitle === 'string' ? entityTitle : undefined,
                        localEntityId: typeof localId === 'number' ? localId : undefined,
                        scenarios: scenarios
                              .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null && typeof (x as Record<string, unknown>)['scenarioId'] === 'number')
                              .map((x) => ({ scenarioId: x['scenarioId'] as number, permittedActs: Array.isArray(x['permittedActs']) ? (x['permittedActs'] as unknown[]).filter((a): a is number => typeof a === 'number') : [] })),
                  };
            });
}

type BackendName = 'core' | 'gd' | 'notification';

type BackendEntitySet = {
      backendName: BackendName;
      entities: RawEntity[];
};

type GroupedEntity = { entityRecordKey: string; entityTitle: string; sources: BackendName[]; scenarios: RawEntity['scenarios']; federalEntityId?: number };

/**
 * Group the per-backend entity lists by the entity's RecordKey, its only cross-backend identity (entity ids differ per
 * backend; Hamid, 2026-12-02). A choice's `sources` records which backends reported it; the GD title wins for display.
 * The scenarios are the federal backend's (its scenario ids are the ones the session sends).
 */
function groupByRecordKey(sets: BackendEntitySet[]): GroupedEntity[] {
      const byId = new Map<string, GroupedEntity>();
      const federal: BackendName = sessionScope.backend === 'ntf' ? 'notification' : (sessionScope.backend as BackendName);

      for (const set of sets) {
            for (const entity of set.entities) {
                  if (!entity.entityRecordKey) {
                        logger.warn('Entity without RecordKey skipped', { backendName: set.backendName });
                        continue;
                  }
                  const title = (entity.entityTitle ?? '').trim();
                  const existing = byId.get(entity.entityRecordKey);
                  if (existing) {
                        if (!existing.sources.includes(set.backendName)) {
                              existing.sources.push(set.backendName);
                        }
                        if (title && (set.backendName === 'gd' || !existing.entityTitle)) {
                              existing.entityTitle = title;
                        }
                        if (set.backendName === federal) { existing.scenarios = entity.scenarios; existing.federalEntityId = entity.localEntityId; }
                  } else {
                        byId.set(entity.entityRecordKey, {
                              entityRecordKey: entity.entityRecordKey,
                              entityTitle: title,
                              sources: [set.backendName],
                              scenarios: set.backendName === federal ? entity.scenarios : [],
                              federalEntityId: set.backendName === federal ? entity.localEntityId : undefined,
                        });
                  }
            }
      }

      return Array.from(byId.values()).sort((a, b) =>
            a.entityTitle.localeCompare(b.entityTitle),
      );
}

export async function listEntityChoices(
      session: AuthSession,
): Promise<EntityChoice[]> {
      logger.debug('List entity choices across backends', {
            userRecordKey: session.userRecordKey,
            hasEntityKey: Boolean(session.entityRecordKey),
      });
      const backends = getBackends();

      const results = await Promise.allSettled([
            backends.core.getUserEntities({ session }),
            backends.gd.getUserEntities({ session }),
            backends.notification.getUserEntities({ session }),
      ]);

      logger.debug('Entity choices backend results settled', {
            statuses: results.map((r) => r.status),
      });

      const order: BackendName[] = ['core', 'gd', 'notification'];
      results.forEach((result, index) => {
            const backendName = order[index];
            if (result.status === 'fulfilled') {
                  logger.info('Entity choices backend fulfilled', {
                        backendName,
                        count: Array.isArray(result.value) ? result.value.length : 0,
                  });
                  return;
            }
            logger.warn('Entity choices backend failed', {
                  backendName,
                  reason:
                        result.reason instanceof Error
                              ? result.reason.message
                              : String(result.reason),
            });
      });

      const sets: BackendEntitySet[] = order.map((backendName, index) => ({
            backendName,
            entities: normalizeEntities(
                  results[index].status === 'fulfilled'
                        ? (results[index] as PromiseFulfilledResult<unknown>).value
                        : [],
            ),
      }));

      // one choice per (entity, scenario) enrolment: a session is bound to one scenario of one entity
      const entities = groupByRecordKey(sets);
      // one choice per company; its scenarios to pick from (a session is bound to one scenario of one entity)
      const choices: EntityChoice[] = [];
      for (const e of entities) {
            const scenarios: EntityScenario[] = e.scenarios.length ? await describeScenarios(session, e.entityRecordKey, e.scenarios, e.federalEntityId) : [];
            choices.push({ entityRecordKey: e.entityRecordKey, entityTitle: e.entityTitle, sources: e.sources, scenarios });
      }

      logger.info('Entity choices grouped', {
            choices: choices.map((choice) => ({
                  entityTitle: choice.entityTitle,
                  sources: choice.sources,
                  scenarios: choice.scenarios.map((x) => x.scenarioId),
            })),
      });

      return choices;
}
