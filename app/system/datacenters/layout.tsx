import type { ReactNode } from "react";

/**
 * Opening a datacenter from the list renders it in the `drawer` slot over the list.
 * A direct visit, refresh or new tab renders the full page at the same URL.
 */
export default function DatacentersLayout({
  children,
  drawer,
}: {
  children: ReactNode;
  drawer: ReactNode;
}) {
  return (
    <>
      {children}
      {drawer}
    </>
  );
}
