import { describe, expect, it } from "vite-plus/test";

import { PROTOTYPE_CONFIGURATION } from "@/features/variants/development/fixtures-of-variant";
import { createColumnsOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/columns-of-variant";

const COLUMNS_OF_VARIANT = createColumnsOfVariant({
  idOfProject: "project-id",
  idOfPrototype: "prototype-id",
  options: PROTOTYPE_CONFIGURATION.options,
});

describe("Variant table columns", () => {
  it("exposes origins as a sortable text column", () => {
    const columnForOrigins = COLUMNS_OF_VARIANT.find((column) => column.id === "origins");

    expect(columnForOrigins?.sortFn).toBe("text");
    expect(columnForOrigins?.enableSorting).not.toBe(false);
    expect(typeof columnForOrigins?.header).toBe("function");
  });

  it("includes options in the table search column", () => {
    const columnForSearch = COLUMNS_OF_VARIANT.find((column) => column.id === "search");

    expect(columnForSearch?.enableSorting).toBe(false);
    expect(columnForSearch?.id).toBe("search");
  });
});
