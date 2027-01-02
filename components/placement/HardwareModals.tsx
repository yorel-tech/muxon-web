"use client";

import { useState } from "react";
import { ChoiceList } from "@/components/placement/ChoiceList";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import {
  cpuTypes,
  describeProfile,
  deviceTypes,
  hostGroups,
  readShares,
  type CpuType,
  type CpuTypeInput,
  type DatacenterHardware,
  type DeviceKind,
  type DeviceType,
  type DeviceTypeInput,
  type DeviceProfile,
  type HostGroup,
  type ShareFields,
} from "@/lib/placement";

interface ModalProps {
  datacenterId: string;
  hardware: DatacenterHardware;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

/** Adds or changes a host group. */
export function HostGroupModal({
  group,
  datacenterId,
  hardware,
  onClose,
  onSaved,
}: ModalProps & { group: HostGroup | null }) {
  const [name, setName] = useState(group?.name ?? "");
  const [description, setDescription] = useState(group?.description ?? "");
  const [nodeIds, setNodeIds] = useState(group?.nodes.map(({ id }) => id) ?? []);

  return (
    <ActionDialog
      title={group ? `Edit ${group.name}` : "New host group"}
      submitLabel={group ? "Save" : "Create host group"}
      onSubmit={async () => {
        if (!name.trim()) return "Enter a name.";
        await hostGroups.save(datacenterId, group?.id ?? null, {
          name: name.trim(),
          description: description || null,
          nodeIds,
        });
        await onSaved();
      }}
      onClose={onClose}
    >
      <TextField label="Name" value={name} onChange={setName} />
      <TextField label="Description (optional)" value={description} onChange={setDescription} />
      <ChoiceList
        label="Nodes"
        options={hardware.nodes.map((node) => ({ value: node.id, label: node.name }))}
        value={nodeIds}
        onChange={setNodeIds}
        empty="This datacenter has no nodes yet."
      />
      {group && group.policies.length > 0 && (
        <p className="text-sm text-console-muted">
          Used by {group.policies.map((policy) => policy.name).join(", ")}. VMs stay where they are.
        </p>
      )}
    </ActionDialog>
  );
}

/** Levels that fit most servers since the years named. The API knows the flags that they need. */
const CPU_LEVELS = ["x86-64-v2", "x86-64-v2-AES", "x86-64-v3", "x86-64-v4"];

/** Adds or changes a CPU type. */
export function CpuTypeModal({
  type,
  datacenterId,
  hardware,
  onClose,
  onSaved,
}: ModalProps & { type: CpuType | null }) {
  const [form, setForm] = useState<CpuTypeInput>(
    type ?? { name: "", model: "", flags: [], vendor: null, isDefault: false }
  );
  const [flags, setFlags] = useState(form.flags.join(" "));
  const change = (values: Partial<CpuTypeInput>) => setForm((all) => ({ ...all, ...values }));
  const isLevel = CPU_LEVELS.includes(form.model);
  const models = [
    ...new Set([
      ...CPU_LEVELS,
      ...hardware.cpuModels.filter((model) => model !== "host" && model !== "max"),
      ...(type ? [type.model] : []),
    ]),
  ];

  return (
    <ActionDialog
      title={type ? `Edit ${type.name}` : "New CPU type"}
      submitLabel={type ? "Save" : "Create CPU type"}
      onSubmit={async () => {
        if (!form.name.trim()) return "Enter a name.";
        if (!form.model) return "Select a CPU model.";
        const { description, vendor, isDefault, model } = form;
        await cpuTypes.save(datacenterId, type?.id ?? null, {
          name: form.name.trim(),
          model,
          description: description || null,
          vendor: vendor || null,
          isDefault,
          flags: flags.split(/[\s,]+/).filter(Boolean),
        });
        await onSaved();
      }}
      onClose={onClose}
    >
      <TextField
        label="Name"
        value={form.name}
        onChange={(name) => change({ name })}
        disabled={Boolean(type)}
        helperText={type ? "Profiles and blueprints use the name, so it stays." : undefined}
      />
      <TextField
        label="Description (optional)"
        value={form.description ?? ""}
        onChange={(description) => change({ description })}
      />
      <SelectField
        label="CPU model"
        value={form.model}
        onChange={(model) => {
          change({ model });
          setFlags("");
        }}
        placeholder="Select a CPU model"
        options={models.map((model) => ({ value: model, label: model }))}
        disabled={Boolean(type && type.vms > 0)}
        helperText={
          type && type.vms > 0
            ? "VMs have this type already, so its model stays."
            : "The guest sees this CPU on every server."
        }
      />
      <TextField
        label="CPU features that a server needs"
        value={flags}
        onChange={setFlags}
        placeholder={isLevel ? "Filled in for this model" : "avx2 avx512f"}
        helperText={
          isLevel
            ? "Leave it empty to use the features of this model."
            : "With spaces between them, as Linux names them. Empty means that every server fits."
        }
      />
      <SelectField
        label="Processors"
        value={form.vendor ?? ""}
        onChange={(vendor) => change({ vendor: (vendor || null) as CpuTypeInput["vendor"] })}
        options={[
          { value: "", label: "Intel and AMD" },
          { value: "INTEL", label: "Intel only" },
          { value: "AMD", label: "AMD only" },
        ]}
      />
      <Checkbox
        label="New VMs of this datacenter get it when they name none"
        checked={form.isDefault}
        onChange={(event) => change({ isDefault: event.target.checked })}
      />
    </ActionDialog>
  );
}

const OTHER_PROFILE = "other";

/** How the cards of a device type are split. */
function ShareInputs({
  profiles,
  value,
  onChange,
  isInUse,
}: {
  /** Those that the servers have named. */
  profiles: DeviceProfile[];
  value: ShareFields;
  onChange: (values: Partial<ShareFields>) => void;
  isInUse: boolean;
}) {
  const isKnown = profiles.some(({ id }) => id === value.profile);
  const [isTyped, setIsTyped] = useState(Boolean(value.profile) && !isKnown);
  const types = isTyped || profiles.length === 0;

  return (
    <>
      {profiles.length > 0 && (
        <SelectField
          label="Share of a card"
          value={isTyped ? OTHER_PROFILE : value.profile}
          onChange={(id) => {
            setIsTyped(id === OTHER_PROFILE);
            const found = profiles.find((profile) => profile.id === id);
            onChange({
              profile: found?.id ?? "",
              perDevice: String(found?.sharesPerDevice ?? ""),
              perVm: String(found?.sharesPerVm ?? ""),
            });
          }}
          placeholder="Select a profile"
          options={[
            ...profiles.map((profile) => ({ value: profile.id, label: describeProfile(profile) })),
            { value: OTHER_PROFILE, label: "Another profile" },
          ]}
          disabled={isInUse}
          helperText={
            isInUse
              ? "VMs have such a share, so it stays."
              : "These are the profiles that the cards can take now."
          }
        />
      )}
      {types && (
        <TextField
          label="Profile"
          value={value.profile}
          onChange={(profile) => onChange({ profile })}
          placeholder="nvidia-660"
          disabled={isInUse}
          helperText={
            isInUse
              ? "VMs have such a share, so it stays."
              : "What the hypervisor calls it. Muxon cannot check it or its numbers now."
          }
        />
      )}
      <TextField
        label="VMs per card"
        value={value.perDevice}
        onChange={(perDevice) => onChange({ perDevice })}
        helperText="VMs keep their shares when you lower it, and no new VM gets one until it fits."
      />
      <TextField
        label="Shares per VM (optional)"
        value={value.perVm}
        onChange={(perVm) => onChange({ perVm })}
        helperText="Most profiles allow one. Empty means no limit."
      />
    </>
  );
}

/** Adds or changes a device type. */
export function DeviceTypeModal({
  type,
  taken,
  hasPci,
  isProxmox,
  datacenterId,
  hardware,
  onClose,
  onSaved,
}: ModalProps & {
  type: DeviceType | null;
  /** The devices that other types stand for. */
  taken: string[];
  /** Whether the edition also has PCI devices, not only USB. */
  hasPci: boolean;
  isProxmox: boolean;
}) {
  const [form, setForm] = useState<DeviceTypeInput>(
    type ?? { name: "", kind: hasPci ? "PCI" : "USB", sources: [] }
  );
  const change = (values: Partial<DeviceTypeInput>) => setForm((all) => ({ ...all, ...values }));
  const [shares, setShares] = useState<ShareFields>({
    profile: type?.profile ?? "",
    perDevice: String((type?.profile && type.sharesPerDevice) || ""),
    perVm: String(type?.sharesPerVm ?? ""),
  });
  const isUsb = form.kind === "USB";
  const chosen = hardware.devices.find(
    ({ source, kind }) => kind === form.kind && source === form.sources[0]
  );
  // On libvirt, whole cards and split ones have the same name.
  const canBeWhole = !isProxmox;
  const [isShared, setIsShared] = useState(Boolean(type?.profile));
  const takesShares =
    !isUsb &&
    Boolean(canBeWhole ? isShared && form.sources.length > 0 : chosen?.shared || type?.profile);
  const isInUse = Boolean(type && type.vms > 0);
  const takesSeveral = isUsb && isProxmox;
  const free = hardware.devices.filter(
    ({ source, kind }) => kind === form.kind && !taken.includes(source)
  );
  const options = [
    ...free.map(({ source, description, count, shared }) => ({
      value: source,
      label: `${description ? `${description}, ` : ""}${source} (${
        count === 0 && isUsb ? "not plugged in" : `${count} found${shared ? ", for sharing" : ""}`
      })`,
    })),
    ...(type?.sources ?? [])
      .filter((source) => !free.some((device) => device.source === source))
      .map((source) => ({ value: source, label: `${source} (none found)` })),
  ];

  return (
    <ActionDialog
      title={type ? `Edit ${type.name}` : "New device type"}
      submitLabel={type ? "Save" : "Create device type"}
      onSubmit={async () => {
        if (!form.name.trim()) return "Enter a name.";
        if (form.sources.length === 0) return "Select the devices.";
        const split = takesShares ? readShares(shares) : {};
        if (typeof split === "string") return split;
        await deviceTypes.save(datacenterId, type?.id ?? null, {
          name: form.name.trim(),
          description: form.description || null,
          kind: form.kind,
          sources: form.sources,
          ...split,
        });
        await onSaved();
      }}
      onClose={onClose}
    >
      <TextField
        label="Name"
        value={form.name}
        onChange={(name) => change({ name })}
        disabled={Boolean(type)}
        helperText={
          type
            ? "Profiles, blueprints and limits use the name, so it stays."
            : `Tenants see it, so say what it is, such as ${isUsb ? "license-dongle" : "l40s"}.`
        }
      />
      <TextField
        label="Description (optional)"
        value={form.description ?? ""}
        onChange={(description) => change({ description })}
      />
      {hasPci && (
        <SelectField
          label="Kind"
          value={form.kind}
          onChange={(kind) => change({ kind: kind as DeviceKind, sources: [] })}
          options={[
            { value: "PCI", label: "PCI, such as GPUs" },
            { value: "USB", label: "USB, such as license dongles" },
          ]}
          disabled={Boolean(type)}
        />
      )}
      {takesSeveral ? (
        <div>
          <ChoiceList
            label="Devices"
            options={options}
            value={form.sources}
            onChange={(sources) => change({ sources })}
            empty="No server has a free USB resource mapping."
          />
          <p className="mt-1.5 text-sm text-console-muted">
            These are USB resource mappings, which you add in Proxmox under Datacenter, Resource
            Mappings. Each identical device on one server needs a mapping of its own. Select them
            all here.
          </p>
        </div>
      ) : (
        <SelectField
          label="Devices"
          value={form.sources[0] ?? ""}
          onChange={(source) => {
            change({ sources: source ? [source] : [] });
            setShares({ profile: "", perDevice: "", perVm: "" });
          }}
          placeholder="Select the devices"
          options={options}
          disabled={Boolean(type && type.vms > 0)}
          helperText={
            isProxmox
              ? "These are PCI resource mappings, which you add in Proxmox under Datacenter, Resource Mappings."
              : "The vendor and product of the devices that the servers have."
          }
        />
      )}
      {canBeWhole && !isUsb && (
        <Checkbox
          label="Several VMs share a card, which the servers have split already"
          checked={isShared}
          onChange={(event) => setIsShared(event.target.checked)}
          disabled={isInUse}
        />
      )}
      {takesShares && (
        <ShareInputs
          key={form.sources[0]}
          profiles={chosen?.profiles ?? []}
          value={shares}
          onChange={(values) => setShares((all) => ({ ...all, ...values }))}
          isInUse={isInUse}
        />
      )}
    </ActionDialog>
  );
}
