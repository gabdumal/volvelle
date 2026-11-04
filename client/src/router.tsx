import { createBrowserRouter } from "react-router";

import Root from "./Root";

const router = createBrowserRouter([
  {
    Component: Root,
    path: "/",
  },
]);

export { router };
