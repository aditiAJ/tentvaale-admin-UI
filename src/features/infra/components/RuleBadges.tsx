import { Badge } from "@/components/ui/badge";

/** "Rule not confirmed: D10" for each rule a result used that the client has not confirmed yet. */
export function RuleBadges({ codes }: { codes: string[] }) {
  if (!codes.length) return null;
  return (
    <div className="flex flex-wrap gap-1" aria-label="Rules not confirmed yet">
      {codes.map((code) => (
        <Badge key={code} variant="warning" title="Still to be confirmed by the client: see Settings › Infra rules">
          Rule not confirmed: {code}
        </Badge>
      ))}
    </div>
  );
}
