"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Select } from "@/components/ui/atoms/select";
import { Modal } from "@/components/ui/molecules/modal";
import { apiGet } from "@/lib/api";
import { createGroupMapping, fetchDirectoryGroups, type DirectoryGroup } from "@/lib/identity";
import { fetchRoles, type Role } from "@/lib/users";

export interface GroupMappingModalProps {
  onClose: () => void;
  onSaved: () => void;
}

/** Gives a role to a directory group, for the platform or in one tenant. Mount it to open it. */
export function GroupMappingModal({ onClose, onSaved }: GroupMappingModalProps) {
  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState<DirectoryGroup[]>([]);
  const [group, setGroup] = useState("");
  const [scopeType, setScopeType] = useState<"system" | "tenant">("tenant");
  const [tenants, setTenants] = useState<{ id: string; name: string }[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [roles, setRoles] = useState<Role[]>([]);
  const [roleName, setRoleName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Unknown error");

  useEffect(() => {
    const timer = setTimeout(() => fetchDirectoryGroups(query).then(setGroups).catch(fail), 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    apiGet<{ items?: { id: string; name: string }[] }>("/api/v1/tenants?perPage=200")
      .then((data) => setTenants(data.items ?? []))
      .catch(fail);
  }, []);

  useEffect(() => {
    setRoleName("");
    setRoles([]);
    // A tenant has its own role list, so it has to be chosen first.
    if (scopeType === "tenant" && !tenantId) return;
    // Groups can be given built-in roles only.
    fetchRoles(scopeType === "system" ? { type: "system" } : { type: "tenant", tenantId })
      .then((all) => setRoles(all.filter((role) => role.immutable !== false)))
      .catch(fail);
  }, [scopeType, tenantId]);

  const isComplete = group && roleName && (scopeType === "system" || tenantId);

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    try {
      await createGroupMapping({
        group,
        roleName,
        scopeType,
        ...(scopeType === "tenant" ? { tenantId } : {}),
      });
      onSaved();
      onClose();
    } catch (e) {
      fail(e);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={isSaving ? () => {} : onClose} title="Give a group a role">
      <div className="space-y-4">
        <Input
          label="Find a group"
          variant="search"
          fullWidth
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Select
          label="Group"
          fullWidth
          value={group}
          onChange={setGroup}
          placeholder={groups.length ? "Choose a group" : "No groups found"}
          options={groups.map((g) => ({ value: g.path, label: g.name }))}
        />
        <Select
          label="Where"
          fullWidth
          value={scopeType}
          onChange={(value) => setScopeType(value as "system" | "tenant")}
          options={[
            { value: "tenant", label: "One tenant" },
            { value: "system", label: "The whole platform" },
          ]}
        />
        {scopeType === "tenant" && (
          <Select
            label="Tenant"
            fullWidth
            value={tenantId}
            onChange={setTenantId}
            placeholder="Choose a tenant"
            options={tenants.map((t) => ({ value: t.id, label: t.name }))}
          />
        )}
        <Select
          label="Role"
          fullWidth
          value={roleName}
          onChange={setRoleName}
          placeholder="Choose a role"
          options={roles.map((role) => ({
            value: role.name,
            label: role.description ? `${role.description} (${role.name})` : role.name,
          }))}
        />
        {error && (
          <p role="alert" className="text-sm text-error-600">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isSaving || !isComplete}>
            {isSaving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
