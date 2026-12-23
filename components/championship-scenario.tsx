"use client";

import { useMemo, useState } from "react";
import { season2026, type RksDriverId } from "@/data/2026/season";
import { calculateScenario2026, emptyScenario2026, mathematicalTitleStatus2026, type Scenario2026 } from "@/data/2026/scenarios";
import { getStandings2026 } from "@/data/2026/selectors";

export function ChampionshipScenario2026() {
  const [scenario, setScenario] = useState<Scenario2026>(emptyScenario2026);
  const [expanded, setExpanded] = useState(false);
  const standings = useMemo(getStandings2026, []);
  const eligibility = useMemo(mathematicalTitleStatus2026, []);
  const result = useMemo(() => calculateScenario2026(scenario), [scenario]);
  const updatePosition = (raceIndex: number, driverId: RksDriverId, value: string) => setScenario((current) => current.map((race, index) => {
    if (index !== raceIndex) return race;
    const classification = race.classification.filter((entry) => entry.driverId !== driverId);
    if (value) classification.push({ driverId, position: Number(value) });
    return { ...race, classification, fastestLapDriverId: value ? race.fastestLapDriverId : race.fastestLapDriverId === driverId ? null : race.fastestLapDriverId };
  }) as Scenario2026);
  const updateBonus = (raceIndex: number, value: string) => setScenario((current) => current.map((race, index) => index === raceIndex ? { ...race, fastestLapDriverId: value ? value as RksDriverId : null } : race) as Scenario2026);
  const contenders = eligibility.filter((entry) => entry.status !== "eliminated");

  return <section className="scenario-section" aria-labelledby="scenario-title">
    <div className="section-head"><div><div className="eyebrow">SAISONFINALE · ZWEI RENNEN</div><h2 id="scenario-title">WM-Rechner für R4</h2></div></div>
    <p className="scenario-intro">R4.1 und R4.2 vergeben jeweils volle Punkte. Wähle für beide Rennen eine eindeutige Zielreihenfolge; der Bonus für die schnellste Runde gilt nur für klassifizierte Top-10-Fahrer. Das ist eine Simulation, kein offizielles Ergebnis.</p>
    <div className="scenario-eligibility"><strong>Mathematisch noch im Titelrennen</strong><p>{contenders.map((entry) => `${entry.name} (${entry.points} → max. ${entry.maximumFinalPoints})`).join(" · ")}</p><small>Maximal 52 Punkte verbleiben. Diese Grenze setzt Teilnahme und beide Siege samt Bonus voraus; sie ist keine Prognose. Bei Punktgleichheit ist die Tie-Break-Regel offen.</small></div>
    <button type="button" className="btn scenario-expand" aria-expanded={expanded} aria-controls="scenario-editor" onClick={() => setExpanded((value) => !value)}>{expanded ? "Rechner schließen" : "Ergebnisse durchspielen"}</button>
    {expanded && <div id="scenario-editor"><div className="table-scroll"><table className="standings scenario-table"><thead><tr><th>Fahrer</th><th>Aktuell</th><th>R4.1</th><th>R4.2</th></tr></thead><tbody>{standings.map((driver) => <tr key={driver.id}><th scope="row">{driver.name}</th><td>{driver.points}</td>{scenario.map((race, index) => <td key={race.raceId}><label className="sr-only" htmlFor={`${race.raceId}-${driver.id}`}>{driver.name}, {race.raceId} Zielplatz</label><select id={`${race.raceId}-${driver.id}`} value={race.classification.find((entry) => entry.driverId === driver.id)?.position ?? ""} onChange={(event) => updatePosition(index, driver.id, event.target.value)}><option value="">Nicht klassifiziert / kein Start</option>{season2026.drivers.map((_, position) => <option key={position} value={position + 1} disabled={race.classification.some((entry) => entry.position === position + 1 && entry.driverId !== driver.id)}>P{position + 1}</option>)}</select></td>)}</tr>)}</tbody></table></div>
      <div className="scenario-bonuses">{scenario.map((race, index) => <label key={race.raceId}>{race.raceId} · Schnellste Runde<select value={race.fastestLapDriverId ?? ""} onChange={(event) => updateBonus(index, event.target.value)}><option value="">Kein Bonus gesetzt</option>{race.classification.filter((entry) => entry.position <= 10).sort((a, b) => a.position - b.position).map((entry) => <option key={entry.driverId} value={entry.driverId}>P{entry.position} · {season2026.drivers.find((driver) => driver.id === entry.driverId)?.name}</option>)}</select></label>)}</div>
      {result.errors.length > 0 ? <div className="scenario-errors" role="alert">{result.errors.map((error) => <p key={error}>{error}</p>)}</div> : <div className="scenario-results" aria-live="polite"><h3>Simulierter Endstand</h3><div className="table-scroll"><table className="standings"><thead><tr><th>Rang</th><th>Fahrer</th><th>Aktuell</th><th>R4.1</th><th>R4.2</th><th>Gesamt</th></tr></thead><tbody>{result.standings.map((row) => <tr key={row.id}><td>P{row.position}</td><th scope="row">{row.name}{row.tied ? " · Gleichstand" : ""}</th><td>{row.currentPoints}</td><td>+{row.racePoints[0]}</td><td>+{row.racePoints[1]}</td><td><strong>{row.totalPoints}</strong></td></tr>)}</tbody></table></div></div>}
      <p className="scenario-note">Ohne gewählte Zielposition erhält ein Fahrer in der Simulation null Punkte; ein tatsächlicher DNS, DNF oder DSQ wird damit nicht behauptet. Gleichstände bleiben ohne bestätigte Tie-Break-Regel offen. Die Startaufstellung von R4.2 ist noch nicht bestätigt.</p>
      <button type="button" className="btn" onClick={() => setScenario(emptyScenario2026())}>Simulation zurücksetzen</button>
    </div>}
  </section>;
}
