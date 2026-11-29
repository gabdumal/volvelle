import { describe, expect, it } from "vite-plus/test";

import { normalizeRouteIdOfNavigableRoute } from "@/shared/router/route-id";

describe("canonical route IDs", () => {
  it("treats /projects and /projects/ as the same route", () => {
    expect(normalizeRouteIdOfNavigableRoute("/projects")).toBe("/projects");
    expect(normalizeRouteIdOfNavigableRoute("/projects/")).toBe("/projects");
  });

  it("treats the Project detail route and its trailing-slash index as the same route", () => {
    expect(normalizeRouteIdOfNavigableRoute("/projects/$idOfProject")).toBe(
      "/projects/$idOfProject",
    );
    expect(normalizeRouteIdOfNavigableRoute("/projects/$idOfProject/")).toBe(
      "/projects/$idOfProject",
    );
  });

  it("preserves the root route", () => {
    expect(normalizeRouteIdOfNavigableRoute("/")).toBe("/");
  });

  it("leaves routes without trailing-slash aliases unchanged", () => {
    expect(normalizeRouteIdOfNavigableRoute("/projects/create")).toBe("/projects/create");
    expect(normalizeRouteIdOfNavigableRoute("/projects/$idOfProject/edit")).toBe(
      "/projects/$idOfProject/edit",
    );
    expect(
      normalizeRouteIdOfNavigableRoute("/projects/$idOfProject/prototypes/$idOfPrototype/edit"),
    ).toBe("/projects/$idOfProject/prototypes/$idOfPrototype/edit");
    expect(normalizeRouteIdOfNavigableRoute("/settings")).toBe("/settings");
  });
});
