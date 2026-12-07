import { describe, expect, it, vi } from "vite-plus/test";

import { createColumnsOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/columns-of-variant";

const onChangeOfActivation = vi.fn<(idOfVariant: string, isIncluded: boolean) => void>();

describe("Variant table columns", () => {
  it("uses the same three display columns in both tabs", () => {
    const columns = createColumnsOfVariant({
      categoriesOfOptions: [],
      idOfProject: "project",
      idOfPrototype: "prototype",
    });
    const visibleColumnIds = columns
      .map((column) => column.id)
      .filter((id) => id === "name" || id === "origins" || id === "options");

    expect(visibleColumnIds).toEqual(["name", "origins", "options"]);
  });

  it("adds the Include column only when the management controls are supplied", () => {
    const includedColumns = createColumnsOfVariant({
      categoriesOfOptions: [],
      idOfProject: "project",
      idOfPrototype: "prototype",
    });
    const managementColumns = createColumnsOfVariant({
      categoriesOfOptions: [],
      idOfProject: "project",
      idOfPrototype: "prototype",
      include: { disabled: false, onChange: onChangeOfActivation },
    });

    expect(includedColumns.some((column) => column.id === "include")).toBe(false);
    expect(managementColumns.some((column) => column.id === "include")).toBe(true);
  });
});
