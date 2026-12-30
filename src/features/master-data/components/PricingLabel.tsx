import type { CustomerView } from "@/features/master-data/types";
import { Badge } from "@/components/ui/badge";

/** The rate a customer is quoted at: retail, or for an event planner the product's wholesale rate moved by their discount. */
export function PricingLabel({ customer }: { customer: CustomerView }) {
  if (customer.accountType !== "EVENT_PLANNER") {
    const percent = customer.customerDiscountPercent ?? 0;
    if (percent === 0) return <span className="text-muted-foreground">Retail</span>;
    return (
      <Badge variant="success" title="Quoted the retail rate less this percentage.">
        {percent}% off retail
      </Badge>
    );
  }
  const discount = customer.plannerDiscountPercent ?? 20;
  if (discount === 0) return <span className="text-muted-foreground">Retail</span>;
  return (
    <Badge variant="success" title="Event planners are quoted the wholesale rate. A discount above 20 gives them more off, below 20 less.">
      {discount === 20 ? "Wholesale rate" : `Wholesale, ${discount}% discount`}
    </Badge>
  );
}

export function CustomerTypeBadge({ customer }: { customer: CustomerView }) {
  const planner = customer.accountType === "EVENT_PLANNER";
  return <Badge variant={planner ? "outline" : "default"}>{planner ? "Event planner" : "Customer"}</Badge>;
}
