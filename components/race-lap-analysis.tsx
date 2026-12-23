"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { auditLapTimes2026, participantById2026, derivedLapTimeDelta2026, eventLapPace2026, eventLaps2026, eventPaceAnalytics2026, formatLapTime } from "@/data/2026/selectors";
import { season2026 } from "@/data/2026/season";
import { DriverRaceCard, LapHeatmap, RaceGapChart } from "@/components/race-insights";
import { raceFinishers2026 } from "@/data/2026/race-insights";
import { ParticipantName } from "@/components/participant-name";

// First eight: validated for colour-blind separation on the dark surface.
const COLORS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263", "#f18ac2", "#a3d36c", "#92a6ff", "#d5d5d5", "#b8860b", "#6fcf97", "#ff9eb5", "#8d9db6", "#d4a5ff"];

function lapTimeLabel(value: number) {
  return formatLapTime(value);
}

function signedDeltaLabel(value: number) {
  const seconds = value / 1000;
  return `${seconds > 0 ? "+" : seconds < 0 ? "−" : ""}${Math.abs(seconds).toFixed(1)} s`;
}

export function RaceLapAnalysis({ eventId }: { eventId: string }) {
  const event = season2026.events.find((item) => item.id === eventId);
  const eventLaps = useMemo(() => eventLaps2026(eventId, true), [eventId]);
  const hasGuests = eventLaps.some((lap) => lap.driverId.startsWith("GUEST_"));
  const paces = eventLapPace2026(eventId, true);
  const participants = paces.map((pace) => ({ ...pace, driver: participantById2026(pace.driverId)! }));
  // Colour follows the driver (finishing order), so it is the same in every chart on the page.
  const finishOrder = raceFinishers2026(eventId).map((item) => item.id);
  const colorOf = (id: string) => COLORS[Math.max(0, finishOrder.indexOf(id)) % COLORS.length]!;
  const eventAnalytics = eventPaceAnalytics2026(eventId, true);
  const discrepancies = auditLapTimes2026().filter((item) => item.eventId === eventId);
  const defaults = eventId === "2026-R02" ? ["DRV_JONAH", "DRV_TYLER", "DRV_LENNARD_F"] : eventId === "2026-R03" ? ["DRV_TYLER", "DRV_LENNAED_W", "DRV_JONAH"] : ["DRV_TYLER", "DRV_JONAH", "DRV_LENNARD_F"];
  const [selectedIds, setSelectedIds] = useState<string[]>(() => defaults.filter((id) => participants.some((item) => item.driverId === id)));
  const [driverAId, setDriverAId] = useState(eventId === "2026-R02" ? "DRV_JONAH" : "DRV_TYLER");
  const [driverBId, setDriverBId] = useState(eventId === "2026-R02" ? "DRV_TYLER" : "DRV_JONAH");
  const [lapTableDriverId, setLapTableDriverId] = useState("DRV_TYLER");
  const byLap = useMemo(() => {
    const maxLap = Math.max(...eventLaps.map((lap) => lap.lapNumber));
    return Array.from({ length: maxLap }, (_, index) => {
      const row: Record<string, number | null> = { lap: index + 1 };
      for (const id of selectedIds) {
        row[id] = eventLaps.find((lap) => lap.driverId === id && lap.lapNumber === index + 1)?.lapTimeMs ?? null;
      }
      return row;
    });
  }, [eventLaps, selectedIds]);
  const derived = derivedLapTimeDelta2026(eventId, driverAId, driverBId);

  if (!event || event.coverage.lapTimes !== "complete") return null;

  return <div className="lap-analysis-stack">
    {hasGuests && <p className="table-note">Alle 17 Starter sind in dieser Analyse enthalten. Gastfahrer erscheinen mit ihrem Daytona-Nickname und zählen nicht zur Meisterschaft.</p>}
    <DriverRaceCard eventId={eventId}/>
    <RaceGapChart eventId={eventId} colorOf={colorOf}/>
    <LapHeatmap eventId={eventId}/>
    <section className="panel lap-evolution-panel" aria-labelledby="lap-evolution-title">
      <div className="lap-panel-heading">
        <div><span className="eyebrow">RECORDED RACE LAPS · ROUND {String(event.round).padStart(2, "0")}</span><h2 id="lap-evolution-title">Lap time evolution</h2></div>
        <span className="badge">{participants.length} drivers · {eventLaps.length} laps</span>
      </div>
      <div className="lap-driver-toggles" role="group" aria-label="Choose drivers for the lap-time chart">
        {participants.map(({ driverId, driver }) => {
          const selected = selectedIds.includes(driverId);
          const color = colorOf(driverId);
          return <button key={driverId} type="button" aria-pressed={selected} className={`lap-driver-toggle ${selected ? "selected" : ""}`} onClick={() => setSelectedIds((current) => selected ? current.filter((id) => id !== driverId) : [...current, driverId])}>
            <i style={{ backgroundColor: selected ? color : undefined }}/>{driver.name}
          </button>;
        })}
      </div>
      {selectedIds.length ? <div className="lap-chart-wrap" role="img" aria-label={`Lap time evolution for Round ${event.round}. Horizontal axis is lap number; vertical axis is recorded lap time.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={byLap} margin={{ top: 12, right: 14, bottom: 2, left: 2 }}>
            <CartesianGrid stroke="#ffffff12" strokeDasharray="3 5" vertical={false}/>
            <XAxis dataKey="lap" tick={{ fill: "#92969b", fontSize: 10 }} tickLine={false} axisLine={{ stroke: "#35383b" }} tickMargin={8} label={{ value: "LAP", position: "insideBottomRight", offset: -1, fill: "#74787d", fontSize: 8 }}/>
            <YAxis domain={["dataMin - 1000", "dataMax + 1000"]} tickFormatter={(value: number) => `${(value / 1000).toFixed(0)}s`} tick={{ fill: "#92969b", fontSize: 10 }} tickLine={false} axisLine={false} width={35}/>
            <Tooltip contentStyle={{ background: "#191b1d", border: "1px solid #3a3c3f", borderRadius: 8, color: "#fff", fontSize: 11 }} labelStyle={{ color: "#aeb1b5", marginBottom: 5 }} labelFormatter={(value) => `Lap ${value}`} formatter={(value, name) => [lapTimeLabel(Number(value)), participantById2026(String(name))?.name ?? String(name)]}/>
            {selectedIds.map((id) => {
              return <Line key={id} type="monotone" dataKey={id} name={id} stroke={colorOf(id)} strokeWidth={2.3} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} connectNulls={false} isAnimationActive={false}/>;
            })}
          </LineChart>
        </ResponsiveContainer>
      </div> : <p className="lap-empty-message">Select at least one driver to display lap times.</p>}
      <p className="lap-chart-footnote">The chart shows the recorded timing-sheet values. Empty cells after a driver’s classified lap count remain empty.</p>
      {discrepancies.map((item) => <p className="lap-time-discrepancy-note" key={item.driverId}><strong>Source discrepancy · {participantById2026(item.driverId)?.name}:</strong> official classification {formatLapTime(item.officialBestLapMs)}; fastest recorded lap {formatLapTime(item.fastestRecordedLapMs)} on lap {item.fastestRecordedLapNumber}. The recorded value is used for lap analysis and is not the official best lap.</p>)}
    </section>

    <section className="event-classification-section" aria-labelledby="pace-analysis-title">
      <div className="lap-panel-heading"><div><span className="eyebrow">CALCULATED FROM RECORDED LAPS</span><h2 id="pace-analysis-title">Pace analysis</h2></div><span className="badge">Same event and layout</span></div>
      <div className="card table-card table-scroll lap-pace-table-wrap"><table className="standings lap-pace-table">
        <thead><tr><th>Driver</th><th>Fastest recorded</th><th>Median</th><th>Mean</th><th>Clean avg.</th><th>Std. dev.</th><th>Laps</th><th>Clean</th><th>Δ field median</th></tr></thead>
        <tbody>{participants.map(({ driverId, ...pace }) => <tr key={driverId}>
          <td><ParticipantName id={driverId}/></td>
          <td>{formatLapTime(pace.fastestRecordedLapMs)}</td><td>{formatLapTime(pace.medianLapMs)}</td><td>{formatLapTime(pace.meanLapMs)}</td><td>{formatLapTime(pace.cleanAverageMs)}</td><td>{(pace.standardDeviationMs / 1000).toFixed(2)} s</td><td>{pace.lapCount}</td><td>{pace.cleanLapCount}</td><td>{signedDeltaLabel(pace.deltaToFieldMedianMs)}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="table-note">Clean average and standard deviation exclude algorithmically flagged lap-time outliers. Pace-vs-field uses the median of clean driver averages in this event: negative is faster than the field median; positive is slower.</p>
      <div className="lap-outlier-list"><span className="eyebrow">LAP-TIME OUTLIERS</span>{participants.filter((item) => item.outlierLaps.length).map((item) => <span className="lap-outlier-chip" key={item.driverId}><b>{item.driver.name}</b> · Lap {item.outlierLaps.join(", ")}</span>)}{participants.every((item) => !item.outlierLaps.length) && <span className="lap-outlier-chip">None under the selected screening rule</span>}</div>
      <p className="lap-outlier-method">{event.round === 3 ? "Round 3 screening: absolute difference from the driver median greater than 3.000 s." : "Screening rule: slower than the driver median by more than max(3 × 1.4826 × MAD, 2.5 s)."} An outlier is a timing flag only.</p>
      {event.round >= 3 && <details className="event-analytics-disclosure"><summary>Round {event.round} · full-run pace and lap table</summary><div className="table-scroll"><table className="standings lap-pace-table"><thead><tr><th>Driver</th><th>All-lap mean</th><th>All-lap σ</th><th>Clean mean</th><th>Clean σ</th><th>Outliers</th><th>Top 5 mean</th><th>First 5 mean</th><th>Last 5 mean</th></tr></thead><tbody>{participants.map((pace) => <tr key={pace.driverId}><td>{pace.driver.name}</td><td>{formatLapTime(pace.meanLapMs)}</td><td>{(pace.allLapStandardDeviationMs / 1000).toFixed(3)} s</td><td>{formatLapTime(pace.cleanAverageMs)}</td><td>{(pace.standardDeviationMs / 1000).toFixed(3)} s</td><td>{pace.outlierLaps.length}</td><td>{formatLapTime(pace.topFiveMeanMs)}</td><td>{formatLapTime(pace.firstFiveMeanMs)}</td><td>{formatLapTime(pace.lastFiveMeanMs)}</td></tr>)}</tbody></table></div><p className="table-note">All-lap values retain every recorded lap, including statistical outliers. Top 5 is the five fastest recorded laps; first and last 5 follow lap order. Standard deviations use the full sample as the population.</p><label className="lap-table-selector">Recorded laps for <select value={lapTableDriverId} onChange={(change) => setLapTableDriverId(change.target.value)}>{participants.map((pace) => <option key={pace.driverId} value={pace.driverId}>{pace.driver.name}</option>)}</select></label><div className="table-scroll"><table className="standings lap-pace-table"><thead><tr><th>Lap</th><th>Recorded time</th><th>To driver’s fastest</th><th>Screening</th></tr></thead><tbody>{eventLaps.filter((lap) => lap.driverId === lapTableDriverId).map((lap) => { const pace = paces.find((entry) => entry.driverId === lapTableDriverId)!; return <tr key={lap.lapNumber}><td>{lap.lapNumber}</td><td>{formatLapTime(lap.lapTimeMs)}</td><td>+{((lap.lapTimeMs - pace.fastestRecordedLapMs) / 1000).toFixed(3)} s</td><td>{pace.outlierLaps.includes(lap.lapNumber) ? "Lap-time outlier" : "Included in clean pace"}</td></tr>; })}</tbody></table></div></details>}
    </section>

    <section className="event-classification-section event-analytics-section" aria-labelledby="event-pace-rankings-title">
      <div className="lap-panel-heading"><div><span className="eyebrow">EVENT-SPECIFIC · CLEAN-LAP METHOD</span><h2 id="event-pace-rankings-title">Pace and consistency rankings</h2></div><span className="badge">Round {String(event.round).padStart(2, "0")}</span></div>
      <div className="event-analysis-ranking-grid">
        <div className="event-analysis-ranking"><h3>Race pace <small>Clean average lap</small></h3>{eventAnalytics.map((entry) => <div className="event-analysis-rank-row" key={entry.driverId}><span>P{entry.paceRank}</span><ParticipantName id={entry.driverId}/><strong>{entry.paceRank === 1 ? formatLapTime(entry.cleanAverageMs) : `+${(entry.paceGapToFastestCleanAverageMs / 1000).toFixed(3)} s`}</strong><small>{entry.paceRank === 1 ? "FASTEST CLEAN AVG." : `${entry.paceVsFieldMedianPercent < 0 ? "−" : "+"}${Math.abs(entry.paceVsFieldMedianPercent).toFixed(1)}% vs field`}</small></div>)}</div>
        <div className="event-analysis-ranking"><h3>Consistency <small>Derived clean-lap σ · lower is better</small></h3>{[...eventAnalytics].sort((a, b) => a.consistencyRank - b.consistencyRank).map((entry) => <div className="event-analysis-rank-row" key={entry.driverId}><span>P{entry.consistencyRank}</span><ParticipantName id={entry.driverId}/><strong>σ {(entry.standardDeviationMs / 1000).toFixed(3)} s</strong><small>{entry.cleanLapCount} clean laps</small></div>)}</div>
      </div>
      <details className="event-analytics-disclosure"><summary>Driver pace detail · window, development and distribution</summary><div className="event-analytics-detail-grid">{eventAnalytics.map((entry) => { const driver = participantById2026(entry.driverId)!; const percentile = entry.cleanLapPercentilesMs; return <article key={entry.driverId}><div className="event-detail-driver"><b>{driver.name}</b><span>PACE P{entry.paceRank} · CONSISTENCY P{entry.consistencyRank}</span></div><div className="event-detail-pair"><span>PACE VS FIELD</span><b>{entry.paceVsFieldMedianPercent < 0 ? "−" : "+"}{Math.abs(entry.paceVsFieldMedianPercent).toFixed(2)}%</b></div><div className="event-detail-pair"><span>PACE WINDOW · ±1.0 s</span><b>{entry.paceWindowPercent.toFixed(0)}% <small>of clean laps</small></b></div><div className="event-detail-pair"><span>PEAK → RACE PACE GAP</span><b>+{(entry.peakPaceGapMs / 1000).toFixed(3)} s</b></div><div className="event-detail-pair"><span>PACE DEVELOPMENT · EARLY / MID / LATE</span><b>{entry.earlyCleanAverageMs === null || entry.middleCleanAverageMs === null || entry.lateCleanAverageMs === null ? "Insufficient clean laps in one or more segments" : `${formatLapTime(entry.earlyCleanAverageMs)} / ${formatLapTime(entry.middleCleanAverageMs)} / ${formatLapTime(entry.lateCleanAverageMs)}`}</b></div><div className="event-detail-pair"><span>LATE VS EARLY</span><b>{entry.lateVsEarlyDeltaMs === null ? "—" : `${entry.lateVsEarlyDeltaMs > 0 ? "+" : entry.lateVsEarlyDeltaMs < 0 ? "−" : ""}${Math.abs(entry.lateVsEarlyDeltaMs / 1000).toFixed(3)} s`}</b></div><div className="event-detail-pair event-distribution"><span>CLEAN PACE DISTRIBUTION · FASTEST / P25 / MEDIAN / P75 / SLOWEST</span><b>{[percentile.fastest, percentile.p25, percentile.median, percentile.p75, percentile.slowest].map(formatLapTime).join(" · ")}</b></div><div className="event-detail-pair"><span>RECORDED LAPS / WINNER LAPS</span><b>{entry.recordedLaps} / {entry.winnerLaps} · {entry.lapCompletionPercent.toFixed(1)}%</b></div></article>; })}</div><p className="table-note">Based on recorded clean lap times. Pace development does not identify the cause of pace changes. Consistency ranking is derived from clean-lap standard deviation and does not replace archived RKS consistency scores.</p></details><p className="table-note">PACE DEVELOPMENT is based on recorded clean laps and does not identify the cause of pace changes.</p>
    </section>

    <section className="panel derived-delta-panel" aria-labelledby="derived-delta-title">
      <div className="lap-panel-heading"><div><span className="eyebrow">CUMULATIVE RECORDED TIME COMPARISON</span><h2 id="derived-delta-title">Derived lap-time delta</h2></div><span className="badge">Not official timing</span></div>
      <div className="derived-driver-selects">
        <label>Driver A<select value={driverAId} onChange={(eventChange) => setDriverAId(eventChange.target.value)}>{participants.map(({ driverId, driver }) => <option key={driverId} value={driverId}>{driver.name}</option>)}</select></label>
        <span aria-hidden="true">vs</span>
        <label>Driver B<select value={driverBId} onChange={(eventChange) => setDriverBId(eventChange.target.value)}>{participants.map(({ driverId, driver }) => <option key={driverId} value={driverId}>{driver.name}</option>)}</select></label>
      </div>
      {driverAId === driverBId ? <p className="lap-empty-message">Choose two different drivers to compare their recorded lap-time totals.</p> : <div className="derived-delta-chart" role="img" aria-label="Derived lap-time delta by completed lap, calculated only from the recorded lap-time sums.">
        <ResponsiveContainer width="100%" height="100%"><LineChart data={derived} margin={{ top: 8, right: 16, bottom: 2, left: 2 }}>
          <CartesianGrid stroke="#ffffff12" strokeDasharray="3 5" vertical={false}/>
          <XAxis dataKey="lap" tick={{ fill: "#92969b", fontSize: 10 }} tickLine={false} axisLine={{ stroke: "#35383b" }} tickMargin={8}/>
          <YAxis tickFormatter={(value: number) => signedDeltaLabel(value)} tick={{ fill: "#92969b", fontSize: 9 }} tickLine={false} axisLine={false} width={54}/>
          <Tooltip contentStyle={{ background: "#191b1d", border: "1px solid #3a3c3f", borderRadius: 8, color: "#fff", fontSize: 11 }} labelFormatter={(value) => `Lap ${value}`} formatter={(value) => [signedDeltaLabel(Number(value)), "Driver B − Driver A"]}/>
          <Line type="monotone" dataKey="deltaMs" name="deltaMs" stroke="#ed3438" strokeWidth={2.4} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} isAnimationActive={false}/>
        </LineChart></ResponsiveContainer>
      </div>}
      <p className="lap-chart-footnote">Calculated from recorded lap times and excluding the unrecorded start-to-line segment. It is not an official gap or race classification delta.</p>
    </section>
  </div>;
}
