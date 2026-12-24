"use client";

import { useState } from "react";
import type { ContentItemRow } from "@/types/content-library";

export type AnswerFileFormat = "proxmox" | "kickstart";

/** What the Create VM wizard holds for an install from ISO. */
export interface InstallChoice {
  isoItemId: string;
  answerFormat: "" | AnswerFileFormat;
  answerContent: string;
}

export const NO_INSTALL: InstallChoice = { isoItemId: "", answerFormat: "", answerContent: "" };

const MAX_ANSWER_BYTES = 256 * 1024;

export function validateInstall(choice: InstallChoice): string | null {
  if (!choice.isoItemId) return "Select the ISO to install from.";
  if (!choice.answerFormat) return null;
  if (!choice.answerContent.trim()) return "Paste or upload the answer file.";
  if (new TextEncoder().encode(choice.answerContent).length > MAX_ANSWER_BYTES) {
    return "The answer file must be at most 256 KB.";
  }
  return null;
}

/** The part of the create request that describes the install. */
export function installPayload(choice: InstallChoice) {
  return {
    install_iso_content_item_id: choice.isoItemId,
    ...(choice.answerFormat
      ? { answer_file: { format: choice.answerFormat, content: choice.answerContent } }
      : {}),
  };
}

const FIELD_CLASS =
  "w-full rounded-md border border-panel bg-surface px-3 py-2 text-sm dark:text-gray-100";
const LABEL_CLASS = "mb-1 block text-sm text-gray-600 dark:text-gray-400";

interface Props {
  libraries: { id: string; name: string }[];
  libraryId: string;
  onLibraryChange: (id: string) => void;
  isos: ContentItemRow[];
  isosLoading: boolean;
  value: InstallChoice;
  onChange: (value: InstallChoice) => void;
  disabled?: boolean;
}

export function InstallFromIsoFields({
  libraries,
  libraryId,
  onLibraryChange,
  isos,
  isosLoading,
  value,
  onChange,
  disabled,
}: Props) {
  const [fileError, setFileError] = useState<string | null>(null);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_ANSWER_BYTES) {
      setFileError("The answer file must be at most 256 KB.");
      return;
    }
    setFileError(null);
    onChange({ ...value, answerContent: await file.text() });
  };

  return (
    <div className="space-y-3 pl-3 border-l-2 border-primary-200 dark:border-primary-800 ml-1 py-1">
      <div>
        <label htmlFor="install-library" className={LABEL_CLASS}>
          Content library
        </label>
        <select
          id="install-library"
          className={FIELD_CLASS}
          value={libraryId}
          onChange={(e) => onLibraryChange(e.target.value)}
          disabled={disabled}
        >
          <option value="">Select library</option>
          {libraries.map((lib) => (
            <option key={lib.id} value={lib.id}>
              {lib.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="install-iso" className={LABEL_CLASS}>
          Install ISO
        </label>
        <select
          id="install-iso"
          className={FIELD_CLASS}
          value={value.isoItemId}
          onChange={(e) => onChange({ ...value, isoItemId: e.target.value })}
          disabled={disabled || !libraryId || isosLoading}
        >
          <option value="">{isosLoading ? "Loading ISOs…" : "Select ISO"}</option>
          {isos.map((iso) => (
            <option key={iso.id} value={iso.id}>
              {iso.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="install-answer-format" className={LABEL_CLASS}>
          Answer file
        </label>
        <select
          id="install-answer-format"
          className={FIELD_CLASS}
          value={value.answerFormat}
          onChange={(e) =>
            onChange({ ...value, answerFormat: e.target.value as InstallChoice["answerFormat"] })
          }
          disabled={disabled}
        >
          <option value="">None, I will use the VM console</option>
          <option value="proxmox">Proxmox VE (answer.toml)</option>
          <option value="kickstart">Fedora, RHEL or Rocky (Kickstart)</option>
        </select>
      </div>
      {value.answerFormat && (
        <div className="space-y-2">
          {value.answerFormat === "proxmox" && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Prepare the ISO once before uploading it:{" "}
              <code>proxmox-auto-install-assistant prepare-iso --fetch-from partition</code>
            </p>
          )}
          <input
            type="file"
            aria-label="Upload answer file"
            accept=".toml,.cfg,.ks,text/plain"
            onChange={(e) => void readFile(e.target.files?.[0])}
            disabled={disabled}
            className="text-sm"
          />
          {fileError && <p className="text-xs text-red-600">{fileError}</p>}
          <textarea
            aria-label="Answer file content"
            className={`${FIELD_CLASS} font-mono`}
            rows={8}
            spellCheck={false}
            autoComplete="off"
            value={value.answerContent}
            onChange={(e) => onChange({ ...value, answerContent: e.target.value })}
            disabled={disabled}
          />
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Stored encrypted and not shown again. Use password hashes where the installer allows it.
          </p>
        </div>
      )}
    </div>
  );
}
