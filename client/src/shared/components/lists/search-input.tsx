import type { ComponentProps } from "react";

import { IconSearch } from "@tabler/icons-react";

import { InputGroup, InputGroupAddon, InputGroupInput } from "@/shared/components/ui/input-group";
import { Skeleton } from "@/shared/components/ui/skeleton";

const ONE_RESULT = 1;

interface PropsOfSearchInput extends ComponentProps<"input"> {
  amountOfResults: number;
}

const getLabelOfSearchResults = (amountOfResults: number): string =>
  amountOfResults === ONE_RESULT ? "result" : "results";

const SearchInputSkeleton = () => <Skeleton className="h-[40.5px] rounded-3xl" />;

const SearchInput = ({ amountOfResults, ...props }: PropsOfSearchInput) => (
  <InputGroup>
    <InputGroupInput placeholder="Search..." {...props} />
    <InputGroupAddon>
      <IconSearch />
    </InputGroupAddon>
    <InputGroupAddon align="inline-end">
      {amountOfResults} {getLabelOfSearchResults(amountOfResults)}
    </InputGroupAddon>
  </InputGroup>
);

export { SearchInput, SearchInputSkeleton };
