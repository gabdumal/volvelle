import { type ReactNode, useCallback } from "react";

import { SidebarProvider } from "@/shared/components/ui/sidebar";
import { useApplicationPreferences } from "@/shared/providers/provider-for-application-preferences";

const KEY_OF_SIDEBAR_OPEN_PREFERENCE = "volvelle.sidebar.open";

const ProviderForSidebarPreferences = ({ children }: { children: ReactNode }) => {
  const { preferences, setPreference } = useApplicationPreferences();
  const storedOpen = preferences.get(KEY_OF_SIDEBAR_OPEN_PREFERENCE);
  const isOpen = typeof storedOpen === "boolean" ? storedOpen : true;
  const handleOpenChange = useCallback(
    (nextOpen: boolean): void => {
      setPreference(KEY_OF_SIDEBAR_OPEN_PREFERENCE, nextOpen);
    },
    [setPreference],
  );

  return (
    <SidebarProvider onOpenChange={handleOpenChange} open={isOpen}>
      {children}
    </SidebarProvider>
  );
};

export { ProviderForSidebarPreferences };
