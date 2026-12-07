import { describe, expect, it } from "vite-plus/test";

import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";

describe("Variant query keys", () => {
  it("scopes the Variant list by Prototype under its own operation key", () => {
    expect(queriesOfVariant.list("prototype-23").queryKey).toEqual([
      "variants",
      "list",
      "prototype-23",
    ]);
  });

  it("scopes automatic materialization independently by Prototype", () => {
    expect(queriesOfVariant.automaticMaterialization("prototype-23").queryKey).toEqual([
      "variants",
      "automatic-materialization",
      "prototype-23",
    ]);
  });

  it("scopes the read-only Prototype configuration independently by Prototype", () => {
    expect(queriesOfVariant.prototypeConfiguration("prototype-23").queryKey).toEqual([
      "variants",
      "prototype-configuration",
      "prototype-23",
    ]);
  });

  it("scopes creation requirements independently by Prototype", () => {
    expect(queriesOfVariant.creationRequirements("prototype-23").queryKey).toEqual([
      "variants",
      "creation-requirements",
      "prototype-23",
    ]);
  });
});
