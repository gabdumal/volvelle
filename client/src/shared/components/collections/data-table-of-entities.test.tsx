import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { DataTableOfEntities } from "@/shared/components/collections/data-table-of-entities";
import { createColumnsOfEntity } from "@/shared/components/collections/data-table/columns/create-columns-of-entity";

interface ExampleEntity {
  id: string;
  name: string;
}

const namesOfEntity: NamesOfEntity = {
  indefiniteArticle: "a",
  plural: "projects",
  singular: "project",
};

const columns = createColumnsOfEntity<ExampleEntity>({
  getSearchableText: (record) => record.name,
  namesOfEntity,
  renderNameLink: () => <a href="/projects/example" />,
});

const renderTable = (data: ExampleEntity[], valueOfSearch = "") =>
  renderToStaticMarkup(
    <DataTableOfEntities
      columns={columns}
      data={data}
      descriptionOfEmptyCollection="Projects are where work begins."
      getRowId={(record) => record.id}
      namesOfEntity={namesOfEntity}
      onSearchChange={vi.fn<(value: string) => void>()}
      rowForMobile={() => null}
      valueOfSearch={valueOfSearch}
    />,
  );

describe("DataTableOfEntities", () => {
  it("shows the collection empty state when the source collection has no records", () => {
    const markup = renderTable([]);

    expect(markup).toContain("Create your first project");
    expect(markup).toContain("Projects are where work begins.");
  });

  it("shows the search empty state when records exist but none match the search", () => {
    const markup = renderTable([{ id: "1", name: "Prototype" }], "missing");

    expect(markup).toContain("No matching projects");
    expect(markup).toContain("No projects match");
    expect(markup).not.toContain("Create your first project");
  });
});
