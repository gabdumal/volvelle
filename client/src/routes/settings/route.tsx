import { createFileRoute } from "@tanstack/react-router";

import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/shared/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/shared/components/ui/radio-group";
import { type Theme, isTheme, useTheme } from "@/shared/providers/provider-for-theme";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

import { SectionOfDataSafety } from "./-sections/section-of-data-safety";
import { SectionOfPerformance } from "./-sections/section-of-performance";

const OptionForTheme = ({
  descriptionOfOption,
  nameOfOption,
  valueOfOption,
}: {
  descriptionOfOption: string;
  nameOfOption: string;
  valueOfOption: Theme;
}) => (
  <FieldLabel className="min-w-0 flex-1 basis-92" htmlFor={`theme-${valueOfOption}`}>
    <Field orientation="horizontal">
      <FieldContent>
        <FieldTitle>{nameOfOption}</FieldTitle>
        <FieldDescription>{descriptionOfOption}</FieldDescription>
      </FieldContent>
      <RadioGroupItem id={`theme-${valueOfOption}`} value={valueOfOption} />
    </Field>
  </FieldLabel>
);

const SectionForAppearance = () => {
  const { setTheme, theme } = useTheme();

  const handleThemeChange = (value: unknown) => {
    if (isTheme(value)) {
      setTheme(value);
    }
  };

  return (
    <Section title="Appearance">
      <FieldSet>
        <FieldLegend>Theme</FieldLegend>
        <FieldDescription>Customize how Volvelle looks on your device.</FieldDescription>
        <RadioGroup
          aria-label="Theme"
          className="flex flex-wrap gap-3"
          onValueChange={handleThemeChange}
          value={theme}
        >
          <OptionForTheme
            descriptionOfOption="Always use the light appearance."
            nameOfOption="Light"
            valueOfOption="light"
          />
          <OptionForTheme
            descriptionOfOption="Always use the dark appearance."
            nameOfOption="Dark"
            valueOfOption="dark"
          />
          <OptionForTheme
            descriptionOfOption="Follow your operating system preference."
            nameOfOption="System"
            valueOfOption="system"
          />
        </RadioGroup>
      </FieldSet>
    </Section>
  );
};

const ViewOfSettings = () => (
  <Page title="Settings" width="limited">
    <SectionForAppearance />
    <SectionOfPerformance />
    <SectionOfDataSafety />
  </Page>
);

const Route = createFileRoute("/settings")({
  component: ViewOfSettings,
  loader: loaderForStateOfDevelopmentRoute("/settings"),
});

export { Route };
