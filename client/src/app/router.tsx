import { createBrowserRouter } from "react-router";

import { Root } from "@/features/Root";
import { ApplicationLayout } from "@/layouts/ApplicationLayout";

const router = createBrowserRouter([
  {
    children: [
      {
        element: <Root />,
        index: true,
      },
    ],
    Component: ApplicationLayout,
    path: "/",
  },
]);

export { router };
