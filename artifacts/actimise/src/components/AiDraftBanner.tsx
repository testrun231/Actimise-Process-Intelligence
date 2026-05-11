import { Sparkles, AlertTriangle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

interface AiDraftBannerProps {
  message?: string;
  clientFacing?: boolean;
}

export function AiDraftBanner({ message, clientFacing }: AiDraftBannerProps) {
  if (clientFacing) {
    return (
      <Alert className="border-blue-200 bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200 dark:border-blue-800">
        <Sparkles className="h-4 w-4 text-blue-600" />
        <AlertDescription className="font-medium">
          {message ?? "Prepared from your programme data. Review and share any corrections with your consultant."}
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
