import type { ReactTable, RowData, TableState } from "@tanstack/react-table";

import type { DataTableFeatures } from "@/shared/components/collections/data-table/core/data-table-features";

type DataTableResponsiveMode = "horizontal-scroll" | "mobile-cards";
type DataTableInstance<TData extends RowData> = ReactTable<
  DataTableFeatures,
  TData,
  TableState<DataTableFeatures>
>;

export type { DataTableInstance, DataTableResponsiveMode };
