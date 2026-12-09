import { cn } from "cn";

const HEADING_CLASSES = {
  h1: "heading-1",
  h2: "heading-2",
  h3: "heading-3",
  h4: "heading-4",
  h5: "heading-5",
  h6: "heading-6",
} as const;

type HeadingLevel = keyof typeof HEADING_CLASSES;

interface PropsOfHeadingBlock {
  id?: string;
  level?: HeadingLevel;
  subtitle?: string;
  title: string;
}

const HeadingBlock = ({ id, level = "h1", subtitle, title }: PropsOfHeadingBlock) => {
  const Heading = level;
  const subHeading =
    typeof subtitle === "undefined" ? null : (
      <p className="text-sm wrap-break-word text-muted-foreground">{subtitle}</p>
    );

  return (
    <div className="flex min-w-0 flex-col">
      <Heading
        className={cn("wrap-break-word", HEADING_CLASSES[level])}
        {...(level === "h1" ? { "data-page-title": "true" } : {})}
        id={id}
      >
        {title}
      </Heading>
      {subHeading}
    </div>
  );
};

export { HeadingBlock };
export type { HeadingLevel, PropsOfHeadingBlock };
