import { IconSearch } from "@tabler/icons-react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";

const ONE_RESULT = 1;

interface PropsOfSearchInput extends React.ComponentProps<"input"> {
  amountOfFilteredResults: number;
}

const SearchInputSkeleton = () => (
  <Skeleton className="h-[40.5px] rounded-3xl" />
);

const SearchInput = ({
  amountOfFilteredResults,
  ...props
}: PropsOfSearchInput) => (
  <InputGroup>
    <InputGroupInput placeholder="Search..." {...props} />
    <InputGroupAddon>
      <IconSearch />
    </InputGroupAddon>
    <InputGroupAddon align="inline-end">
      {amountOfFilteredResults}{" "}
      {amountOfFilteredResults === ONE_RESULT ? "result" : "results"}
    </InputGroupAddon>
  </InputGroup>
);

export { SearchInput, SearchInputSkeleton };
