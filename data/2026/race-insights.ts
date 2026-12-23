/** Derived race insights. Everything here is computed from official lap times, gaps and classifications. */
import { eventLaps2026, eventPaceAnalytics2026, participantById2026, qualifyingOrder2026, qualifyingPosition2026, raceFinishers2026 } from "./selectors.ts";

export { raceFinishers2026 };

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

/**
 * Round 4 only: adds lapped drivers. Their lap times are official, but not when they crossed the
 * start line. That offset is a straight-line fit of grid slot against the known offsets of the
 * drivers on the lead lap (leave-one-out error up to about 1.2 s). R4.2 has no published grid;
 * the R4.1 finishing order is used because the known offsets follow it exactly.
 */
export function raceCourse2026(eventId: string) {
  const exact = raceGaps2026(eventId).map((row) => ({ ...row, estimated: false }));
  if (eventId !== "2026-R04-1" && eventId !== "2026-R04-2") return exact;
  const grid = eventId === "2026-R04-1" ? qualifyingOrder2026(eventId) : raceFinishers2026("2026-R04-1").map((item) => item.id);
  const known = exact.map((row) => ({ slot: grid.indexOf(row.id), offset: row.gapsMs[0]! }));
  const meanSlot = known.reduce((sum, item) => sum + item.slot, 0) / known.length;
  const meanOffset = known.reduce((sum, item) => sum + item.offset, 0) / known.length;
  const slope = known.reduce((sum, item) => sum + (item.slot - meanSlot) * (item.offset - meanOffset), 0) / known.reduce((sum, item) => sum + (item.slot - meanSlot) ** 2, 0);
  const laps = eventLaps2026(eventId, true);
  const timesOf = (id: string) => laps.filter((lap) => lap.driverId === id).sort((a, b) => a.lapNumber - b.lapNumber).map((lap) => lap.lapTimeMs);
  const winnerTimes = timesOf(exact[0]!.id);
  const estimated = raceFinishers2026(eventId).filter((item) => !exact.some((row) => row.id === item.id)).map((item) => {
    const gapsMs = [meanOffset + slope * (grid.indexOf(item.id) - meanSlot)];
    timesOf(item.id).forEach((time, index) => gapsMs.push(gapsMs[index]! + time - winnerTimes[index]!));
    return { id: item.id, position: item.position, gapsMs, estimated: true };
  });
  return [...exact, ...estimated].sort((a, b) => a.position - b.position);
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
  const qualifyingPosition = qualifyingPosition2026(eventId, driverId);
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
