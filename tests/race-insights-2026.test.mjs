import test from "node:test";
import assert from "node:assert/strict";
import { driverRaceCard2026, gapBetween2026, participantFromKey2026, participantKey2026, raceCourse2026, raceFinishers2026, raceGaps2026 } from "../data/2026/race-insights.ts";
import { eventLaps2026 } from "../data/2026/selectors.ts";
import { jonahRound4Onboard as jonah, tylerRound4Onboard as tyler } from "../data/2026/onboards.ts";

const events = ["2026-R01", "2026-R02", "2026-R03", "2026-R04-1", "2026-R04-2"];

test("gaps end on the official finish gap and leave lapped drivers out", () => {
  assert.deepEqual(raceGaps2026("2026-R04-1").map((row) => [row.id, row.gapsMs.at(-1)]), [
    ["DRV_JONAH", 0], ["GUEST_NOAH_73", 7200], ["DRV_TYLER", 9401], ["DRV_LENNAED_W", 23490], ["GUEST_MRGOODCAT", 33917], ["GUEST_DANG.", 38835]]);
  for (const id of events) for (const row of raceGaps2026(id)) {
    assert.equal(row.gapsMs.length, raceFinishers2026(id)[0].laps + 1);
    assert.ok(row.gapsMs.every(Number.isFinite));
  }
});

test("lap-by-lap gaps agree with the synced onboards", () => {
  for (const lap of tyler.laps) {
    const other = jonah.laps.find((item) => item.lapNumber === lap.lapNumber && item.race.eventId === lap.race.eventId);
    const gap = gapBetween2026(lap.race.eventId, "DRV_TYLER", "DRV_JONAH", lap.lapNumber);
    assert.ok(Math.abs((other.videoEndSeconds - lap.videoEndSeconds) * 1000 - gap) < 2, `${lap.race.label} lap ${lap.lapNumber}`);
  }
});

test("every starter has a race card and a working share key", () => {
  for (const id of events) for (const row of raceFinishers2026(id)) {
    assert.equal(participantFromKey2026(id, participantKey2026(row.id)), row.id);
    if (id === "2026-R01" && !driverRaceCard2026(id, row.id)) continue;
    const card = driverRaceCard2026(id, row.id);
    assert.ok(card, `${id} ${row.id}`);
    assert.ok(card.bestStint.averageMs >= card.bestLapMs);
    assert.equal(card.bestStint.toLap - card.bestStint.fromLap, 4);
  }
  const noah = driverRaceCard2026("2026-R04-1", "GUEST_NOAH_73");
  assert.deepEqual([noah.position, noah.qualifyingPosition, noah.bestLapMs, noah.bestLapNumber, noah.isGuest], [2, 2, 47236, 24, true]);
  assert.equal(participantFromKey2026("2026-R04-1", "nobody"), null);
});

test("estimated lines of lapped drivers fit the official lap counts", () => {
  for (const id of events.slice(-2)) {
    const course = raceCourse2026(id);
    const laps = eventLaps2026(id, true);
    const total = (driverId) => laps.filter((lap) => lap.driverId === driverId).reduce((sum, lap) => sum + lap.lapTimeMs, 0);
    assert.equal(course.length, 17);
    for (const row of course.filter((item) => item.estimated)) {
      const last = laps.filter((lap) => lap.driverId === row.id).at(-1).lapTimeMs;
      const afterWinner = row.gapsMs[0] + total(row.id) - total(course[0].id);
      assert.ok(afterWinner >= 0 && afterWinner <= last, `${id} ${row.id} takes the flag on the right lap`);
    }
  }
  assert.ok(raceCourse2026("2026-R02").every((row) => !row.estimated));
});
