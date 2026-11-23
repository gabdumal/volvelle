import { createFileRoute } from "@tanstack/react-router";

import { OverviewPage } from "@/features/overview/overview-page";

const Route = createFileRoute("/")({
  component: OverviewPage,
  staticData: { breadcrumb: "Overview" },
});

export { Route };
