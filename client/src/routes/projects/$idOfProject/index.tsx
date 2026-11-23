import { createFileRoute } from "@tanstack/react-router";

import { DetailPageOfProject } from "@/features/projects/pages/detail-page-of-project";

const Route = createFileRoute("/projects/$idOfProject/")({
  component: DetailPageOfProject,
});

export { Route };
