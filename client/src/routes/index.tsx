import { createFileRoute } from "@tanstack/react-router";

import { PageForOverview } from "@/features/overview/page-for-overview";

const Route = createFileRoute("/")({
  component: PageForOverview,
});

export { Route };
