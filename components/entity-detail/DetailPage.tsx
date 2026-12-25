"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Card } from "@/components/ui/atoms/card";
import { LoadError } from "@/components/ui/molecules/load-error";
import { LoadingRows } from "@/components/ui/organisms/resource-table";
import { ApiError } from "@/lib/api";
import { describeError } from "@/lib/networking";
import type { Loaded } from "@/lib/use-loaded";

/** The page of one resource: a way back, then the resource, or why it cannot be shown. */
export function DetailPage<T>({
  what,
  backHref,
  backLabel,
  loaded,
  children,
}: {
  /** Noun, such as "VPC". */
  what: string;
  backHref: string;
  backLabel: string;
  loaded: Loaded<T>;
  children: (data: T) => ReactNode;
}) {
  const isMissing = loaded.error instanceof ApiError && loaded.error.status === 404;
  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <Link
          href={backHref}
          className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-console-muted transition-colors hover:text-content"
        >
          <ArrowLeft size={18} aria-hidden />
          Back to {backLabel}
        </Link>
        {isMissing ? (
          <Card>
            <p role="alert" className="py-8 text-center text-content">
              This {what} was not found in the open tenant.
            </p>
          </Card>
        ) : loaded.data ? (
          children(loaded.data)
        ) : loaded.error ? (
          <LoadError
            what={`this ${what}`}
            message={describeError(loaded.error)}
            onRetry={loaded.reload}
          />
        ) : (
          <LoadingRows what={what} />
        )}
      </div>
    </div>
  );
}
