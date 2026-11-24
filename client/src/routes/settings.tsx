import { createFileRoute } from "@tanstack/react-router";

import { PageForSettings } from "@/features/settings/page-for-settings";

const Route = createFileRoute("/settings")({
  component: PageForSettings,
});

export { Route };
