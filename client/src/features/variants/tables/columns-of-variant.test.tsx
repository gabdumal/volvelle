import { describe, expect, it } from "vite-plus/test";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { createColumnsOfVariant } from "@/features/variants/tables/columns-of-variant";

const onSelectVariant = (variant: DtoOfVariant): void => {
  expect(variant.id).toBeTruthy();
};

const onChangeOfActivation = (idOfVariant: string, isIncluded: boolean): void => {
  expect(idOfVariant).toBeTruthy();
  expect(typeof isIncluded).toBe("boolean");
};

describe("Variant table columns", () => {
  it("uses the same three display columns in both tabs", () => {
    const columns = createColumnsOfVariant({ onSelectVariant });
    const visibleColumnIds = columns
      .map((column) => column.id)
      .filter((id) => id === "name" || id === "origins" || id === "options");

    expect(visibleColumnIds).toEqual(["name", "origins", "options"]);
  });

  it("adds the Include column only when the management controls are supplied", () => {
    const includedColumns = createColumnsOfVariant({ onSelectVariant });
    const managementColumns = createColumnsOfVariant({
      include: { disabled: false, onChange: onChangeOfActivation },
      onSelectVariant,
    });

    expect(includedColumns.some((column) => column.id === "include")).toBe(false);
    expect(managementColumns.some((column) => column.id === "include")).toBe(true);
  });
});
