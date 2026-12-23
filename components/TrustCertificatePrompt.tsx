import { useEffect, useRef } from "react";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";

interface TrustCertificatePromptProps {
  endpoint: string;
  fingerprint: string;
  isSaving: boolean;
  onTrust: () => void;
  onCancel: () => void;
}

/** Asks the operator to compare a server's certificate fingerprint before Muxon trusts it. */
export function TrustCertificatePrompt({
  endpoint,
  fingerprint,
  isSaving,
  onTrust,
  onCancel,
}: TrustCertificatePromptProps) {
  const promptRef = useRef<HTMLDivElement>(null);

  // In the provider dialog the prompt appears below the fold, behind the sticky footer.
  useEffect(() => {
    promptRef.current?.scrollIntoView({ block: "nearest" });
  }, [fingerprint]);

  return (
    <div
      ref={promptRef}
      role="alertdialog"
      aria-label="Untrusted certificate"
      className="scroll-mb-24 rounded-lg border border-warning-300 bg-warning-50 p-4 text-sm text-gray-800"
    >
      <div className="flex gap-3">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning-600" />
        <div className="min-w-0 space-y-3">
          <p className="font-medium text-gray-900">Muxon doesn&apos;t trust this certificate</p>
          <p>
            <span className="break-all">{endpoint}</span> uses a certificate that Muxon can&apos;t
            verify. That is normal for a Proxmox server with its default certificate. In Proxmox,
            open the node, then System &gt; Certificates, and check that the fingerprint is the same
            as this one:
          </p>
          <code className="block break-all rounded border border-gray-200 bg-white p-2 font-mono text-xs text-gray-900">
            {fingerprint}
          </code>
          <p>
            If it is different, don&apos;t continue. Someone may be intercepting the connection.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={onTrust} disabled={isSaving}>
              {isSaving ? "Connecting..." : "It matches, trust it"}
            </Button>
            <Button size="sm" variant="secondary" onClick={onCancel} disabled={isSaving}>
              Cancel
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
