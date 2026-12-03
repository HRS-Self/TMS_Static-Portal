import { TMSHeader } from "@conitdev/tms-ui-kit";
import type { ComponentProps } from "react";

// Global search is now a composed children searchbar (PortalSearchbar) passed to TMSHeader, so the
// header's built-in flat search props are no longer used (they caused the cross-subject "wrong
// column" bug). The field list is scoped per subject inside PortalSearchbar.

export type PortalChromHeaderRuntimeState = {
  isMobile: boolean;
  currentEntityKey?: string;
  currentScenarioId?: number;
  currentEntityTitle?: string;
  currentUserName?: string;
  currentUserInitials?: string;
  /** All company choices (cached at login) — feed the header switcher; id = entityId string. */
  entityChoices?: Array<{ entityRecordKey: string; entityTitle: string; scenarios: Array<{ scenarioId: number; scenarioTitle: string }> }>;
};

type PortalChromHeaderProps = ComponentProps<typeof TMSHeader>;

export function buildPortalChromHeaderProps({
  isMobile,
  currentEntityKey,
  currentScenarioId,
  currentEntityTitle,
  currentUserName,
  currentUserInitials,
  entityChoices,
}: PortalChromHeaderRuntimeState): PortalChromHeaderProps {
  // selector options keyed by entityId so onCompanySelectorChange yields the id to select
  // the header switcher is one flat list: one option per company in each of its scenarios
  const companySelectorOptions = (entityChoices ?? []).flatMap((choice) => (choice.scenarios.length
    ? choice.scenarios.map((sc) => ({ id: `${choice.entityRecordKey}:${sc.scenarioId}`, title: choice.scenarios.length > 1 ? `${choice.entityTitle} · ${sc.scenarioTitle}` : choice.entityTitle }))
    : [{ id: `${choice.entityRecordKey}:`, title: choice.entityTitle }]));

  return {
    id: "portal-header",
    title: "Portal",
    name: "portal-header",
    appName: "Portal",
    widgets: {
      menu: { position: "start", visibility: isMobile },
      logo: { position: "start", visibility: true },
      search: { position: "center", visibility: true },
      profile: { position: "end", visibility: true },
      notification: { position: "end", visibility: true },
    },
    notifications: [],
    profile: {
      name: currentUserName ?? "Portal User",
      category: currentEntityTitle ?? "Portal Workspace",
      initials: currentUserInitials ?? "PU",
      showAvatar: true,
      showText: false,
      menu: [
        // sentinel href → intercepted by onClickMenuItem in the shell (opens the selector modal)
        { title: "Switch company", href: "#switch-company", icon: "lucide:arrow-left-right" },
        { title: "Notification Inbox", href: "/inbox/notifications", icon: "notification" },
        {
          title: "Information",
          href: "/info/help",
          icon: "about",
          items: [
            { title: "Help", href: "/info/help", icon: "about" },
            { title: "Support", href: "/info/support", icon: "call" },
            { title: "Knowledge", href: "/info/knowledge", icon: "lucide:book-open" },
          ],
        },
      ],
      // iconImage: undefined,
      // bgColorProfile: undefined,
      // bgColorMenuProfile: undefined,
      // signOutOnClick: undefined,
      // onClickMenuItem: undefined,
    },
    profileInitials: currentUserInitials ?? "PU",
    // No built-in flat search — the shell passes a composed PortalSearchbar as children.
    // showSearchBar left unset so the header renders children in the search zone.
    showCompanySelector: companySelectorOptions.length > 1,
    showHelp: true,
    showNotification: true,
    companySelectorTitle: "Company",
    companySelectorPlaceholder: "Active company",
    companySelectorName: "portal-company-context",
    companySelectorValue: currentEntityKey ? `${currentEntityKey}:${currentScenarioId ?? ""}` : "",
    companySelectorOptions,
    helpButtonProps: { message: "Help" },
    notificationButtonProps: { message: "Notifications" },
    // children: undefined,
    // iconImage: undefined,
    // defaultSearchEntity: undefined,
    // defaultSearchProperty: undefined,
    // showHelpAction: undefined,
    // showHelpButton: undefined,
    // showNotificationButton: undefined,
    // companySelectorStartIcon: undefined,
    // disableNotificationTray: undefined,
    // onSearch: undefined,
    // onCompanySelectorChange: undefined,
    // onClickHelp: undefined,
    // bgColorHeader: undefined,
    // textColorHeader: undefined,
    // bgColorTools: undefined,
    // signOutOnClick: undefined,
    // onClickMenuItem: undefined,
    // onClickSeeAllNotif: undefined,
    // onClickNotif: undefined,
  } satisfies PortalChromHeaderProps;
}
