"use client";

import { TMSButton, TMSModal, TMSSelect } from "@conitdev/tms-ui-kit";
import { useEffect, useRef, useState } from "react";


/** One company (by its RecordKey) and the scenarios it takes part in; the session binds one scenario of it. */
export type CompanyChoice = {
  /** the entity's RecordKey: its only cross-backend identity */
  entityRecordKey: string;
  entityTitle: string;
  sources: string[];
  scenarios: Array<{ scenarioId: number; scenarioTitle: string; isClient: boolean }>;
};

/** The header switcher's key for one company in one scenario. */
export const companyChoiceKey = (c: { entityRecordKey: string; scenarioId?: number }): string => `${c.entityRecordKey}:${c.scenarioId ?? ""}`;

const CHIP_CLASS =
  "tms-governed-surface-muted tms-governed-radius-control tms-governed-padding-sm tms-governed-type-caption tms-governed-font-label tms-governed-text-secondary uppercase";

/** A scenario's label in the picker: "Main Account" for the scenario the company owns (its client), else its title. */
export const scenarioLabel = (sc: { scenarioTitle: string; isClient: boolean }): string => (sc.isClient ? "Main Account" : sc.scenarioTitle);

/**
 * One company row: the scenario dropdown beside Select, preselected with the only scenario (then not expandable) or
 * the company's own ("Main Account"); Select stays disabled until a scenario is chosen. No scenario: no dropdown, Select disabled (a session is one scenario of one entity).
 */
function CompanyRow({ choice, returnUrl, formRef }: { choice: CompanyChoice; returnUrl: string; formRef?: React.Ref<HTMLFormElement> }) {
  // preselected: the only scenario, else the one the company owns ("Main Account"), else none
  const only = choice.scenarios.length === 1 ? choice.scenarios[0] : undefined;
  const initial = only ?? choice.scenarios.find((x) => x.isClient);
  const [picked, setPicked] = useState<string>(initial ? String(initial.scenarioId) : "");
  const scenario = choice.scenarios.find((x) => String(x.scenarioId) === picked);
  return (
    <form
      ref={formRef}
      action="/api/entity/select"
      method="post"
      className="flex items-center justify-between tms-governed-gap-md tms-governed-surface-page tms-governed-radius-control tms-governed-padding-md"
    >
      <input type="hidden" name="entityRecordKey" value={choice.entityRecordKey} />
      <input type="hidden" name="scenarioId" value={picked} />
      <input type="hidden" name="returnUrl" value={returnUrl} />

      <div className="min-w-0">
        <div className="tms-governed-type-body tms-governed-font-title tms-governed-text-primary truncate">{choice.entityTitle}</div>
        {choice.scenarios.length === 0 ? (
          <div className="tms-governed-stack-sm tms-governed-type-caption tms-governed-text-secondary">Not enrolled in any scenario</div>
        ) : null}
        <div className="flex flex-wrap tms-governed-gap-sm tms-governed-stack-sm">
          {choice.sources.map((source) => (
            <span key={source} className={CHIP_CLASS}>{source}</span>
          ))}
        </div>
      </div>

      <div className="flex items-center tms-governed-gap-sm">
        {choice.scenarios.length > 0 ? (
          <TMSSelect
            name={`scenario-${choice.entityRecordKey}`}
            placeholder="Choose a scenario"
            value={picked}
            enabled={!only}
            options={choice.scenarios.map((x) => ({ id: String(x.scenarioId), title: scenarioLabel(x) }))}
            onChange={(value: string) => setPicked(String(value))}
          />
        ) : null}
        <TMSButton type="submit" variant="containedPrimary" label="Select" disabled={!scenario} />
      </div>
    </form>
  );
}

type CompanySelectorModalProps = {
  choices: CompanyChoice[];
  returnUrl: string;
  /** when provided the modal is dismissible (switching company); omit for the blocking first-login gate. */
  onClose?: () => void;
};

// Governed modal-card chrome — the same recipe the kit's TMSWizardDialog applies to TMSModal
// (surface panel + radius + modal shadow). NOT bespoke styling: only governed tokens + layout.
const CARD_CLASS =
  "flex flex-col tms-governed-surface-panel tms-governed-surface-muted tms-governed-radius-surface shadow-modal overflow-hidden w-[min(34rem,92vw)]";

/**
 * Blocking company-context selector — a MODAL (not a page), composed from kit primitives only
 * (TMSModal + TMSButton + governed tokens). Rendered by the root layout when the session has no
 * active entity. Exactly one choice auto-submits; more than one shows the picker; zero shows the
 * "not assigned" message. Selecting posts to /api/entity/select, which binds the session to that entity (by its
 * RecordKey) and scenario.
 */
export function CompanySelectorModal({ choices, returnUrl, onClose }: CompanySelectorModalProps) {
  const autoFormRef = useRef<HTMLFormElement>(null);
  // auto-select only the blocking first-login gate (no onClose); never auto-submit a manual switch
  const single = choices.length === 1 && choices[0].scenarios.length === 1 && !onClose;

  useEffect(() => {
    if (single) autoFormRef.current?.submit();
  }, [single]);

  return (
    <TMSModal isOpen closeModal={onClose} className={CARD_CLASS}>
      <header className="border-b tms-governed-border-strong tms-governed-padding-inline-lg tms-governed-padding-block-md">
        <h2 className="tms-governed-type-body tms-governed-font-title tms-governed-text-primary">Select your company</h2>
        <p className="tms-governed-stack-sm tms-governed-type-caption tms-governed-font-label tms-governed-text-secondary">
          Choose the company context for this portal session.
        </p>
      </header>

      <div className="flex flex-col tms-governed-gap-sm tms-governed-padding-lg">
        {choices.length === 0 ? (
          <p className="tms-governed-surface-page tms-governed-radius-control tms-governed-padding-md tms-governed-type-body tms-governed-text-secondary">
            You have not been assigned to a company yet.
          </p>
        ) : (
          choices.map((choice) => (
            <CompanyRow key={choice.entityRecordKey} choice={choice} returnUrl={returnUrl} formRef={single ? autoFormRef : undefined} />
          ))
        )}
      </div>
    </TMSModal>
  );
}
