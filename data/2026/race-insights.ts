/** Derived race insights. Everything here is computed from official lap times, gaps and classifications. */
import { round4FullClassification, round4FullQualifying, guestId } from "./round-4.ts";
import { season2026 } from "./season.ts";
import { eventLaps2026, eventPaceAnalytics2026, participantById2026 } from "./selectors.ts";

type Finisher = { id: string; position: number; laps: number; gapMs: number | null };

const isRound4 = (eventId: string): eventId is "2026-R04-1" | "2026-R04-2" => eventId === "2026-R04-1" || eventId === "2026-R04-2";

/** Finishing order of everyone who took part, guests included. */
export function raceFinishers2026(eventId: string): Finisher[] {
  if (isRound4(eventId)) return round4FullClassification(eventId).map((row) => ({
    id: row.result?.driverId ?? guestId(row.guestName!), position: row.overallPosition, laps: row.laps,
    gapMs: row.overallPosition === 1 ? 0 : row.gapToWinnerMs,
  }));
  const event = season2026.events.find((item) => item.id === eventId);
  if (!event || event.status !== "complete") return [];
  const winner = event.results[0]!;
  return event.results.map((row) => {
    const official = "officialGapToWinnerMs" in row ? row.officialGapToWinnerMs ?? null : null;
    const fromTotals = row.officialTotalTimeMs !== null && winner.officialTotalTimeMs !== null ? row.officialTotalTimeMs - winner.officialTotalTimeMs : null;
    return { id: row.driverId, position: row.position, laps: row.laps, gapMs: row.position === 1 ? 0 : official ?? fromTotals };
  });
}

/**
 * Gap to the eventual winner after every lap, counted back from the official finish gap.
 * Only drivers on the winner's lap have an official time gap, so lapped drivers are left out.
 * Negative values mean the driver was ahead of the eventual winner at that point.
 */
export function raceGaps2026(eventId: string) {
  const finishers = raceFinishers2026(eventId);
  const winner = finishers[0];
  if (!winner) return [];
  const allLaps = eventLaps2026(eventId, true);
  const timesOf = (id: string) => allLaps.filter((lap) => lap.driverId === id).sort((a, b) => a.lapNumber - b.lapNumber).map((lap) => lap.lapTimeMs);
  const winnerTimes = timesOf(winner.id);
  if (!winnerTimes.length) return [];
  return finishers.flatMap((finisher) => {
    const times = timesOf(finisher.id);
    if (finisher.gapMs === null || finisher.laps !== winner.laps || times.length !== winnerTimes.length) return [];
    const gapsMs = Array<number>(times.length + 1);
    gapsMs[times.length] = finisher.gapMs;
    for (let lap = times.length; lap > 0; lap -= 1) gapsMs[lap - 1] = gapsMs[lap]! - (times[lap - 1]! - winnerTimes[lap - 1]!);
    return [{ id: finisher.id, position: finisher.position, gapsMs }];
  });
}

/** Positive: driver B is behind driver A after that lap. Null when no official gap covers both. */
export function gapBetween2026(eventId: string, driverAId: string, driverBId: string, afterLap: number) {
  const gaps = raceGaps2026(eventId);
  const a = gaps.find((item) => item.id === driverAId)?.gapsMs[afterLap];
  const b = gaps.find((item) => item.id === driverBId)?.gapsMs[afterLap];
  return a === undefined || b === undefined ? null : b - a;
}

/** Everything one participant wants to know about their own race. */
export function driverRaceCard2026(eventId: string, driverId: string) {
  const analytics = eventPaceAnalytics2026(eventId, true);
  const pace = analytics.find((item) => item.driverId === driverId);
  const finisher = raceFinishers2026(eventId).find((item) => item.id === driverId);
  if (!pace || !finisher) return null;
  const laps = eventLaps2026(eventId, true).filter((lap) => lap.driverId === driverId).sort((a, b) => a.lapNumber - b.lapNumber);
  const bestLap = laps.reduce((best, lap) => lap.lapTimeMs < best.lapTimeMs ? lap : best);
  const byBestLap = [...analytics].sort((a, b) => a.fastestRecordedLapMs - b.fastestRecordedLapMs);
  const stints = laps.slice(0, Math.max(0, laps.length - 4)).map((lap, index) => ({
    fromLap: lap.lapNumber, toLap: lap.lapNumber + 4, averageMs: laps.slice(index, index + 5).reduce((sum, item) => sum + item.lapTimeMs, 0) / 5,
  }));
  const outliers = new Set(pace.outlierLaps);
  const event = season2026.events.find((item) => item.id === eventId)!;
  const qualifyingIndex = event.qualifying.findIndex((id) => id === driverId);
  const qualifyingPosition = eventId === "2026-R04-1"
    ? round4FullQualifying.find((row) => row.id === driverId)?.overallPosition ?? null
    : qualifyingIndex < 0 ? null : qualifyingIndex + 1;
  return {
    id: driverId, name: participantById2026(driverId)!.name, isGuest: driverId.startsWith("GUEST_"),
    position: finisher.position, starters: analytics.length, qualifyingPosition,
    bestLapMs: bestLap.lapTimeMs, bestLapNumber: bestLap.lapNumber,
    bestLapRank: byBestLap.findIndex((item) => item.driverId === driverId) + 1,
    gapToFastestLapMs: bestLap.lapTimeMs - byBestLap[0]!.fastestRecordedLapMs,
    paceRank: pace.paceRank, cleanAverageMs: pace.cleanAverageMs, paceVsFieldPercent: pace.paceVsFieldMedianPercent,
    consistencyRank: pace.consistencyRank, standardDeviationMs: pace.standardDeviationMs,
    bestStint: stints.length ? stints.reduce((best, stint) => stint.averageMs < best.averageMs ? stint : best) : null,
    outlierLaps: pace.outlierLaps,
    /** Time above the driver's own median, summed over flagged slow laps only. */
    timeLostMs: laps.filter((lap) => outliers.has(lap.lapNumber)).reduce((sum, lap) => sum + Math.max(0, lap.lapTimeMs - pace.medianLapMs), 0),
    lateVsEarlyMs: pace.lateVsEarlyDeltaMs,
  };
}

/** Share-link value: profile slug for RKS drivers, Daytona nickname for guests. */
export const participantKey2026 = (id: string) => participantById2026(id)?.slug ?? id.replace(/^GUEST_/, "");
export function participantFromKey2026(eventId: string, key: string | null) {
  return key === null ? null : raceFinishers2026(eventId).find((item) => participantKey2026(item.id).toLowerCase() === key.toLowerCase())?.id ?? null;
}
