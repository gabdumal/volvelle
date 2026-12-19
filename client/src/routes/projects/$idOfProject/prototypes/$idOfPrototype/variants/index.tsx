import { createFileRoute, redirect } from "@tanstack/react-router";

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/variants/")({
  beforeLoad: ({ params }) => {
    throw redirect({
      params: {
        idOfProject: params.idOfProject,
        idOfPrototype: params.idOfPrototype,
      },
      search: () => ({ tab: "variants" }),
      to: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });
  },
});

export { Route };
