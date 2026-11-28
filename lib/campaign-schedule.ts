export type CampaignLocalSchedule = { localDateTime: string; timeZone: string };
export type CampaignSchedule = { scheduledAt: Date; timeZone: string };

const HOUR_MS = 3600_000;

function wallClock(formatter: Intl.DateTimeFormat, instant: Date) {
  const parts = Object.fromEntries(
    formatter.formatToParts(instant).map(({ type, value }) => [type, value])
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function clockFormatter(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

export function resolveCampaignSchedule(
  input: CampaignLocalSchedule,
  now = new Date()
): CampaignSchedule {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.localDateTime)) {
    throw new Error("Elige la fecha y la hora del envío.");
  }
  const assumedUtc = new Date(`${input.localDateTime}Z`);
  if (
    !Number.isFinite(+assumedUtc) ||
    assumedUtc.toISOString().slice(0, 16) !== input.localDateTime
  ) {
    throw new Error("La fecha o la hora del envío no es válida.");
  }
  let formatter: Intl.DateTimeFormat;
  try {
    if (!/^[A-Za-z_]+(?:\/[A-Za-z0-9_+.-]+)*$/.test(input.timeZone)) {
      throw new Error();
    }
    formatter = clockFormatter(input.timeZone);
  } catch {
    throw new Error("Escribe una zona horaria IANA válida, como America/Bogota.");
  }

  // Check the offsets either side of the requested wall time. Round-trip the
  // candidates to reject both skipped times and the repeated hour of a clock change.
  const offsets = new Set(
    [-36, -12, 0, 12, 36].map((hours) => {
      const probe = new Date(+assumedUtc + hours * HOUR_MS);
      return +new Date(`${wallClock(formatter, probe)}Z`) - +probe;
    })
  );
  const instants = [...offsets]
    .map((offset) => new Date(+assumedUtc - offset))
    .filter((candidate) => wallClock(formatter, candidate) === input.localDateTime);
  if (!instants.length) {
    throw new Error("Esa hora no existe en la zona elegida por el cambio de hora.");
  }
  if (instants.length > 1) {
    throw new Error("Esa hora se repite en la zona elegida. Selecciona otra hora.");
  }
  if (+instants[0] <= +now) {
    throw new Error("Elige una fecha y una hora futuras.");
  }
  return { scheduledAt: instants[0], timeZone: formatter.resolvedOptions().timeZone };
}

export function campaignWallTime(instant: string | Date, timeZone: string) {
  return wallClock(clockFormatter(timeZone), new Date(instant));
}

export function formatCampaignSchedule(instant: string | Date, timeZone: string) {
  return `${new Intl.DateTimeFormat("es-CO", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
    hourCycle: "h23",
  }).format(new Date(instant))} (${timeZone})`;
}
