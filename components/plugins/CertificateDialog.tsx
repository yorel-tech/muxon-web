"use client";

import { Button } from "@/components/ui/atoms/button";
import { Modal } from "@/components/ui/molecules/modal";
import { saveFile } from "@/lib/save-file";
import type { PluginCertificate } from "@/lib/plugins";

/** The names that the library for plugins looks for in its folder. */
const FILES = [
  { key: "certificate", name: "tls.crt", what: "Certificate" },
  { key: "privateKey", name: "tls.key", what: "Private key. Keep it secret." },
  { key: "caCertificate", name: "ca.crt", what: "Certificate of the authority of Muxon" },
] as const;

export interface CertificateDialogProps {
  name: string;
  certificate: PluginCertificate;
  onClose: () => void;
}

/** Hands over the certificate of a plugin, which Muxon does not show again. */
export function CertificateDialog({ name, certificate, onClose }: CertificateDialogProps) {
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Certificate of ${name}`}
      closeOnOverlayClick={false}
      closeOnEscapeKey={false}
      showClose={false}
    >
      <div className="space-y-4">
        <p className="text-sm text-content-secondary">
          Put these three files into the folder for certificates of the plugin. Muxon and the plugin
          know each other by them. They are shown only now. The plugin renews them by itself.
        </p>
        <ul className="divide-y divide-border">
          {FILES.map(({ key, name: file, what }) => (
            <li key={key} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>
                <code className="block font-mono text-content">{file}</code>
                <span className="text-console-muted">{what}</span>
              </span>
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Download ${file}`}
                onClick={() => saveFile(new Blob([certificate[key]]), file)}
              >
                Download
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex justify-end">
          <Button onClick={onClose}>I have saved the files</Button>
        </div>
      </div>
    </Modal>
  );
}
