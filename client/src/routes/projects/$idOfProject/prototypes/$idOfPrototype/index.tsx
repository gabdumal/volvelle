import { DetailPageOfPrototype } from "@features/prototypes/pages/detail-page-of-prototype";
import { createFileRoute } from "@tanstack/react-router";

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/")({
  component: DetailPageOfPrototype,
});

export { Route };
