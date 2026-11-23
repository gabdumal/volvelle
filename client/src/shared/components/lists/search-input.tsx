import type { ComponentProps } from "react";

import { IconSearch } from "@tabler/icons-react";

import { InputGroup, InputGroupAddon, InputGroupInput } from "@/shared/components/ui/input-group";
import { Skeleton } from "@/shared/components/ui/skeleton";

const ONE_RESULT = 1;

interface PropsOfSearchInput extends ComponentProps<"input"> {
  amountOfFilteredResults: number;
}

const getLabelOfSearchResults = (amountOfFilteredResults: number) => {
  if (amountOfFilteredResults === ONE_RESULT) {
    return "result";
  }

  return "results";
};

const SearchInputSkeleton = () => <Skeleton className="h-[40.5px] rounded-3xl" />;

const SearchInput = ({ amountOfFilteredResults, ...props }: PropsOfSearchInput) => (
  <InputGroup>
    <InputGroupInput placeholder="Search..." {...props} />
    <InputGroupAddon>
      <IconSearch />
    </InputGroupAddon>
    <InputGroupAddon align="inline-end">
      {amountOfFilteredResults} {getLabelOfSearchResults(amountOfFilteredResults)}
    </InputGroupAddon>
  </InputGroup>
);

export { SearchInput, SearchInputSkeleton };
