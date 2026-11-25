import { createFileRoute } from "@tanstack/react-router";

import { PageForProjectCreation } from "@/features/projects/page-for-project-creation";

const Route = createFileRoute("/projects/create")({
  component: PageForProjectCreation,
});

export { Route };
