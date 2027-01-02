import {
  BadgeCheck,
  Bell,
  BookOpen,
  ArchiveRestore,
  DatabaseBackup,
  BookTemplate,
  Building2,
  ClipboardCheck,
  ClipboardList,
  Cloud,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  Layers,
  LayoutTemplate,
  ListChecks,
  MapPin,
  Monitor,
  Network,
  Receipt,
  Server,
  ServerCog,
  Settings,
  Shield,
  SlidersHorizontal,
  Split,
  Tags,
  Users,
  BookCheck,
  Plug,
  type LucideIcon,
  Contact,
  LogIn,
} from "lucide-react";
import { APPROVALS } from "@/lib/approvals";
import { BACKUPS } from "@/lib/backups";
import { useCapabilities } from "@/lib/capabilities-context";
import { PLACEMENT_GROUPS } from "@/lib/placement";
import { modulePath, useUiModules, type UiModule } from "@/lib/plugin-modules";
import { useProductInfo } from "@/lib/product-info-context";
import { PUBLISHED_BLUEPRINTS } from "@/lib/published-blueprints";
import { SHOWBACK_CAPABILITY } from "@/lib/showback";

export type ConsoleRole = "system" | "tenant";

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  href: string;
  /** Leaves the item out unless the edition has the feature and the user may use it. */
  requires?: { capability?: string; permission?: { bucket: string; flag: string } };
  /** Paths below this one belong to other items. */
  exact?: boolean;
  /** Hidden in the Core edition. */
  enterpriseOnly?: boolean;
}

export interface NavGroup {
  id: string;
  /** Omitted for the leading group, which needs no heading. */
  label?: string;
  items: NavItem[];
}

const SYSTEM_NAV: NavGroup[] = [
  {
    id: "overview",
    items: [
      { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, href: "/system/dashboard" },
      { id: "tasks", label: "Tasks", icon: ListChecks, href: "/system/tasks" },
      { id: "alerts", label: "Alerts", icon: Bell, href: "/system/alerts" },
      {
        id: "approvals",
        label: "Approvals",
        icon: ClipboardCheck,
        href: "/system/approvals",
        requires: { capability: APPROVALS, permission: { bucket: "approval", flag: "decideAny" } },
      },
    ],
  },
  {
    id: "infrastructure",
    label: "Infrastructure",
    items: [
      { id: "providers", label: "Providers", icon: Cloud, href: "/system/providers" },
      { id: "datacenters", label: "Datacenters", icon: Server, href: "/system/datacenters" },
      { id: "storage", label: "Storage", icon: HardDrive, href: "/system/storage-classes" },
      {
        id: "backups",
        label: "Backups",
        icon: DatabaseBackup,
        href: "/system/backups",
        requires: {
          capability: BACKUPS,
          permission: { bucket: "backup", flag: "managePolicies" },
        },
      },
      { id: "networking", label: "Networking", icon: Network, href: "/system/networking" },
      {
        id: "content-libraries",
        label: "Content Libraries",
        icon: BookTemplate,
        href: "/system/content-libraries",
      },
      {
        id: "published-blueprints",
        label: "Published blueprints",
        icon: BookCheck,
        href: "/system/published-blueprints",
        requires: {
          capability: PUBLISHED_BLUEPRINTS,
          permission: { bucket: "blueprint", flag: "managePublished" },
        },
      },
    ],
  },
  {
    id: "access",
    label: "Access",
    items: [
      { id: "tenants", label: "Tenants", icon: Building2, href: "/system/tenants" },
      { id: "users", label: "Users", icon: Users, href: "/system/users" },
      { id: "accounts", label: "Accounts", icon: Contact, href: "/system/accounts" },
      { id: "sign-in", label: "Sign-in", icon: LogIn, href: "/system/idps" },
      { id: "roles", label: "Roles", icon: Shield, href: "/system/roles" },
      { id: "api-tokens", label: "API tokens", icon: KeyRound, href: "/system/api-tokens" },
    ],
  },
  {
    id: "costs",
    label: "Costs",
    items: [
      {
        id: "costs",
        label: "Monthly costs",
        icon: Receipt,
        href: "/system/costs",
        requires: {
          capability: SHOWBACK_CAPABILITY,
          permission: { bucket: "showback", flag: "viewAll" },
        },
      },
      {
        id: "price-lists",
        label: "Price lists",
        icon: Tags,
        href: "/system/price-lists",
        requires: {
          capability: SHOWBACK_CAPABILITY,
          permission: { bucket: "showback", flag: "viewPrices" },
        },
      },
    ],
  },
  {
    id: "platform",
    label: "Platform",
    items: [
      { id: "servers", label: "Servers", icon: ServerCog, href: "/system/servers" },
      {
        id: "plugins",
        label: "Plugins",
        icon: Plug,
        href: "/system/plugins",
        exact: true,
        requires: { permission: { bucket: "plugin", flag: "view" } },
      },
      { id: "settings", label: "System Settings", icon: Settings, href: "/system/settings" },
      {
        id: "license",
        label: "License",
        icon: BadgeCheck,
        href: "/system/license",
        enterpriseOnly: true,
      },
      { id: "swagger", label: "API Documentation", icon: BookOpen, href: "/swagger-ui" },
    ],
  },
];

const TENANT_NAV: NavGroup[] = [
  {
    id: "overview",
    items: [
      { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, href: "/tenant/dashboard" },
      { id: "tasks", label: "Tasks", icon: ListChecks, href: "/tenant/tasks" },
      {
        id: "requests",
        label: "My requests",
        icon: ClipboardList,
        href: "/tenant/requests",
        requires: { capability: APPROVALS },
      },
      {
        id: "approvals",
        label: "Approvals",
        icon: ClipboardCheck,
        href: "/tenant/approvals",
        requires: { capability: APPROVALS, permission: { bucket: "approval", flag: "decide" } },
      },
      {
        id: "costs",
        label: "Costs",
        icon: Receipt,
        href: "/tenant/costs",
        requires: {
          capability: SHOWBACK_CAPABILITY,
          permission: { bucket: "showback", flag: "view" },
        },
      },
    ],
  },
  {
    id: "compute",
    label: "Compute",
    items: [
      { id: "datacenters", label: "Datacenters", icon: Server, href: "/tenant/datacenters" },
      { id: "vms", label: "VMs", icon: Monitor, href: "/tenant/vms" },
      {
        id: "deleted-vms",
        label: "Deleted VMs",
        icon: ArchiveRestore,
        href: "/tenant/deleted-vms",
        requires: { capability: BACKUPS, permission: { bucket: "backup", flag: "view" } },
      },
      { id: "stacks", label: "Stacks", icon: Layers, href: "/tenant/stacks" },
      {
        id: "placement-groups",
        label: "Placement groups",
        icon: Split,
        href: "/tenant/placement-groups",
        requires: {
          capability: PLACEMENT_GROUPS,
          permission: { bucket: "placement", flag: "viewGroups" },
        },
      },
      { id: "blueprints", label: "Blueprints", icon: LayoutTemplate, href: "/tenant/blueprints" },
      {
        id: "published-blueprints",
        label: "Published blueprints",
        icon: BookCheck,
        href: "/tenant/published-blueprints",
        requires: {
          capability: PUBLISHED_BLUEPRINTS,
          permission: { bucket: "blueprint", flag: "publish" },
        },
      },
      {
        id: "content-libraries",
        label: "Content Libraries",
        icon: BookTemplate,
        href: "/tenant/content-libraries",
      },
    ],
  },
  {
    id: "networking",
    label: "Networking",
    items: [
      { id: "vpcs", label: "VPCs", icon: Network, href: "/tenant/vpcs" },
      { id: "floating-ips", label: "Floating IPs", icon: MapPin, href: "/tenant/floating-ips" },
    ],
  },
  {
    id: "access",
    label: "Access",
    items: [
      { id: "users", label: "Users", icon: Users, href: "/tenant/users" },
      { id: "roles", label: "Roles", icon: Shield, href: "/tenant/roles" },
      { id: "api-tokens", label: "API tokens", icon: KeyRound, href: "/tenant/api-tokens" },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    items: [
      {
        id: "administration",
        label: "Administration",
        icon: SlidersHorizontal,
        href: "/tenant/administration",
      },
    ],
  },
];

/** Adds the pages of plugins at the end of the groups that they name. */
function withModules(groups: NavGroup[], role: ConsoleRole, modules: UiModule[]): NavGroup[] {
  const place = `${role}-navigation`;
  const extended = groups.map((group) => ({ ...group, items: [...group.items] }));
  for (const page of modules) {
    if (page.place !== place || !page.group) continue;
    let group = extended.find(({ label }) => label === page.group);
    if (!group) {
      group = { id: `plugins-${page.group}`, label: page.group, items: [] };
      extended.push(group);
    }
    const href = modulePath(role, page);
    group.items.push({ id: href, label: page.displayName, icon: Plug, href });
  }
  return extended;
}

export function getNavigation(
  role: ConsoleRole,
  isEnterprise: boolean,
  modules: UiModule[] = []
): NavGroup[] {
  const groups = role === "system" ? SYSTEM_NAV : TENANT_NAV;
  const ofEdition = groups.map((group) => ({
    ...group,
    items: group.items.filter((item) => isEnterprise || !item.enterpriseOnly),
  }));
  return withModules(ofEdition, role, modules);
}

/**
 * The pages this user can open in this edition.
 *
 * @param tenantId of the open tenant, for the tenant portal
 */
export function useNavigation(role: ConsoleRole, tenantId: string | null): NavGroup[] {
  const { hasCapability, isEnterprise } = useProductInfo();
  const { can } = useCapabilities();
  const { data: modules } = useUiModules(role, tenantId);
  return getNavigation(role, isEnterprise, modules)
    .map((group) => ({
      ...group,
      items: group.items.filter(
        ({ requires }) =>
          !requires ||
          ((!requires.capability || hasCapability(requires.capability)) &&
            (!requires.permission || can(requires.permission.bucket, requires.permission.flag)))
      ),
    }))
    .filter((group) => group.items.length > 0);
}

export function isNavItemActive(
  pathname: string,
  { href, exact }: Pick<NavItem, "href" | "exact">
): boolean {
  return pathname === href || (!exact && pathname.startsWith(`${href}/`));
}

/** Section and page for the current route, shown as the header trail. */
export function findNavLocation(
  role: ConsoleRole,
  pathname: string,
  isEnterprise: boolean,
  modules: UiModule[] = []
): { group?: string; item: NavItem } | null {
  for (const group of getNavigation(role, isEnterprise, modules)) {
    const item = group.items.find((candidate) => isNavItemActive(pathname, candidate));
    if (item) return { group: group.label, item };
  }
  return null;
}
