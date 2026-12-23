"use client";

import { useState } from "react";
import { Edit } from "lucide-react";
import { IdpSettingsModal } from "@/components/idp/IdpSettingsModal";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { Table, type Column } from "@/components/ui/organisms/table";
import type { IdpServer } from "@/lib/idp";
import { useOpenFromQuery } from "@/lib/use-open-from-query";

export interface IdpTableProps {
  servers: IdpServer[];
  /** Called after the settings were saved. */
  onChanged: () => void;
}

/**
 * The identity provider and its settings form. Muxon has one provider, so the form can be opened
 * to set it up only while there is none.
 */
export function IdpTable({ servers, onChanged }: IdpTableProps) {
  const [isEditing, setIsEditing] = useState(false);
  useOpenFromQuery("edit", () => setIsEditing(true));

  const columns: Column<IdpServer>[] = [
    {
      key: "name",
      header: "Name",
      cell: (row) => (
        <span className="font-medium text-gray-900 dark:text-gray-100">{row.name}</span>
      ),
      sortable: true,
    },
    {
      key: "protocol",
      header: "Protocol",
      cell: (row) => <Badge variant="default">{row.protocol || "N/A"}</Badge>,
      sortable: true,
    },
    {
      key: "enabled",
      header: "Status",
      cell: (row) => (
        <Badge variant={row.enabled ? "success" : "default"}>
          {row.enabled ? "Enabled" : "Disabled"}
        </Badge>
      ),
      sortable: true,
    },
    {
      key: "actions",
      header: "",
      cell: () => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIsEditing(true)}
            leftIcon={<Edit size={14} />}
          >
            Edit
          </Button>
        </div>
      ),
      sortable: false,
    },
  ];

  return (
    <>
      {servers.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
          <p className="text-sm text-console-muted">No identity provider is set up</p>
          <Button onClick={() => setIsEditing(true)}>Set up identity provider</Button>
        </div>
      ) : (
        <Table
          itemLabel="identity providers"
          columns={columns}
          data={servers}
          onRowClick={() => setIsEditing(true)}
        />
      )}
      {isEditing && <IdpSettingsModal onClose={() => setIsEditing(false)} onSaved={onChanged} />}
    </>
  );
}
