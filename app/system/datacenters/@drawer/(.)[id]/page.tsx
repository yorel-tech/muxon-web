"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { DatacenterDrawer } from "@/components/datacenter/DatacenterDrawer";

export default function DatacenterDrawerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  return <DatacenterDrawer id={id} onClose={() => router.back()} />;
}
