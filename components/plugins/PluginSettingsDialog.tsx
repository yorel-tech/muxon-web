"use client";

import { useState } from "react";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import {
  activatePlugin,
  capabilityTypes,
  changePlugin,
  describeCapability,
  isWorking,
  pluginTitle,
  type Plugin,
  type PluginCapability,
  type WhenUnavailable,
} from "@/lib/plugins";

export interface PluginSettingsDialogProps {
  plugin: Plugin;
  onDone: () => void;
  onClose: () => void;
}

/** Lists what a plugin may do before it is activated, and changes the choices of an active one. */
export function PluginSettingsDialog({ plugin, onDone, onClose }: PluginSettingsDialogProps) {
  const active = isWorking(plugin);
  const types = capabilityTypes(plugin);
  const needed = types.filter((capability) => !capability.optional);
  const optional = types.filter((capability) => capability.optional);
  const [chosen, setChosen] = useState(
    () => new Set(active ? optional.filter((c) => c.accepted).map((c) => c.type) : [])
  );
  const [whenUnavailable, setWhenUnavailable] = useState<WhenUnavailable>(plugin.whenUnavailable);
  const accepted = [...needed.map((capability) => capability.type), ...chosen];
  const checks = accepted.includes("request-check");
  const missing = needed.filter((capability) => !capability.supported);

  const toggle = (type: string) => {
    const next = new Set(chosen);
    if (!next.delete(type)) next.add(type);
    setChosen(next);
  };

  return (
    <ActionDialog
      title={`${active ? "Change" : "Activate"} ${pluginTitle(plugin)} ${plugin.version}`}
      submitLabel={active ? "Save" : "Activate"}
      submitDisabled={missing.length > 0}
      size="xl"
      onSubmit={async () => {
        const settings = {
          acceptedCapabilities: accepted,
          ...(checks ? { whenUnavailable } : {}),
        };
        await (active ? changePlugin : activatePlugin)(plugin.id, settings);
        onDone();
      }}
      onClose={onClose}
    >
      <section>
        <h3 className="mb-2 text-sm font-semibold text-content">The plugin needs to</h3>
        {needed.length > 0 ? (
          <ul className="space-y-3">
            {needed.map((capability) => (
              <li key={capability.type}>
                <Words capability={capability} plugin={plugin} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-console-muted">Nothing. All it can do is your choice.</p>
        )}
      </section>
      {optional.length > 0 && (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-content">You can also let it</legend>
          <div className="space-y-3">
            {optional.map((capability) => (
              <label key={capability.type} className="flex items-start gap-3">
                <input
                  type="checkbox"
                  className="console-checkbox mt-0.5"
                  checked={chosen.has(capability.type)}
                  disabled={!capability.supported}
                  onChange={() => toggle(capability.type)}
                />
                <Words capability={capability} plugin={plugin} />
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {checks && (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-content">
            When the plugin does not answer
          </legend>
          <div className="space-y-3">
            <WhenOption
              value="ALLOW"
              current={whenUnavailable}
              onChange={setWhenUnavailable}
              title="Allow requests"
              text="Users can go on working. What the plugin would have refused is possible in that time."
            />
            <WhenOption
              value="REFUSE"
              current={whenUnavailable}
              onChange={setWhenUnavailable}
              title="Refuse requests"
              text="Nothing passes without a check. Users cannot make these requests until the plugin works again."
            />
          </div>
        </fieldset>
      )}
      {plugin.permissions.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-content">New permissions for roles</h3>
          <ul className="space-y-1 text-sm text-content-secondary">
            {plugin.permissions.map((permission) => (
              <li key={permission.action}>
                {permission.description || permission.action}{" "}
                <span className="text-console-muted">
                  ({["administrators", ...permission.roles].join(", ")})
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </ActionDialog>
  );
}

function Words({ capability, plugin }: { capability: PluginCapability; plugin: Plugin }) {
  const { title, text } = describeCapability(capability, plugin);
  return (
    <span className="block text-sm">
      <span className="block font-medium text-content">{title}</span>
      <span className="block text-console-muted">{text}</span>
      {!capability.supported && (
        <span className="block text-error-600">This edition of Muxon does not have this.</span>
      )}
    </span>
  );
}

function WhenOption({
  value,
  current,
  onChange,
  title,
  text,
}: {
  value: WhenUnavailable;
  current: WhenUnavailable;
  onChange: (value: WhenUnavailable) => void;
  title: string;
  text: string;
}) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input
        type="radio"
        name="whenUnavailable"
        className="console-checkbox mt-0.5"
        checked={current === value}
        onChange={() => onChange(value)}
      />
      <span>
        <span className="block font-medium text-content">{title}</span>
        <span className="block text-console-muted">{text}</span>
      </span>
    </label>
  );
}
