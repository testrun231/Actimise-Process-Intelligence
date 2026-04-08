import { Sparkles, AlertTriangle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

interface AiDraftBannerProps {
  message?: string;
  clientFacing?: boolean;
}

export function AiDraftBanner({ message, clientFacing }: AiDraftBannerProps) {
  if (clientFacing) {
    return (
      <Alert className="border-teal-200 bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200 dark:border-teal-700">
        <Sparkles className="h-4 w-4 text-teal-600" />
        <AlertDescription className="font-medium">
          {message ?? "AI-assisted — generated from your captured data. Review and adjust as needed."}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Alert className="border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-700">
      <AlertTriangle className="h-4 w-4 text-amber-600" />
      <AlertDescription className="font-medium">
        {message ?? "AI Draft — For Consultant Review. Verify all content before sharing with the client."}
      </AlertDescription>
    </Alert>
  );
}
