import { createBrowserRouter } from "react-router";

import { Dashboard } from "@/features/dashboard";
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
    ],
    Component: ApplicationLayout,
    path: "/",
  },
]);

export { router };
