import test from "node:test";
import assert from "node:assert/strict";
import { round4ScoringRaces2026, season2026 } from "../data/2026/season.ts";
import { calculateScenario2026, emptyScenario2026, mathematicalTitleStatus2026, validateScenario2026 } from "../data/2026/scenarios.ts";
import { championshipProgression2026, getStandings2026, titleStatus2026 } from "../data/2026/selectors.ts";

test("Round 4 has two full and independent scoring opportunities", () => {
  assert.deepEqual(round4ScoringRaces2026.map((race) => race.id), ["2026-R04-1", "2026-R04-2"]);
  assert.deepEqual(championshipProgression2026(["DRV_TYLER"]).slice(-2).map((row) => [row.round, row.DRV_TYLER]), [["R4.1", 89], ["R4.2", 114]]);
  assert.equal(titleStatus2026("DRV_TYLER")?.maximumAvailablePoints, 0, "season is over");
  assert.equal(mathematicalTitleStatus2026().find((driver) => driver.id === "DRV_LENNAED_W")?.status, "contender");
  assert.equal(mathematicalTitleStatus2026().find((driver) => driver.id === "DRV_LENNARD_F")?.status, "contender");
  assert.equal(mathematicalTitleStatus2026().find((driver) => driver.id === "DRV_MIGUEL")?.status, "eliminated");
});

test("scenario awards full points and bonus in each race without changing official standings", () => {
  const before = getStandings2026().map((row) => [row.id, row.points]);
  const scenario = emptyScenario2026();
  scenario[0].classification = [{ driverId: "DRV_JONAH", position: 1 }, { driverId: "DRV_TYLER", position: 2 }];
  scenario[0].fastestLapDriverId = "DRV_JONAH";
  scenario[1].classification = [{ driverId: "DRV_JONAH", position: 1 }, { driverId: "DRV_TYLER", position: 2 }];
  scenario[1].fastestLapDriverId = "DRV_JONAH";
  const result = calculateScenario2026(scenario);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.standings.find((row) => row.id === "DRV_JONAH")?.racePoints, [26, 26]);
  assert.equal(result.standings.find((row) => row.id === "DRV_JONAH")?.totalPoints, 110);
  assert.equal(result.standings.find((row) => row.id === "DRV_TYLER")?.totalPoints, 107);
  assert.deepEqual(getStandings2026().map((row) => [row.id, row.points]), before);
});

test("scenario rejects duplicate places, gaps, invalid bonus and unknown drivers", () => {
  const scenario = emptyScenario2026();
  scenario[0].classification = [{ driverId: "DRV_TYLER", position: 1 }, { driverId: "DRV_JONAH", position: 1 }];
  assert.ok(validateScenario2026(scenario).some((error) => error.includes("doppelt")));
  scenario[0].classification = [{ driverId: "DRV_TYLER", position: 2 }];
  assert.ok(validateScenario2026(scenario).some((error) => error.includes("lückenlos")));
  scenario[0].classification = [{ driverId: "DRV_TYLER", position: 1 }];
  scenario[0].fastestLapDriverId = "DRV_JONAH";
  assert.ok(validateScenario2026(scenario).some((error) => error.includes("Bonus")));
  assert.equal(calculateScenario2026(scenario).standings.length, 0);
});

test("historical timing counts are untouched and the final standings are published", () => {
  assert.deepEqual(season2026.events.slice(0, 3).map((event) => event.lapTimes.length), [212, 236, 200]);
  assert.deepEqual(getStandings2026().slice(0, 3).map((driver) => [driver.id, driver.points]), [["DRV_TYLER", 114], ["DRV_JONAH", 103], ["DRV_LENNAED_W", 63]]);
});
