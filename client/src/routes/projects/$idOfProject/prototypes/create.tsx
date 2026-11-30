import { createFileRoute } from "@tanstack/react-router";

import { PageForPrototypeCreation } from "@/features/prototypes/page-for-prototype-creation";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const Route = createFileRoute("/projects/$idOfProject/prototypes/create")({
  component: PageForPrototypeCreation,
  loader: loaderForStateOfDevelopmentRoute("/projects/$idOfProject/prototypes/create"),
});

export { Route };
