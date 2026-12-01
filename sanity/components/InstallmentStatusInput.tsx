"use client";

import { useEffect, useState } from "react";
import { type StringInputProps, useClient, useFormValue } from "sanity";

import {
  computeInstallmentPriceWarning,
  type SanityInstallmentsConfig,
} from "../../lib/checkout/installments";

interface PricingValue {
  price?: number;
  priceUSD?: number;
  isFree?: boolean;
}

export function InstallmentStatusInput(_props: StringInputProps) {
  const client = useClient({ apiVersion: "2024-01-01" });
  const rawId = useFormValue(["_id"]) as string | undefined;
  const docType = useFormValue(["_type"]) as string | undefined;
  const visibility = useFormValue(["visibility"]) as string | undefined;
  const pricing = useFormValue(["pricing"]) as PricingValue | undefined;
  const rootPrice = useFormValue(["price"]) as number | undefined;
  const rootPriceUSD = useFormValue(["priceUSD"]) as number | undefined;

  const docId = rawId ? rawId.replace(/^drafts\./, "") : "";
  const isPrivateCourse = docType === "course" && visibility === "private";
  const isFree = pricing?.isFree === true;
  const priceCOP = Number(pricing?.price ?? rootPrice ?? 0);
  const priceUSD = Number(pricing?.priceUSD ?? rootPriceUSD ?? 0);

  let itemType: "course" | "event" | "product" | "session" | null = null;
  if (docType === "course") {
    itemType = "course";
  } else if (docType === "event") {
    itemType = "event";
  } else if (docType === "product") {
    itemType = "product";
  } else if (docType === "sessionConfig") {
    itemType = "session";
  }
  const itemKey = itemType === "session" ? "single" : docId;

  const [config, setConfig] = useState<SanityInstallmentsConfig | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!itemType || !itemKey || isPrivateCourse || isFree) {
      setConfig(null);
      return;
    }
    const token = client.config().token;
    if (!token) {
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetch(
      `/api/studio/installment-status?itemType=${encodeURIComponent(itemType)}&itemKey=${encodeURIComponent(itemKey)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.config) {
          setConfig(data.config as SanityInstallmentsConfig);
        }
      })
      .catch(() => {
        // Non-blocking read-only status hint
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [client, itemType, itemKey, isPrivateCourse, isFree]);

  if (!docId || !itemType) {
    return (
      <div
        style={{
          border: "1px solid #e5e7eb",
          borderRadius: "8px",
          padding: "12px",
          fontSize: "13px",
          color: "#4b5563",
        }}
      >
        Guarda primero el documento para gestionar sus cuotas desde el Panel Admin.
      </div>
    );
  }

  if (isPrivateCourse) {
    return (
      <div
        style={{
          border: "1px solid #d8b4fe",
          background: "#faf5ff",
          borderRadius: "8px",
          padding: "14px",
          fontSize: "13px",
          lineHeight: 1.5,
          color: "#3b0764",
        }}
      >
        <p style={{ margin: "0 0 8px", fontWeight: 600 }}>
          Formación privada · Cuotas personalizadas por alumno
        </p>
        <p style={{ margin: "0 0 12px", color: "#581c87" }}>
          Las formaciones privadas no usan cuotas generales de catálogo público. Desde el Panel
          Admin puedes enviar invitaciones individuales, controlar accesos y crear planes de cuotas
          a medida para cada alumno.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          <a
            href={`/admin/courses/${encodeURIComponent(docId)}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex",
              alignItems: "center",
              minHeight: "38px",
              padding: "6px 12px",
              borderRadius: "6px",
              background: "#654177",
              color: "#ffffff",
              textDecoration: "none",
              fontWeight: 600,
              fontSize: "12px",
            }}
          >
            Alumnos e invitaciones →
          </a>
          <a
            href={`/admin/installments?courseId=${encodeURIComponent(docId)}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex",
              alignItems: "center",
              minHeight: "38px",
              padding: "6px 12px",
              borderRadius: "6px",
              border: "1px solid #8A4BAF",
              background: "#ffffff",
              color: "#654177",
              textDecoration: "none",
              fontWeight: 600,
              fontSize: "12px",
            }}
          >
            Crear plan de cuotas por alumno →
          </a>
        </div>
      </div>
    );
  }

  const activeCounts =
    config?.enabled && Array.isArray(config.options)
      ? config.options
          .map((opt) => opt.count)
          .filter((c): c is number => typeof c === "number" && c >= 2)
      : [];
  const priceWarning =
    config && !isFree ? computeInstallmentPriceWarning(config, priceCOP, priceUSD) : null;

  let statusCopy = "Actualmente solo pago único (sin cuotas generales activas).";
  if (loading) {
    statusCopy = "Comprobando configuración actual de cuotas…";
  } else if (activeCounts.length > 0) {
    statusCopy = `Cuotas activas en checkout: ${activeCounts.join(", ")} cuotas.`;
  }

  return (
    <div
      style={{
        border: priceWarning ? "1px solid #f59e0b" : "1px solid #e5e7eb",
        background: priceWarning ? "#fffbeb" : "#f9fafb",
        borderRadius: "8px",
        padding: "14px",
        fontSize: "13px",
        lineHeight: 1.5,
        color: "#1f2937",
      }}
    >
      <p style={{ margin: "0 0 6px", fontWeight: 600, color: "#654177" }}>
        Cuotas en el Panel Admin (fuente única)
      </p>
      {isFree ? (
        <p style={{ margin: "0 0 10px", color: "#4b5563" }}>
          Marcado como gratuito: no aplica pago en cuotas.
        </p>
      ) : (
        <p style={{ margin: "0 0 10px", color: "#4b5563" }}>{statusCopy}</p>
      )}

      {priceWarning && (
        <p
          style={{
            margin: "0 0 12px",
            padding: "8px 10px",
            borderRadius: "6px",
            background: "#fef3c7",
            color: "#92400e",
            fontWeight: 500,
          }}
        >
          Aviso al cambiar precio: {priceWarning}
        </p>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
        <a
          href={`/admin/installments?tab=config&item=${encodeURIComponent(`${itemType}:${itemKey}`)}`}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: "inline-flex",
            alignItems: "center",
            minHeight: "38px",
            padding: "6px 12px",
            borderRadius: "6px",
            background: "#8A4BAF",
            color: "#ffffff",
            textDecoration: "none",
            fontWeight: 600,
            fontSize: "12px",
          }}
        >
          Configurar cuotas en el Panel Admin →
        </a>
        {itemType === "course" && (
          <a
            href={`/admin/courses/${encodeURIComponent(docId)}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex",
              alignItems: "center",
              minHeight: "38px",
              padding: "6px 12px",
              borderRadius: "6px",
              border: "1px solid #d1d5db",
              background: "#ffffff",
              color: "#374151",
              textDecoration: "none",
              fontWeight: 500,
              fontSize: "12px",
            }}
          >
            Alumnos y accesos del curso →
          </a>
        )}
      </div>
    </div>
  );
}
