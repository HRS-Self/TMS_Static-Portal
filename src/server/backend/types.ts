import type { AuthSession } from "@/src/server/auth/types";

export type BackendContext = {
  session: AuthSession;
};

export type BackendUserEntityDto = {
  userId?: number;
  /** backend-local; never used by the portal (ids differ per backend) */
  entityId?: number;
  entityTitle: string;
  /** the entity's RecordKey: the one cross-backend identity, sent as x-entity-guid */
  entityRecordKey?: string;
  /** the scenarios the entity is enrolled in here, with the acts its enrolment permits (backend-local scenario ids) */
  scenarios?: Array<{ scenarioId: number; permittedActs: number[] }>;
};

export type BackendProfileDto = {
  id?: string;
  name?: string;
  email?: string;
  [key: string]: unknown;
};

export interface BackendAdapter {
  getProfile(context: BackendContext): Promise<BackendProfileDto>;
  getUserEntities(context: BackendContext): Promise<BackendUserEntityDto[]>;
}

export interface Backends {
  gd: BackendAdapter;
  core: BackendAdapter;
  notification: BackendAdapter;
}
