import { invoke } from "@tauri-apps/api/core";

import { Page } from "@/components/page/page";
import { Button } from "@/components/ui/button";

const Dashboard = () => {
  const ping = async () => {
    try {
      const response = await invoke<string>("ludii_ping");
      window.alert(response);
    } catch (error) {
      window.alert(`Ludii ping failed: ${String(error)}`);
    }
  };

  return (
    <Page
      propsOfHeader={{
        propsOfButtonsSection: {
          children: [
            <Button key="ping" onClick={ping}>
              Ping Ludii
            </Button>,
          ],
        },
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
