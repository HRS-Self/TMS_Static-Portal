import 'server-only';

import sessionScope from '@/src/portal/derivation/session-scope.json';
import type { AuthSession } from '@/src/server/auth/types';
import { fetchBackendGatewayList } from '@/src/server/backend/data-gateway';
import { logger } from '@/src/server/logger';
import { toBackendName } from '@/src/server/portal/surface-list-loader';

/**
 * One scenario of one entity per session (DOMAIN-VISION §3.6). Where the scenario table lives (the federal backend)
 * and its class / label columns are generated (S6 `session-scope.json`), not written here.
 */
export type EntityScenario = {
  scenarioId: number;
  scenarioTitle: string;
  activityClass: number | null;
  /** the acts the entity holds in this scenario (act 0 = the scenario's administrator, DOMAIN-VISION §3.4) */
  acts: number[];
  /** the entity is this scenario's client (tenant): the "Main Account" */
  isClient: boolean;
};

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v)) ? Number(v) : null);

/**
 * The entity's scenarios as the federal backend's company list reports them (`aaa.user-entity-profile-check`:
 * scenarios with the acts each enrolment permits), with each scenario's title and activity class read from the
 * scenario table there. The entity is named by its RecordKey (x-entity-guid); scenario ids are the federal backend's.
 */
export async function describeScenarios(
  session: AuthSession,
  entityRecordKey: string,
  scenarios: Array<{ scenarioId: number; permittedActs: number[] }>,
  /** the entity's id in the federal backend, compared there with the scenario's client column — never sent */
  federalEntityId?: number,
): Promise<EntityScenario[]> {
  const s = sessionScope;
  const backend = toBackendName(s.backend);
  const asEntity: AuthSession = { ...session, entityRecordKey, scenarioId: undefined };
  const out: EntityScenario[] = [];
  for (const sc of scenarios) {
    let row: Row | undefined;
    try {
      const res = await fetchBackendGatewayList<Row>(asEntity, backend, {
        dataSourceType: 'table', dataSourceValue: s.scenario.table,
        filter: { [s.scenario.key]: { eq: sc.scenarioId } }, page: 1, size: 1,
      });
      row = res.list[0];
    } catch (error) {
      logger.warn('Scenario read failed', { scenarioId: sc.scenarioId, reason: error instanceof Error ? error.message : String(error) });
    }
    const label = row && s.scenario.labelCol ? row[s.scenario.labelCol] : null;
    out.push({
      scenarioId: sc.scenarioId,
      scenarioTitle: typeof label === 'string' && label.trim() ? label.trim() : `Scenario ${sc.scenarioId}`,
      activityClass: row ? num(row[s.scenario.classCol]) : null,
      acts: [...new Set(sc.permittedActs)].sort((a, b) => a - b),
      isClient: Boolean(row && s.scenario.clientCol && federalEntityId != null && num(row[s.scenario.clientCol]) === federalEntityId),
    });
  }
  return out.sort((a, b) => a.scenarioId - b.scenarioId);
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
