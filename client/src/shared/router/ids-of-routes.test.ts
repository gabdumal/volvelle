import { describe, expect, it } from "vite-plus/test";

import { normalizeIdOfNavigableRoute } from "@/shared/router/ids-of-routes";

describe("canonical route IDs", () => {
  it("treats /projects and /projects/ as the same route", () => {
    expect(normalizeIdOfNavigableRoute("/projects")).toBe("/projects");
    expect(normalizeIdOfNavigableRoute("/projects/")).toBe("/projects");
  });

  it("treats the project detail route and its trailing-slash index as the same route", () => {
    expect(normalizeIdOfNavigableRoute("/projects/$idOfProject")).toBe("/projects/$idOfProject");
    expect(normalizeIdOfNavigableRoute("/projects/$idOfProject/")).toBe("/projects/$idOfProject");
  });

  it("normalizes the pathless root route group ID", () => {
    expect(normalizeIdOfNavigableRoute("/(simulation-queue)/")).toBe("/(simulation-queue)");
  });

  it("leaves routes without trailing-slash aliases unchanged", () => {
    expect(normalizeIdOfNavigableRoute("/projects/create")).toBe("/projects/create");
    expect(normalizeIdOfNavigableRoute("/projects/$idOfProject/edit")).toBe(
      "/projects/$idOfProject/edit",
    );
    expect(
      normalizeIdOfNavigableRoute("/projects/$idOfProject/prototypes/$idOfPrototype/edit"),
    ).toBe("/projects/$idOfProject/prototypes/$idOfPrototype/edit");
    expect(normalizeIdOfNavigableRoute("/settings")).toBe("/settings");
  });
});
