import { createFileRoute } from "@tanstack/react-router";

import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/shared/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/shared/components/ui/radio-group";
import { type Theme, isTheme, useTheme } from "@/shared/providers/provider-for-theme";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const OptionForTheme = ({
  descriptionOfOption,
  nameOfOption,
  valueOfOption,
}: {
  descriptionOfOption: string;
  nameOfOption: string;
  valueOfOption: Theme;
}) => (
  <FieldLabel htmlFor={`theme-${valueOfOption}`}>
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
      <FieldGroup>
        <FieldSet>
          <FieldLegend>Theme</FieldLegend>
          <FieldDescription>Customize how Volvelle looks on your device.</FieldDescription>
          <RadioGroup
            aria-label="Theme"
            className="grid grid-cols-1 @md/page:grid-cols-2 @2xl/page:grid-cols-3"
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
      </FieldGroup>
    </Section>
  );
};

const RouteViewForSettings = () => (
  <Page title="Settings" width="limited">
    <SectionForAppearance />
  </Page>
);

const Route = createFileRoute("/settings")({
  component: RouteViewForSettings,
  loader: loaderForStateOfDevelopmentRoute("/settings"),
});

export { Route };
