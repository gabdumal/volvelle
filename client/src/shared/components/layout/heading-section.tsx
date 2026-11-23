const HEADING_CLASSES = {
  h1: "heading-1",
  h2: "heading-2",
  h3: "heading-3",
} as const;

type HeadingLevel = keyof typeof HEADING_CLASSES;

interface PropsOfHeadingSection {
  level?: HeadingLevel;
  subtitle?: string;
  title: string;
}

const HeadingSection = ({ level = "h1", subtitle, title }: PropsOfHeadingSection) => {
  const Heading = level;

  const subHeading =
    typeof subtitle === "undefined" ? null : <p className="muted-caption">{subtitle}</p>;

  return (
    <section className="flex flex-col">
      <Heading className={HEADING_CLASSES[level]}>{title}</Heading>
      {subHeading}
    </section>
  );
};

export { HeadingSection };
export type { PropsOfHeadingSection };
