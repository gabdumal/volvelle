import { Outlet, createFileRoute } from "@tanstack/react-router";

const Route = createFileRoute("/projects")({
  component: Outlet,
});

export { Route };
