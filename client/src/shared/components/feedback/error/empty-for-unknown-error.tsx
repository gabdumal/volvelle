import { IconAlertTriangle } from "@tabler/icons-react";

import { EmptyDanger } from "@/shared/components/feedback/empty-danger";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
} from "@/shared/components/ui/code-block";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfEmptyForUnknownError {
  error: unknown;
}

const EmptyForUnknownError = ({ error }: PropsOfEmptyForUnknownError) => {
  const codeContent = getMessageOfError(error, "The route did not provide an error message.");

  return (
    <EmptyDanger
      description="An unexpected error prevented this page from being displayed."
      icon={<IconAlertTriangle />}
      title="Something went wrong"
    >
      <CodeBlock size="sm">
        <CodeBlockHeader>
          <CodeBlockActions>
            <CodeBlockCopyButton value={codeContent} />
          </CodeBlockActions>
        </CodeBlockHeader>
        <CodeBlockContent
          className="max-h-48 w-full scroll-fade-y *:wrap-anywhere"
          lineNumbers
          wrap
        >
          {codeContent}
        </CodeBlockContent>
      </CodeBlock>
    </EmptyDanger>
  );
};

export { EmptyForUnknownError };
export type { PropsOfEmptyForUnknownError };
