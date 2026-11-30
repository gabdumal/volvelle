import { IconAlertTriangle } from "@tabler/icons-react";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
} from "@/shared/components/ui/code-block";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfEmptyStateForUnknownError {
  error: unknown;
}

const EmptyStateForUnknownError = ({ error }: PropsOfEmptyStateForUnknownError) => {
  const codeContent = getMessageOfError(error, "The route did not provide an error message.");

  return (
    <EmptyState
      description="An unexpected error prevented this page from being displayed."
      icon={<IconAlertTriangle />}
      title="Something went wrong"
      variant="danger"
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
    </EmptyState>
  );
};

export { EmptyStateForUnknownError };
export type { PropsOfEmptyStateForUnknownError };
