import { round4ScoringRaces2026, season2026, type RksDriverId } from "./season.ts";
import { completedEvents2026, getStandings2026, pointsForResult } from "./selectors.ts";

export type ScenarioEntry2026 = { driverId: RksDriverId; position: number };
export type ScenarioRace2026 = {
  raceId: (typeof round4ScoringRaces2026)[number]["id"];
  classification: ScenarioEntry2026[];
  fastestLapDriverId: RksDriverId | null;
};
export type Scenario2026 = [ScenarioRace2026, ScenarioRace2026];

/** The calculator always starts from the standings before Round 4, so confirmed R4 points are never counted twice. */
const standingsBeforeFinal = () => getStandings2026(completedEvents2026.filter((event) => event.round < 4));

export function emptyScenario2026(): Scenario2026 {
  return [
    { raceId: round4ScoringRaces2026[0].id, classification: [], fastestLapDriverId: null },
    { raceId: round4ScoringRaces2026[1].id, classification: [], fastestLapDriverId: null },
  ];
}

export function validateScenario2026(scenario: Scenario2026): string[] {
  const errors: string[] = [];
  const validIds = new Set<string>(season2026.drivers.map((driver) => driver.id));
  if (scenario.length !== 2 || scenario.some((race, index) => race.raceId !== round4ScoringRaces2026[index]?.id)) errors.push("R4.1 und R4.2 müssen getrennt vorliegen.");
  for (const race of scenario) {
    const ids = new Set<string>();
    const positions = new Set<number>();
    for (const entry of race.classification) {
      if (!validIds.has(entry.driverId)) errors.push(`${race.raceId}: unbekannter Fahrer.`);
      if (ids.has(entry.driverId)) errors.push(`${race.raceId}: Fahrer doppelt klassifiziert.`);
      if (!Number.isInteger(entry.position) || entry.position < 1 || entry.position > season2026.drivers.length) errors.push(`${race.raceId}: ungültige Zielposition.`);
      if (positions.has(entry.position)) errors.push(`${race.raceId}: Zielposition doppelt vergeben.`);
      ids.add(entry.driverId);
      positions.add(entry.position);
    }
    const ordered = [...positions].sort((a, b) => a - b);
    if (ordered.some((position, index) => position !== index + 1)) errors.push(`${race.raceId}: Klassifikation muss bei P1 beginnen und lückenlos sein.`);
    if (race.fastestLapDriverId !== null) {
      const bonusEntry = race.classification.find((entry) => entry.driverId === race.fastestLapDriverId);
      if (!bonusEntry || bonusEntry.position > 10) errors.push(`${race.raceId}: Schnellste-Runde-Bonus nur für klassifizierte Top 10.`);
    }
  }
  return [...new Set(errors)];
}

export function calculateScenario2026(scenario: Scenario2026) {
  const errors = validateScenario2026(scenario);
  if (errors.length) return { errors, standings: [] };
  const base = standingsBeforeFinal();
  const standings = base.map((driver) => {
    const racePoints = scenario.map((race) => {
      const entry = race.classification.find((item) => item.driverId === driver.id);
      return entry ? pointsForResult(entry.position, race.fastestLapDriverId === driver.id) : 0;
    });
    return { id: driver.id, slug: driver.slug, name: driver.name, currentPoints: driver.points, racePoints, totalPoints: driver.points + racePoints[0]! + racePoints[1]! };
  }).sort((a, b) => b.totalPoints - a.totalPoints || a.name.localeCompare(b.name));
  let previousPoints: number | null = null;
  let position = 0;
  return { errors, standings: standings.map((row, index) => { if (row.totalPoints !== previousPoints) position = index + 1; previousPoints = row.totalPoints; return { ...row, position, tied: standings.filter((candidate) => candidate.totalPoints === row.totalPoints).length > 1 }; }) };
}

export function mathematicalTitleStatus2026() {
  const standings = standingsBeforeFinal();
  const maxPerRace = season2026.pointsByPosition[0] + season2026.fastestLapBonus;
  const maximumAvailable = round4ScoringRaces2026.length * maxPerRace;
  return standings.map((driver) => {
    const leadingOpponent = Math.max(...standings.filter((other) => other.id !== driver.id).map((other) => other.points));
    return {
      id: driver.id, name: driver.name, points: driver.points, maximumFinalPoints: driver.points + maximumAvailable,
      status: driver.points + maximumAvailable < leadingOpponent ? "eliminated" as const : driver.position === 1 ? "leader" as const : "contender" as const,
      // Sufficient even if any rival scores the theoretical maximum. Not a necessary threshold.
      pointsToGuarantee: Math.max(0, leadingOpponent + maximumAvailable + 1 - driver.points),
    };
  });
}
