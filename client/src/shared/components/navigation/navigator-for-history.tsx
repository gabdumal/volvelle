import { IconArrowLeft, IconArrowRight } from "@tabler/icons-react";
import { useRouter } from "@tanstack/react-router";

import { Button } from "@/shared/components/ui/button";
import { ButtonGroup } from "@/shared/components/ui/button-group";
import { useNavigationAvailability } from "@/shared/hooks/use-navigation-availability";

const NavigatorForHistory = () => {
  const router = useRouter();
  const { canGoBack, canGoForward } = useNavigationAvailability();

  return (
    <ButtonGroup aria-label="Navigator in history">
      <Button
        aria-label="Go back"
        disabled={!canGoBack}
        onClick={() => {
          router.history.back();
        }}
        size="icon-sm"
        title="Go back"
        variant="outline"
      >
        <IconArrowLeft aria-hidden="true" />
      </Button>

      <Button
        aria-label="Go forward"
        disabled={!canGoForward}
        onClick={() => {
          router.history.forward();
        }}
        size="icon-sm"
        title="Go forward"
        variant="outline"
      >
        <IconArrowRight aria-hidden="true" />
      </Button>
    </ButtonGroup>
  );
};

export { NavigatorForHistory };
