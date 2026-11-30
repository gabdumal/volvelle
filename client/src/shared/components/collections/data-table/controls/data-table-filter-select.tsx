import type { RowData } from "@tanstack/react-table";

import type { DataTableInstance } from "@/shared/components/collections/data-table/core/data-table-types";

import {
  type OptionOfSelectWithLabel,
  SelectWithLabel,
} from "@/shared/components/ui/select-with-label";
import { FIRST_INDEX } from "@/shared/lib/utils";

interface PropsOfDataTableFilterSelect<TData extends RowData> {
  ariaLabel: string;
  className?: string;
  columnId: string;
  options: readonly OptionOfSelectWithLabel[];
  size?: "default" | "sm";
  table: DataTableInstance<TData>;
}

const DataTableFilterSelect = <TData extends RowData>({
  ariaLabel,
  className = "w-full @md/page:w-auto",
  columnId,
  options,
  size,
  table,
}: PropsOfDataTableFilterSelect<TData>) => {
  const column = table.getColumn(columnId);
  const filterValue = column?.getFilterValue();
  const value = typeof filterValue === "string" ? filterValue : "all";

  return (
    <SelectWithLabel
      ariaLabel={ariaLabel}
      className={className}
      onValueChange={(nextValue) => {
        column?.setFilterValue(nextValue ?? "all");
        table.setPageIndex(FIRST_INDEX);
      }}
      options={options}
      size={size}
      value={value}
    />
  );
};

export { DataTableFilterSelect };
export type { PropsOfDataTableFilterSelect };
