import type { RowData } from "@tanstack/react-table";

import type { InstanceOfDataTable } from "@/shared/components/collections/data-table/core/types-of-data-table";

import {
  type OptionOfSelectWithLabel,
  SelectWithLabel,
} from "@/shared/components/collections/select-with-label";
import { INDEX_OF_FIRST } from "@/shared/lib/utils";

interface PropsOfSelectForDataTableFilter<TData extends RowData> {
  ariaLabel: string;
  className?: string;
  idOfColumn: string;
  options: readonly OptionOfSelectWithLabel[];
  size?: "default" | "sm";
  table: InstanceOfDataTable<TData>;
}

const SelectForDataTableFilter = <TData extends RowData>({
  ariaLabel,
  className = "w-full @md/page:w-auto",
  idOfColumn,
  options,
  size,
  table,
}: PropsOfSelectForDataTableFilter<TData>) => {
  const column = table.getColumn(idOfColumn);
  const valueOfFilter = column?.getFilterValue();
  const value = typeof valueOfFilter === "string" ? valueOfFilter : "all";

  return (
    <SelectWithLabel
      ariaLabel={ariaLabel}
      className={className}
      onValueChange={(nextValue) => {
        column?.setFilterValue(nextValue ?? "all");
        table.setPageIndex(INDEX_OF_FIRST);
      }}
      options={options}
      size={size}
      value={value}
    />
  );
};

export { SelectForDataTableFilter };
export type { PropsOfSelectForDataTableFilter };
