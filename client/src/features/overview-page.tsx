import { Page } from "@/components/page/page";
import { Button } from "@/components/ui/button";

const OverviewPage = () => (
  <Page
    propsOfHeader={{
      buttons: [
        <Button key="ping" size="sm">
          Ping Ludii
        </Button>,
      ],
      propsOfHeadingSection: {
        subtitle: "Welcome to Volvelle.",
        title: "Overview",
      },
    }}
  >
    Lorem ipsum
  </Page>
);

export { OverviewPage };
