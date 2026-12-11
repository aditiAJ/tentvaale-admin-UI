"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, UserRound } from "lucide-react";
import { deleteDriver, listDrivers, masterDataKeys } from "@/features/master-data/api";
import type { DriverView } from "@/features/master-data/types";
import { formatPhone } from "@/features/master-data/drivers";
import { DriverDialog } from "@/features/master-data/components/DriverDialog";
import { RowActions } from "@/features/master-data/components/RowActions";
import { useCan } from "@/features/auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";

/** The company's own drivers, by name: picked when one of the trucks is assigned to an order. */
export function DriversPanel() {
  const canAdd = useCan("TRUCK_ADD");
  const canEdit = useCan("TRUCK_EDIT");
  const canDelete = useCan("TRUCK_DELETE");
  const hasRowActions = canEdit || canDelete;
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<DriverView | null>(null);
  const [removing, setRemoving] = useState<DriverView | null>(null);

  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: masterDataKeys.drivers,
    queryFn: ({ signal }) => listDrivers(signal),
  });
  const drivers = data ?? [];

  const addButton = canAdd ? (
    <Button onClick={() => setCreating(true)}>
      <Plus />
      New driver
    </Button>
  ) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Pick a driver when you assign one of your trucks to an order. Each challan keeps its own copy of the name and phone.
        </p>
        {addButton}
      </div>

      <Card>
        <TableWrapper>
          <Table>
            <THead>
              <tr>
                <TH>Name</TH>
                <TH>Mobile number</TH>
                <TH>Licence number</TH>
                {hasRowActions ? (
                  <TH className="text-right">
                    <span className="sr-only">Actions</span>
                  </TH>
                ) : null}
              </tr>
            </THead>
            <TBody>
              {isPending ? <TableSkeleton columns={hasRowActions ? 4 : 3} /> : null}
              {drivers.map((driver) => (
                <TR key={driver.id}>
                  <TD className="font-medium">{driver.name}</TD>
                  <TD className="tabular">{formatPhone(driver.phone)}</TD>
                  <TD className="font-mono text-xs">
                    {driver.licenceNumber ?? <span className="font-sans text-muted-foreground">—</span>}
                  </TD>
                  {hasRowActions ? (
                    <TD>
                      <RowActions
                        label={driver.name}
                        onEdit={canEdit ? () => setEditing(driver) : undefined}
                        onRemove={canDelete ? () => setRemoving(driver) : undefined}
                      />
                    </TD>
                  ) : null}
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrapper>

        {isError ? (
          <EmptyState
            title="Could not load drivers"
            description={error instanceof Error ? error.message : undefined}
            action={
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            }
          />
        ) : null}

        {!isPending && !isError && drivers.length === 0 ? (
          <EmptyState
            icon={<UserRound />}
            title="No drivers yet"
            description="Add the people who drive your trucks."
            action={addButton}
          />
        ) : null}
      </Card>

      {creating ? <DriverDialog onClose={() => setCreating(false)} /> : null}
      {editing ? <DriverDialog existing={editing} onClose={() => setEditing(null)} /> : null}
      {removing ? (
        <ConfirmDialog
          title={`Delete ${removing.name}?`}
          description="Challans already written keep the driver's name and phone."
          confirmLabel="Delete driver"
          fallbackError="Could not delete the driver."
          action={() => deleteDriver(removing.id)}
          onDone={() => {
            queryClient.invalidateQueries({ queryKey: masterDataKeys.drivers });
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </div>
  );
}
