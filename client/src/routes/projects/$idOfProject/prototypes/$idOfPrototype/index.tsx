import { createFileRoute } from "@tanstack/react-router";

import { DetailPageOfPrototype } from "@/features/prototypes/pages/detail-page-of-prototype";

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/")({
  component: DetailPageOfPrototype,
});

export { Route };
