import { IconChevronDown } from "@tabler/icons-react";

import { Button } from "@/shared/components/ui/button";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
} from "@/shared/components/ui/code-block";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfErrorDetails {
  error: unknown;
}

const ErrorDetails = ({ error }: PropsOfErrorDetails) => {
  const details = getMessageOfError(error, "No technical details were provided.");

  return (
    <Collapsible className="w-full">
      <CollapsibleTrigger
        render={
          <Button className="w-full" size="sm" variant="ghost">
            Technical details
            <IconChevronDown aria-hidden="true" />
          </Button>
        }
      />
      <CollapsibleContent className="pt-2">
        <CodeBlock size="sm">
          <CodeBlockHeader>
            <CodeBlockActions>
              <CodeBlockCopyButton value={details} />
            </CodeBlockActions>
          </CodeBlockHeader>
          <CodeBlockContent className="max-h-48 w-full scroll-fade-y" lineNumbers wrap>
            {details}
          </CodeBlockContent>
        </CodeBlock>
      </CollapsibleContent>
    </Collapsible>
  );
};

export { ErrorDetails };
export type { PropsOfErrorDetails };
