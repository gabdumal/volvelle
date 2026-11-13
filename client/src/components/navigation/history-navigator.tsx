import { IconArrowLeft, IconArrowRight } from "@tabler/icons-react";
import { useNavigate } from "react-router";

import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { useNavigationAvailability } from "@/hooks/use-navigation-availability";
import { navigateWithErrorToast } from "@/lib/navigate-with-error-toast";

const backwardsInHistory = -1;
const forwardsInHistory = 1;

const HistoryNavigator = () => {
  const navigate = useNavigate();

  const { canGoBack, canGoForward } = useNavigationAvailability();

  return (
    <ButtonGroup aria-label="Navigator in history">
      <Button
        aria-label="Go back"
        disabled={!canGoBack}
        onClick={() => {
          navigateWithErrorToast(navigate, backwardsInHistory, {
            description: "Could not go back in history.",
          });
        }}
        size="icon-sm"
        title="Go back"
        variant="outline"
      >
        <IconArrowLeft />
      </Button>

      <Button
        aria-label="Go forward"
        disabled={!canGoForward}
        onClick={() => {
          navigateWithErrorToast(navigate, forwardsInHistory, {
            description: "Could not go forward in history.",
          });
        }}
        size="icon-sm"
        title="Go forward"
        variant="outline"
      >
        <IconArrowRight />
      </Button>
    </ButtonGroup>
  );
};

export { HistoryNavigator };
