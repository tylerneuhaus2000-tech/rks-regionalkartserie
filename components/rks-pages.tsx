"use client";

import dynamic from "next/dynamic";
import Link from "@/components/site-link";
import { useEffect, useState } from "react";
import { ArrowRight, Medal, Play, Search } from "lucide-react";
import { round4ScoringRaces2026, season2026 } from "@/data/2026/season";
import { availableOnboardVideos2026, onboardClock, onboardVideosForEvent2026 } from "@/data/2026/onboards";
import { getDriverRating2026, getDriverRatingSnapshot2026 } from "@/data/2026/driver-ratings";
import { completedEvents2026, driverById, driverBySlug, driverLapHistory2026, eventLabel2026, eventLapPace2026, eventLaps2026, eventPerformanceSummary2026, formatLapTime, getStandings2026, headToHead2026, headToHeadPointsDeltaByRound2026, lapPaceMetrics2026, latestCompletedEvent2026, layoutName2026, meetings2026, pointsForResult, statisticsSnapshot2026 } from "@/data/2026/selectors";
import { QualifyingClassification, RaceClassification } from "@/components/season-result-tables";
import { getDriver, round3Event } from "@/lib/rks-data";
import { useLiveDrivers } from "@/lib/use-live-drivers";
import { useSeason } from "@/lib/season-context";
import { PageHero, SectionHead, StatCard } from "@/components/rks-ui";
import { DriverRatingCard } from "@/components/driver-rating-card";
import { ChampionshipScenario2026 } from "@/components/championship-scenario";

function RouteLoading({ label }: { label: string }) {
  return <section className="section"><div className="wrap"><div className="route-loading" role="status" aria-live="polite"><span className="route-loading-mark"/><span><b>Lade {label}</b><small>Aktuelle RKS-Daten werden geladen</small></span></div></div></section>;
}

const AdminPanel = dynamic(() => import("@/components/rks-admin").then((module) => module.AdminPanel), { loading: () => <RouteLoading label="administration"/> });
const ChampionshipProgressionChart = dynamic(() => import("@/components/championship-progression").then((module) => module.ChampionshipProgression), { ssr: false, loading: () => <div className="panel chart-loading" role="status">Punkteverlauf wird geladen…</div> });
const RaceLapAnalysis = dynamic(() => import("@/components/race-lap-analysis").then((module) => module.RaceLapAnalysis), { ssr: false, loading: () => <div className="panel chart-loading" role="status">Rundenanalyse wird geladen…</div> });
import { ParticipantName } from "@/components/participant-name";

const OnboardPlayer = dynamic(() => import("@/components/onboard-player").then(module => module.OnboardPlayer), { ssr: false, loading: () => <div className="panel" role="status">Onboard wird geladen…</div> });
const MultiCamOnboardPlayer = dynamic(() => import("@/components/multicam-onboard-player").then(module => module.MultiCamOnboardPlayer), { ssr: false, loading: () => <div className="panel" role="status">MultiCam wird geladen…</div> });

const eventByRound = (round: number) => season2026.events.find((event) => event.round === round);
const roundTag = (event: { id: string; round: number }) => event.round === 4 ? eventLabel2026(event) : `ROUND ${String(event.round).padStart(2, "0")}`;
const dateLabel = (date: string) => new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "short", year: "numeric", timeZone: "Europe/Berlin" }).format(new Date(date));

function StandingsTable({ compact = false }: { compact?: boolean }) {
  const entries = useLiveDrivers();
  const statsRows = getStandings2026();
  return <div className={`card table-card table-scroll ${compact ? "standings-compact" : "standings-full"}`}>
    <div className="standings-mobile-list">
      {entries.map((entry) => {
        const stats = statsRows.find((row) => row.slug === entry.slug)!;
        return <article className="standings-mobile-row" key={stats.id}>
          <span className="standings-mobile-position">P{stats.position}</span>
          <div><Link className="driver-name" href={`/drivers/${stats.slug}`}>{stats.name}</Link>{!compact&&<small>{stats.wins} WINS · {stats.podiums} PODIUMS · {stats.poles} POLES · {stats.fastestLaps} FASTEST</small>}</div>
          <strong>{stats.points}<small>PTS</small></strong>
          {!compact&&<span className="standings-mobile-gap">{stats.gapToLeader === 0 ? "Leader" : `−${stats.gapToLeader} pts`}</span>}
        </article>;
      })}
    </div>
    <table className="standings archive-standings">
      <thead><tr><th>Pos</th><th>Driver</th><th>Points</th><th>Gap</th>{!compact&&<><th>Wins</th><th>Podiums</th><th>Poles</th><th>Fastest laps</th></>}</tr></thead>
      <tbody>{entries.map((entry) => {
        const stats = statsRows.find((row) => row.slug === entry.slug)!;
        return <tr key={stats.id} className={stats.position === 1 ? "leader" : ""}>
          <td className="pos">P{stats.position}</td>
          <td><Link className="driver-name" href={`/drivers/${stats.slug}`}>{stats.name}</Link>{stats.position === 1&&<span className="badge red standings-leader-tag">Leader</span>}</td>
          <td className="points-cell">{stats.points}</td>
          <td>{stats.gapToLeader === 0 ? "—" : `−${stats.gapToLeader}`}</td>
          {!compact&&<><td>{stats.wins}</td><td>{stats.podiums}</td><td>{stats.poles}</td><td>{stats.fastestLaps}</td></>}
        </tr>;
      })}</tbody>
    </table>
    {!compact&&<p className="table-note">Bei Punktgleichheit teilen sich Fahrer den WM-Platz. Eine Tie-Break-Regel wurde noch nicht bestätigt.</p>}
  </div>;
}

function LatestRaceStory() {
  const event = latestCompletedEvent2026;
  const winner = driverById(event.raceWinnerId!)!;
  const runnerUpResult = event.results.find((result) => result.position === 2)!;
  const runnerUp = driverById(runnerUpResult.driverId)!;
  const margin = runnerUpResult.officialTotalTimeMs !== null && event.results[0]!.officialTotalTimeMs !== null ? (runnerUpResult.officialTotalTimeMs - event.results[0]!.officialTotalTimeMs) / 1000 : "officialGapToWinnerMs" in runnerUpResult ? (runnerUpResult.officialGapToWinnerMs ?? 0) / 1000 : 0;
  const fastest = driverById(event.fastestLap!.driverId)!;
  const poleId = event.qualifying[0];
  const pole = poleId ? driverById(poleId)! : null;
  const fastestLap = formatLapTime(event.fastestLap!.timeMs);
  const third = event.results.find((result) => result.position === 3)!;
  const thirdDriver = driverById(third.driverId)!;
  return <div className="race-story-feature"><div><span className="eyebrow">{roundTag(event)} · {event.format} · {(layoutName2026(event.layoutId) ?? event.courseName ?? "Layout unconfirmed").toUpperCase()}</span><h3>{winner.name} gewinnt.</h3><div className="latest-result-podium"><span><small>SIEGER</small><b>{winner.name}</b></span><span><small>ZWEITER</small><b>{runnerUp.name} <i>+{margin.toFixed(event.round >= 3 ? 3 : 2)} s</i></b></span><span><small>DRITTER</small><b>{thirdDriver.name}</b></span></div><p>{fastest.name} fuhr die schnellste Runde ({fastestLap}){pole ? `; ${pole.name} startete von der Pole Position` : ""}.</p></div><Link href={`/races/2026/round-${event.round}`} className="race-story-cta">Runde {event.round} ansehen <ArrowRight size={14}/></Link></div>;
}

function HomePage() {
  const { season } = useSeason();
  const standings = getStandings2026();
  const topThree = standings.slice(0, 3);
  const champion = standings[0]!;
  const gap = standings[0]!.points - standings[1]!.points;
  return <>
    <section className="hero home-hero"><div className="hero-bg"/><div className="home-hero-content wrap"><div className="home-hero-identity"><span className="hero-season">Rennserie · Saison {season}</span><div className="hero-kicker">RKS · REGIONALKARTSERIE</div><h1 className="display">REGIONAL<br/><span>KARTSERIE</span></h1></div><aside className="home-next-event"><span className="eyebrow">RKS-MEISTER 2026</span><strong>{champion.name} · {champion.points} Punkte</strong><p>Saison beendet · {gap} Punkte vor {standings[1]!.name}</p><Link href="/races/2026/round-4" className="btn btn-primary">Finale ansehen <ArrowRight size={14}/></Link></aside></div></section>
    <section className="section home-championship"><div className="wrap"><SectionHead eyebrow="FAHRERMEISTERSCHAFT 2026" title="Endstand"><Link className="link-arrow" href="/championship">WM-Tabelle <ArrowRight size={13}/></Link></SectionHead><div className="home-top-three">{topThree.map((driver) => <Link href={`/drivers/${driver.slug}`} className={`home-driver-rank rank-${driver.position}`} key={driver.id}><span>P{driver.position}</span><strong>{driver.name}</strong><b>{driver.points}<small>PKT</small></b></Link>)}</div><p className="home-gap-callout">{gap} PUNKTE ZWISCHEN P1 UND P2 · ENDSTAND NACH VIER RUNDEN</p></div></section>
    <section className="section home-race-story"><div className="wrap"><SectionHead eyebrow={`LETZTES RENNEN · ${eventLabel2026(latestCompletedEvent2026)} · ${latestCompletedEvent2026.format}`} title="Das Finale im Überblick"/><LatestRaceStory/></div></section>
    <section className="section home-calendar-section"><div className="wrap"><SectionHead eyebrow="2026 · VIER VERANSTALTUNGEN" title="Rennkalender"><Link className="link-arrow" href="/races">Alle Rennen <ArrowRight size={13}/></Link></SectionHead><div className="home-calendar-list">{meetings2026.map((event) => <Link href={`/races/2026/round-${event.round}`} key={event.id}><span>R{String(event.round).padStart(2, "0")}</span><b>{event.date ? dateLabel(event.date) : "Termin offen"}</b><small>{event.round === 4 ? "R4.1 + R4.2" : "ABGESCHLOSSEN"}</small></Link>)}</div></div></section>
  </>;
}

function ChampionshipPage() {
  const [view, setView] = useState<"drivers" | "progression">("drivers");
  const titleDelta = headToHeadPointsDeltaByRound2026("DRV_TYLER", "DRV_JONAH");
  const netTitleDelta = titleDelta.reduce((sum, round) => sum + round.delta, 0);
  const standings = getStandings2026(); const leader = standings[0]!; const runnerUp = standings[1]!; const gap = leader.points - runnerUp.points; const completeCount = meetings2026.length;
  return <><PageHero kicker="RKS 2026" title="Fahrermeisterschaft" description={`${leader.name} ist RKS-Meister 2026, mit ${gap} Punkten Vorsprung auf ${runnerUp.name}.`} action={<span className="badge red">{completeCount} VON 4 VERANSTALTUNGEN</span>}/>
    <section className="section"><div className="wrap"><div className="championship-title-battle"><div><span className="eyebrow">TITELKAMPF</span><strong>{gap} <small>PKT</small></strong></div><div><Link href={`/drivers/${leader.slug}`}>{leader.name} <b>{leader.points}</b></Link><Link href={`/drivers/${runnerUp.slug}`}>{runnerUp.name} <b>{runnerUp.points}</b></Link></div><div className="title-battle-progress"><span>PUNKTEVERLAUF JE RUNDE</span><p>{titleDelta.map((round) => <b key={round.eventId}>{round.label} {round.delta > 0 ? `+${round.delta} Tyler` : round.delta < 0 ? `+${Math.abs(round.delta)} Jonah` : "Gleichstand"}</b>)}<strong>NETTO · {netTitleDelta > 0 ? `${netTitleDelta} Tyler` : netTitleDelta < 0 ? `${Math.abs(netTitleDelta)} Jonah` : "Gleichstand"}</strong></p><small>R4.1 und R4.2 zählen als zwei eigene Rennen. Gastfahrer werden bei den Punkten übersprungen.</small></div></div><div className="row-between championship-controls"><div className="tabs" role="tablist" aria-label="Meisterschaftsansicht"><button className={`tab ${view === "drivers" ? "active" : ""}`} role="tab" aria-selected={view === "drivers"} onClick={() => setView("drivers")}>Tabelle</button><button className={`tab ${view === "progression" ? "active" : ""}`} role="tab" aria-selected={view === "progression"} onClick={() => setView("progression")}>Punkteverlauf</button></div><span className="eyebrow">2026 · FAHRER</span></div>
      {view === "drivers" ? <><StandingsTable/><p className="archive-source-note">Die Punkte stammen aus den bestätigten 2026-Klassifikationen einschließlich Schnellste-Runde-Bonus.</p></> : <ChampionshipProgressionChart/>}
    {round4ScoringRaces2026.some((race) => race.status === "upcoming") && <ChampionshipScenario2026/>}</div></section></>;
}

function DriversPage() {
  const [query, setQuery] = useState("");
  const standings = getStandings2026();
  const listed = getDriverRatingSnapshot2026().filter((rating) => season2026.drivers.find((driver) => driver.id === rating.driverId)?.name.toLowerCase().includes(query.trim().toLowerCase())); const withoutRating = standings.filter((driver) => !getDriverRating2026(driver.id) && driver.name.toLowerCase().includes(query.trim().toLowerCase()));
  const hasEstimatedQualifying = listed.some((rating) => rating.qualifyingRatingEstimated);
  return <><PageHero kicker="RKS 2026" title="Drivers" description="Das Fahrerfeld 2026. Das Performance-Rating steht getrennt von der offiziellen Meisterschaft." action={<label className="search driver-search"><Search size={14}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Fahrer suchen" aria-label="Fahrer suchen"/></label>}/><section className="section"><div className="wrap"><div className="driver-rating-intro"><div><span className="eyebrow">RATING NACH RUNDE 02</span><h2>RKS Driver Rating</h2><p>Das RKS Driver Rating vergleicht Rennpace, Spitzenrunde, Rennergebnisse, Konstanz und Qualifying. Alle fünf Kategorien zählen gleich.</p><p>Das Rating beschreibt Leistung, nicht den WM-Stand. Geschätzte Qualifying-Werte sind ausschließlich Teil des Ratings und keine offiziellen Resultate.</p></div><span className="driver-rating-weight">5 KATEGORIEN <b>JE 20 %</b></span></div><SectionHead eyebrow={`${listed.length} Fahrer · nach freigegebenem OVR sortiert`} title="Fahrerkarten 2026"/><div className="driver-rating-card-grid">{listed.map((rating) => { const driver = season2026.drivers.find((item) => item.id === rating.driverId)!; const championship = standings.find((item) => item.id === rating.driverId); return <DriverRatingCard key={rating.driverId} rating={rating} driver={driver} championship={championship ? { position: championship.position, points: championship.points } : null}/>; })}</div>{withoutRating.length > 0 && <div className="unrated-driver-list"><h3>Teilnehmer ohne Rating-Snapshot</h3>{withoutRating.map((driver) => <Link key={driver.id} href={`/drivers/${driver.slug}`}>{driver.name} · {driver.points} pts <ArrowRight size={13}/></Link>)}</div>}{hasEstimatedQualifying && <p className="driver-rating-estimate-legend"><b>* QUAL EST.</b> Geschätzter Wert – offizielle Qualifying-Daten fehlen.</p>}{!listed.length && !withoutRating.length && <div className="empty-state filter-empty"><strong>Keine Fahrer gefunden für “{query}”</strong><button type="button" className="btn" onClick={() => setQuery("")}>Suche löschen</button></div>}<details className="driver-rating-method"><summary>Rating-Methode</summary><div><p>Das OVR ist der freigegebene Snapshot-Wert nach Runde 2. Die fünf angezeigten Kategorien sind im Modell gleich gewichtet. Der freigegebene OVR-Wert bleibt für diese Version maßgeblich.</p><p>Konstanz misst die Streuung repräsentativer Rennrunden nach Ausschluss extremer statistischer Ausreißer. Der Grund eines Ausreißers ist daraus nicht bekannt.</p></div></details></div></section></>;
}

function DriverProfile({ slug }: { slug: string }) {
  const driver = driverBySlug(slug);
  if (!driver) return <NotFoundPage/>;
  const stats = getStandings2026().find((row) => row.id === driver.id)!;
  const driverRating = getDriverRating2026(driver.id);
  const paceHistory = driverLapHistory2026(driver.id);
  const history = season2026.events.filter((event) => event.status === "complete" && event.results.some((item) => item.driverId === driver.id)).map((event) => {
    const result = event.results.find((item) => item.driverId === driver.id);
    const grid = event.qualifying.findIndex((id) => id === driver.id);
    return { event, result, grid: grid < 0 ? null : grid + 1 };
  });
  const profileMetricCandidates: { label: string; value: string | number | null }[] = [
    { label: "Starts", value: stats.starts },
    { label: "Wins", value: stats.wins },
    { label: "Podiums", value: stats.podiums },
    { label: "Poles", value: stats.poles },
    { label: "Fastest laps", value: stats.fastestLaps },
    { label: "Best finish", value: stats.bestFinish === null ? null : `P${stats.bestFinish}` },
    { label: "Average finish", value: stats.averageFinish === null ? null : stats.averageFinish.toFixed(1) },
    { label: stats.qualifying.length === 1 ? "Average qualifying · 1 sample" : `Average qualifying · ${stats.qualifying.length} samples`, value: stats.averageQualifying === null ? null : stats.averageQualifying.toFixed(1) },
  ];
  const profileMetrics = profileMetricCandidates.filter((metric): metric is { label: string; value: string | number } => metric.value !== null);
  const averagePositionsLabel = stats.averagePositionsGained === null ? null : `${stats.averagePositionsGained > 0 ? "+" : ""}${stats.averagePositionsGained.toFixed(1)}`;
  return <><section className="profile-hero profile-archive-hero"><div className="wrap profile-grid"><div><div className="eyebrow">RKS 2026 · FAHRERPROFIL</div><h1 className="profile-name">{driver.name}</h1><div className="profile-meta"><span className="badge red">WM-PLATZ P{stats.position}</span><span className="badge">{stats.points} PUNKTE</span></div></div><div className="profile-rating-mark"><small>2026 CHAMPIONSHIP</small><strong>P{stats.position}</strong><b>{stats.points} PUNKTE</b></div></div></section>
    <section className="section driver-profile-content"><div className="wrap">{driverRating && <><SectionHead eyebrow="Performance-Snapshot · nach Runde 02" title="RKS Driver Rating"/><DriverRatingCard rating={driverRating} driver={driver} profile championship={{ position: stats.position, points: stats.points }}/></>}<SectionHead eyebrow="Offizielle Saisondaten" title="Saisonüberblick"/><div className="profile-metrics-summary"><strong>{stats.points}<small>PTS</small></strong><span>WM-PLATZ P{stats.position}</span></div><div className="profile-stats-rail">{profileMetrics.map((metric) => <div className="profile-stat-item" key={metric.label}><strong>{metric.value}</strong><span>{metric.label}</span></div>)}</div>{stats.starts > 0 && stats.pointsPerStart !== null && stats.winRatePercent !== null && stats.podiumRatePercent !== null && stats.fastestLapRatePercent !== null && <p className="profile-rate-line"><b>{stats.pointsPerStart.toFixed(1)}</b> Punkte pro Start <i>·</i> Siegquote <b>{stats.winRatePercent.toFixed(0)}%</b> <i>·</i> Podiumsquote <b>{stats.podiumRatePercent.toFixed(0)}%</b> <i>·</i> Quote schnellster Runden <b>{stats.fastestLapRatePercent.toFixed(0)}%</b>{averagePositionsLabel !== null && <> <i>·</i> Ø Positionen vom Start bis Ziel <b>{averagePositionsLabel}</b> across {stats.qualifyingSamples} Qualifying-Stichproben</>}</p>}
      {availableOnboardVideos2026().filter(video => video.driverId === driver.id).map(video => <p className="profile-onboard-link" key={video.id}><Link className="link-arrow" href={`/races/2026/round-${video.round}?onboard=${driver.slug}#onboard`}>Round {video.round} · Daytona Bahn 2 · Onboard ansehen <ArrowRight size={13}/></Link></p>)}<div className="profile-results-section"><SectionHead eyebrow="Offizielle Klassifikationen" title="Rennergebnisse"/><div className="driver-result-history">{history.map(({ event, result, grid }) => { const summary = result ? eventPerformanceSummary2026(event.id, driver.id) : null; const positionsChange = summary?.positionsChange; return <article key={event.id} className="driver-result-card"><div><span className="eyebrow">{roundTag(event)} · {event.format}</span><h3>{result ? `P${result.position} · ${driver.name}` : "Nicht klassifiziert"}</h3><p>{event.venue} · {(layoutName2026(event.layoutId) ?? event.courseName ?? "Layout unconfirmed")}</p></div>{result && <div className="driver-result-data">{grid != null && positionsChange != null && <span>Qualifying P{grid} → Finish P{result.position} · {positionsChange > 0 ? `+${positionsChange}` : positionsChange}</span>}<b>{summary?.points} <small>PTS</small></b><span>Offizielle Bestzeit · {formatLapTime(result.officialBestLapMs)}</span><Link href={`/races/2026/round-${event.round}`}>Renndetails <ArrowRight size={12}/></Link></div>}</article>; })}</div><Link href="/head-to-head" className="link-arrow">Fahrer vergleichen <ArrowRight size={13}/></Link></div>
      {paceHistory.length > 0 && <><SectionHead eyebrow="Layoutspezifisch · aufgezeichnete Runden" title="Rennpace"/><div className="grid grid-2 driver-pace-history">{paceHistory.map(({ event, metrics }) => { const layout = { name: layoutName2026(event.layoutId) ?? event.courseName ?? "Layout unconfirmed" }; const summary = eventPerformanceSummary2026(event.id, driver.id); return <article className="card driver-pace-card" key={event.id}><span className="eyebrow">{layout.name.toUpperCase()}</span><strong>{formatLapTime(metrics.fastestRecordedLapMs)}</strong><span className="driver-pace-event">SCHNELLSTE AUFGEZEICHNETE RUNDE · {roundTag(event)} · {dateLabel(event.date!)}</span><div className="driver-pace-metrics"><span><small>MEDIAN</small><b>{formatLapTime(metrics.medianLapMs)}</b></span><span><small>CLEAN AVG.</small><b>{formatLapTime(metrics.cleanAverageMs)}</b></span><span><small>PACE RANK</small><b>{summary?.pace?.paceRank ? `P${summary.pace.paceRank}` : "—"}</b></span><span><small>PACE ZUM FELD</small><b>{summary?.pace ? `${summary.pace.paceVsFieldMedianPercent < 0 ? "−" : "+"}${Math.abs(summary.pace.paceVsFieldMedianPercent).toFixed(1)}%` : "—"}</b></span><span><small>CLEAN σ · RANK</small><b>{(metrics.standardDeviationMs / 1000).toFixed(2)} s · P{summary?.pace?.consistencyRank}</b></span><span><small>AUFGEZEICHNETE RUNDEN</small><b>{metrics.lapCount} <i>({metrics.cleanLapCount} clean)</i></b></span></div><Link href={`/races/2026/round-${event.round}#race-analysis`} className="link-arrow">Rennanalyse ansehen <ArrowRight size={13}/></Link></article>; })}</div><p className="archive-source-note">Rundenzeiten werden je Rennkonfiguration getrennt ausgewertet. Runde 3 wird nicht mit Runde 1 gleichgesetzt. Die berechnete Streuung unterscheidet sich von archivierten RKS-Konstanzwerten.</p></>}
    </div></section></>;

}

function TeamsPage() {
  return <><PageHero kicker="Teams" title="One grid. No team entries." description="The 2026 inaugural season is contested as an individual Drivers Championship. No official teams or team points are assigned."/><section className="section"><div className="wrap"><div className="team-championship-feature"><span className="eyebrow">2026 · DRIVERS CHAMPIONSHIP</span><strong>Every point is personal.</strong><p>The website is ready to support team standings when RKS confirms a team championship and its entry list for a future season.</p><Link className="btn btn-primary" href="/drivers">Explore the 2026 drivers <ArrowRight size={14}/></Link></div></div></section></>;
}

function RacesPage() {
  return <><PageHero kicker="RKS 2026" title="Rennen" description="Vier abgeschlossene Veranstaltungen, das Finale mit zwei eigenständigen Wertungsrennen."/><section className="section"><div className="wrap"><div className="races-list">{meetings2026.map((event) => {
    const href = `/races/2026/round-${event.round}`;
    const layout = layoutName2026(event.layoutId) ?? event.courseName;
    const eventTitle = event.round === 4 ? "Saisonfinale · R4.1 und R4.2" : event.venue;
    const detail = event.round === 4 ? `${dateLabel(event.date)} · ${event.venue} · ${layout} · ${event.format} · zwei Rennen mit voller WM-Wertung` : `${event.date ? `${dateLabel(event.date)}${event.round === 3 ? " · Qualifying 17:00" : ""}` : "Termin offen"}${layout ? ` · ${layout}` : ""}${event.format ? ` · ${event.format}` : ""}`;
    return <Link className={`race-list-event ${event.status}`} href={href} key={event.id}>
      <div className="race-list-number"><small>RUNDE</small><strong>{String(event.round).padStart(2, "0")}</strong></div>
      <div className="race-list-copy"><span className="eyebrow">{event.status === "complete" ? `${event.format} · ABGESCHLOSSEN` : "TERMIN OFFEN"}</span><h2>{eventTitle}</h2><p>{detail}</p></div>
      <span className="race-list-cta">Rennen ansehen <ArrowRight size={14}/></span>
    </Link>;
  })}</div></div></section></>;
}

function ReplaysPage() {
  const recordings = availableOnboardVideos2026().map((video) => ({
    video,
    event: season2026.events.find((event) => event.id === video.eventId),
    driver: driverById(video.driverId),
  })).filter((recording) => recording.event && recording.driver);
  return <><PageHero kicker="RKS 2026 · VIDEO ARCHIVE" title="Replays" description="Echte RKS-Aufnahmen abgeschlossener Rennwochenenden ansehen."/><section className="section replays-section"><div className="wrap"><SectionHead eyebrow="VERFÜGBARE AUFNAHMEN" title="Onboard-Archiv"/><div className="replay-grid">{recordings.map(({ video, event, driver }) => {
    const layout = layoutName2026(event?.layoutId ?? null) ?? "Layout unconfirmed";
    return <Link className="replay-card" href={`/races/2026/round-${video.round}?onboard=${driver!.slug}#onboard`} key={video.id} aria-label={`Watch ${driver!.name}'s Round ${video.round} onboard replay`}>
      <div className="replay-poster" style={{ backgroundImage: `linear-gradient(0deg, rgba(0,0,0,.55), transparent 55%), url(${video.poster})` }}><span className="replay-play"><Play size={25} fill="currentColor"/></span><span className="replay-duration">{onboardClock(video.duration)}</span></div>
      <div className="replay-copy"><span className="eyebrow">2026 · ROUND {String(video.round).padStart(2, "0")} · ONBOARD</span><h2>{driver!.name}</h2><p>{event!.venue} · {layout}</p><div className="replay-meta"><span>{dateLabel(event!.date!)}</span><span>Kart {video.kartNumber}</span><strong>Aufnahme ansehen <ArrowRight size={15}/></strong></div></div>
    </Link>;
  })}</div></div></section></>;
}

function CalendarPage({ eventSlug }: { eventSlug?: string }) {
  if (!eventSlug) return <RacesPage/>;
  if (eventSlug === "latest") return <CompletedOrUpcomingRound round={latestCompletedEvent2026.round}/>;
  const roundMatch = eventSlug.match(/^round-(\d)$/);
  return roundMatch ? <CompletedOrUpcomingRound round={Number(roundMatch[1])}/> : <NotFoundPage/>;
}

function CompletedOrUpcomingRound({ round }: { round: number }) {
  const event = eventByRound(round);
  if (!event) return <NotFoundPage/>;
  return round === 4 ? <RoundFourPage/> : <RaceHubPage eventId={event.id}/>;
}

function RoundFourPage() {
  const [eventId, setEventId] = useState<string>(round4ScoringRaces2026[0].id);
  useEffect(() => {
    // Only on mount: share links may open the second race directly.
    const timer = window.setTimeout(() => { if (new URLSearchParams(window.location.search).get("race") === "2") setEventId(round4ScoringRaces2026[1].id); }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  return <RaceHubPage eventId={eventId} raceSwitch={<div className="tabs race-switch" role="group" aria-label="Rennen wählen">{round4ScoringRaces2026.map((race, index) => <button key={race.id} type="button" className={`tab ${race.id === eventId ? "active" : ""}`} aria-pressed={race.id === eventId} onClick={() => { setEventId(race.id); const url = new URL(window.location.href); url.searchParams.set("race", String(index + 1)); window.history.replaceState(window.history.state, "", url); }}>Rennen {index + 1} · {race.label}</button>)}</div>}/>;
}

function RaceHubPage({ eventId, raceSwitch }: { eventId: string; raceSwitch?: React.ReactNode }) {
  const event = season2026.events.find((item) => item.id === eventId);
  if (!event || event.status !== "complete") return <NotFoundPage/>;
  const round: number = event.round;
  const label = round === 4 ? eventLabel2026(event) : `Round ${round}`;
  const winner = driverById(event.raceWinnerId!)!;
  const poleId = event.qualifying[0];
  const pole = poleId ? driverById(poleId)! : null;
  const fastest = driverById(event.fastestLap!.driverId)!;
  const winnerResult = event.results.find((result) => result.position === 1)!;
  const secondResult = event.results.find((result) => result.position === 2)!;
  const margin = secondResult.officialTotalTimeMs !== null && winnerResult.officialTotalTimeMs !== null ? (secondResult.officialTotalTimeMs - winnerResult.officialTotalTimeMs) / 1000 : "officialGapToWinnerMs" in secondResult ? (secondResult.officialGapToWinnerMs ?? 0) / 1000 : 0;
  const marginLabel = margin.toFixed(round >= 3 ? 3 : 2);
  const racePoints = (id: string) => event.results.reduce((sum, result) => sum + (result.driverId === id ? pointsForResult(result.position, event.fastestLap?.driverId === id) : 0), 0);
  const nextMeeting = eventByRound(round + 1);
  const eventConsistency = "consistency" in event ? event.consistency as Record<string, { sigma: number; score: number }> : undefined;
  const fastestMs = event.fastestLap!.timeMs;
  const eventPaces = eventLapPace2026(event.id);
  const fastestRecordedOrder = eventLapPace2026(event.id, true).sort((a, b) => a.fastestRecordedLapMs - b.fastestRecordedLapMs);
  const fastestRecordedMs = fastestRecordedOrder[0]?.fastestRecordedLapMs ?? fastestMs;
  const qualifyingMoves = event.qualifying.flatMap((driverId, index) => {
    const result = event.results.find((item) => item.driverId === driverId);
    return result ? [{ driver: driverById(driverId)!, gridPosition: index + 1, finishPosition: result.position, netPlaces: index + 1 - result.position }] : [];
  });
  const eventIndex = completedEvents2026.findIndex((item) => item.id === event.id);
  const cumulative = (id: string, eventCount: number) => completedEvents2026.slice(0, eventCount).reduce((sum, item) => sum + item.results.reduce((eventSum, result) => eventSum + (result.driverId === id ? pointsForResult(result.position, item.fastestLap?.driverId === id) : 0), 0), 0);
  const priorPoints = (id: string) => cumulative(id, eventIndex);
  const afterPoints = (id: string) => cumulative(id, eventIndex + 1);
  return <><section className="racehub-archive-hero"><div className="wrap racehub-archive-grid"><div><div className="eyebrow">RKS 2026 · {roundTag(event)} · {event.format}</div><h1>{event.venue}<br/><span>{(layoutName2026(event.layoutId) ?? event.courseName ?? "Layout unconfirmed")}</span></h1><p>{dateLabel(event.date!)} · Official race event</p><div className="racehub-hero-margin">{winner.name}<small>RACE SIEGER · {marginLabel} s VOR {driverById(secondResult.driverId)!.name.toUpperCase()}</small></div></div><div className="racehub-hero-mark" aria-hidden="true"><span>RKS 2026</span><strong>ROUND<br/>{round === 4 ? eventLabel2026(event).slice(1) : String(round).padStart(2, "0")}</strong><b>{event.format}</b></div></div></section>
    <section className="section"><div className="wrap">{raceSwitch}<nav className="event-anchor-nav" aria-label="Race sections"><a href="#overview">Overview</a><a href="#qualifying">Qualifying</a><a href="#results">Race result</a><a href="#race-analysis">Race analysis</a><a href="#downloads">Downloads</a>{onboardVideosForEvent2026(event.id).length > 0 && <a href="#onboard">Onboard</a>}</nav><div id="overview" className="race-overview-line"><span>{dateLabel(event.date!)}</span><span>{event.venue}</span><span>{(layoutName2026(event.layoutId) ?? event.courseName ?? "Layout unconfirmed")}</span><span>{event.format}</span></div>{round === 3 && <p className="table-note">Qualifying 17:00 · Race 17:09 · Europe/Berlin. The supplied timing import names this configuration Bahn 2; its exact indoor/outdoor route is unconfirmed.</p>}{round === 4 && <p className="table-note">Laut Daytona-Mails: Qualifying 17:41 · R4.1 17:51 · R4.2 18:19 Uhr. 17 Starter, davon 8 RKS-Fahrer.</p>}<div className="grid grid-4 archive-stat-grid"><StatCard label="Winner" value={winner.name}/><StatCard label="Pole" value={pole?.name ?? "—"} sub={pole ? undefined : "Kein eigenes Qualifying"}/><StatCard label="Fastest lap" value={fastest.name} sub={`${formatLapTime(fastestMs)}${event.fastestLap && "lap" in event.fastestLap ? ` · Lap ${event.fastestLap.lap}` : " · official event best"}`}/><StatCard label="Winning margin" value={`${marginLabel} s`} sub={round === 4 ? "Auf den zweiten RKS-Fahrer" : round >= 3 ? "Supplied official finish gap" : "Official total time difference"}/></div>
      <div className="racehub-story-block"><span className="eyebrow">RACE REPORT · CONFIRMED FACTS</span><h2>{round === 4 ? `${winner.name} gewinnt ${marginLabel.replace(".", ",")} s vor ${driverById(secondResult.driverId)!.name}.` : `${winner.name} won by ${marginLabel} seconds.`}</h2><p>{round === 2 ? `Tyler finished second and set the fastest lap, 53.94 on lap 21. Lennard F. started from pole and completed the podium in third.` : `The official classification lists ${winner.name} as the winner. ${fastest.name} recorded the fastest lap of ${formatLapTime(fastestMs)}.`}</p></div>
      <div className="racehub-sections"><section className="panel" id="results"><SectionHead eyebrow="Final classification" title="Race result"/><RaceClassification eventId={event.id}/></section><section className="panel" id="qualifying"><SectionHead eyebrow={event.coverage.qualifyingPositions === "partial" ? "Bestätigt positions · partial order" : "Bestätigt starting order"} title="Qualifying"/><QualifyingClassification eventId={event.id}/></section></div>
      {qualifyingMoves.length > 0 && <section className="event-classification-section"><SectionHead eyebrow={event.coverage.qualifyingPositions === "partial" ? "Recorded entrants only · partial qualifying source" : "All listed qualifying entrants"} title="Qualifying to classified finish"/><div className="qualifying-move-grid">{qualifyingMoves.map(({ driver, gridPosition, finishPosition, netPlaces }) => <article className="card qualifying-move-card" key={driver.id}><span className="eyebrow">{driver.name}</span><strong>{netPlaces > 0 ? `+${netPlaces}` : netPlaces < 0 ? `−${Math.abs(netPlaces)}` : "—"}</strong><span>{netPlaces > 0 ? "places gained" : netPlaces < 0 ? "places lost" : "same position"}</span><small>GRID P{gridPosition} → FINISH P{finishPosition}</small></article>)}</div><p className="table-note">This compares the published qualifying order with the final classification only. It does not reconstruct lap-by-lap positions or passes.</p></section>}
      {event.coverage.lapTimes === "complete" && <section className="event-classification-section" id="race-analysis"><SectionHead eyebrow={`${eventLaps2026(event.id, true).length} recorded laps · layout-specific`} title="Lap time analysis"/><RaceLapAnalysis key={event.id} eventId={event.id}/></section>}
      {event.coverage.lapTimes === "complete" && <section className="event-classification-section"><SectionHead eyebrow="Same race · same layout" title="Driver comparison"/><div className="grid grid-2 racehub-driver-comparison">{[winnerResult, secondResult].map((result) => { const driver = driverById(result.driverId)!; const pace = eventPaces.find((item) => item.driverId === driver.id)!; const archivedConsistency = eventConsistency?.[driver.id]; return <article className="card racehub-driver-pace-card" key={driver.id}><span className="eyebrow">P{result.position} · {driver.name}</span><strong>{formatLapTime(pace.fastestRecordedLapMs)}</strong><small>SCHNELLSTE AUFGEZEICHNETE RUNDE · {pace.lapCount} AUFGEZEICHNETE RUNDEN</small><div><span>Median</span><b>{formatLapTime(pace.medianLapMs)}</b></div><div><span>Bereinigter Rundenschnitt</span><b>{formatLapTime(pace.cleanAverageMs)}</b></div><div><span>Standardabweichung bereinigter Runden</span><b>{(pace.standardDeviationMs / 1000).toFixed(2)} s</b></div>{archivedConsistency&&<div><span>Archived RKS consistency score</span><b>{archivedConsistency.score}/100 · σ {archivedConsistency.sigma.toFixed(3)}</b></div>}</article>; })}</div><p className="table-note">This comparison uses only the selected event. Pace comparisons stay within the same event; Round 3 configuration is not assumed equivalent to Round 1.</p></section>}
      <section className="event-classification-section"><SectionHead eyebrow="Same event · lap sheet values" title="Pace comparison"/><div className="best-lap-comparison">{fastestRecordedOrder.map((pace, index) => { const delta = pace.fastestRecordedLapMs - fastestRecordedMs; return <div className="best-lap-row" key={pace.driverId}><span className="best-lap-position">{String(index + 1).padStart(2, "0")}</span><ParticipantName id={pace.driverId}/><span className="best-lap-bar"><i style={{ width: `${Math.max(7, 100 - Math.min(90, delta / 70))}%` }}/></span><b>{formatLapTime(pace.fastestRecordedLapMs)}</b><small>{delta === 0 ? "FASTEST RECORDED" : `+${(delta / 1000).toFixed(3)} s`}</small></div>; })}</div><p className="table-note">This comparison uses fastest recorded laps from this event and layout. Official classification best laps remain separately reported above; different event configurations are not compared directly.</p></section>
      {eventConsistency&&<section className="event-classification-section"><SectionHead eyebrow="Previously confirmed RKS values · retained" title="Consistency"/><div className="grid grid-3 consistency-grid">{Object.entries(eventConsistency).sort(([, a], [, b]) => b.score - a.score).map(([id, score]) => { const driver = driverById(id)!; const calculated = lapPaceMetrics2026(event.id, id); return <article className="card consistency-card" key={id}><span className="eyebrow">RKS CONSISTENCY SCORE</span><strong>{driver.name}</strong><span className="consistency-score">{score.score}<small>/100</small></span><p>Archived σ {score.sigma.toFixed(3)} s · separately calculated clean-lap σ {calculated ? (calculated.standardDeviationMs / 1000).toFixed(3) : "—"} s</p></article>; })}</div><p className="table-note">The archived score and sigma are preserved. The new clean-lap standard deviation is a separate statistic; it does not replace or recalculate the RKS consistency score.</p></section>}
      <section className="event-classification-section"><SectionHead eyebrow="2026 Drivers’ Championship" title="Championship impact"/><div className="championship-impact-grid">{["DRV_TYLER", "DRV_JONAH"].map((id) => { const driver = driverById(id)!; const before = priorPoints(id); const after = afterPoints(id); return <article className="card championship-impact-driver" key={id}><span>{driver.name}</span><strong>{before} <small>PTS</small><i>→</i> {after} <small>PTS</small></strong><p>Scored {racePoints(id)} points in {label}.</p></article>; })}<div className="championship-impact-gap"><span>GAP AFTER {label.toUpperCase()}</span><strong>{Math.abs(afterPoints("DRV_TYLER") - afterPoints("DRV_JONAH"))} <small>PTS</small></strong></div></div></section>
      {onboardVideosForEvent2026(event.id).length === 2 ? <MultiCamOnboardPlayer key={round} videos={onboardVideosForEvent2026(event.id)}/> : onboardVideosForEvent2026(event.id).map(video => <OnboardPlayer key={video.id} video={video}/>)}<section className="race-downloads" id="downloads"><SectionHead eyebrow={round === 4 ? "Daytona-Ergebnismails" : round === 3 ? "Supplied transcription archive" : "Original source documents"} title="Downloads"/><p>{round === 4 ? "Alle Klassifikationen und Rundenzeiten der drei Daytona-Mails, inklusive Gastfahrer." : round === 3 ? "The supplied Round 3 transcription is available here. Its referenced timing screenshots were not included in the ZIP." : "Source timing sheets used for the official transcription and lap analysis."}</p><div className="race-download-links">{round === 4 ? <><a href="/downloads/2026/rks-2026-round-4-laps.csv" download>Runde 4 · alle Runden · CSV <ArrowRight size={13}/></a><a href="/downloads/2026/rks-2026-round-4-daytona-results.json" download>Runde 4 · Ergebnisse · JSON <ArrowRight size={13}/></a></> : round === 1 ? <><a href="/downloads/2026/rks-2026-round-1-hot-25-timing-sheet-page-1.jpg" download>Round 1 timing sheet · page 1 <ArrowRight size={13}/></a><a href="/downloads/2026/rks-2026-round-1-hot-25-timing-sheet-page-2.jpg" download>Round 1 timing sheet · page 2 <ArrowRight size={13}/></a></> : round === 2 ? <a href="/downloads/2026/rks-2026-round-2-hot-30-timing-sheet.pdf" download>Round 2 HOT 30 timing sheet <ArrowRight size={13}/></a> : <><a href="/downloads/2026/rks-2026-round-3-supplied-transcription.csv" download>Round 3 lap transcription · CSV <ArrowRight size={13}/></a><a href="/downloads/2026/rks-2026-round-3-supplied-transcription.json" download>Round 3 supplied import · JSON <ArrowRight size={13}/></a></>}</div></section>
      <div className="event-next-link"><Link className="link-arrow" href="/races">All races <ArrowRight size={13}/></Link>{nextMeeting && <Link className="btn btn-primary" href={`/races/2026/round-${nextMeeting.round}`}>Round {nextMeeting.round} <ArrowRight size={14}/></Link>}</div>
    </div></section></>;
}

function StatisticsPage() {
  const snapshot = statisticsSnapshot2026();
  const { championshipRankings, qualifyingRankings, metricLeaders, events, records } = snapshot;
  const closestDriver = records.closestOfficialFinish ? driverById(records.closestOfficialFinish.driverId)?.name : null;
  const aheadDriver = records.closestOfficialFinish?.aheadOfDriverId ? driverById(records.closestOfficialFinish.aheadOfDriverId)?.name : null;
  return <>
    <PageHero kicker="Statistics · 2026" title="Zahlen zum Rennverlauf." description="WM-Form und rennspezifische Pace aus allen vier RKS-Runden."/>
    <section className="section"><div className="wrap">
      <SectionHead eyebrow="NACH VIER RUNDEN" title="Meisterschaftsleistung"><Link className="link-arrow" href="/achievements">Fahrerleistungen <ArrowRight size={13}/></Link></SectionHead>
      <div className="statistics-rank-columns">
        <StatisticRanking title="Punkte pro Start" rows={championshipRankings.pointsPerStart}/>
        <StatisticRanking title="Siegquote" rows={championshipRankings.winRate}/>
        <StatisticRanking title="Podiumsquote" rows={championshipRankings.podiumRate}/>
        <StatisticRanking title="Quote schnellster Runden" rows={championshipRankings.fastestLapRate}/>
      </div>
      <SectionHead eyebrow="NUR BEKANNTE QUALIFYINGS · STICHPROBE ANGEGEBEN" title="Startplatz zu Zielplatz"/>
      <div className="statistics-rank-columns two">
        <StatisticRanking title="Ø Qualifying · niedriger ist besser" rows={qualifyingRankings.averageQualifying}/>
        <StatisticRanking title="Ø Positionen gewonnen" rows={qualifyingRankings.averagePositionsGained}/>
      </div>
      <SectionHead eyebrow="AUS BEREINIGTEN RUNDEN · GLEICHES RENNEN/LAYOUT" title="Rennpace und Konstanz je Event"/>
      <div className="statistics-event-grid">{events.map((event) => {
        return <article className="statistics-event" key={event.eventId}><header><span className="eyebrow">{event.round === 4 ? event.label : `ROUND ${String(event.round).padStart(2, "0")}`} · {event.lapCount} AUFGEZEICHNETE RUNDEN</span><h3>{event.layoutName}</h3><Link href={`/races/2026/round-${event.round}#race-analysis`}>Vollständige Analyse <ArrowRight size={12}/></Link></header><div className="statistics-event-rankings"><div><b>RENNPACE · BEREINIGTER SCHNITT</b>{event.paceTop.map((entry) => <p key={entry.driverId}><span>P{entry.paceRank} · {driverById(entry.driverId)?.name}</span><strong>{entry.paceRank === 1 ? formatLapTime(entry.cleanAverageMs) : `+${(entry.paceGapToFastestCleanAverageMs / 1000).toFixed(3)} s`}</strong></p>)}</div><div><b>KONSTANZ · BEREINIGTE σ</b>{event.consistencyTop.map((entry) => <p key={entry.driverId}><span>P{entry.consistencyRank} · {driverById(entry.driverId)?.name}</span><strong>{(entry.standardDeviationMs / 1000).toFixed(3)} s</strong></p>)}</div></div></article>;
      })}</div>
      <p className="archive-source-note">Pace is ranked separately within each layout. Pace-vs-field is relative to the event median of clean driver averages: negative is faster, positive slower. Clean-lap σ is derived and does not replace archived RKS consistency.</p>
      <SectionHead eyebrow="OFFIZIELLE ERGEBNISSE UND ZEITNAHME" title="RKS-Archivrekorde"/>
      <div className="statistics-record-list">
        {metricLeaders.map((item) => <div key={item.label}><span>{item.label}</span><b>{item.displayValue ?? "—"}</b><small>{item.leaders.join(" · ")}</small></div>)}
        {records.closestOfficialFinish && <div><span>Knappster offizieller Zieleinlauf</span><b>{(records.closestOfficialFinish.gapMs / 1000).toFixed(3)} s</b><small>{records.closestOfficialFinish.label} · {aheadDriver} over {closestDriver}</small></div>}
        {records.widestWin && <div><span>Größter offizieller Siegervorsprung</span><b>{(records.widestWin.marginMs / 1000).toFixed(2)} s</b><small>{records.widestWin.label} · {driverById(records.widestWin.winnerId)?.name}</small></div>}
        <div><span>Meiste Starts</span><b>{records.mostStarts.count}</b><small>{records.mostStarts.drivers.join(" · ")}</small></div>
        <div><span>Meiste klassifizierte Runden</span><b>{records.mostClassifiedLaps.count}</b><small>{records.mostClassifiedLaps.drivers.join(" · ")}</small></div>
        {events.map((event) => <div key={event.eventId}><span>RKS fastest recorded lap · {event.layoutName}</span><b>{formatLapTime(event.fastestRecordedLapMs)}</b><small>{driverById(event.fastestRecordedLapDriverId)?.name} · {event.label} · {dateLabel(event.date!)}</small></div>)}
      </div>
      <p className="archive-source-note">RKS-Archivrekorde are layout-specific and are not venue-wide track records. Closest finish uses the official classification gap only.</p>
      <SectionHead eyebrow="ZWEI FAHRER VERGLEICHEN" title="Direktvergleich"><Link className="link-arrow" href="/head-to-head">Fahrervergleich öffnen <ArrowRight size={13}/></Link></SectionHead>
    </div></section>
  </>;
}

function StatisticRanking({ title, rows }: { title: string; rows: { position: number; driverId: string; slug: string; name: string; value: string; sampleCount: number; sampleLabel: string }[] }) {
  return <section className="statistics-ranking"><h3>{title}</h3><ol>{rows.map((row) => <li key={row.driverId}><span className="statistics-rank-position">P{row.position}</span><Link href={`/drivers/${row.slug}`}>{row.name}</Link><strong>{row.value}</strong><small>{row.sampleCount} {row.sampleLabel}</small></li>)}</ol></section>;
}

function HeadToHeadPage() {
  const [params, setParams] = useState({ a: "tyler", b: "jonah" });
  const [selectedPaceEventId, setSelectedPaceEventId] = useState("2026-R02");
  const driverA = driverBySlug(params.a) ?? season2026.drivers[0]!;
  const driverB = driverBySlug(params.b) ?? season2026.drivers[1]!;
  const comparison = headToHead2026(driverA.id, driverB.id);
  const championshipDelta = headToHeadPointsDeltaByRound2026(driverA.id, driverB.id);
  const netChampionshipDelta = championshipDelta.reduce((sum, round) => sum + round.delta, 0);
  const sharedLapEvents = season2026.events.filter((event) => event.status === "complete" && event.lapTimes.some((lap) => lap.driverId === driverA.id) && event.lapTimes.some((lap) => lap.driverId === driverB.id));
  const activePaceEventId = sharedLapEvents.some((event) => event.id === selectedPaceEventId) ? selectedPaceEventId : sharedLapEvents[0]?.id;
  const activePaceEvent = sharedLapEvents.find((event) => event.id === activePaceEventId);
  const paceA = activePaceEvent ? lapPaceMetrics2026(activePaceEvent.id, driverA.id) : null;
  const paceB = activePaceEvent ? lapPaceMetrics2026(activePaceEvent.id, driverB.id) : null;
  const stats: [string, number | string, number | string][] = [
    ["Championship points", comparison.a.points, comparison.b.points],
    ["Championship position", `P${comparison.a.position}`, `P${comparison.b.position}`],
    ["Starts", comparison.a.starts, comparison.b.starts],
    ["Wins", comparison.a.wins, comparison.b.wins],
    ["Podiums", comparison.a.podiums, comparison.b.podiums],
    ["Poles", comparison.a.poles, comparison.b.poles],
    ["Fastest laps", comparison.a.fastestLaps, comparison.b.fastestLaps],
  ];
  if (comparison.a.averageFinish !== null && comparison.b.averageFinish !== null) stats.push(["Average finish", comparison.a.averageFinish.toFixed(1), comparison.b.averageFinish.toFixed(1)]);
  if (comparison.a.bestFinish !== null && comparison.b.bestFinish !== null) stats.push(["Best finish", `P${comparison.a.bestFinish}`, `P${comparison.b.bestFinish}`]);
  if (comparison.a.averageQualifying !== null && comparison.b.averageQualifying !== null) stats.push(["Average qualifying", comparison.a.averageQualifying.toFixed(1), comparison.b.averageQualifying.toFixed(1)]);
  const h2hRows = [
    ["Race finish", comparison.records.raceFinish],
    ["Qualifying", comparison.records.qualifying],
    ["Official fastest lap", comparison.records.fastestLap],
    ["Clean race pace", comparison.records.cleanRacePace],
  ] as const;
  return <><PageHero kicker="Direktvergleich · 2026" title="Zwei Fahrer im Vergleich." description="Vergleiche WM-Punkte und wähle ein gemeinsames Rennen für einen fairen Pace-Vergleich."/><section className="section"><div className="wrap"><div className="side-by-side"><DriverSelect side="a" value={driverA.slug} other={driverB.slug} onChange={(value) => setParams((current) => ({ ...current, a: value }))}/><DriverSelect side="b" value={driverB.slug} other={driverA.slug} onChange={(value) => setParams((current) => ({ ...current, b: value }))}/></div><div className="card panel comparison-table"><div className="h2h-record-heading"><span>{driverA.name}</span><b>BILANZ GEMEINSAMER RENNEN</b><span>{driverB.name}</span></div>{h2hRows.map(([label, record]) => <div className="comparison-row h2h-record-row" key={label}><b>{record.a}</b><span>{label}<small>{record.samples} comparable {record.samples === 1 ? "event" : "events"}</small></span><b>{record.b}</b></div>)}</div><div className="championship-swing-line"><span>PUNKTEVERLAUF · MIT SCHNELLSTE-RUNDE-BONUS</span><div>{championshipDelta.map((round) => <b key={round.eventId}>{round.label} · {round.delta > 0 ? `+${round.delta} ${driverA.name}` : round.delta < 0 ? `+${Math.abs(round.delta)} ${driverB.name}` : "Level"}</b>)}</div><strong>NET · {netChampionshipDelta > 0 ? `${netChampionshipDelta} ${driverA.name}` : netChampionshipDelta < 0 ? `${Math.abs(netChampionshipDelta)} ${driverB.name}` : "Level"}</strong></div><div className="card panel comparison-table">{stats.map(([label, a, b]) => <div className="comparison-row" key={label}><b>{a}</b><span>{label}</span><b>{b}</b></div>)}</div>
      <SectionHead eyebrow="Recorded pace · shared events only" title="Same race, same layout"/>{sharedLapEvents.length > 0 && <div className="head-to-head-event-select"><label htmlFor="pace-event-select">Compare event</label><select id="pace-event-select" value={activePaceEvent?.id} onChange={(event) => setSelectedPaceEventId(event.target.value)}>{sharedLapEvents.map((item) => <option value={item.id} key={item.id}>{eventLabel2026(item)} · {layoutName2026(item.layoutId) ?? "Layout unconfirmed"}</option>)}</select>{activePaceEvent&&<span>{activePaceEvent.venue} · {dateLabel(activePaceEvent.date!)}</span>}</div>}
      {paceA&&paceB&&activePaceEvent ? <div className="head-to-head-pace-grid"><div className="card panel comparison-table">{[["Schnellste aufgezeichnete Runde", formatLapTime(paceA.fastestRecordedLapMs), formatLapTime(paceB.fastestRecordedLapMs)], ["Median lap", formatLapTime(paceA.medianLapMs), formatLapTime(paceB.medianLapMs)], ["Bereinigter Rundenschnitt", formatLapTime(paceA.cleanAverageMs), formatLapTime(paceB.cleanAverageMs)], ["Standardabweichung bereinigter Runden", `${(paceA.standardDeviationMs / 1000).toFixed(2)} s`, `${(paceB.standardDeviationMs / 1000).toFixed(2)} s`], ["Recorded laps", paceA.lapCount, paceB.lapCount]].map(([label, a, b]) => <div className="comparison-row" key={String(label)}><b>{a}</b><span>{label}</span><b>{b}</b></div>)}</div><p className="archive-source-note">Pace values use {layoutName2026(activePaceEvent.layoutId) ?? "Layout unconfirmed"} recorded laps only. Outliers are excluded only from clean averages and standard deviation.</p></div> : <div className="empty-state"><strong>Kein gemeinsames Rennen mit Rundendaten.</strong><p>Pace-Vergleiche erscheinen nur für gemeinsame abgeschlossene Rennen mit aufgezeichneten Runden.</p></div>}
      <SectionHead eyebrow="GEMEINSAME RENNEN" title="Rennen für Rennen"/><div className="card panel">{comparison.races.map((race) => <Link className="comparison-round" key={race.eventId} href={`/races/2026/round-${race.round}`} aria-label={`View ${race.label} race details`}><span>{race.round === 4 ? race.label : `ROUND ${String(race.round).padStart(2, "0")}`}</span><b>P{race.positionA}</b><span>{race.winner === "tie" ? "Same classified position" : race.winner === "a" ? `${driverA.name} finished ahead` : `${driverB.name} finished ahead`}</span><b>P{race.positionB}</b></Link>)}{!comparison.races.length&&<p className="team-name">Für diese Fahrer liegt kein gemeinsames abgeschlossenes Rennen vor.</p>}</div><p className="archive-source-note">Pace metrics are compared only within the selected event layout.</p></div></section></>;
}

function DriverSelect({ side, value, other, onChange }: { side: "a" | "b"; value: string; other: string; onChange: (value: string) => void }) {
  const selected = driverBySlug(value)!;
  const stats = getStandings2026().find((driver) => driver.id === selected.id)!;
  return <div className="card versus-card"><div className="eyebrow">Driver {side === "a" ? "one" : "two"}</div><select aria-label={`Choose driver ${side === "a" ? "one" : "two"}`} className="search" value={value} onChange={(event) => onChange(event.target.value)}>{season2026.drivers.map((driver) => <option key={driver.id} value={driver.slug} disabled={driver.slug === other}>{driver.name}</option>)}</select><div className="versus-name">{selected.name}</div><p className="team-name">P{stats.position} · {stats.points} points</p></div>;
}

function AchievementsPage() {
  const rows = getStandings2026();
  const achieved = [
    { name: "Race winner", detail: "Official classified race win", drivers: rows.filter((driver) => driver.wins > 0).map((driver) => driver.name) },
    { name: "Podium finisher", detail: "One or more top-three race finishes", drivers: rows.filter((driver) => driver.podiums > 0).map((driver) => `${driver.name} · ${driver.podiums}`) },
    { name: "Pole position", detail: "Top qualifying position in a confirmed session", drivers: rows.filter((driver) => driver.poles > 0).map((driver) => driver.name) },
    { name: "Fastest lap", detail: "Official event fastest lap", drivers: rows.filter((driver) => driver.fastestLaps > 0).map((driver) => `${driver.name} · ${driver.fastestLaps}`) },
  ].filter((item) => item.drivers.length > 0);
  return <><PageHero kicker="Achievements · 2026" title="Earned on track." description="Milestones shown here are supported by confirmed results and championship data."/><section className="section"><div className="wrap"><div className="badge-grid achievement-grid">{achieved.map((item) => <article className="card achievement is-earned" key={item.name}><div className="medal"><Medal size={16}/></div><h3>{item.name}</h3><p>{item.detail}</p><strong>{item.drivers.join(" · ")}</strong></article>)}</div><Link className="link-arrow" href="/statistics">Back to statistics <ArrowRight size={13}/></Link></div></section></>;
}

function RegulationsPage() {
  const [query, setQuery] = useState("");
  const confirmed = [
    { title: "WM-Punkte", text: "P1 bis P10 erhalten 25, 18, 15, 12, 10, 8, 6, 4, 2 und 1 Punkt. Die offizielle schnellste Runde bringt einen Bonuspunkt, wenn der Fahrer unter den ersten zehn klassifiziert ist." },
    { title: "Wertung", text: "Die Fahrermeisterschaft verwendet bestätigte Rennklassifikationen. Bei Punktgleichheit teilen sich Fahrer bis zur Bestätigung einer Tie-Break-Regel den WM-Platz." },
    { title: "Rennformat 2026", text: "Runde 1: HOT 25 · Daytona Essen Bahn 2, In & Outdoor. Runde 2: HOT 30 · Bahn 1, Indoor. Runde 3: HOT 25 · Bahn 2. Runde 4: DTM 20 · Bahn 2, zwei separat gewertete Rennen (R4.1 und R4.2) mit jeweils voller Punktevergabe." },
    { title: "Gastfahrer", text: "Fahren Gäste mit, zählt für die WM-Punkte die Reihenfolge der RKS-Fahrer. Gäste werden übersprungen und erhalten keine Punkte." },
    { title: "Kalender", text: "Alle vier Veranstaltungen der Saison 2026 sind abgeschlossen." },
  ];
  const undefinedRules = [
    { title: "Entscheidung bei Punktgleichheit", text: "Ein Tie-Break-Verfahren wurde nicht bestätigt. Fahrer mit gleicher Punktzahl teilen sich daher vorerst den WM-Platz." },
    { title: "Proteste und Rennleitung", text: "Fristen, Einreichung, Nachweise und Strafverfahren sind in den bestätigten 2026-Informationen nicht veröffentlicht." },
  ];
  const matches = (item: { title: string; text: string }) => `${item.title} ${item.text}`.toLowerCase().includes(query.trim().toLowerCase());
  const shownBestätigt = confirmed.filter(matches);
  const shownUndefined = undefinedRules.filter(matches);
  return <><PageHero kicker="Regulations · 2026" title="Sportliche Regeln" description="Bestätigte Regeln für 2026. Offene Punkte sind separat gekennzeichnet."/><section className="section"><div className="wrap"><div className="row-between regulations-toolbar"><label className="search regulation-search"><Search size={14}/><input aria-label="Reglement durchsuchen" placeholder="2026-Informationen suchen" value={query} onChange={(event) => setQuery(event.target.value)}/></label><span className="badge">2026 · ERSTE SAISON</span></div><div className="reg-section"><nav className="reg-nav" aria-label="Regelabschnitte">{shownBestätigt.length > 0 && <a href="#confirmed">Bestätigt</a>}{shownUndefined.length > 0 && <a href="#not-defined">Noch offen</a>}</nav><div className="reg-content">{shownBestätigt.length > 0 && <section id="confirmed" className="regulation-group"><SectionHead eyebrow="BESTÄTIGTE SAISONREGELN" title="Bestätigt"/>{shownBestätigt.map((topic) => <article key={topic.title} className="reg-article"><h2>{topic.title}</h2><p>{topic.text}</p>{topic.title === "Championship points"&&<div className="points-scale">{season2026.pointsByPosition.map((points, index) => <div key={index}><span>P{index + 1}</span><b>{points}</b></div>)}</div>}</article>)}</section>}{shownUndefined.length > 0 && <section id="not-defined" className="regulation-group"><SectionHead eyebrow="KEINE BESTÄTIGTE REGEL" title="Noch offen"/>{shownUndefined.map((topic) => <article key={topic.title} className="reg-article"><h2>{topic.title}</h2><p>{topic.text}</p></article>)}</section>}{!shownBestätigt.length&&!shownUndefined.length&&<div className="empty-state"><strong>Keine 2026-Information gefunden für “{query}”.</strong><button type="button" className="btn" onClick={() => setQuery("")}>Suche löschen</button></div>}<div className="reg-history"><span className="eyebrow">VERSION HISTORY</span><div><b>2026 · Inaugural season</b><span>Aktuell veröffentlichte sportliche Informationen</span></div></div></div></div></div></section></>;
}

function NotFoundPage() {
  return <PageHero kicker="RKS" title="Diese Seite gibt es nicht." description="Die gesuchte Seite ist nicht im RKS-Archiv 2026." action={<Link className="btn btn-primary" href="/">Zur Startseite <ArrowRight size={14}/></Link>}/>;
}

function SeasonNotPublished({ year }: { year: number }) {
  return <section className="season-pending"><div className="wrap"><div className="eyebrow">RKS · SEASON {year}</div><h1>Neue Saison.<br/><span>Gleiches Feld.</span></h1><p>The {year} championship is not published yet. Its rules and event results remain separate from the 2026 inaugural season.</p><span className="badge">SAISONINFORMATIONEN AUSSTEHEND</span></div></section>;
}

export function RksPage({ segments = [] }: { segments?: string[] }) {
  const [section, ...rest] = segments;
  const { season } = useSeason();
  let page: React.ReactNode;
  let title = "RKS – Regionalkartserie";
  if (!section) { page = <HomePage/>; title = "Official championship home"; }
  else if (section === "championship") { page = <ChampionshipPage/>; title = "2026 championship standings"; }
  else if (section === "drivers" && !rest.length) { page = <DriversPage/>; title = "Meet the 2026 drivers"; }
  else if (section === "drivers" && rest[0]) { page = <DriverProfile slug={rest[0]}/>; title = `${getDriver(rest[0])?.name ?? "Driver"} · RKS 2026`; }
  else if (section === "teams") { page = <TeamsPage/>; title = "2026 · no team championship"; }
  else if (section === "races") { const year = rest[0]; const match = rest[1]?.match(/^round-(\d)$/); const round = match ? Number(match[1]) : null; page = year === "2026" && round ? <CompletedOrUpcomingRound round={round}/> : year && year !== "2026" ? <SeasonNotPublished year={Number(year)}/> : <RacesPage/>; title = round ? `Round ${round} · RKS 2026` : "RKS 2026 races"; }
  else if (section === "replays") { page = <ReplaysPage/>; title = "RKS 2026 replays"; }
  else if (section === "calendar") { page = <CalendarPage eventSlug={rest[0]}/>; title = rest[0] ? `Round ${rest[0].replace("round-", "")} · RKS 2026` : "RKS 2026 races"; }
  else if (section === "racehub") { const match = rest[0]?.match(/^round-(\d)$/); page = match ? <CompletedOrUpcomingRound round={Number(match[1])}/> : <RacesPage/>; title = match ? `Round ${match[1]} · RKS 2026` : "RKS 2026 races"; }
  else if (section === "race-center") { page = <RacesPage/>; title = "RKS 2026 races"; }
  else if (section === "statistics") { page = <StatisticsPage/>; title = "2026 championship statistics"; }
  else if (section === "head-to-head") { page = <HeadToHeadPage/>; title = "Driver head to head · 2026"; }
  else if (section === "achievements") { page = <AchievementsPage/>; title = "2026 driver achievements"; }
  else if (section === "media") { page = <NotFoundPage/>; title = "Page not found"; }
  else if (section === "regulations") { page = <RegulationsPage/>; title = "Bestätigt 2026 sporting information"; }
  else if (section === "admin") { page = <AdminPanel/>; title = "RKS administration"; }
  else { page = <NotFoundPage/>; title = "Page not found"; }
  const isRound3 = season === 2026 && ((section === "races" && rest[0] === "2026" && rest[1] === "round-3") || (section === "calendar" && rest[0] === "round-3"));
  const round3StructuredData = { "@context": "https://schema.org", "@type": "SportsEvent", name: "RKS 2026 · Round 3 · Daytona Kart Center Essen · Bahn 2", startDate: round3Event.date, eventStatus: "https://schema.org/EventCompleted", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode", location: { "@type": "Place", name: "Daytona Kart Center Essen · Bahn 2", address: { "@type": "PostalAddress", addressLocality: "Essen", addressCountry: "DE" } }, url: "https://rks-racing.de/races/2026/round-3" };
  return <><title>{title} | RKS</title>{isRound3&&<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(round3StructuredData).replace(/</g, "\\u003c") }}></script>}{season === 2026 || section === "admin" ? page : <SeasonNotPublished year={season}/>}</>;
}
