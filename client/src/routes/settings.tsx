import { createFileRoute } from "@tanstack/react-router";

import { SettingsPage } from "@/features/settings/settings-page";

const Route = createFileRoute("/settings")({
  component: SettingsPage,
  staticData: { breadcrumb: "Settings" },
});

export { Route };
