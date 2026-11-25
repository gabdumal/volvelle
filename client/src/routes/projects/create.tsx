import { createFileRoute } from "@tanstack/react-router";

import { PageToCreateProject } from "@/features/projects/page-to-create-project";

const Route = createFileRoute("/projects/create")({
  component: PageToCreateProject,
});

export { Route };
