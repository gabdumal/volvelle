import type { RowData } from "@tanstack/react-table";
import type { ComponentType, ReactNode } from "react";

import { cn } from "cn";

import type {
  InstanceOfDataTable,
  ResponsiveModeOfDataTable,
} from "@/shared/components/collections/data-table/core/types-of-data-table";

import { FrameOfDataTable } from "@/shared/components/collections/data-table/layout/frame-of-data-table";
import {
  Table as ShadcnTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";

interface PropsOfViewOfDataTable<TData extends RowData> {
  ariaLabelOfTable?: string;
  classNameOfColumn?: (idOfColumn: string) => string;
  emptyState?: ReactNode;
  minimumWidthOfTable?: string;
  responsiveMode?: ResponsiveModeOfDataTable;
  rowForMobile?: ComponentType<{ record: TData }>;
  table: InstanceOfDataTable<TData>;
}

const COUNT_OF_EMPTY_ROWS = 0;

const getAriaSort = (sort: false | "asc" | "desc") => {
  if (sort === "asc") {
    return { "aria-sort": "ascending" as const };
  }

  if (sort === "desc") {
    return { "aria-sort": "descending" as const };
  }

  return {};
};

const ViewOfDataTable = <TData extends RowData>({
  ariaLabelOfTable = "Data table",
  classNameOfColumn,
  emptyState,
  minimumWidthOfTable,
  responsiveMode = "horizontal-scroll",
  rowForMobile: MobileRow,
  table,
}: PropsOfViewOfDataTable<TData>) => {
  const filteredRows = table.getFilteredRowModel().rows;
  const visibleRows = table.getRowModel().rows;
  const hasRows = filteredRows.length > COUNT_OF_EMPTY_ROWS;
  const emptyContent = emptyState ?? (
    <p className="py-8 text-center text-sm text-muted-foreground">No results found.</p>
  );
  const classNameOfTable = cn("w-full", minimumWidthOfTable);
  const getClassNameOfColumn = (idOfColumn: string): string =>
    classNameOfColumn ? classNameOfColumn(idOfColumn) : "";

  if (!hasRows) {
    return <div className="min-w-0">{emptyContent}</div>;
  }

  return (
    <>
      <div
        className={cn(
          "w-full max-w-full min-w-0",
          MobileRow && responsiveMode === "mobile-cards" && "hidden @2xl/page:block",
        )}
      >
        <FrameOfDataTable className="w-full max-w-full min-w-0">
          <ShadcnTable aria-label={ariaLabelOfTable} className={classNameOfTable}>
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <TableHead
                      {...getAriaSort(header.column.getIsSorted())}
                      className={getClassNameOfColumn(header.column.id)}
                      key={header.id}
                    >
                      {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>

            <TableBody>
              {visibleRows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell className={getClassNameOfColumn(cell.column.id)} key={cell.id}>
                      <table.FlexRender cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </ShadcnTable>
        </FrameOfDataTable>
      </div>

      {MobileRow && responsiveMode === "mobile-cards" ? (
        <div className="grid min-w-0 gap-2 @2xl/page:hidden" role="list">
          {visibleRows.map((row) => (
            <div key={row.id} role="listitem">
              <MobileRow record={row.original} />
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
};

export { ViewOfDataTable };
export type { PropsOfViewOfDataTable };
