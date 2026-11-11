import { Page } from "@/components/page/page";
import { Section } from "@/components/page/section";
import { type Theme, useTheme } from "@/components/theme-provider";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

const ThemeOption = ({
  optionDescription,
  optionName,
  optionValue,
}: {
  optionDescription: string;
  optionName: string;
  optionValue: Theme;
}) => (
  <FieldLabel htmlFor={`theme-${optionValue}`}>
    <Field orientation="horizontal">
      <FieldContent>
        <FieldTitle>{optionName}</FieldTitle>
        <FieldDescription>{optionDescription}</FieldDescription>
      </FieldContent>

      <RadioGroupItem id={`theme-${optionValue}`} value={optionValue} />
    </Field>
  </FieldLabel>
);

const AppearanceSection = () => {
  const { setTheme, theme } = useTheme();

  const handleThemeChange = (value: unknown) => {
    if (value === "system" || value === "light" || value === "dark") {
      setTheme(value);
    }
  };

  return (
    <Section
      propsOfHeader={{
        propsOfHeadingSection: {
          level: "h2",
          title: "Appearance",
        },
      }}
    >
      <FieldSet>
        <FieldLegend>Theme</FieldLegend>
        <FieldDescription>
          Customize how Volvelle looks on your device.
        </FieldDescription>

        <RadioGroup
          aria-label="Theme"
          className="grid grid-cols-1 @lg/page:grid-cols-2 @2xl/page:grid-cols-3"
          onValueChange={handleThemeChange}
          value={theme}
        >
          <ThemeOption
            optionDescription="Always use the light appearance."
            optionName="Light"
            optionValue="light"
          />
          <ThemeOption
            optionDescription="Always use the dark appearance."
            optionName="Dark"
            optionValue="dark"
          />
          <ThemeOption
            optionDescription="Follow your operating system preference."
            optionName="System"
            optionValue="system"
          />
        </RadioGroup>
      </FieldSet>
    </Section>
  );
};

const Settings = () => (
  <Page
    propsOfHeader={{
      propsOfHeadingSection: {
        title: "Settings",
      },
    }}
  >
    <AppearanceSection />
  </Page>
);

export { Settings };
