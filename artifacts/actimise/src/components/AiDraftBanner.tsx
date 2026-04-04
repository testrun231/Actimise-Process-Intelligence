import { AlertTriangle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function AiDraftBanner({ message }: { message?: string }) {
  return (
    <Alert className="border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-700">
      <AlertTriangle className="h-4 w-4 text-amber-600" />
      <AlertDescription className="font-medium">
        {message ?? "AI Draft — For Consultant Review. Verify all content before sharing with the client."}
      </AlertDescription>
    </Alert>
  );
}
