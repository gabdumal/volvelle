import { invoke } from "@tauri-apps/api/core";

import { Page } from "@/components/page/page";
import { Button } from "@/components/ui/button";
import { formatErrorMessage } from "@/lib/format-error-message";

const Dashboard = () => {
  const ping = async () => {
    try {
      const response = await invoke<string>("ludii_ping");
      window.alert(response);
    } catch (error) {
      window.alert(
        formatErrorMessage(error, "Ludii ping failed. Please try again."),
      );
    }
  };

  return (
    <Page
      propsOfHeader={{
        buttons: [
          <Button key="ping" onClick={ping} size={"sm"}>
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
};

export { Dashboard };
