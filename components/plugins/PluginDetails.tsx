"use client";

import type { ReactNode } from "react";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge } from "@/components/ui/atoms/badge";
import { Modal } from "@/components/ui/molecules/modal";
import {
  capabilityTypes,
  describeCapability,
  isWorking,
  pluginState,
  pluginTitle,
  type Plugin,
} from "@/lib/plugins";

/** All that Muxon knows about a plugin. */
export function PluginDetails({ plugin, onClose }: { plugin: Plugin; onClose: () => void }) {
  const state = pluginState(plugin.status);
  const check = plugin.lastHealthCheck;
  const checks = plugin.capabilities.some((c) => c.type === "request-check" && c.accepted);

  return (
    <Modal isOpen onClose={onClose} title={`${pluginTitle(plugin)} ${plugin.version}`} size="xl">
      <div className="space-y-5 text-sm">
        <dl className="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-2">
          <Fact label="State">
            <Badge variant={state.variant}>{state.label}</Badge>
          </Fact>
          {plugin.lastError && <Fact label="Last error">{plugin.lastError}</Fact>}
          <Fact label="Name">{plugin.name}</Fact>
          {plugin.grpcAddress && <Fact label="Address">{plugin.grpcAddress}</Fact>}
          {check && (
            <Fact label="Last check">
              {formatDetailDate(check.checkedAt)}, {check.healthy ? "it answered" : check.error}
            </Fact>
          )}
          {plugin.certificateEndsAt && (
            <Fact label="Certificate ends">{formatDetailDate(plugin.certificateEndsAt)}</Fact>
          )}
          {checks && (
            <Fact label="Without an answer">
              Requests are {plugin.whenUnavailable === "REFUSE" ? "refused" : "allowed"}
            </Fact>
          )}
        </dl>
        <Section title="What it may do" empty="Nothing">
          {capabilityTypes(plugin).map((capability) => {
            const { title, text } = describeCapability(capability, plugin);
            return (
              <li key={capability.type}>
                <span className="font-medium text-content">{title}</span>
                {isWorking(plugin) && !capability.accepted && (
                  <span className="ml-2 text-console-muted">(not allowed)</span>
                )}
                <span className="block text-console-muted">{text}</span>
              </li>
            );
          })}
        </Section>
        <Section title="Permissions" empty="None">
          {plugin.permissions.map((permission) => (
            <li key={permission.action}>
              <code className="font-mono text-xs">{permission.action}</code>{" "}
              <span className="text-console-muted">
                {permission.description}. For {["administrators", ...permission.roles].join(", ")}
              </span>
            </li>
          ))}
        </Section>
        <Section title="Pages" empty="None">
          {plugin.modules.map((module) => (
            <li key={module.id}>
              {module.displayName}{" "}
              <span className="text-console-muted">{placeOf(module.place, module.group)}</span>
            </li>
          ))}
        </Section>
      </div>
    </Modal>
  );
}

function placeOf(place?: string | null, group?: string | null): string {
  if (place === "system-navigation") return `in the system portal, under ${group}`;
  if (place === "tenant-navigation") return `in the tenant portal, under ${group}`;
  if (place === "tenant-tab") return "as a tab on the page of a tenant";
  return "for its own resources";
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-console-muted">{label}</dt>
      <dd className="min-w-0 break-words text-content">{children}</dd>
    </>
  );
}

function Section({
  title,
  empty,
  children,
}: {
  title: string;
  empty: string;
  children: ReactNode[];
}) {
  return (
    <section>
      <h3 className="mb-2 font-semibold text-content">{title}</h3>
      {children.length > 0 ? (
        <ul className="space-y-2 text-content-secondary">{children}</ul>
      ) : (
        <p className="text-console-muted">{empty}</p>
      )}
    </section>
  );
}
