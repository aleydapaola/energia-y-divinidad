"use client";

import type { CampaignLocalSchedule } from "@/lib/campaign-schedule";

export function CampaignScheduleFields({
  value,
  onChange,
  disabled,
}: {
  value: CampaignLocalSchedule;
  onChange: (value: CampaignLocalSchedule) => void;
  disabled?: boolean;
}) {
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
        <input
          type="text"
          value={value.timeZone}
          disabled={disabled}
          placeholder="America/Bogota"
          spellCheck={false}
          autoCapitalize="none"
          onChange={(event) => onChange({ ...value, timeZone: event.target.value })}
          className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-gray-300 px-2"
        />
      </label>
    </div>
  );
}
