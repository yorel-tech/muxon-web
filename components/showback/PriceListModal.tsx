"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Modal } from "@/components/ui/molecules/modal";
import { apiPost, apiPut } from "@/lib/api";
import { todayUtc, type PriceList, type PriceListInput } from "@/lib/showback";
import { formatMb, profileCpus, type ComputeProfile } from "@/lib/vm";

interface SizeRow {
  name: string;
  cpus: string;
  memoryGb: string;
  price: string;
  /** A row the user added, whose size can be typed. */
  custom: boolean;
}

export interface PriceListModalProps {
  /** The price list to change, or null to add one. */
  priceList: PriceList | null;
  /** The list a new one starts from. */
  template?: PriceList;
  computeProfiles: ComputeProfile[];
  storageClasses: string[];
  onClose: () => void;
  onSaved: () => void;
}

const RATES = [
  { key: "cpuPrice", label: "Per CPU" },
  { key: "memoryGbPrice", label: "Per GB of memory" },
  { key: "storageGbPrice", label: "Per GB of storage" },
  { key: "floatingIpPrice", label: "Per floating IP" },
] as const;

type RateKey = (typeof RATES)[number]["key"];

/** The sizes of the compute profiles, each once, and the other sizes that already have a price. */
function initialSizes(profiles: ComputeProfile[], source?: PriceListInput | null): SizeRow[] {
  const rows = new Map<string, SizeRow>();
  for (const profile of profiles) {
    const cpus = profileCpus(profile);
    const memoryMb = profile.spec?.memory?.sizeMb;
    if (!cpus || !memoryMb) continue;
    const key = `${cpus}/${memoryMb}`;
    const same = rows.get(key);
    rows.set(key, {
      name: same ? `${same.name}, ${profile.name}`.slice(0, 100) : profile.name,
      cpus: String(cpus),
      memoryGb: String(memoryMb / 1024),
      price: "",
      custom: false,
    });
  }
  for (const size of source?.sizePrices ?? []) {
    const key = `${size.cpus}/${size.memoryMb}`;
    const profile = rows.get(key);
    rows.set(key, {
      name: profile?.name ?? size.name,
      cpus: String(size.cpus),
      memoryGb: String(size.memoryMb / 1024),
      price: String(size.price),
      custom: !profile,
    });
  }
  return [...rows.values()];
}

function initialClassPrices(classes: string[], source?: PriceListInput | null) {
  const prices: Record<string, string> = Object.fromEntries(classes.map((name) => [name, ""]));
  for (const { storageClass, gbPrice } of source?.storageClassPrices ?? []) {
    prices[storageClass] = String(gbPrice);
  }
  return prices;
}

/** The first day of the next month, or of this one while nothing has a price. */
function defaultStart(hasPrices: boolean): string {
  const [year, month] = todayUtc().split("-").map(Number);
  return new Date(Date.UTC(year, month - (hasPrices ? 0 : 1), 1)).toISOString().slice(0, 10);
}

function PriceInput({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      aria-label={label}
      type="number"
      min={0}
      step="any"
      fullWidth
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Adds or changes a price list. Mount it to open it. */
export function PriceListModal({
  priceList,
  template,
  computeProfiles,
  storageClasses,
  onClose,
  onSaved,
}: PriceListModalProps) {
  const source = priceList ?? template;
  const [effectiveFrom, setEffectiveFrom] = useState(
    priceList?.effectiveFrom ?? defaultStart(!!template)
  );
  const [currency, setCurrency] = useState(source?.currency ?? "");
  const [rates, setRates] = useState<Record<RateKey, string>>(() => ({
    cpuPrice: String(source?.cpuPrice ?? ""),
    memoryGbPrice: String(source?.memoryGbPrice ?? ""),
    storageGbPrice: String(source?.storageGbPrice ?? ""),
    floatingIpPrice: String(source?.floatingIpPrice ?? ""),
  }));
  const [sizes, setSizes] = useState(() => initialSizes(computeProfiles, source));
  const [classPrices, setClassPrices] = useState(() => initialClassPrices(storageClasses, source));
  const [chargeStopped, setChargeStopped] = useState(source?.chargeStoppedCompute ?? false);
  const [note, setNote] = useState(priceList?.note ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setSize = (index: number, change: Partial<SizeRow>) =>
    setSizes((all) => all.map((row, i) => (i === index ? { ...row, ...change } : row)));

  // A typed row without a price is unfinished; a profile without one uses the standard rates.
  const isComplete =
    !!effectiveFrom &&
    currency.length === 3 &&
    RATES.every(({ key }) => rates[key] !== "") &&
    sizes.every((row) => !row.custom || (row.name.trim() && row.cpus && row.memoryGb && row.price));

  const save = async () => {
    setIsSaving(true);
    setError(null);
    const body: PriceListInput = {
      effectiveFrom,
      currency,
      cpuPrice: Number(rates.cpuPrice),
      memoryGbPrice: Number(rates.memoryGbPrice),
      storageGbPrice: Number(rates.storageGbPrice),
      floatingIpPrice: Number(rates.floatingIpPrice),
      sizePrices: sizes
        .filter((row) => row.price !== "")
        .map((row) => ({
          name: row.name.trim(),
          cpus: Number(row.cpus),
          memoryMb: Math.round(Number(row.memoryGb) * 1024),
          price: Number(row.price),
        })),
      storageClassPrices: Object.entries(classPrices)
        .filter(([, price]) => price !== "")
        .map(([storageClass, price]) => ({ storageClass, gbPrice: Number(price) })),
      chargeStoppedCompute: chargeStopped,
      note: note.trim() || null,
    };
    try {
      if (priceList) {
        await apiPut(`/api/v1/price-lists/${priceList.id}`, body);
      } else {
        await apiPost("/api/v1/price-lists", body);
      }
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save the price list");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      size="xl"
      onClose={isSaving ? () => {} : onClose}
      closeOnOverlayClick={false}
      title={priceList ? "Edit price list" : "New price list"}
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            id="price-list-start"
            label="Applies from"
            type="date"
            fullWidth
            value={effectiveFrom}
            onChange={(e) => setEffectiveFrom(e.target.value)}
            helperText="From midnight UTC, until the next price list."
          />
          <Input
            id="price-list-currency"
            label="Currency"
            fullWidth
            placeholder="e.g. EUR"
            value={currency}
            onChange={(e) => setCurrency(e.target.value.toUpperCase().slice(0, 3))}
            helperText="It can change only on the first day of a month."
          />
        </div>

        <fieldset>
          <legend className="text-sm font-medium text-content">Standard prices per month</legend>
          <p className="mb-3 text-sm text-console-muted">
            Used for every size and storage class without a price of its own.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {RATES.map(({ key, label }) => (
              <Input
                key={key}
                id={`price-list-${key}`}
                label={label}
                type="number"
                min={0}
                step="any"
                fullWidth
                value={rates[key]}
                onChange={(e) => setRates((all) => ({ ...all, [key]: e.target.value }))}
              />
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium text-content">Prices per VM size</legend>
          <p className="mb-3 text-sm text-console-muted">
            Price per month for the CPUs and memory of a VM with exactly this size. Leave a price
            empty to use the standard prices.
          </p>
          <ul className="space-y-2">
            {sizes.map((row, i) =>
              row.custom ? (
                <li key={i} className="grid grid-cols-[1fr_5rem_6rem_8rem_auto] items-center gap-2">
                  <Input
                    aria-label="Size name"
                    placeholder="Name"
                    fullWidth
                    value={row.name}
                    onChange={(e) => setSize(i, { name: e.target.value })}
                  />
                  <Input
                    aria-label="CPUs"
                    placeholder="CPUs"
                    type="number"
                    min={1}
                    fullWidth
                    value={row.cpus}
                    onChange={(e) => setSize(i, { cpus: e.target.value })}
                  />
                  <Input
                    aria-label="Memory in GB"
                    placeholder="GB"
                    type="number"
                    min={0}
                    step="any"
                    fullWidth
                    value={row.memoryGb}
                    onChange={(e) => setSize(i, { memoryGb: e.target.value })}
                  />
                  <PriceInput
                    label={`Price of ${row.name || "this size"}`}
                    placeholder="Price"
                    value={row.price}
                    onChange={(price) => setSize(i, { price })}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSizes((all) => all.filter((_, index) => index !== i))}
                  >
                    Remove
                  </Button>
                </li>
              ) : (
                <li key={i} className="grid grid-cols-[1fr_8rem] items-center gap-2 text-sm">
                  <span className="min-w-0 truncate text-content">
                    {row.name}{" "}
                    <span className="text-console-muted">
                      {row.cpus} vCPU · {formatMb(Number(row.memoryGb) * 1024)}
                    </span>
                  </span>
                  <PriceInput
                    label={`Price of ${row.name}`}
                    placeholder="Standard"
                    value={row.price}
                    onChange={(price) => setSize(i, { price })}
                  />
                </li>
              )
            )}
          </ul>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            leftIcon={<Plus size={14} />}
            onClick={() =>
              setSizes((all) => [
                ...all,
                { name: "", cpus: "", memoryGb: "", price: "", custom: true },
              ])
            }
          >
            Add a size
          </Button>
        </fieldset>

        {Object.keys(classPrices).length > 0 && (
          <fieldset>
            <legend className="text-sm font-medium text-content">Prices per storage class</legend>
            <p className="mb-3 text-sm text-console-muted">Price per GB per month.</p>
            <ul className="space-y-2">
              {Object.entries(classPrices).map(([name, price]) => (
                <li key={name} className="grid grid-cols-[1fr_8rem] items-center gap-2 text-sm">
                  <span className="min-w-0 truncate text-content">{name}</span>
                  <PriceInput
                    label={`Price per GB of ${name}`}
                    placeholder="Standard"
                    value={price}
                    onChange={(value) => setClassPrices((all) => ({ ...all, [name]: value }))}
                  />
                </li>
              ))}
            </ul>
          </fieldset>
        )}

        <label className="flex items-start gap-2 text-sm text-content">
          <input
            type="checkbox"
            className="console-checkbox mt-0.5"
            checked={chargeStopped}
            onChange={(e) => setChargeStopped(e.target.checked)}
          />
          <span>
            Charge CPUs and memory of stopped VMs
            <span className="block text-console-muted">
              Otherwise a stopped VM costs only its disks.
            </span>
          </span>
        </label>

        <Input
          id="price-list-note"
          label="Note"
          fullWidth
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />

        {error && (
          <p role="alert" className="text-sm text-error-600">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={isSaving || !isComplete}>
            {isSaving ? "Saving…" : priceList ? "Save" : "Add price list"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
