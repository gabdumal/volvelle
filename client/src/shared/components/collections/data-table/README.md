# Shared DataTable

All collection tables use the same TanStack Table engine. Feature folders define their data, columns, and domain-specific filters; the shared collection components own table state and presentation.

## Structure

- `core/` owns the TanStack instance and the enabled table features.
- `columns/` contains reusable column factories and sortable headers.
- `controls/` contains search, filter, bulk-action, result-count, and pagination controls.
- `views/` renders desktop tables, optional mobile-card views, and loading skeletons.
- `layout/` contains the shared bordered and horizontally scrollable table frame.

## Responsibilities

`DataTable` owns sorting, pagination, column filters, and local or controlled search state. Search is represented by a hidden `search` column so it participates in the same filtering model as feature-specific filters.

Feature-specific column factories define visible columns and hidden filter columns. They also provide domain-specific filter functions; the shared engine does not know what a Project, Prototype, or Variant represents.

`DataTableToolbar`, `DataTableFilters`, `DataTableFilterSelect`, and `DataTableClearFilters` compose the controls for each table. `DataTableView` renders the configured rows with the existing shadcn Table primitives. It supports horizontal scrolling and an optional mobile-card renderer.

`EntityDataTable` is a thin adapter for entities that share Name/Notes columns and a mobile row renderer. Projects and Prototypes use it rather than duplicating table composition.

## Variant tables

Both Variant tabs use the same `VariantsTable` and `createColumnsOfVariant` factory. Included omits the Include column and inclusion-status filter. Manage variants adds both through configuration and supplies staged activation state. Bulk actions operate on the complete filtered row model, not only the current page.

Both tab headings use `Section` with its `data-table` CVA variant. The table itself remains full-width and horizontally scrolls when its configured minimum width exceeds the available space.
