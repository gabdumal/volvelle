import { createFileRoute, redirect } from "@tanstack/react-router";

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/",
)({
  beforeLoad: ({ params }) => {
    throw redirect({
      params: {
        idOfProject: params.idOfProject,
        idOfPrototype: params.idOfPrototype,
        idOfVariant: params.idOfVariant,
      },
      search: () => ({ tab: "variants" }),
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
    });
  },
});

export { Route };
