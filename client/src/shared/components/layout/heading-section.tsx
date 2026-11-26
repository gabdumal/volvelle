import { cn } from "cn";

const HEADING_CLASSES = {
  h1: "heading-1",
  h2: "heading-2",
  h3: "heading-3",
} as const;

const HEADING_ARIA_LEVELS = {
  h1: 1,
  h2: 2,
  h3: 3,
} as const;

type HeadingLevel = keyof typeof HEADING_CLASSES;

interface PropsOfHeadingSection {
  level?: HeadingLevel;
  subtitle?: string;
  title: string;
}

const HeadingSection = ({ level = "h1", subtitle, title }: PropsOfHeadingSection) => {
  const subHeading =
    typeof subtitle === "undefined" ? null : <p className="muted-caption">{subtitle}</p>;

  return (
    <section className="flex min-w-0 flex-col">
      <details className="resource-title-disclosure">
        <summary className="resource-title-disclosure__summary">
          <span
            aria-level={HEADING_ARIA_LEVELS[level]}
            className={cn(HEADING_CLASSES[level], "resource-title-disclosure__text wrap-anywhere")}
            role="heading"
          >
            {title}
          </span>
          <span aria-hidden="true" className="resource-title-disclosure__indicator" />
        </summary>
      </details>
      {subHeading}
    </section>
  );
};

export { HeadingSection };
export type { PropsOfHeadingSection };
