import 'server-only';

import sessionScope from '@/src/portal/derivation/session-scope.json';
import type { AuthSession } from '@/src/server/auth/types';
import { fetchBackendGatewayList } from '@/src/server/backend/data-gateway';
import { logger } from '@/src/server/logger';
import { toBackendName } from '@/src/server/portal/surface-list-loader';

/**
 * One scenario of one entity per session (DOMAIN-VISION §3.6). An entity's enrolments are its rows of the enrolment
 * table in the federal backend; each names a scenario and an act the entity holds there. Where to read them is
 * generated (S6 `session-scope.json`), not written here.
 */
export type EntityScenario = {
  scenarioId: number;
  scenarioTitle: string;
  activityClass: number | null;
  /** the acts the entity holds in this scenario (act 0 = the scenario's administrator, DOMAIN-VISION §3.4) */
  acts: number[];
};

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v)) ? Number(v) : null);

export async function listEntityScenarios(session: AuthSession, entityId: number): Promise<EntityScenario[]> {
  const s = sessionScope;
  const backend = toBackendName(s.backend);
  // the enrolment read runs as the entity (x-entity-id), with no scenario yet: AALVA then covers all its scenarios
  const asEntity: AuthSession = { ...session, entityId, scenarioId: undefined };
  try {
    const enr = await fetchBackendGatewayList<Row>(asEntity, backend, {
      dataSourceType: 'table', dataSourceValue: s.enrolment.table,
      filter: { [s.enrolment.entityCol]: { eq: entityId } }, page: 1, size: 200,
    });
    const acts = new Map<number, Set<number>>();
    for (const r of enr.list) {
      const sc = num(r[s.enrolment.scenarioCol]);
      const act = num(r[s.enrolment.actCol]);
      if (sc == null || act == null) continue;
      (acts.get(sc) ?? acts.set(sc, new Set()).get(sc)!).add(act);
    }
    const out: EntityScenario[] = [];
    for (const [scenarioId, set] of acts) {
      const sc = await fetchBackendGatewayList<Row>(asEntity, backend, {
        dataSourceType: 'table', dataSourceValue: s.scenario.table,
        filter: { [s.scenario.key]: { eq: scenarioId } }, page: 1, size: 1,
      });
      const row = sc.list[0];
      const label = row && s.scenario.labelCol ? row[s.scenario.labelCol] : null;
      out.push({
        scenarioId,
        scenarioTitle: typeof label === 'string' && label.trim() ? label.trim() : `Scenario ${scenarioId}`,
        activityClass: row ? num(row[s.scenario.classCol]) : null,
        acts: [...set].sort((a, b) => a - b),
      });
    }
    return out.sort((a, b) => a.scenarioId - b.scenarioId);
  } catch (error) {
    logger.warn('Entity scenarios read failed', { entityId, reason: error instanceof Error ? error.message : String(error) });
    return [];
  }
}

/** SYSTEM ADMIN: act 0 in a scenario of activity class 0 (DOMAIN-VISION §3.4 "Act 0", §3.5). */
export function isSystemAdminIn(scenario: EntityScenario | undefined): boolean {
  return Boolean(scenario && scenario.activityClass === sessionScope.systemActivityClass && scenario.acts.includes(sessionScope.systemAct));
}

/** The session's scenario fields for a chosen enrolment (or cleared when there is none). */
export function scenarioSessionFields(scenario: EntityScenario | undefined): Pick<AuthSession, 'scenarioId' | 'scenarioTitle' | 'activityClass' | 'scenarioActs' | 'isSystemAdmin'> {
  return {
    scenarioId: scenario?.scenarioId,
    scenarioTitle: scenario?.scenarioTitle,
    activityClass: scenario?.activityClass ?? undefined,
    scenarioActs: scenario?.acts,
    isSystemAdmin: isSystemAdminIn(scenario),
  };
}
