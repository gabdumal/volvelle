import { IconSearch } from "@tabler/icons-react";
import { type ComponentProps, useId } from "react";

import { Field, FieldLabel } from "@/shared/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/shared/components/ui/input-group";
import { Skeleton } from "@/shared/components/ui/skeleton";

const COUNT_OF_ONE_RESULT = 1;

interface PropsOfInputForSearch extends ComponentProps<"input"> {
  amountOfResults: number;
}

const getLabelOfSearchResults = (amountOfResults: number): string =>
  amountOfResults === COUNT_OF_ONE_RESULT ? "result" : "results";

const SkeletonOfInputForSearch = () => <Skeleton className="h-9 rounded-3xl" />;

const InputForSearch = ({
  amountOfResults,
  "aria-label": ariaLabel,
  id,
  placeholder = "Search...",
  ...props
}: PropsOfInputForSearch) => {
  const generatedId = useId();
  const idOfInput = id ?? generatedId;
  const label = ariaLabel ?? "Search";

  return (
    <Field>
      <FieldLabel className="sr-only" htmlFor={idOfInput}>
        {label}
      </FieldLabel>
      <InputGroup>
        <InputGroupInput
          aria-label={ariaLabel}
          id={idOfInput}
          placeholder={placeholder}
          {...props}
        />
        <InputGroupAddon>
          <IconSearch />
        </InputGroupAddon>
        <InputGroupAddon align="inline-end">
          <span className="tabular-nums">{amountOfResults}</span>{" "}
          {getLabelOfSearchResults(amountOfResults)}
        </InputGroupAddon>
      </InputGroup>
    </Field>
  );
};

export { InputForSearch, SkeletonOfInputForSearch };
