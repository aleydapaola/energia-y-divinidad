"use client";

import { useState } from "react";

import { TimeSlot } from "@/lib/availability/time-slots";
import { bookingLabel12Hour } from "@/lib/booking-time";

interface TimeSlotPickerProps {
  slots: TimeSlot[];
  selectedTime: string | null;
  onSelectTime: (time: string) => void;
  isLoading?: boolean;
  selectedDateLabel: string;
  selectedLocalDate?: string;
  timezoneLabel: string;
}

export default function TimeSlotPicker({
  slots,
  selectedTime,
  onSelectTime,
  isLoading = false,
  selectedDateLabel,
  selectedLocalDate,
  timezoneLabel,
}: TimeSlotPickerProps) {
  const [is24Hour, setIs24Hour] = useState(true);

  const formatTimeLabel = (label: string): string => (is24Hour ? label : bookingLabel12Hour(label));

  const selectedSlot = slots.find((slot) => slot.time === selectedTime && slot.available);

  if (isLoading) {
    return (
      <p role="status" className="text-sm text-gray-700">
        Consultando horarios…
      </p>
    );
  }

  return (
    <div>
      <p className="mb-3 text-sm font-semibold text-gray-700 capitalize">{selectedDateLabel}</p>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-[#2D4CC7]">Hora de {timezoneLabel}</span>

        {/* Selector de formato 12h/24h */}
        <div className="inline-flex rounded-lg border border-gray-200 bg-white p-1">
          <button
            type="button"
            aria-pressed={!is24Hour}
            onClick={() => setIs24Hour(false)}
            className={`
              px-3 py-1 text-sm font-medium rounded-md transition-all font-dm-sans
              ${!is24Hour ? "bg-[#8A4BAF]/10 text-[#8A4BAF]" : "text-gray-600 hover:text-gray-900"}
            `}
          >
            12h
          </button>
          <button
            type="button"
            aria-pressed={is24Hour}
            onClick={() => setIs24Hour(true)}
            className={`
              px-3 py-1 text-sm font-medium rounded-md transition-all font-dm-sans
              ${is24Hour ? "bg-[#8A4BAF]/10 text-[#8A4BAF]" : "text-gray-600 hover:text-gray-900"}
            `}
          >
            24h
          </button>
        </div>
      </div>

      {/* Franjas horarias */}
      <div className="space-y-3">
        {!slots.some((slot) => slot.available) ? (
          <div className="text-center py-6 text-gray-500 font-dm-sans">
            <p>No hay horarios disponibles para esta fecha</p>
          </div>
        ) : (
          slots.map((slot) => (
            <button
              key={slot.time}
              onClick={() => onSelectTime(slot.time)}
              type="button"
              disabled={!slot.available}
              aria-pressed={selectedTime === slot.time}
              style={{
                WebkitTapHighlightColor: "rgba(138, 75, 175, 0.3)",
                touchAction: "manipulation",
              }}
              className={`
                w-full px-4 py-4 rounded-lg font-medium transition-all font-dm-sans
                flex items-center justify-center select-none
                min-h-[52px]
                active:scale-[0.98]
                ${
                  !slot.available
                    ? "bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed line-through opacity-70"
                    : selectedTime === slot.time
                      ? "bg-[#8A4BAF] text-white shadow-md ring-2 ring-[#8A4BAF] ring-offset-2"
                      : "bg-[#f8f0f5] text-[#654177] border border-[#8A4BAF]/30 shadow-sm hover:border-[#8A4BAF] hover:bg-[#efe3ed] active:bg-[#efe3ed]"
                }
              `}
            >
              <span className="text-base">{formatTimeLabel(slot.label)}</span>
            </button>
          ))
        )}
      </div>
      {selectedSlot && (
        <p role="status" className="mt-4 rounded-lg bg-[#eef1fa] p-3 text-sm text-[#654177]">
          <strong>Tu selección:</strong> {selectedLocalDate ?? selectedDateLabel},{" "}
          {formatTimeLabel(selectedSlot.label.split(" - ")[0].split(" (")[0])}. Hora de{" "}
          {timezoneLabel}.
        </p>
      )}
    </div>
  );
}
