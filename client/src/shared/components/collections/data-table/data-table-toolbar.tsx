import { SearchInput } from "@/shared/components/collections/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";

interface MobileSortOption {
  columnId: string;
  label: string;
}

interface PropsOfDataTableToolbar {
  amountOfResults: number;
  hasMobileView: boolean;
  mobileSort?: MobileSortOption;
  mobileSortValue: "asc" | "desc" | "none";
  onMobileSortChange: (value: string | null) => void;
  onSearchChange: (value: string) => void;
  searchLabel: string;
  searchPlaceholder: string;
  searchValue: string;
}

const getMobileSortLabel = (
  value: PropsOfDataTableToolbar["mobileSortValue"],
  label: string,
): string => {
  if (value === "asc") {
    return `${label} (A–Z)`;
  }

  if (value === "desc") {
    return `${label} (Z–A)`;
  }

  return "Default order";
};

const DataTableToolbar = ({
  amountOfResults,
  hasMobileView,
  mobileSort,
  mobileSortValue,
  onMobileSortChange,
  onSearchChange,
  searchLabel,
  searchPlaceholder,
  searchValue,
}: PropsOfDataTableToolbar) => {
  const selectedMobileSortLabel = mobileSort
    ? getMobileSortLabel(mobileSortValue, mobileSort.label)
    : "";

  return (
    <div className="flex min-w-0 flex-col gap-2 @md/page:flex-row @md/page:items-center">
      <div className="min-w-0 flex-1">
        <SearchInput
          amountOfResults={amountOfResults}
          aria-label={searchLabel}
          className="w-full"
          onChange={(event) => {
            onSearchChange(event.currentTarget.value);
          }}
          placeholder={searchPlaceholder}
          value={searchValue}
        />
      </div>
      {hasMobileView && mobileSort ? (
        <div className="w-full @md/page:w-36 @2xl/page:hidden">
          <Select onValueChange={onMobileSortChange} value={mobileSortValue}>
            <SelectTrigger aria-label={`Sort by ${mobileSort.label}`} className="w-full" size="sm">
              <SelectValue>{selectedMobileSortLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Default order</SelectItem>
              <SelectItem value="asc">{`${mobileSort.label} (A–Z)`}</SelectItem>
              <SelectItem value="desc">{`${mobileSort.label} (Z–A)`}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </div>
  );
};

export { DataTableToolbar };
export type { MobileSortOption, PropsOfDataTableToolbar };
