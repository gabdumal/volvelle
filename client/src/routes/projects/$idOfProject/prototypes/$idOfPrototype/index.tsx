import { createFileRoute } from "@tanstack/react-router";

import { PageForPrototypeDetails } from "@/features/prototypes/page-for-prototype-details";

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/")({
  component: PageForPrototypeDetails,
});

export { Route };
