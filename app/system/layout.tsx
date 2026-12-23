import { AppShell } from "@/components/ui/organisms/app-shell";

export default function SystemLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell role="system" settingsHref="/system/settings">
      {children}
    </AppShell>
  );
}
