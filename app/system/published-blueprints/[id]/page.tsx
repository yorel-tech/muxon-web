"use client";

import { use } from "react";
import { ManagedBlueprintPage } from "@/components/published-blueprints/ManagedBlueprintPage";

export default function PublishedBlueprintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <ManagedBlueprintPage id={id} tenantId={null} backHref="/system/published-blueprints" />;
}
