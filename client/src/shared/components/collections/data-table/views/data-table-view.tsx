import type { RowData } from "@tanstack/react-table";
import type { ComponentType, ReactNode } from "react";

import { cn } from "cn";

import type {
  DataTableInstance,
  DataTableResponsiveMode,
} from "@/shared/components/collections/data-table/core/data-table-types";

import { DataTableFrame } from "@/shared/components/collections/data-table/layout/data-table-frame";
import {
  Table as ShadcnTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";

interface PropsOfDataTableView<TData extends RowData> {
  columnClassName?: (columnId: string) => string;
  emptyState?: ReactNode;
  minTableWidth?: string;
  mobileRow?: ComponentType<{ record: TData }>;
  responsiveMode?: DataTableResponsiveMode;
  table: DataTableInstance<TData>;
}

const EMPTY_ROWS = 0;

const DataTableView = <TData extends RowData>({
  columnClassName,
  emptyState,
  minTableWidth,
  mobileRow: MobileRow,
  responsiveMode = "horizontal-scroll",
  table,
}: PropsOfDataTableView<TData>) => {
  const filteredRows = table.getFilteredRowModel().rows;
  const visibleRows = table.getRowModel().rows;
  const hasRows = filteredRows.length > EMPTY_ROWS;
  const emptyContent = emptyState ?? (
    <p className="py-8 text-center text-sm text-muted-foreground">No results found.</p>
  );
  const tableClassName = cn("w-full", minTableWidth);
  const getColumnClassName = (columnId: string): string =>
    columnClassName ? columnClassName(columnId) : "";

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
        <DataTableFrame className="w-full max-w-full min-w-0">
          <ShadcnTable className={tableClassName}>
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <TableHead className={getColumnClassName(header.column.id)} key={header.id}>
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
                    <TableCell className={getColumnClassName(cell.column.id)} key={cell.id}>
                      <table.FlexRender cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </ShadcnTable>
        </DataTableFrame>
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

export { DataTableView };
export type { PropsOfDataTableView };
