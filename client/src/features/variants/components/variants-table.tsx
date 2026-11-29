import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import {
  VariantOptionBadges,
  VariantOriginBadges,
} from "@/features/variants/components/variant-display";
import { labelOfVariant } from "@/features/variants/variant.utils";
import { BasicDataTable } from "@/shared/components/collections/basic-data-table";
import { EntityNameButton } from "@/shared/components/collections/entity-name-button";
import { Field, FieldLabel } from "@/shared/components/ui/field";
import { TableCell, TableRow } from "@/shared/components/ui/table";

type ActivationByVariantId = Readonly<Partial<Record<string, boolean>>>;

interface IncludeColumnOfVariantsTable {
  activationById: ActivationByVariantId;
  disabled: boolean;
  onChange: (idOfVariant: string, isIncluded: boolean) => void;
}

interface PropsOfVariantsTable {
  emptyMessage?: string;
  include?: IncludeColumnOfVariantsTable;
  onSelectVariant: (variant: DtoOfVariant) => void;
  variants: readonly DtoOfVariant[];
}

const COLUMN_COUNT_WITHOUT_INCLUDE = 3;
const COLUMN_COUNT_WITH_INCLUDE = 4;
const EMPTY_COLLECTION_LENGTH = 0;

const VariantsTable = ({
  emptyMessage,
  include,
  onSelectVariant,
  variants,
}: PropsOfVariantsTable) => {
  const columnCount =
    typeof include === "undefined" ? COLUMN_COUNT_WITHOUT_INCLUDE : COLUMN_COUNT_WITH_INCLUDE;

  return (
    <BasicDataTable
      columns={[
        { className: "min-w-52", id: "name", label: "Name" },
        { className: "min-w-52", id: "origins", label: "Origins" },
        { className: "min-w-72", id: "options", label: "Options" },
        ...(typeof include === "undefined"
          ? []
          : [{ className: "w-28 text-right", id: "include", label: "Include" }]),
      ]}
    >
      {variants.map((variant) => (
        <TableRow key={variant.id}>
          <TableCell className="whitespace-normal">
            <EntityNameButton
              aria-label={`Open variant: ${labelOfVariant(variant)}`}
              disabled={include?.disabled ?? false}
              onClick={() => {
                onSelectVariant(variant);
              }}
            >
              {labelOfVariant(variant)}
            </EntityNameButton>
            {variant.notes.length > EMPTY_COLLECTION_LENGTH ? (
              <p className="max-w-xs truncate text-xs text-muted-foreground">{variant.notes}</p>
            ) : null}
          </TableCell>
          <TableCell className="whitespace-normal">
            <VariantOriginBadges origins={variant.origins} />
          </TableCell>
          <TableCell className="whitespace-normal">
            {variant.effectiveOptions.length > EMPTY_COLLECTION_LENGTH ? (
              <VariantOptionBadges options={variant.effectiveOptions} />
            ) : (
              <span className="text-xs text-muted-foreground">Default options</span>
            )}
          </TableCell>
          {typeof include === "undefined" ? null : (
            <TableCell className="text-right">
              <Field className="w-auto justify-end" orientation="horizontal">
                <FieldLabel className="sr-only" htmlFor={`include-${variant.id}`}>
                  Include {labelOfVariant(variant)}
                </FieldLabel>
                <input
                  checked={include.activationById[variant.id] ?? variant.isActive}
                  className="size-4 accent-primary"
                  disabled={include.disabled}
                  id={`include-${variant.id}`}
                  onChange={(event) => {
                    include.onChange(variant.id, event.currentTarget.checked);
                  }}
                  type="checkbox"
                />
              </Field>
            </TableCell>
          )}
        </TableRow>
      ))}
      {variants.length === EMPTY_COLLECTION_LENGTH && typeof emptyMessage !== "undefined" ? (
        <TableRow>
          <TableCell
            className="h-28 text-center text-sm text-muted-foreground"
            colSpan={columnCount}
          >
            {emptyMessage}
          </TableCell>
        </TableRow>
      ) : null}
    </BasicDataTable>
  );
};

export { VariantsTable };
export type { IncludeColumnOfVariantsTable, PropsOfVariantsTable };
