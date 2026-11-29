import { createFileRoute } from "@tanstack/react-router";

import { PageToDetailPrototype } from "@/features/prototypes/page-to-detail-prototype";

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/")({
  component: PageToDetailPrototype,
});

export { Route };
