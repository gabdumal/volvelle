import { Outlet, createFileRoute } from "@tanstack/react-router";

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations",
)({
  component: Outlet,
});

export { Route };
