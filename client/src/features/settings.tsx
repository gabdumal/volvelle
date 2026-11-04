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
    <FieldSet className="gap-3">
      <FieldLegend>Appearance</FieldLegend>
      <FieldDescription>
        Customize how Volvelle looks on your device.
      </FieldDescription>

      <RadioGroup
        aria-label="Theme"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        onValueChange={handleThemeChange}
        value={theme}
      >
        <ThemeOption
          optionDescription="Follow your operating system preference."
          optionName="System"
          optionValue="system"
        />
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
      </RadioGroup>
    </FieldSet>
  );
};

const Settings = () => (
  <section className="feature-page">
    <header className="feature-page-header">
      <h1 className="heading-1">Settings</h1>
    </header>

    <AppearanceSection />
  </section>
);

export { Settings };
