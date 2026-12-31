"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Card, CardContent, CardHeader } from "@/components/ui/atoms/card";
import { TrustCertificatePrompt } from "@/components/TrustCertificatePrompt";
import { ApiError, apiGet, apiPatch } from "@/lib/api";
import { untrustedCertificateFingerprint } from "@/lib/untrusted-certificate";
import type { AdditionalEndpoint, NodeAddress, Provider } from "@/types/provider";

interface ProviderAddressesProps {
  provider: Provider;
  canEdit: boolean;
  onSaved: (provider: Provider) => void;
}

/** The addresses at which Muxon reaches a Proxmox cluster, so that it survives losing a node. */
export function ProviderAddresses({ provider, canEdit, onSaved }: ProviderAddressesProps) {
  const [offered, setOffered] = useState<NodeAddress[]>([]);
  const [address, setAddress] = useState("");
  const [fingerprint, setFingerprint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const additional = provider.additionalEndpoints ?? [];

  useEffect(() => {
    if (!canEdit) return;
    let current = true;
    apiGet<{ items: NodeAddress[] }>(`/api/v1/providers/${provider.id}/node-addresses`)
      .then((nodes) => current && setOffered(nodes.items))
      // Without the offers, an address can still be typed.
      .catch(() => current && setOffered([]));
    return () => {
      current = false;
    };
  }, [provider.id, canEdit]);

  const save = async (endpoints: AdditionalEndpoint[]) => {
    setIsSaving(true);
    setError(null);
    try {
      const saved = await apiPatch<Provider>(`/api/v1/providers/${provider.id}`, {
        additionalEndpoints: endpoints,
      });
      setAddress("");
      setFingerprint(null);
      onSaved(saved);
    } catch (e) {
      const message =
        (e instanceof ApiError && e.detail) ||
        (e instanceof Error ? e.message : "The addresses could not be saved");
      const untrusted = untrustedCertificateFingerprint(message);
      setFingerprint(untrusted);
      if (!untrusted) setError(message);
    } finally {
      setIsSaving(false);
    }
  };

  const change = (value: string) => {
    setAddress(value);
    setFingerprint(null);
    setError(null);
  };

  const add = (tlsFingerprint?: string) =>
    save([...additional, { endpoint: address.trim(), tlsFingerprint }]);

  const choices = offered.filter(
    (node) => !node.inUse && !additional.some((a) => a.endpoint === node.endpoint)
  );

  return (
    <Card bordered className="mt-6">
      <CardHeader>
        <span className="font-semibold text-gray-900">Addresses</span>
      </CardHeader>
      <CardContent className="space-y-4 pt-2">
        <p className="text-sm text-gray-600">
          Muxon uses the next address when one does not answer. Add another node of the cluster, so
          that Muxon keeps working when the first one is down.
        </p>
        <ul aria-label="Addresses" className="divide-y divide-gray-200 text-sm">
          <li className="break-all py-2 text-gray-900">{provider.endpoint}</li>
          {additional.map((item) => (
            <li key={item.endpoint} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 break-all text-gray-900">{item.endpoint}</span>
              {canEdit && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove ${item.endpoint}`}
                  disabled={isSaving}
                  onClick={() => save(additional.filter((a) => a !== item))}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {canEdit && (
          <>
            {choices.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
                <span>Nodes of this cluster:</span>
                {choices.map((node) => (
                  <Button
                    key={node.node}
                    size="sm"
                    variant="secondary"
                    disabled={isSaving}
                    onClick={() => change(node.endpoint)}
                  >
                    {node.online ? node.node : `${node.node} (offline)`}
                  </Button>
                ))}
              </div>
            )}
            <form
              className="flex items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                add();
              }}
            >
              <div className="min-w-0 flex-1">
                <Input
                  label="Another address"
                  id="another-address"
                  placeholder="https://pve2.example.com:8006"
                  value={address}
                  onChange={(event) => change(event.target.value)}
                  aria-invalid={error !== null}
                />
              </div>
              <Button type="submit" disabled={isSaving || !address.trim()}>
                {isSaving ? "Checking..." : "Add address"}
              </Button>
            </form>
            {error && (
              <p role="alert" className="break-words text-sm text-error-600">
                {error}
              </p>
            )}
            {fingerprint && (
              <TrustCertificatePrompt
                endpoint={address}
                fingerprint={fingerprint}
                isSaving={isSaving}
                onTrust={() => add(fingerprint)}
                onCancel={() => setFingerprint(null)}
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
