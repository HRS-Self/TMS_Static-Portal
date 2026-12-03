 import type { SurfaceCapabilities } from '@/src/portal/surfaces/types';
 import type { PortalUserSettings } from '@/src/user-settings/contracts';

/** Shape returned by `{IDP}/api/idprequest/resolvetoken`. */
export type IdpResolveTokenResponse = {
      /** echoed by older IdP builds only; the access key is the token the IdP posted to the callback */
      token?: string;
      result?: unknown;
      message?: string;
      issuedTo?: string;
      issuedAt?: string;
      expiry?: string;
      IsEmailVerified?: boolean;
      IsPhoneVerified?: boolean;
      user: {
            RecordKey: string;
            Firstname: string;
            Lastname: string;
      };
};

/** Fields the IDP POSTs back to /api/auth/callback. */
export type IdpCallbackPayload = {
      clientId: string;
      token: string;
      timestamp: string;
      sign: string;
      expiry: string;
};

export type BackendName = 'core' | 'gd' | 'notification';

export type BackendPermissionIds = Partial<Record<BackendName, number[]>>;

/** One entry in the in-memory session store. */
export type AuthSession = {
      userRecordKey: string;
      userId: number;
      backendPermissionIds?: BackendPermissionIds;
      firstName: string;
      lastName: string;
      idpToken: string;
      expiry: string;
      /** Display title for the active entity (from the primary backend). */
      entityTitle?: string;
      /** The session entity's RecordKey: its only cross-backend identity, sent as x-entity-guid on every entity-scoped
       *  call. Entity ids are backend-local and are never used (Hamid, 2026-12-02). */
      entityRecordKey?: string;
      /** Which backends have this entity active. */
      entityBackends?: BackendName[];
      /** Company choices resolved at login — one per (entity, scenario) enrolment; drives the selector modal + header switcher. */
      entityChoices?: Array<{ entityRecordKey: string; entityTitle: string; sources: BackendName[]; scenarios: Array<{ scenarioId: number; scenarioTitle: string; activityClass: number | null; acts: number[]; isClient: boolean }> }>;
      /** The session's one scenario of its one entity (DOMAIN-VISION §3.6): the federal backend's scenario id, sent as
       *  x-scenario-id to that backend only (scenario ids, too, differ per backend and there is no scenario GUID header). */
      scenarioId?: number;
      scenarioTitle?: string;
      /** The scenario's activity class (0 = system administration). */
      activityClass?: number;
      /** The acts the session's entity holds in its scenario. */
      scenarioActs?: number[];
      userSettings?: PortalUserSettings;
      surfaceCapabilities?: SurfaceCapabilities;
      /** SYSTEM ADMIN: the entity holds act 0 in its scenario and the scenario's activity class is 0 (DOMAIN-VISION §3.4,
       *  §3.5). Audit tabs and the relation Set backdoor. Unset = not an admin (fail closed). */
      isSystemAdmin?: boolean;
};
