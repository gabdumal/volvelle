import { useEffect } from "react";

import { type ContextOfErrorReport, reportError } from "@/shared/diagnostics/report-error";

const useReportError = (error: unknown, context: ContextOfErrorReport): void => {
  useEffect(() => {
    if (typeof error !== "undefined" && error !== null) {
      reportError(error, context);
    }
  }, [context, error]);
};

export { useReportError };
