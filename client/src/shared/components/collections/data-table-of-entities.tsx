import type { ColumnDef, RowData } from "@tanstack/react-table";
import type { ComponentType } from "react";

import type { FeaturesOfDataTable } from "@/shared/components/collections/data-table/core/features-of-data-table";
import type { HeadingLevelOfSection } from "@/shared/components/layout/section";
import type { NamesOfEntity } from "@/shared/lib/entity";

import { DataTableOfRecords } from "@/shared/components/collections/data-table-of-records";
import { EmptyStateForCollection } from "@/shared/components/collections/empty-state-for-collection";
import { EmptyStateForSearchResults } from "@/shared/components/collections/empty-state-for-search-results";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfDataTableOfEntities<TData extends RowData> {
  columns: ColumnDef<FeaturesOfDataTable, TData>[];
  data: TData[];
  descriptionOfEmptyCollection?: string;
  getRowId: (record: TData) => string;
  headingLevel?: HeadingLevelOfSection;
  isLoading?: boolean;
  namesOfEntity: NamesOfEntity;
  onSearchChange: (value: string) => void;
  rowForMobile: ComponentType<{ record: TData }>;
  valueOfSearch: string;
}

const DataTableOfEntities = <TData extends RowData>({
  columns,
  data,
  descriptionOfEmptyCollection,
  getRowId,
  headingLevel,
  isLoading = false,
  namesOfEntity,
  onSearchChange,
  rowForMobile,
  valueOfSearch,
}: PropsOfDataTableOfEntities<TData>) => (
  <DataTableOfRecords<TData>
    alwaysVisiblePagination
    ariaLabelOfTable={namesOfEntity.plural}
    columns={columns}
    data={data}
    getRowId={getRowId}
    isLoading={isLoading}
    labelForSearch={`Search ${namesOfEntity.plural}`}
    mobileSort={{ idOfColumn: "name", label: "Name" }}
    onSearchChange={onSearchChange}
    renderEmptyState={(_table, queryOfSearch) =>
      data.length === EMPTY ? (
        <EmptyStateForCollection
          description={descriptionOfEmptyCollection}
          headingLevel={headingLevel}
          nameOfEntity={namesOfEntity.singular}
        />
      ) : (
        <EmptyStateForSearchResults
          headingLevel={headingLevel}
          nameOfEntity={namesOfEntity.plural}
          queryOfSearch={queryOfSearch}
        />
      )
    }
    responsiveMode="mobile-cards"
    rowForMobile={rowForMobile}
    valueOfSearch={valueOfSearch}
  />
);

export { DataTableOfEntities };
export type { PropsOfDataTableOfEntities };
