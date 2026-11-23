import { SettingsPage } from "@features/settings/settings-page";
import { createFileRoute } from "@tanstack/react-router";

const Route = createFileRoute("/settings")({
  component: SettingsPage,
  staticData: { breadcrumb: "Settings" },
});

export { Route };
