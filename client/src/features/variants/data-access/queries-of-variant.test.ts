import { describe, expect, it } from "vite-plus/test";

import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";

describe("Variant query keys", () => {
  it("scopes the variant list by prototype under its own operation key", () => {
    expect(queriesOfVariant.list("prototype-23").queryKey).toEqual([
      "variants",
      "list",
      "prototype-23",
    ]);
  });

  it("scopes automatic materialization independently by prototype", () => {
    expect(queriesOfVariant.automaticMaterialization("prototype-23").queryKey).toEqual([
      "variants",
      "automatic-materialization",
      "prototype-23",
    ]);
  });

  it("scopes the read-only prototype configuration independently by prototype", () => {
    expect(queriesOfVariant.prototypeConfiguration("prototype-23").queryKey).toEqual([
      "variants",
      "prototype-configuration",
      "prototype-23",
    ]);
  });

  it("scopes creation requirements independently by prototype", () => {
    expect(queriesOfVariant.creationRequirements("prototype-23").queryKey).toEqual([
      "variants",
      "creation-requirements",
      "prototype-23",
    ]);
  });
});
