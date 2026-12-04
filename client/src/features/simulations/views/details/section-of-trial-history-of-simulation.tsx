import { IconHistory, IconSearch } from "@tabler/icons-react";

import type { DtoOfTrial } from "@/shared/api/generated/simulations/commands";
import type { StateOfQuery } from "@/shared/query/state-of-query";

import {
  CLASS_OF_TRIAL_COLUMN,
  COLUMNS_OF_TRIAL,
} from "@/features/simulations/tables/columns-of-trial";
import { OPTIONS_OF_TRIAL_STATUS_FILTER } from "@/features/simulations/tables/options-of-trial-filter";
import { DataTableOfRecords } from "@/shared/components/collections/data-table-of-records";
import { FiltersOfDataTable } from "@/shared/components/collections/data-table/controls/filters-of-data-table";
import { ResultsOfDataTable } from "@/shared/components/collections/data-table/controls/results-of-data-table";
import { SelectForDataTableFilter } from "@/shared/components/collections/data-table/controls/select-for-data-table-filter";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { DataLoadingErrorState } from "@/shared/components/feedback/states/data-loading-error-state";
import { Section } from "@/shared/components/layout/section";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfTrialHistoryOfSimulation {
  onRetry: () => Promise<void>;
  stateOfTrials: StateOfQuery<DtoOfTrial[]>;
}

const SectionOfTrialHistoryOfSimulation = ({
  onRetry,
  stateOfTrials,
}: PropsOfSectionOfTrialHistoryOfSimulation) => (
  <Section headingLevel="h2" title="Trial history" variant="data-table">
    {stateOfTrials.kind === "error" ? (
      <DataLoadingErrorState
        description="The trial history could not be loaded."
        error={stateOfTrials.error}
        onRetry={onRetry}
        title="Trial history unavailable"
      />
    ) : null}
    {stateOfTrials.kind === "loading" ? (
      <DataTableOfRecords<DtoOfTrial>
        ariaLabelOfTable="Trial history"
        columns={COLUMNS_OF_TRIAL}
        countOfColumnsForSkeleton={5}
        countOfFiltersForSkeleton={1}
        data={[]}
        getRowId={(trial) => trial.id}
        idsOfHiddenColumns={["search", "filterForStatus"]}
        isLoading
        labelForSearch="Search trial history"
        minimumWidthOfTable="min-w-[48rem]"
        responsiveMode="horizontal-scroll"
      />
    ) : null}
    {stateOfTrials.kind === "idle" ? (
      <EmptyState
        appearance="dashed"
        description="Trial records will appear here as the simulation progresses."
        icon={<IconHistory />}
        title="No trials available"
        tone="neutral"
      />
    ) : null}
    {stateOfTrials.kind === "data" ? (
      <div className="flex min-w-0 flex-col gap-3">
        {stateOfTrials.error === null ? null : (
          <ErrorAlert
            description="The latest trial history could not be loaded. Showing the last available records."
            error={stateOfTrials.error}
            title="Trial history may be out of date"
          />
        )}
        {stateOfTrials.data.length === EMPTY ? (
          <EmptyState
            appearance="dashed"
            description="Trial records will appear here as the simulation progresses."
            icon={<IconHistory />}
            title="No trials available"
            tone="neutral"
          />
        ) : (
          <DataTableOfRecords<DtoOfTrial>
            ariaLabelOfTable="Trial history"
            classNameOfColumn={(idOfColumn) => CLASS_OF_TRIAL_COLUMN[idOfColumn] ?? ""}
            columns={COLUMNS_OF_TRIAL}
            data={stateOfTrials.data}
            getRowId={(trial) => trial.id}
            idsOfHiddenColumns={["search", "filterForStatus"]}
            labelForSearch="Search trial history"
            minimumWidthOfTable="min-w-[48rem]"
            renderEmptyState={(table, valueOfSearch) => {
              const valueOfStatusFilter = table.getColumn("filterForStatus")?.getFilterValue();
              const hasActiveFilter =
                valueOfSearch.length > EMPTY ||
                (typeof valueOfStatusFilter === "string" && valueOfStatusFilter !== "all");

              return hasActiveFilter ? (
                <EmptyState
                  appearance="dashed"
                  description="Try changing the search terms or status filter."
                  icon={<IconSearch />}
                  title="No matching trials"
                  tone="neutral"
                />
              ) : (
                <EmptyState
                  appearance="dashed"
                  description="Trial records will appear here as the simulation progresses."
                  icon={<IconHistory />}
                  title="No trials available"
                  tone="neutral"
                />
              );
            }}
            renderResults={(table) => (
              <ResultsOfDataTable
                countOfItems={table.getFilteredRowModel().rows.length}
                countOfTotalItems={table.getCoreRowModel().rows.length}
                label="trials shown"
              />
            )}
            renderToolbar={(table) => (
              <FiltersOfDataTable>
                <SelectForDataTableFilter
                  ariaLabel="Filter trials by status"
                  idOfColumn="filterForStatus"
                  options={OPTIONS_OF_TRIAL_STATUS_FILTER}
                  size="sm"
                  table={table}
                />
              </FiltersOfDataTable>
            )}
            responsiveMode="horizontal-scroll"
            sizeOfPage={20}
            sortingOfInitialState={[{ desc: true, id: "number" }]}
          />
        )}
      </div>
    ) : null}
  </Section>
);

export { SectionOfTrialHistoryOfSimulation };
export type { PropsOfSectionOfTrialHistoryOfSimulation };
