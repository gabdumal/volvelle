import { cn } from "cn";
import { useState } from "react";

import { Button } from "@/shared/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import { countGraphemes } from "@/shared/lib/strings";

const HEADING_CLASSES = {
  h1: "heading-1",
  h2: "heading-2",
  h3: "heading-3",
} as const;

const GRAPHEME_THRESHOLD_FOR_COLLAPSE = 48;

type HeadingLevel = keyof typeof HEADING_CLASSES;

interface PropsOfHeadingSection {
  level?: HeadingLevel;
  subtitle?: string;
  title: string;
}

const HeadingSection = ({ level = "h1", subtitle, title }: PropsOfHeadingSection) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const Heading = level;
  const shouldOfferExpansion = countGraphemes(title) > GRAPHEME_THRESHOLD_FOR_COLLAPSE;
  const subHeading =
    typeof subtitle === "undefined" ? null : <p className="muted-caption">{subtitle}</p>;

  return (
    <section className="flex min-w-0 flex-col">
      {shouldOfferExpansion ? (
        <Collapsible onOpenChange={setIsExpanded} open={isExpanded}>
          {isExpanded ? null : <Heading className="line-clamp-2 wrap-anywhere">{title}</Heading>}
          <CollapsibleContent className="min-w-0">
            <Heading className="wrap-anywhere">{title}</Heading>
          </CollapsibleContent>
          <CollapsibleTrigger
            render={<Button className="mt-1 h-auto px-1 py-0 text-xs" size="xs" variant="ghost" />}
          >
            {isExpanded ? "Show less" : "Show full title"}
          </CollapsibleTrigger>
        </Collapsible>
      ) : (
        <Heading className={cn("wrap-anywhere", HEADING_CLASSES[level])}>{title}</Heading>
      )}
      {subHeading}
    </section>
  );
};

export { HeadingSection };
export type { PropsOfHeadingSection };
