import { OverviewPage } from "@features/overview/overview-page";
import { createFileRoute } from "@tanstack/react-router";

const Route = createFileRoute("/")({
  component: OverviewPage,
  staticData: { breadcrumb: "Overview" },
});

export { Route };
