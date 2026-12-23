"use client";

import { useEffect, useRef, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ParticipantName } from "@/components/participant-name";
import { driverRaceCard2026, participantFromKey2026, participantKey2026, raceCourse2026, raceFinishers2026 } from "@/data/2026/race-insights";
import { eventLaps2026, formatLapTime, participantById2026 } from "@/data/2026/selectors";

const seconds = (ms: number, digits = 3) => `${ms > 0 ? "+" : ms < 0 ? "−" : ""}${Math.abs(ms / 1000).toFixed(digits).replace(".", ",")} s`;

/** Personal race summary for every starter. The link opens straight on the selected driver. */
export function DriverRaceCard({ eventId }: { eventId: string }) {
  const finishers = raceFinishers2026(eventId);
  const [driverId, setDriverId] = useState(finishers[0]!.id);
  const [copied, setCopied] = useState("");
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const id = participantFromKey2026(eventId, new URLSearchParams(window.location.search).get("driver"));
      if (!id) return;
      setDriverId(id);
      if (window.location.hash === "#fahrer") section.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [eventId]);
  const card = driverRaceCard2026(eventId, driverId);
  if (!card) return null;
  const choose = (id: string) => {
    setDriverId(id);
    setCopied("");
    const url = new URL(window.location.href);
    url.searchParams.set("driver", participantKey2026(id));
    window.history.replaceState(window.history.state, "", url);
  };
  const share = async () => {
    const url = new URL(window.location.pathname, window.location.origin);
    if (eventId === "2026-R04-2") url.searchParams.set("race", "2");
    url.searchParams.set("driver", participantKey2026(driverId));
    url.hash = "fahrer";
    try { await navigator.clipboard.writeText(url.href); setCopied("Link kopiert"); }
    catch { setCopied(url.href); }
  };
  const stats: [string, string, string][] = [
    ["Ergebnis", `P${card.position}`, `von ${card.starters}${card.qualifyingPosition ? ` · Qualifying P${card.qualifyingPosition}` : ""}`],
    ["Beste Runde", formatLapTime(card.bestLapMs), `Runde ${card.bestLapNumber} · P${card.bestLapRank}${card.gapToFastestLapMs ? ` · ${seconds(card.gapToFastestLapMs)} zur schnellsten` : " · schnellste im Feld"}`],
    ["Renntempo", formatLapTime(card.cleanAverageMs), `P${card.paceRank} · ${Math.abs(card.paceVsFieldPercent).toFixed(1).replace(".", ",")} % ${card.paceVsFieldPercent <= 0 ? "schneller" : "langsamer"} als das Feld`],
    ["Konstanz", `± ${(card.standardDeviationMs / 1000).toFixed(2).replace(".", ",")} s`, `P${card.consistencyRank} · kleiner ist besser`],
    ...(card.bestStint ? [["Beste 5 Runden am Stück", formatLapTime(card.bestStint.averageMs), `Schnitt Runde ${card.bestStint.fromLap}–${card.bestStint.toLap}`] as [string, string, string]] : []),
    ["Zeit in Ausreißern", card.outlierLaps.length ? seconds(card.timeLostMs, 1) : "0 s", card.outlierLaps.length ? `über dem eigenen Median · Runde ${card.outlierLaps.join(", ")}` : "keine auffällig langsame Runde"],
    ...(card.lateVsEarlyMs !== null ? [["Schluss gegen Anfang", seconds(card.lateVsEarlyMs), card.lateVsEarlyMs < 0 ? "im letzten Drittel schneller" : "im letzten Drittel langsamer"] as [string, string, string]] : []),
  ];
  return <section className="panel driver-race-card" id="fahrer" ref={section} aria-labelledby="driver-race-card-title">
    <div className="lap-panel-heading"><div><span className="eyebrow">DEIN RENNEN</span><h2 id="driver-race-card-title">{card.name}{card.isGuest && <small> GAST</small>}</h2></div>
      <div className="driver-race-card-actions"><label><span className="sr-only">Fahrer wählen</span><select value={driverId} onChange={(event) => choose(event.target.value)}>{finishers.map((item) => <option key={item.id} value={item.id}>P{item.position} · {participantById2026(item.id)!.name}</option>)}</select></label><button type="button" className="tab" onClick={() => void share()}>Link teilen</button></div></div>
    <p className="driver-race-card-status" role="status">{copied}</p>
    <dl className="driver-race-card-grid">{stats.map(([label, value, note]) => <div key={label}><dt>{label}</dt><dd>{value}<small>{note}</small></dd></div>)}</dl>
    <p className="table-note">Renntempo und Konstanz ohne auffällig langsame Runden. Die Startrunde kann als Ausreißer zählen.</p>
  </section>;
}

export function RaceGapChart({ eventId, colorOf }: { eventId: string; colorOf: (id: string) => string }) {
  const course = raceCourse2026(eventId);
  const [hidden, setHidden] = useState<string[]>([]);
  if (course.length < 2) return null;
  const lapped = course.filter((item) => item.estimated).map((item) => item.id);
  const visible = course.filter((item) => !hidden.includes(item.id));
  const winner = participantById2026(course[0]!.id)!.name;
  const rows = course[0]!.gapsMs.map((_, lap) => Object.fromEntries([["lap", lap], ...course.map((item) => [item.id, item.gapsMs[lap] === undefined ? null : item.gapsMs[lap]! / 1000])]));
  const name = (id: string) => participantById2026(id)?.name ?? id;
  const isEstimated = (id: string) => lapped.includes(id);
  // One driver far behind everyone else would flatten the whole field, so that line may leave the chart.
  const furthest = visible.map((item) => ({ id: item.id, max: Math.max(...item.gapsMs) / 1000 })).sort((a, b) => b.max - a.max);
  const cutOff = furthest.length > 2 && furthest[0]!.max > furthest[1]!.max * 1.8 ? furthest[0]! : null;
  const maxGap = (cutOff ? furthest[1]! : furthest[0])?.max ?? 0;
  const minGap = Math.min(0, ...visible.flatMap((item) => item.gapsMs)) / 1000;
  const step = [2, 5, 10, 20, 30, 60, 120].find((value) => (maxGap - minGap) / value <= 7) ?? 240;
  const top = Math.floor(minGap / step) * step;
  const bottom = Math.max(step, Math.ceil(maxGap / step) * step);
  const ticks = Array.from({ length: Math.round((bottom - top) / step) + 1 }, (_, index) => top + index * step);
  return <section className="panel race-gap-panel" aria-labelledby="race-gap-title">
    <div className="lap-panel-heading"><div><span className="eyebrow">AUS OFFIZIELLEN ABSTÄNDEN UND RUNDENZEITEN</span><h2 id="race-gap-title">Rennverlauf</h2></div><span className="badge">Abstand zu {winner}</span></div>
    {lapped.length > 0 && <div className="tabs race-gap-view" role="group" aria-label="Fahrerauswahl"><button type="button" className={`tab ${hidden.length === 0 ? "active" : ""}`} aria-pressed={hidden.length === 0} onClick={() => setHidden([])}>Alle {course.length}</button><button type="button" className={`tab ${hidden.length === lapped.length && hidden.every(isEstimated) ? "active" : ""}`} aria-pressed={hidden.length === lapped.length && hidden.every(isEstimated)} onClick={() => setHidden(lapped)}>Nur Führungsrunde</button></div>}
    <div className="lap-driver-toggles" role="group" aria-label="Fahrer im Rennverlauf ein- und ausblenden">{course.map((item) => { const shown = !hidden.includes(item.id); return <button key={item.id} type="button" aria-pressed={shown} className={`lap-driver-toggle ${shown ? "selected" : ""}`} onClick={() => setHidden((current) => shown ? [...current, item.id] : current.filter((id) => id !== item.id))}><i style={{ backgroundColor: shown ? colorOf(item.id) : undefined }}/>P{item.position} {name(item.id)}</button>; })}</div>
    {visible.length ? <div className="lap-chart-wrap race-gap-chart" role="img" aria-label={`Abstand zum späteren Sieger ${winner} nach jeder Runde. Linien oberhalb von null waren zu diesem Zeitpunkt vor ${winner}.`}>
      <ResponsiveContainer width="100%" height="100%"><LineChart data={rows} margin={{ top: 12, right: 14, bottom: 2, left: 2 }}>
        <CartesianGrid stroke="#ffffff12" vertical={false}/>
        <XAxis dataKey="lap" type="number" domain={[0, "dataMax"]} tickCount={6} allowDecimals={false} tick={{ fill: "#92969b", fontSize: 10 }} tickLine={false} axisLine={{ stroke: "#35383b" }} tickMargin={8}/>
        <YAxis reversed domain={[top, bottom]} ticks={ticks} allowDataOverflow tickFormatter={(value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value)} s`} tick={{ fill: "#92969b", fontSize: 10 }} tickLine={false} axisLine={false} width={48}/>
        <ReferenceLine y={0} stroke="#74787d"/>
        <Tooltip allowEscapeViewBox={{ x: false, y: true }} contentStyle={{ background: "#191b1d", border: "1px solid #3a3c3f", borderRadius: 8, color: "#fff", fontSize: 11, padding: "7px 10px" }} itemStyle={{ color: "#e5e6e7", padding: 0, lineHeight: "16px" }} itemSorter={(item) => Number(item.value)} labelFormatter={(value) => Number(value) === 0 ? "Startlinie" : `Nach Runde ${value}`} formatter={(value, id) => [isEstimated(String(id)) ? `ca. ${seconds(Number(value) * 1000, 0)}` : seconds(Number(value) * 1000), name(String(id))]}/>
        {visible.map((item) => <Line key={item.id} type="linear" dataKey={item.id} stroke={colorOf(item.id)} strokeWidth={2} strokeDasharray={item.estimated ? "5 4" : undefined} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#17181a" }} connectNulls={false} isAnimationActive={false}/>)}
      </LineChart></ResponsiveContainer>
    </div> : <p className="lap-empty-message">Wähle mindestens einen Fahrer aus.</p>}
    <p className="lap-chart-footnote">{cutOff && `${name(cutOff.id)} lag am Ende rund ${Math.round(cutOff.max)} s zurück, die Linie läuft deshalb unten aus dem Bild. `}Oben ist vorn. Durchgezogene Linien sind vom offiziellen Zielabstand aus rückwärts gerechnet. {lapped.length > 0 ? "Gestrichelt sind überrundete Fahrer: Ihre Rundenzeiten sind offiziell, der Moment an der Startlinie ist aus der Startaufstellung geschätzt. Ihre Linie kann um etwa ein bis zwei Sekunden verschoben sein und endet mit ihrer letzten Runde." : "Überrundete Fahrer fehlen, weil für sie kein Zeitabstand vorliegt."}</p>
  </section>;
}

/** Every lap of every starter; brighter means closer to the fastest lap of the race. */
export function LapHeatmap({ eventId }: { eventId: string }) {
  const laps = eventLaps2026(eventId, true);
  const finishers = raceFinishers2026(eventId).filter((item) => laps.some((lap) => lap.driverId === item.id));
  if (!finishers.length) return null;
  const sorted = laps.map((lap) => lap.lapTimeMs).sort((a, b) => a - b);
  const fastest = sorted[0]!;
  const slow = sorted[Math.floor(sorted.length * 0.9)]!;
  const lapCount = Math.max(...laps.map((lap) => lap.lapNumber));
  return <section className="panel lap-heatmap-panel" aria-labelledby="lap-heatmap-title">
    <div className="lap-panel-heading"><div><span className="eyebrow">JEDE RUNDE, JEDER FAHRER</span><h2 id="lap-heatmap-title">Runden-Heatmap</h2></div><span className="lap-heatmap-key"><small>{formatLapTime(fastest)}</small><i/><small>{formatLapTime(slow)} und langsamer</small></span></div>
    <div className="table-scroll" tabIndex={0} aria-labelledby="lap-heatmap-title"><table className="lap-heatmap"><thead><tr><th scope="col">Fahrer</th>{Array.from({ length: lapCount }, (_, index) => <th scope="col" key={index}>{index + 1}</th>)}</tr></thead>
      <tbody>{finishers.map((item) => {
        const own = laps.filter((lap) => lap.driverId === item.id);
        const best = Math.min(...own.map((lap) => lap.lapTimeMs));
        return <tr key={item.id}><th scope="row"><ParticipantName id={item.id}/></th>{Array.from({ length: lapCount }, (_, index) => {
          const time = own.find((lap) => lap.lapNumber === index + 1)?.lapTimeMs;
          if (time === undefined) return <td key={index} className="is-empty">–</td>;
          const strength = Math.max(0, Math.min(1, 1 - (time - fastest) / (slow - fastest)));
          return <td key={index} className={time === best ? "is-best" : undefined} style={{ backgroundColor: `rgb(205 20 28 / ${(0.06 + strength * 0.94).toFixed(3)})` }} title={`${participantById2026(item.id)!.name} · Runde ${index + 1} · ${formatLapTime(time)}${time === best ? " · persönliche Bestzeit" : ""}`}>{(time / 1000).toFixed(1)}</td>;
        })}</tr>;
      })}</tbody></table></div>
    <p className="table-note">Sekunden je Runde, sortiert nach Zieleinlauf. Kräftiges Rot ist schnell, der Rahmen markiert die persönliche Bestzeit.</p>
  </section>;
}
