import type { ReactNode } from "react";

import { DataTableFrame } from "@/shared/components/collections/data-table/data-table-frame";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

interface ColumnOfBasicDataTable {
  className?: string;
  id: string;
  label: ReactNode;
}

interface PropsOfBasicDataTable {
  children: ReactNode;
  columns: readonly ColumnOfBasicDataTable[];
}

const BasicDataTable = ({ children, columns }: PropsOfBasicDataTable) => (
  <DataTableFrame className="w-full min-w-0">
    <Table>
      <TableHeader>
        <TableRow>
          {columns.map((column) => (
            <TableHead className={column.className} key={column.id}>
              {column.label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>{children}</TableBody>
    </Table>
  </DataTableFrame>
);

export { BasicDataTable };
export type { ColumnOfBasicDataTable, PropsOfBasicDataTable };
