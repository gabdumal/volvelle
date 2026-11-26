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
}: PropsOfDataTableToolbar) => (
  <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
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
      <div className="w-full sm:w-40 md:hidden">
        <Select onValueChange={onMobileSortChange} value={mobileSortValue}>
          <SelectTrigger aria-label={`Sort by ${mobileSort.label}`} className="w-full" size="sm">
            <SelectValue placeholder={`Sort by ${mobileSort.label}`} />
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

export { DataTableToolbar };
export type { MobileSortOption, PropsOfDataTableToolbar };
