import { cn } from "cn";

const HEADING_CLASSES = {
  h1: "heading-1",
  h2: "heading-2",
  h3: "heading-3",
} as const;

type HeadingLevel = keyof typeof HEADING_CLASSES;

interface PropsOfHeadingSection {
  id?: string;
  level?: HeadingLevel;
  subtitle?: string;
  title: string;
}

const HeadingSection = ({ id, level = "h1", subtitle, title }: PropsOfHeadingSection) => {
  const Heading = level;
  const subHeading =
    typeof subtitle === "undefined" ? null : <p className="muted-caption">{subtitle}</p>;

  return (
    <div className="flex min-w-0 flex-col">
      <Heading
        className={cn(
          HEADING_CLASSES[level],
          level === "h1",
          "max-w-xl text-balance wrap-anywhere hyphens-none",
        )}
        id={id}
      >
        {title}
      </Heading>
      {subHeading}
    </div>
  );
};

export { HeadingSection };
export type { PropsOfHeadingSection };
