import { IconChevronDown } from "@tabler/icons-react";

import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
import { Button } from "@/shared/components/ui/button";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/shared/components/ui/code-block";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import { getDiagnosticDetails } from "@/shared/diagnostics/format-diagnostic-details";

interface PropsOfErrorDetails {
  error: unknown;
}

const ErrorDetails = ({ error }: PropsOfErrorDetails) => {
  const details = getDiagnosticDetails(error);

  return (
    <Collapsible className="flex w-full flex-col">
      <ContainerOfPills>
        <CollapsibleTrigger
          render={
            <Button size="sm" variant="ghost">
              Diagnostic details
              <IconChevronDown aria-hidden="true" />
            </Button>
          }
        />
      </ContainerOfPills>

      <CollapsibleContent className="pt-1">
        <CodeBlock size="sm">
          <CodeBlockHeader>
            <CodeBlockTitle>Diagnostic information</CodeBlockTitle>
            <CodeBlockActions>
              <CodeBlockCopyButton value={details} />
            </CodeBlockActions>
          </CodeBlockHeader>
          <CodeBlockContent className="max-h-48 w-full scroll-fade-y" wrap>
            {details}
          </CodeBlockContent>
        </CodeBlock>
      </CollapsibleContent>
    </Collapsible>
  );
};

export { ErrorDetails };
export type { PropsOfErrorDetails };
