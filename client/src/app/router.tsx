import { createBrowserRouter } from "react-router";

import { Dashboard } from "@/features/dashboard";
import { ApplicationLayout } from "@/layouts/application-layout";

const router = createBrowserRouter([
  {
    children: [
      {
        Component: Dashboard,
        index: true,
      },
    ],
    Component: ApplicationLayout,
    path: "/",
  },
]);

export { router };
