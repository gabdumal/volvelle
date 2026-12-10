import { describe, expect, it } from "vite-plus/test";

import { createColumnsOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/columns-of-variant";

const COLUMNS_OF_VARIANT = createColumnsOfVariant({
  categoriesOfOptions: [],
  idOfProject: "project-id",
  idOfPrototype: "prototype-id",
});

describe("Variant table columns", () => {
  it("exposes Origins as a sortable text column", () => {
    const columnForOrigins = COLUMNS_OF_VARIANT.find((column) => column.id === "origins");

    expect(columnForOrigins?.sortFn).toBe("text");
    expect(columnForOrigins?.enableSorting).not.toBe(false);
    expect(typeof columnForOrigins?.header).toBe("function");
  });
});
