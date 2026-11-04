import { createBrowserRouter } from "react-router";

import { Dashboard } from "@/features/dashboard";
import { NotFoundPage } from "@/features/not-found";
import { ApplicationLayout } from "@/layouts/application-layout";

const router = createBrowserRouter([
  {
    children: [
      {
        Component: Dashboard,
        handle: {
          breadcrumb: "Overview",
        },
        index: true,
      },
      {
        Component: NotFoundPage,
        handle: {
          breadcrumb: "Not found",
        },
        path: "*",
      },
    ],
    Component: ApplicationLayout,
    path: "/",
  },
]);

export { router };
