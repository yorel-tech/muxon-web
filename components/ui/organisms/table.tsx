"use client";

import { forwardRef, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Columns3,
  Search,
  X,
} from "lucide-react";
import { useOnClickOutside } from "@/lib/use-on-click-outside";
import { cn } from "@/lib/utils";

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortable?: boolean;
  /** Value to sort by when it differs from `row[key]`. */
  sortValue?: (row: T) => string | number;
  /** Starts hidden. The user can turn it on in the Columns menu. */
  hiddenByDefault?: boolean;
};

/** Quick filter shown as a tab with a count above the rows. */
export type TableSegment<T> = {
  id: string;
  label: string;
  matches: (row: T) => boolean;
};

export interface TableProps {
  columns: Column<any>[];
  data: any[];
  onRowClick?: (row: any, event: React.MouseEvent) => void;
  onSort?: (column: string, direction: "asc" | "desc") => void;
  sortColumn?: string;
  sortDirection?: "asc" | "desc";
  onFilter?: (query: string) => void;
  filterQuery?: string;
  filterPlaceholder?: string;
  emptyMessage?: string;
  isLoading?: boolean;
  className?: string;
  overflowVisibleColumnKeys?: string[];
  /** `bordered` draws a frame around the table. `plain` leaves it out, for use inside a card. */
  presentation?: "bordered" | "plain";
  segments?: TableSegment<any>[];
  /** Turns on row selection. Receives the selected rows and a callback that clears them. */
  bulkActions?: (rows: any[], clearSelection: () => void) => ReactNode;
  /** Stable row key. Required for selection to survive a refresh. */
  getRowId?: (row: any) => string;
  /** Noun for the footer count, in plural. */
  itemLabel?: string;
  pageSize?: number;
}

// Helper function to safely get string representation of any value for filtering
function getFilterableValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object" && !Array.isArray(value)) return "";
  return String(value);
}

function compareValues(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a ?? "").localeCompare(String(b ?? ""), undefined, { numeric: true });
}

const INTERACTIVE = "a, button, input, select, textarea, label, [role='menuitem']";

function ColumnsMenu({
  columns,
  hidden,
  onToggle,
}: {
  columns: Column<any>[];
  hidden: Set<string>;
  onToggle: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOnClickOutside(ref, () => setOpen(false));
  const visibleCount = columns.filter((column) => !hidden.has(column.key)).length;

  return (
    <div
      ref={ref}
      className="relative shrink-0"
      onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="console-control inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-sunken"
      >
        <Columns3 size={16} className="text-console-muted" />
        Columns
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-52 rounded-lg border border-panel bg-surface p-1 shadow-lg">
          {columns.map((column) => {
            const checked = !hidden.has(column.key);
            return (
              <label
                key={column.key}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-content hover:bg-sunken"
              >
                <input
                  type="checkbox"
                  className="console-checkbox"
                  checked={checked}
                  disabled={checked && visibleCount === 1}
                  onChange={() => onToggle(column.key)}
                />
                {column.header}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TableComponent(
  {
    columns,
    data,
    onRowClick,
    onSort,
    sortColumn,
    sortDirection = "asc",
    onFilter,
    filterQuery = "",
    filterPlaceholder = "Filter...",
    emptyMessage = "No data available",
    isLoading = false,
    className = "",
    overflowVisibleColumnKeys = [],
    presentation = "bordered",
    segments,
    bulkActions,
    getRowId,
    itemLabel = "items",
    pageSize = 25,
  }: TableProps,
  ref: React.Ref<HTMLTableElement>
) {
  const [localSort, setLocalSort] = useState<{ key: string; direction: "asc" | "desc" } | null>(
    sortColumn ? { key: sortColumn, direction: sortDirection } : null
  );
  const [localQuery, setLocalQuery] = useState(filterQuery);
  const [segmentId, setSegmentId] = useState(segments?.[0]?.id);
  const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(
    () => new Set(columns.filter((column) => column.hiddenByDefault).map((column) => column.key))
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const selectAllRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLocalQuery(filterQuery);
  }, [filterQuery]);

  const selectable = Boolean(bulkActions && getRowId);
  const activeQuery = onFilter ? filterQuery : localQuery;

  const handleSort = (column: Column<any>) => {
    if (!column.sortable && !onSort) return;
    const direction =
      localSort?.key === column.key && localSort.direction === "asc" ? "desc" : "asc";
    setLocalSort({ key: column.key, direction });
    onSort?.(column.key, direction);
  };

  const handleFilter = (value: string) => {
    setLocalQuery(value);
    setPage(0);
    onFilter?.(value);
  };

  const searchedData = useMemo(() => {
    if (!activeQuery) return data;
    const query = activeQuery.toLowerCase();
    return data.filter((row) =>
      Object.values(row as Record<string, unknown>).some((value) =>
        getFilterableValue(value).toLowerCase().includes(query)
      )
    );
  }, [data, activeQuery]);

  const activeSegment = segments?.find((segment) => segment.id === segmentId) ?? segments?.[0];
  const filteredData = activeSegment ? searchedData.filter(activeSegment.matches) : searchedData;

  const sortedData = localSort
    ? [...filteredData].sort((a, b) => {
        const column = columns.find((item) => item.key === localSort.key);
        const valueOf = (row: any) =>
          column?.sortValue ? column.sortValue(row) : row[localSort.key];
        const comparison = compareValues(valueOf(a), valueOf(b));
        return localSort.direction === "asc" ? comparison : -comparison;
      })
    : filteredData;

  const pageCount = Math.max(1, Math.ceil(sortedData.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const firstIndex = currentPage * pageSize;
  const pageRows = sortedData.slice(firstIndex, firstIndex + pageSize);

  // Only rows that are still in the filtered result count as selected, so a bulk action
  // never reaches a row the user can no longer see in the list.
  const selectedRows = selectable
    ? sortedData.filter((row) => selectedIds.has(getRowId!(row)))
    : [];
  const pageIds = selectable ? pageRows.map((row) => getRowId!(row)) : [];
  const selectedOnPage = pageIds.filter((id) => selectedIds.has(id)).length;
  const allOnPageSelected = pageIds.length > 0 && selectedOnPage === pageIds.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = selectedOnPage > 0 && !allOnPageSelected;
    }
  }, [selectedOnPage, allOnPageSelected]);

  const setSelected = (ids: string[], selected: boolean) =>
    setSelectedIds((previous) => {
      const next = new Set(previous);
      ids.forEach((id) => (selected ? next.add(id) : next.delete(id)));
      return next;
    });

  const clearSelection = () => setSelectedIds(new Set());

  const toggleColumn = (key: string) =>
    setHiddenColumns((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const handleRowClick = (event: React.MouseEvent, row: any) => {
    if ((event.target as HTMLElement).closest(INTERACTIVE)) return;
    onRowClick?.(row, event);
  };

  const namedColumns = columns.filter((column) => column.header);
  // Row actions always sit in a narrow last column, whatever order a page declares them in.
  const visibleColumns = [
    ...columns.filter((column) => column.key !== "actions" && !hiddenColumns.has(column.key)),
    ...columns.filter((column) => column.key === "actions"),
  ];
  const plain = presentation === "plain";

  return (
    <div className={cn("min-w-0", className)}>
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        {segments && (
          <div
            role="group"
            aria-label={`Filter ${itemLabel}`}
            className="inline-flex shrink-0 self-start rounded-lg bg-sunken p-0.5"
          >
            {segments.map((segment) => {
              const active = segment.id === activeSegment?.id;
              return (
                <button
                  key={segment.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setSegmentId(segment.id);
                    setPage(0);
                  }}
                  className={cn(
                    "inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors",
                    active
                      ? "bg-surface text-content shadow-sm dark:bg-border"
                      : "text-console-muted hover:text-content"
                  )}
                >
                  {segment.label}
                  <span
                    className={cn("text-xs tabular-nums", active ? "text-accent-ink" : undefined)}
                  >
                    {searchedData.filter(segment.matches).length}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <div
          className={cn(
            "relative min-w-0 sm:max-w-[28rem] sm:flex-[1_1_18rem]",
            segments && "sm:ml-auto"
          )}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-console-muted" />
          <input
            type="text"
            placeholder={filterPlaceholder}
            value={activeQuery}
            onChange={(event) => handleFilter(event.target.value)}
            aria-label={`Search ${itemLabel}`}
            className="console-control h-9 w-full rounded-lg pl-9 pr-3 text-sm transition-shadow duration-150"
          />
        </div>
        {namedColumns.length > 2 && (
          <div className={segments ? undefined : "sm:ml-auto"}>
            <ColumnsMenu columns={namedColumns} hidden={hiddenColumns} onToggle={toggleColumn} />
          </div>
        )}
      </div>

      {selectedRows.length > 0 && (
        <div
          role="region"
          aria-label="Bulk actions"
          className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-accent-line bg-accent-soft px-3 py-2"
        >
          <span className="text-sm font-medium text-accent-ink">
            {selectedRows.length} selected
          </span>
          <div className="flex items-center gap-2">
            {bulkActions?.(selectedRows, clearSelection)}
          </div>
          <button
            type="button"
            onClick={clearSelection}
            className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-sm text-accent-ink hover:underline"
          >
            <X size={14} />
            Clear selection
          </button>
        </div>
      )}

      <div
        className={cn(
          "bg-surface",
          plain
            ? "border-t border-console-separator"
            : "overflow-hidden rounded-xl border border-panel shadow-surface"
        )}
      >
        {isLoading || sortedData.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm text-console-muted">
            {isLoading
              ? "Loading..."
              : data.length > 0
                ? `No ${itemLabel} match this filter`
                : emptyMessage}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table ref={ref} className="w-full min-w-[48rem] text-left text-sm text-content">
              <thead>
                <tr className="border-b border-console-separator bg-console-header">
                  {selectable && (
                    <th className="w-10 py-2.5 pl-4 pr-1">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        className="console-checkbox block"
                        aria-label={`Select all ${itemLabel} on this page`}
                        checked={allOnPageSelected}
                        onChange={(event) => setSelected(pageIds, event.target.checked)}
                      />
                    </th>
                  )}
                  {visibleColumns.map((column) => {
                    const sorted = localSort?.key === column.key ? localSort.direction : null;
                    const SortIcon =
                      sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ChevronsUpDown;
                    return (
                      <th
                        key={column.key}
                        aria-sort={
                          sorted ? (sorted === "asc" ? "ascending" : "descending") : undefined
                        }
                        className={cn(
                          "whitespace-nowrap px-4 py-2.5 text-xs font-medium text-console-muted",
                          column.key === "actions" && "w-px"
                        )}
                      >
                        {column.sortable || onSort ? (
                          <button
                            type="button"
                            onClick={() => handleSort(column)}
                            className={cn(
                              "group inline-flex items-center gap-1 transition-colors hover:text-content",
                              sorted && "text-content"
                            )}
                          >
                            {column.header}
                            <SortIcon
                              size={13}
                              aria-hidden
                              className={cn(!sorted && "opacity-50 group-hover:opacity-100")}
                            />
                          </button>
                        ) : (
                          column.header
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-console-separator">
                {pageRows.map((row, index) => {
                  const id = getRowId?.(row);
                  const selected = selectable && id !== undefined && selectedIds.has(id);
                  return (
                    <tr
                      key={id ?? firstIndex + index}
                      onClick={(event) => handleRowClick(event, row)}
                      className={cn(
                        "transition-colors",
                        onRowClick && "cursor-pointer",
                        selected ? "bg-accent-soft" : "hover:bg-console-hover"
                      )}
                    >
                      {selectable && id !== undefined && (
                        <td className="w-10 py-3 pl-4 pr-1">
                          <input
                            type="checkbox"
                            className="console-checkbox block"
                            aria-label={`Select ${row.name ?? id}`}
                            checked={selected}
                            onChange={(event) => setSelected([id], event.target.checked)}
                          />
                        </td>
                      )}
                      {visibleColumns.map((column) => (
                        <td
                          key={column.key}
                          className={cn(
                            "px-4 py-3",
                            column.key === "actions" && "w-px",
                            overflowVisibleColumnKeys.includes(column.key)
                              ? "overflow-visible"
                              : "whitespace-nowrap"
                          )}
                        >
                          {column.cell(row)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!isLoading && sortedData.length > 0 && (
          <div className="flex h-11 items-center justify-between border-t border-console-separator px-4 text-sm text-console-muted">
            <span className="tabular-nums">
              {firstIndex + 1}–{firstIndex + pageRows.length} of {sortedData.length} {itemLabel}
            </span>
            {pageCount > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={currentPage === 0}
                  onClick={() => setPage(currentPage - 1)}
                  className="rounded-md p-1.5 hover:bg-sunken hover:text-content disabled:pointer-events-none disabled:opacity-40"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="px-1 tabular-nums">
                  Page {currentPage + 1} of {pageCount}
                </span>
                <button
                  type="button"
                  aria-label="Next page"
                  disabled={currentPage >= pageCount - 1}
                  onClick={() => setPage(currentPage + 1)}
                  className="rounded-md p-1.5 hover:bg-sunken hover:text-content disabled:pointer-events-none disabled:opacity-40"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export const Table = forwardRef(TableComponent);
Table.displayName = "Table";
