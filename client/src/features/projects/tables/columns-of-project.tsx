import { IconArrowDown, IconArrowUp, IconArrowsSort } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";

import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";
import type { DataTableFeatures } from "@/shared/components/collections/data-table/data-table-features";

import { Button } from "@/shared/components/ui/button";
import { EMPTY } from "@/shared/lib/utils";

const columnHelper = createColumnHelper<DataTableFeatures, DtoOfSummaryOfProject>();

const columnsOfProject = columnHelper.columns([
  columnHelper.accessor("name", {
    cell: ({ row }) => (
      <Link
        className="block max-w-[24rem] truncate font-medium text-foreground underline-offset-4 hover:underline"
        params={{ idOfProject: row.original.id }}
        to="/projects/$idOfProject"
      >
        {row.original.name}
      </Link>
    ),
    header: ({ column }) => (
      <Button
        aria-label="Sort projects by name"
        className="-ml-2"
        onClick={() => {
          column.toggleSorting(column.getIsSorted() === "asc");
        }}
        size="sm"
        variant="ghost"
      >
        Project
        {(() => {
          if (column.getIsSorted() === "asc") {
            return <IconArrowUp aria-hidden="true" />;
          } else if (column.getIsSorted() === "desc") {
            return <IconArrowDown aria-hidden="true" />;
          }
          return <IconArrowsSort aria-hidden="true" />;
        })()}
      </Button>
    ),
    sortFn: "text",
  }),
  columnHelper.accessor("notes", {
    cell: ({ row }) => (
      <span className="block max-w-176 truncate text-muted-foreground">
        {row.original.notes.length > EMPTY ? row.original.notes : "No notes provided."}
      </span>
    ),
    enableSorting: false,
    header: "Notes",
  }),
  columnHelper.accessor((project) => `${project.name} ${project.notes}`, {
    cell: () => null,
    enableSorting: false,
    filterFn: "includesString",
    header: () => null,
    id: "search",
  }),
]);

export { columnsOfProject };
