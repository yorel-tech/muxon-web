"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Select } from "@/components/ui/atoms/select";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Modal } from "@/components/ui/molecules/modal";
import {
  addUsers,
  fetchIdpUsers,
  fetchRoles,
  type IdpUser,
  type Role,
  type UserScope,
} from "@/lib/users";

export interface AddUsersModalProps {
  scope: UserScope;
  /** Identity provider IDs of the users who are already here. */
  existingExternalIds: string[];
  onClose: () => void;
  onAdded: () => void;
}

/** Picks people from the identity provider and gives them a role. Mount it to open it. */
export function AddUsersModal({
  scope,
  existingExternalIds,
  onClose,
  onAdded,
}: AddUsersModalProps) {
  const [users, setUsers] = useState<IdpUser[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [roleName, setRoleName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [idpUsers, scopeRoles] = await Promise.all([fetchIdpUsers(), fetchRoles(scope.type)]);
      setUsers(idpUsers);
      setRoles(scopeRoles);
      // With several roles the choice is left to the user, so nobody becomes an admin by default.
      setRoleName(scopeRoles.length === 1 ? scopeRoles[0].name : "");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The identity provider does the searching.
  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(
      () =>
        fetchIdpUsers(query)
          .then(setUsers)
          .catch((error) => setLoadError(error instanceof Error ? error.message : "Unknown error")),
      250
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const toggle = (sub: string) =>
    setSelected((subs) => (subs.includes(sub) ? subs.filter((s) => s !== sub) : [...subs, sub]));

  const handleAdd = async () => {
    setIsSaving(true);
    setSaveError(null);
    try {
      await addUsers(scope, selected, roleName);
      onAdded();
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Failed to add users");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={isSaving ? () => {} : onClose} title="Add users">
      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
        </div>
      ) : loadError ? (
        <LoadError what="identity provider users" message={loadError} onRetry={load} />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-console-muted">
            Choose people from your identity provider. To add someone who isn&apos;t listed, create
            a local account under Accounts.
          </p>
          <Input
            aria-label="Search users"
            fullWidth
            placeholder="Search by name or email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <ul className="max-h-64 divide-y divide-console-separator overflow-y-auto rounded-lg border border-panel">
            {users.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-console-muted">No users found</li>
            )}
            {users.map((user) => {
              const isExisting = existingExternalIds.includes(user.sub);
              return (
                <li key={user.sub}>
                  <label
                    className={`flex items-center gap-3 px-4 py-2.5 ${
                      isExisting ? "opacity-60" : "cursor-pointer hover:bg-sunken"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isExisting || selected.includes(user.sub)}
                      disabled={isExisting}
                      onChange={() => toggle(user.sub)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-content">
                        {user.name || user.preferredUsername}
                      </span>
                      <span className="block truncate text-xs text-console-muted">
                        {user.email || user.preferredUsername}
                      </span>
                    </span>
                    {isExisting && (
                      <span className="text-xs text-console-muted">Already added</span>
                    )}
                  </label>
                </li>
              );
            })}
          </ul>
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
          {saveError && (
            <p role="alert" className="text-sm text-error-600">
              {saveError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button onClick={handleAdd} disabled={isSaving || selected.length === 0 || !roleName}>
              {isSaving
                ? "Adding…"
                : selected.length > 1
                  ? `Add ${selected.length} users`
                  : "Add user"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
