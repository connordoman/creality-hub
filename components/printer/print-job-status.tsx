import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const statusVariant: Record<
  string,
  "default" | "secondary" | "destructive" | "outline"
> = {
  completed: "default",
  printing: "default",
  cancelled: "destructive",
  canceled: "destructive",
  error: "destructive",
  klippy_shutdown: "destructive",
  klippy_disconnect: "destructive",
  server_exit: "destructive",
  interrupted: "outline",
  in_progress: "secondary",
};

export function formatJobStatus(status: string): string {
  return status.replaceAll("_", " ");
}

export function PrintJobStatusBadge({
  status,
  count,
  className,
}: {
  status: string;
  count?: number;
  className?: string;
}) {
  return (
    <Badge
      variant={statusVariant[status] ?? "secondary"}
      className={cn("capitalize", className)}
    >
      {formatJobStatus(status)}
      {count != null ? (
        <span className="tabular-nums opacity-80">{count}</span>
      ) : null}
    </Badge>
  );
}
