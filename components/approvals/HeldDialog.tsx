"use client";

import Link from "next/link";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Button } from "@/components/ui/atoms/button";
import { Modal } from "@/components/ui/molecules/modal";
import { ONE_APPROVER, type HeldRequest } from "@/lib/approvals";

/** Shown instead of a result when a request waits for approval. */
export function HeldDialog({ held, onClose }: { held: HeldRequest; onClose: () => void }) {
  return (
    <Modal isOpen onClose={onClose} title="Waiting for approval" size="md">
      <div className="space-y-4 text-sm text-content">
        <p role="status">
          Your request was sent. Nothing changes until {ONE_APPROVER[held.approver]} agrees. If
          nobody decides by {formatDetailDate(held.expiresAt)}, it ends.
        </p>
        <div>
          <p className="font-medium">Why it needs approval</p>
          <ul className="mt-1 list-disc pl-4">
            {held.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
        <div className="flex items-center justify-end gap-4">
          <Link
            href={`/tenant/requests/${held.id}`}
            onClick={onClose}
            className="font-medium text-accent-ink hover:underline"
          >
            Open the request
          </Link>
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    </Modal>
  );
}
