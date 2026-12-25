"use client";

import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { RowActionsTrigger } from "@/components/DynamicContextMenu";
import { Dropdown, type DropdownOption } from "@/components/ui/molecules/dropdown";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Table, type Column } from "@/components/ui/organisms/table";
import { describeError } from "@/lib/networking";
import type { Loaded } from "@/lib/use-loaded";

export interface ResourceTableProps<T extends { id: string }> {
  /** Noun in plural, such as "subnets". */
  what: string;
  loaded: Loaded<T[]>;
  columns: Column<T>[];
  /** Names the fields the filter searches. It compares the row's own values, not what a cell shows. */
  filterPlaceholder: string;
  emptyMessage: string;
  /** Actions on a row. A row without any has no menu. */
  actions?: (row: T) => DropdownOption[];
  /** What screen readers call a row's menu, for rows without a name. */
  labelOf?: (row: T) => string;
}

/** A table of loaded rows, which shows that it loads, that loading failed, or that it is empty. */
export function ResourceTable<T extends { id: string; name?: string }>({
  what,
  loaded,
  columns,
  filterPlaceholder,
  emptyMessage,
  actions,
  labelOf = (row) => row.name ?? row.id,
}: ResourceTableProps<T>) {
  if (!loaded.data) {
    return loaded.error ? (
      <LoadError what={what} message={describeError(loaded.error)} onRetry={loaded.reload} />
    ) : (
      <LoadingRows what={what} />
    );
  }
  const hasActions = actions && loaded.data.some((row) => actions(row).length > 0);
  const actionColumn: Column<T> = {
    key: "actions",
    header: "",
    cell: (row) => {
      const options = actions?.(row) ?? [];
      return options.length > 0 ? (
        <Dropdown
          trigger={<RowActionsTrigger title={`Actions for ${labelOf(row)}`} />}
          options={options}
          position="right"
          usePortal
        />
      ) : null;
    },
  };
  return (
    <Table
      itemLabel={what}
      columns={hasActions ? [...columns, actionColumn] : columns}
      data={loaded.data}
      filterPlaceholder={filterPlaceholder}
      emptyMessage={emptyMessage}
      getRowId={(row) => row.id}
    />
  );
}

export function LoadingRows({ what }: { what: string }) {
  return (
    <div className="flex justify-center py-12" role="status" aria-label={`Loading ${what}`}>
      <Loader2 className="h-8 w-8 animate-spin text-console-muted" aria-hidden />
    </div>
  );
}

/** A line of explanation and a button above a table. */
export function TableIntro({ text, action }: { text: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <p className="max-w-3xl text-sm text-console-muted">{text}</p>
      {action}
    </div>
  );
}
