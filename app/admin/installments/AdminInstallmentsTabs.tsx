"use client";

import { CreditCard, Settings2 } from "lucide-react";
import { useState } from "react";

import { AdminInstallmentsClient, type AdminInstallmentPlan } from "./AdminInstallmentsClient";
import { InstallmentConfigManager } from "./InstallmentConfigManager";

import type { ConfigurableCatalogItem } from "@/lib/services/installment-config";

interface AdminInstallmentsTabsProps {
  initialPlans: AdminInstallmentPlan[];
  initialCatalogItems: ConfigurableCatalogItem[];
  customPlanCatalogItems: ConfigurableCatalogItem[];
  users: { id: string; name: string | null; email: string }[];
  initialTab?: "plans" | "config";
  initialConfigItemKey?: string;
  initialCourseId?: string;
  initialUserId?: string;
}

export function AdminInstallmentsTabs({
  initialPlans,
  initialCatalogItems,
  customPlanCatalogItems,
  users,
  initialTab = "plans",
  initialConfigItemKey,
  initialCourseId,
  initialUserId,
}: AdminInstallmentsTabsProps) {
  const [activeTab, setActiveTab] = useState<"plans" | "config">(initialTab);
  const [plans, setPlans] = useState<AdminInstallmentPlan[]>(initialPlans);
  const [catalogItems, setCatalogItems] = useState<ConfigurableCatalogItem[]>(initialCatalogItems);
  const enabledCatalogCount = catalogItems.filter((item) => item.config.enabled).length;

  const stats = {
    active: plans.filter((p) => p.status === "ACTIVE").length,
    pastDue: plans.filter((p) => p.status === "PAST_DUE").length,
    completed: plans.filter((p) => p.status === "COMPLETED").length,
    cancelled: plans.filter((p) => p.status === "CANCELLED").length,
  };

  function handleCatalogItemUpdated(updated: ConfigurableCatalogItem) {
    setCatalogItems((current) =>
      current.map((item) =>
        item.itemType === updated.itemType && item.itemKey === updated.itemKey ? updated : item
      )
    );
  }

  return (
    <div className="space-y-5 min-w-0">
      {/* Selector de pestañas (mobile-first) */}
      <div
        role="tablist"
        aria-label="Secciones de gestión de cuotas"
        className="grid grid-cols-2 gap-2 bg-white p-1.5 rounded-xl border border-gray-200"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "plans"}
          onClick={() => setActiveTab("plans")}
          className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium font-dm-sans transition-colors ${
            activeTab === "plans" ? "bg-[#8A4BAF] text-white" : "text-gray-700 hover:bg-gray-100"
          }`}
        >
          <CreditCard className="w-4 h-4 shrink-0" />
          <span className="truncate">Planes ({plans.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "config"}
          onClick={() => setActiveTab("config")}
          className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium font-dm-sans transition-colors ${
            activeTab === "config" ? "bg-[#8A4BAF] text-white" : "text-gray-700 hover:bg-gray-100"
          }`}
        >
          <Settings2 className="w-4 h-4 shrink-0" />
          <span className="truncate">
            Configurar ({enabledCatalogCount}/{catalogItems.length})
          </span>
        </button>
      </div>

      {activeTab === "plans" ? (
        <div className="space-y-5 min-w-0">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <p className="text-xs sm:text-sm text-gray-500 font-dm-sans">Activos</p>
              <p className="text-2xl font-semibold text-blue-600">{stats.active}</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <p className="text-xs sm:text-sm text-gray-500 font-dm-sans">Con Mora</p>
              <p className="text-2xl font-semibold text-amber-600">{stats.pastDue}</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <p className="text-xs sm:text-sm text-gray-500 font-dm-sans">Completados</p>
              <p className="text-2xl font-semibold text-green-600">{stats.completed}</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <p className="text-xs sm:text-sm text-gray-500 font-dm-sans">Dados de Baja</p>
              <p className="text-2xl font-semibold text-gray-600">{stats.cancelled}</p>
            </div>
          </div>

          <AdminInstallmentsClient
            plans={plans}
            onPlansChange={setPlans}
            catalogItems={customPlanCatalogItems}
            users={users}
            initialCourseId={initialCourseId}
            initialUserId={initialUserId}
          />
        </div>
      ) : (
        <InstallmentConfigManager
          items={catalogItems}
          onItemUpdated={handleCatalogItemUpdated}
          initialOpenItemKey={initialConfigItemKey}
        />
      )}
    </div>
  );
}
