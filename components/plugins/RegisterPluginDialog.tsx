"use client";

import { useState, type ChangeEvent } from "react";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { Textarea } from "@/components/ui/atoms/textarea";
import { parseManifest, registerPlugin, type Plugin, type PluginCertificate } from "@/lib/plugins";

const MAX_FILE_BYTES = 256 * 1024;

export interface RegisterPluginDialogProps {
  onRegistered: (plugin: Plugin, certificate: PluginCertificate | null) => void;
  onClose: () => void;
}

export function RegisterPluginDialog({ onRegistered, onClose }: RegisterPluginDialogProps) {
  const [text, setText] = useState("");
  const [tooLarge, setTooLarge] = useState(false);

  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const large = file.size > MAX_FILE_BYTES;
    setTooLarge(large);
    setText(large ? "" : await file.text());
  };

  return (
    <ActionDialog
      title="Register plugin"
      submitLabel="Register"
      submitDisabled={!text.trim()}
      size="xl"
      onSubmit={async () => {
        const { plugin, certificate } = await registerPlugin(parseManifest(text));
        onRegistered(plugin, certificate);
      }}
      onClose={onClose}
    >
      <p className="text-sm text-console-muted">
        Choose the manifest of the plugin, usually plugin.yaml, or paste it. The plugin can do
        nothing until you activate it. Plugins that come with Muxon are switched on with{" "}
        <code className="font-mono text-xs">muxon.sh plugin enable</code> instead, which also starts
        them.
      </p>
      <input
        type="file"
        accept=".yaml,.yml,.json"
        aria-label="Manifest file"
        onChange={chooseFile}
        className="block w-full text-sm text-content-secondary file:mr-3 file:rounded-lg file:border file:border-solid file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-content"
      />
      {tooLarge && (
        <p role="alert" className="text-sm text-error-600">
          This file is too large for a manifest.
        </p>
      )}
      <Textarea
        fullWidth
        rows={12}
        aria-label="Manifest"
        className="font-mono text-xs"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
    </ActionDialog>
  );
}
