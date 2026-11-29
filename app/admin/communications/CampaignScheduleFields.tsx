"use client";

import type { CampaignLocalSchedule } from "@/lib/campaign-schedule";

const COMMON_TIME_ZONES: ReadonlyArray<{ value: string; label: string }> = [
  { value: "America/Bogota", label: "Colombia · Bogotá (America/Bogota)" },
  { value: "Europe/Madrid", label: "España · Madrid (Europe/Madrid)" },
  { value: "America/Mexico_City", label: "México · Ciudad de México (America/Mexico_City)" },
  { value: "America/Lima", label: "Perú · Lima (America/Lima)" },
  { value: "America/Santiago", label: "Chile · Santiago (America/Santiago)" },
  {
    value: "America/Argentina/Buenos_Aires",
    label: "Argentina · Buenos Aires (America/Argentina/Buenos_Aires)",
  },
  { value: "America/New_York", label: "EE. UU. Este · Nueva York (America/New_York)" },
  { value: "America/Los_Angeles", label: "EE. UU. Oeste · Los Ángeles (America/Los_Angeles)" },
  { value: "UTC", label: "UTC (hora universal)" },
];

export function CampaignScheduleFields({
  value,
  onChange,
  disabled,
}: {
  value: CampaignLocalSchedule;
  onChange: (value: CampaignLocalSchedule) => void;
  disabled?: boolean;
}) {
  const selectedZone = value.timeZone || "America/Bogota";
  const hasCustomZone = !COMMON_TIME_ZONES.some((zone) => zone.value === selectedZone);

  return (
    <div className="grid min-w-0 gap-3">
      <label className="block min-w-0 text-sm text-gray-700">
        Fecha y hora de envío
        <input
          type="datetime-local"
          value={value.localDateTime}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, localDateTime: event.target.value })}
          className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-gray-300 px-2"
        />
      </label>
      <label className="block min-w-0 text-sm text-gray-700">
        Zona horaria
        <select
          value={selectedZone}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, timeZone: event.target.value })}
          className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-2"
        >
          {COMMON_TIME_ZONES.map((zone) => (
            <option key={zone.value} value={zone.value}>
              {zone.label}
            </option>
          ))}
          {hasCustomZone && <option value={selectedZone}>{selectedZone}</option>}
        </select>
      </label>
    </div>
  );
}
