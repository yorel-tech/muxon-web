"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Server, Users, Building2, KeyRound } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/atoms/card";

export interface QuickAction {
  id: string;
  label: string;
  description: string;
  icon: React.ReactNode;
  href: string;
  color: "blue" | "purple" | "green" | "orange";
}

export interface QuickActionsProps {
  className?: string;
}

/** `?add=1` and `?edit=1` open the form on the target page (see `useOpenFromQuery`). */
const actions: QuickAction[] = [
  {
    id: "add-datacenter",
    label: "Add Datacenter",
    description: "Connect new infrastructure",
    icon: <Server size={20} />,
    href: "/system/datacenters?add=1",
    color: "blue",
  },
  {
    id: "add-user",
    label: "Add User",
    description: "Give system access",
    icon: <Users size={20} />,
    href: "/system/users?add=1",
    color: "purple",
  },
  {
    id: "create-tenant",
    label: "Create Tenant",
    description: "Add organization",
    icon: <Building2 size={20} />,
    href: "/system/tenants?add=1",
    color: "green",
  },
  {
    id: "configure-idp",
    label: "Configure IDP",
    description: "Set up authentication",
    icon: <KeyRound size={20} />,
    href: "/system/idps?edit=1",
    color: "orange",
  },
];

const getColorClasses = (color: QuickAction["color"]) => {
  switch (color) {
    case "blue":
      return {
        bg: "bg-info-50",
        icon: "text-primary-600",
        hoverBg: "hover:bg-info-50",
        hoverBorder: "hover:border-primary-300",
      };
    case "purple":
      return {
        bg: "bg-info-50",
        icon: "text-info-600",
        hoverBg: "hover:bg-info-50",
        hoverBorder: "hover:border-info-300",
      };
    case "green":
      return {
        bg: "bg-success-50",
        icon: "text-success-600",
        hoverBg: "hover:bg-success-50",
        hoverBorder: "hover:border-success-300",
      };
    case "orange":
      return {
        bg: "bg-warning-50",
        icon: "text-warning-600",
        hoverBg: "hover:bg-warning-50",
        hoverBorder: "hover:border-warning-300",
      };
  }
};

export const QuickActions = ({ className = "" }: QuickActionsProps) => {
  return (
    <Card className={className}>
      <CardHeader>
        <h2 className="text-base font-semibold text-content">Quick Actions</h2>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {actions.map((action, index) => {
            const colors = getColorClasses(action.color);
            return (
              <motion.div
                key={action.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: index * 0.05 }}
              >
                <Link
                  href={action.href}
                  className={`flex w-full items-center gap-3 rounded-lg border border-gray-200 p-4 text-left transition-colors ${colors.hoverBg} ${colors.hoverBorder}`}
                >
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-lg ${colors.bg} flex-shrink-0`}
                  >
                    <span className={colors.icon}>{action.icon}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-gray-900 text-sm truncate">{action.label}</p>
                    <p className="text-xs text-gray-500 truncate">{action.description}</p>
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
};
