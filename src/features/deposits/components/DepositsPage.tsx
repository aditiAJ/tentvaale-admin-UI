"use client";

import { useCallback } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { IS_MOCK } from "@/services/data-source";
import { DEMO_DEPOSIT_EXAMPLES } from "@/mock-data/seed";
import { DepositLedger } from "@/features/deposits/components/DepositLedger";
import { DepositPanel } from "@/features/deposits/components/DepositPanel";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";

/**
 * Every deposit, with one opened in a panel over the list. The open one is in the address (`?orderId=`), so an order can
 * link to its deposit and the browser's (or phone's) Back closes the panel. The address is changed in place, without a
 * trip to the server, so the list keeps its filter, page and scroll position.
 */
export function DepositsPage() {
  const pathname = usePathname();
  const orderId = useSearchParams().get("orderId")?.trim() ?? "";

  const open = useCallback(
    (id: string) => window.history.pushState(null, "", `${pathname}?orderId=${encodeURIComponent(id)}`),
    [pathname],
  );
  const close = useCallback(() => window.history.replaceState(null, "", pathname), [pathname]);

  return (
    <div className="space-y-4">
      <PageHeader title="Deposits" />

      {IS_MOCK ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Try:</span>
          {DEMO_DEPOSIT_EXAMPLES.map((example) => (
            <Button key={example.orderId} variant="outline" size="sm" onClick={() => open(example.orderId)}>
              {example.orderNumber}
            </Button>
          ))}
        </div>
      ) : (
        <DepositLedger onOpen={open} />
      )}

      {orderId ? <DepositPanel key={orderId} orderId={orderId} onClose={close} /> : null}
    </div>
  );
}
