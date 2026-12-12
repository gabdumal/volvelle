import { describe, expect, it } from "vite-plus/test";

import { isPathWithinRoute } from "@/shared/router/is-path-within-route";

describe("isPathWithinRoute", () => {
  it.each([
    { expected: true, pathname: "/simulations", routePath: "/simulations" },
    { expected: true, pathname: "/simulations/", routePath: "/simulations" },
    { expected: true, pathname: "/simulations/active", routePath: "/simulations" },
    { expected: false, pathname: "/simulations-archive", routePath: "/simulations" },
    { expected: false, pathname: "/projects", routePath: "/simulations" },
  ])(
    "returns $expected when checking $pathname against $routePath",
    ({ expected, pathname, routePath }) => {
      expect(isPathWithinRoute(pathname, routePath)).toBe(expected);
    },
  );
});
