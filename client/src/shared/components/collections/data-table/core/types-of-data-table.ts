import type { ReactTable, RowData, TableState } from "@tanstack/react-table";

import type { FeaturesOfDataTable } from "@/shared/components/collections/data-table/core/features-of-data-table";

type ResponsiveModeOfDataTable = "horizontal-scroll" | "mobile-cards";
type InstanceOfDataTable<TData extends RowData> = ReactTable<
  FeaturesOfDataTable,
  TData,
  TableState<FeaturesOfDataTable>
>;

export type { InstanceOfDataTable, ResponsiveModeOfDataTable };
