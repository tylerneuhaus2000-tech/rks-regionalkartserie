/** R4 import adapter. Parsed Daytona result mails live unchanged in sources/. */
import source from "./sources/round-4-import.json" with { type: "json" };
import type { LapRecord2026 } from "./lap-times.ts";
import { round3DriverId } from "./round-3.ts";

type RaceId = "2026-R04-1" | "2026-R04-2";
const sourceReference = "data/2026/sources/round-4-import.json";

function sourceTimeMs(value: string) {
  const match = value.match(/^(?:(\d+):)?(\d{1,2})\.(\d{3})$/);
  if (!match) throw new Error(`Invalid Round 4 source time: ${value}`);
  return Number(match[1] ?? 0) * 60_000 + Number(match[2]) * 1_000 + Number(match[3]);
}
const gapMs = (gap: string | null) => gap && /^[\d:.]+$/.test(gap) ? sourceTimeMs(gap) : null;

// Championship order: RKS drivers only, guests skipped (owner decision).
const rksOnly = <T extends { driver: string | null }>(rows: readonly T[]) =>
  rows.filter((row): row is T & { driver: string } => row.driver !== null);

export const round4Qualifying = rksOnly(source.qualifying.classification).map((row, index, rows) => ({
  driverId: round3DriverId(row.driver), position: index + 1, overallPosition: row.position,
  timeMs: sourceTimeMs(row.bestLap), gapToPoleMs: sourceTimeMs(row.bestLap) - sourceTimeMs(rows[0]!.bestLap),
}));

function sourceRace(id: RaceId) {
  const race = source.races.find((item) => item.id === id);
  if (!race) throw new Error(`Missing Round 4 race ${id}`);
  return race;
}

export function round4Results(id: RaceId) {
  const race = sourceRace(id);
  const winnerLaps = race.classification[0]!.laps;
  const rows = rksOnly(race.classification);
  return rows.map((row, index) => {
    const gap = gapMs(row.gap);
    const previous = rows[index - 1];
    const previousGap = previous ? previous.position === 1 ? 0 : gapMs(previous.gap) : null;
    return {
      driverId: round3DriverId(row.driver), position: index + 1, overallPosition: row.position, laps: row.laps,
      officialBestLapMs: sourceTimeMs(row.bestLap), officialTotalTimeMs: null, officialGapToWinnerMs: gap,
      intervalToPreviousMs: gap !== null && previousGap !== null ? gap - previousGap : null,
      lapsDown: winnerLaps - row.laps, kartNumber: row.kart,
    };
  });
}

/** Full Daytona classification including guests, for display only. */
export function round4FullClassification(id: RaceId) {
  const race = sourceRace(id);
  const results = round4Results(id);
  return race.classification.map((row) => ({
    overallPosition: row.position, kartNumber: row.kart, laps: row.laps, guestName: row.driver ? null : row.sourcePseudonym,
    result: row.driver ? results.find((item) => item.driverId === round3DriverId(row.driver!))! : null,
    gapToWinnerMs: gapMs(row.gap), lapsDown: race.classification[0]!.laps - row.laps, bestLapMs: sourceTimeMs(row.bestLap),
  }));
}

/** Guests keep their Daytona nickname. Their IDs never enter season2026.drivers, results or points. */
export const guestId = (nickname: string) => `GUEST_${nickname}`;
export const round4Guests = source.guests.map((name) => ({ id: guestId(name), name }));

/** Full qualifying order including guests, for display and analysis only. */
export const round4FullQualifying = source.qualifying.classification.map((row) => ({
  id: row.driver ? round3DriverId(row.driver) : guestId(row.sourcePseudonym), guestName: row.driver ? null : row.sourcePseudonym,
  overallPosition: row.position, rksPosition: round4Qualifying.find((item) => row.driver && item.driverId === round3DriverId(row.driver))?.position ?? null,
  timeMs: sourceTimeMs(row.bestLap),
}));

function raceLaps(id: RaceId, guests: boolean): LapRecord2026[] {
  const race = sourceRace(id);
  return race.classification.filter((row) => (row.driver === null) === guests).flatMap((row) =>
    (race.lapTimes as Record<string, string[]>)[row.sourcePseudonym]!.map((time, index) => ({
      eventId: id, sessionId: `${id}-RACE` as const, driverId: row.driver ? round3DriverId(row.driver) : guestId(row.sourcePseudonym), lapNumber: index + 1,
      lapTimeMs: sourceTimeMs(time), kartNumber: row.kart, sourceType: "official-timing-sheet" as const, sourceReference,
    })));
}

export const round4Laps = [...raceLaps("2026-R04-1", false), ...raceLaps("2026-R04-2", false)];
/** For the event performance analysis only. */
export const round4GuestLaps = [...raceLaps("2026-R04-1", true), ...raceLaps("2026-R04-2", true)];
export const round4Source = source;
