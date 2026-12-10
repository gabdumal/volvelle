import { createFileRoute, redirect } from "@tanstack/react-router";

const Route = createFileRoute("/projects/$idOfProject/prototypes/")({
  beforeLoad: ({ params }) => {
    throw redirect({
      params: { idOfProject: params.idOfProject },
      to: "/projects/$idOfProject",
    });
  },
});

export { Route };
