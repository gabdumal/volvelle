import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import {
  type TabOfPrototype,
  getLastSelectedTabOfPrototype,
  isTabOfPrototype,
  saveLastSelectedTabOfPrototype,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-preferences/-preference-for-prototype-tab";

interface ResultOfPrototypeTabPreference {
  handleTabChange: (value: string) => void;
  selectedTab: TabOfPrototype;
}

const usePrototypeTabPreference = (tabFromUrl?: TabOfPrototype): ResultOfPrototypeTabPreference => {
  const navigate = useNavigate({ from: "/projects/$idOfProject/prototypes/$idOfPrototype" });
  const selectedTab = tabFromUrl ?? getLastSelectedTabOfPrototype() ?? "overview";

  const handleTabChange = useCallback(
    (value: string): void => {
      if (!isTabOfPrototype(value)) {
        return;
      }

      saveLastSelectedTabOfPrototype(value);
      navigate({
        replace: true,
        search: (previous) => ({ ...previous, tab: value }),
        viewTransition: false,
      }).catch(() => {
        // The selected preference remains available even if a newer navigation supersedes this one.
      });
    },
    [navigate],
  );

  return { handleTabChange, selectedTab };
};

export { usePrototypeTabPreference };
export type { ResultOfPrototypeTabPreference };
