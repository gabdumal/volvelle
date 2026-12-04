import { IconDownload } from "@tabler/icons-react";

import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/shared/components/ui/code-block";

const TIMEOUT_TO_DOWNLOAD = 1_000;

interface PropsOfSectionOfLudiiDescription {
  content: string;
  nameOfSourceFile: string;
}

const SectionOfLudiiDescription = ({
  content,
  nameOfSourceFile,
}: PropsOfSectionOfLudiiDescription) => {
  const handleDownloadSource = (): void => {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.download = nameOfSourceFile;
    anchor.href = objectUrl;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, TIMEOUT_TO_DOWNLOAD);
  };

  return (
    <Section title="Ludii description">
      <CodeBlock size="sm">
        <CodeBlockHeader>
          <CodeBlockTitle title={nameOfSourceFile}>{nameOfSourceFile}</CodeBlockTitle>
          <CodeBlockActions>
            <Button
              aria-label={`Download ${nameOfSourceFile}`}
              onClick={handleDownloadSource}
              size="icon-xs"
              title={`Download ${nameOfSourceFile}`}
              variant="ghost"
            >
              <IconDownload aria-hidden="true" />
            </Button>
            <CodeBlockCopyButton value={content} />
          </CodeBlockActions>
        </CodeBlockHeader>
        <CodeBlockContent lineNumbers>{content}</CodeBlockContent>
      </CodeBlock>
    </Section>
  );
};

export { SectionOfLudiiDescription };
export type { PropsOfSectionOfLudiiDescription };
