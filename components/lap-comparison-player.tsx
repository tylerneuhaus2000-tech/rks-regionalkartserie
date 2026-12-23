"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Link2, Maximize, Minimize, Pause, Play, Repeat, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import { lapsOfRace, onboardClock, type OnboardVideo } from "@/data/2026/onboards";
import { formatLapTime } from "@/data/2026/selectors";

type Camera = "tyler" | "jonah";
type Audio = Camera | "mute";
type Lap = OnboardVideo["laps"][number];
const cameras: Camera[] = ["tyler", "jonah"];
const names: Record<Camera, string> = { tyler: "Tyler", jonah: "Jonah" };
export const lapComparisonVideoTime = (lap: Lap, relativeSeconds: number) => Math.min(lap.videoEndSeconds, lap.videoStartSeconds + Math.max(0, relativeSeconds));

export function LapComparisonPlayer({ videos, initial }: { videos: Record<Camera, OnboardVideo>; initial: { race: number; tyler: number; jonah: number } }) {
  const round = videos.tyler.round;
  const races = videos.tyler.laps.flatMap((lap, index, all) => lap.race && lap.race.eventId !== all[index - 1]?.race?.eventId ? [lap.race] : []);
  const [raceId, setRaceId] = useState<string | undefined>(races[initial.race]?.eventId);
  const laps = { tyler: lapsOfRace(videos.tyler, raceId), jonah: lapsOfRace(videos.jonah, raceId) };
  const nodes = useRef<Record<Camera, HTMLVideoElement | null>>({ tyler: null, jonah: null });
  const stage = useRef<HTMLDivElement>(null);
  const relativeRef = useRef(0);
  const playingRef = useRef(false);
  const speedRef = useRef(1);
  const [lapNumbers, setLapNumbers] = useState<Record<Camera, number>>(() => ({ tyler: laps.tyler.some(lap => lap.lapNumber === initial.tyler) ? initial.tyler : 1, jonah: laps.jonah.some(lap => lap.lapNumber === initial.jonah) ? initial.jonah : 1 }));
  const [loop, setLoop] = useState(false);
  const loopRef = useRef(false);
  const [notice, setNotice] = useState("");
  const [relative, setRelative] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [audio, setAudio] = useState<Audio>("tyler");
  const [full, setFull] = useState(false);
  const [error, setError] = useState("");
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimer = useRef<number | null>(null);
  const selected = { tyler: laps.tyler.find(lap => lap.lapNumber === lapNumbers.tyler)!, jonah: laps.jonah.find(lap => lap.lapNumber === lapNumbers.jonah)! };
  const duration = Math.max(...cameras.map(camera => selected[camera].recordedLapTimeMs / 1000));
  const selectedRef = useRef(selected);
  const durationRef = useRef(duration);
  useLayoutEffect(() => { selectedRef.current = selected; durationRef.current = duration; });

  const pause = useCallback(() => {
    playingRef.current = false;
    cameras.forEach(camera => nodes.current[camera]?.pause());
    setPlaying(false);
  }, []);
  const seek = useCallback((seconds: number) => {
    const next = Math.max(0, Math.min(durationRef.current, seconds));
    relativeRef.current = next;
    setRelative(next);
    cameras.forEach(camera => {
      const node = nodes.current[camera];
      if (!node || node.readyState < 1) return;
      node.currentTime = lapComparisonVideoTime(selectedRef.current[camera], next);
      if (next >= selectedRef.current[camera].recordedLapTimeMs / 1000) node.pause();
    });
    if (next >= durationRef.current && !loopRef.current) pause();
  }, [pause]);
  const play = useCallback(async () => {
    if (relativeRef.current >= durationRef.current - 0.02) seek(0);
    playingRef.current = true;
    setPlaying(true);
    try {
      await Promise.all(cameras.map(async camera => {
        const node = nodes.current[camera];
        if (!node || relativeRef.current >= selectedRef.current[camera].recordedLapTimeMs / 1000) return;
        node.playbackRate = speedRef.current;
        node.currentTime = lapComparisonVideoTime(selectedRef.current[camera], relativeRef.current);
        await node.play();
      }));
      setError("");
    } catch (reason) {
      // Expected when one camera is held back while the other loads.
      if (!(reason instanceof DOMException && reason.name === "AbortError")) {
        pause();
        setError("Wiedergabe nicht möglich. Bitte Verbindung prüfen und erneut starten.");
      }
    }
  }, [pause, seek, setError]);
  const toggle = useCallback(() => { if (playingRef.current) pause(); else void play(); }, [pause, play]);
  const chooseLaps = (numbers: Record<Camera, number>, race = raceId) => {
    pause();
    setNotice("");
    setRaceId(race);
    setLapNumbers(numbers);
    relativeRef.current = 0;
    setRelative(0);
  };
  useEffect(() => { seek(0); }, [lapNumbers, raceId, seek]);
  useEffect(() => {
    cameras.forEach(camera => { const node = nodes.current[camera]; if (node) node.muted = audio !== camera; });
  }, [audio]);
  useEffect(() => {
    const onFull = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", onFull);
    return () => document.removeEventListener("fullscreenchange", onFull);
  }, []);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      const laps = selectedRef.current;
      const active = cameras.filter(camera => relativeRef.current < laps[camera].recordedLapTimeMs / 1000 - 0.02);
      // If one camera has to load, the other waits, so both stay at the same lap time.
      const activeNodes = active.flatMap(camera => nodes.current[camera] ?? []);
      if (activeNodes.some(node => node.readyState < 3 && !node.error)) { activeNodes.forEach(node => { if (node.readyState >= 3 && !node.paused) node.pause(); }); return; }
      activeNodes.forEach(node => { if (node.paused && playingRef.current) void node.play().catch(() => {}); });
      const master = active.map(camera => nodes.current[camera]).find(node => node && !node.paused && node.readyState >= 2);
      if (!master) return;
      const masterCamera = nodes.current.tyler === master ? "tyler" : "jonah";
      const elapsed = Math.min(durationRef.current, Math.max(0, master.currentTime - laps[masterCamera].videoStartSeconds));
      relativeRef.current = elapsed;
      setRelative(elapsed);
      for (const camera of cameras) {
        const node = nodes.current[camera];
        if (!node || node.readyState < 1) continue;
        const lapDuration = laps[camera].recordedLapTimeMs / 1000;
        if (elapsed >= lapDuration - 0.02) {
          node.pause();
          node.currentTime = laps[camera].videoEndSeconds;
        } else if (node !== master && node.readyState >= 2) {
          const drift = node.currentTime - laps[camera].videoStartSeconds - elapsed;
          if (Math.abs(drift) > 0.6) node.currentTime = lapComparisonVideoTime(laps[camera], elapsed);
          else node.playbackRate = speedRef.current * (Math.abs(drift) > 0.12 ? (drift > 0 ? 0.97 : 1.03) : 1);
          if (node.paused && playingRef.current) void node.play().catch(() => {});
        }
      }
      if (elapsed >= durationRef.current - 0.02) { if (loopRef.current) { seek(0); void play(); } else pause(); }
    }, 200);
    return () => window.clearInterval(timer);
  }, [playing, pause, play, seek]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement)?.closest?.("input,select,textarea,button,a,[contenteditable=true]") || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const bounds = stage.current?.getBoundingClientRect();
      if (document.fullscreenElement !== stage.current && (!bounds || bounds.bottom <= 0 || bounds.top >= window.innerHeight)) return;
      if (event.code === "Space" && !event.repeat) { event.preventDefault(); event.stopPropagation(); toggle(); }
      else if (event.code === "ArrowLeft" || event.code === "ArrowRight") { event.preventDefault(); event.stopPropagation(); seek(relativeRef.current + (event.code === "ArrowRight" ? 5 : -5)); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [seek, toggle]);
  useEffect(() => () => { pause(); if (hideTimer.current !== null) window.clearTimeout(hideTimer.current); }, [pause]);
  const reveal = () => {
    setControlsVisible(true);
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
    if (playingRef.current) hideTimer.current = window.setTimeout(() => setControlsVisible(false), 2800);
  };
  const fullscreen = async () => {
    try { if (document.fullscreenElement === stage.current) await document.exitFullscreen(); else await stage.current?.requestFullscreen({ navigationUI: "hide" }); }
    catch { setError("Vollbild ist in diesem Browser nicht verfügbar."); }
  };
  const fastest = (camera: Camera) => laps[camera].reduce((best, lap) => lap.recordedLapTimeMs < best.recordedLapTimeMs ? lap : best).lapNumber;
  const canStep = (direction: number) => cameras.every(camera => laps[camera].some(lap => lap.lapNumber === lapNumbers[camera] + direction));
  const step = (direction: number) => chooseLaps({ tyler: lapNumbers.tyler + direction, jonah: lapNumbers.jonah + direction });
  const copyLink = async () => {
    const url = new URL(window.location.pathname, window.location.origin);
    url.searchParams.set("onboard", "split");
    if (races.length) url.searchParams.set("race", raceId === races[1]?.eventId ? "2" : "1");
    url.searchParams.set("compare", `${lapNumbers.tyler}-${lapNumbers.jonah}`);
    url.hash = "onboard";
    try { await navigator.clipboard.writeText(url.href); setNotice("Link kopiert"); } catch { setNotice(url.href); }
  };
  const differenceMs = selected.jonah.recordedLapTimeMs - selected.tyler.recordedLapTimeMs;

  return <div className="lap-compare">
    <div className="lap-compare-intro"><div><span className="eyebrow">ROUND {String(round).padStart(2, "0")} · MULTICAM</span><h3>Rundenvergleich</h3><p>Wähle je eine Runde. Beide Aufnahmen starten bei Vergleichszeit 0:00 an ihrer jeweiligen Start/Ziel-Marke.</p></div><span className="lap-compare-delta">{differenceMs === 0 ? "GLEICHE RUNDENZEIT" : `${differenceMs > 0 ? "TYLER" : "JONAH"} ${formatLapTime(Math.abs(differenceMs))} SCHNELLER`}<small>OFFIZIELLE RUNDENZEITEN</small></span></div>
    {races.length > 1 && <div className="multicam-lap-source onboard-race-source" role="group" aria-label="Rennen">{races.map(race => <button key={race.eventId} aria-pressed={raceId === race.eventId} onClick={() => chooseLaps({ tyler: 1, jonah: 1 }, race.eventId)}>{race.label}</button>)}</div>}
    <div className="lap-compare-selectors">{cameras.map(camera => <label key={camera}><span>{names[camera].toUpperCase()} · KART {videos[camera].kartNumber}</span><select value={lapNumbers[camera]} onChange={event => chooseLaps({ ...lapNumbers, [camera]: Number(event.target.value) })}>{laps[camera].map(lap => <option key={lap.lapNumber} value={lap.lapNumber}>Runde {lap.lapNumber.toString().padStart(2,"0")} · {formatLapTime(lap.recordedLapTimeMs)}</option>)}</select></label>)}</div>
    <div className={`lap-compare-stage ${playing && !controlsVisible ? "controls-hidden" : ""}`} ref={stage} onPointerMove={reveal} onPointerDown={reveal}>
      <div className="lap-compare-panes">{cameras.map(camera => <div key={camera} className="lap-compare-pane" onClick={toggle}><video ref={node => { nodes.current[camera] = node; }} src={videos[camera].source.playbackUrl ?? undefined} poster={videos[camera].poster} preload="metadata" playsInline muted={audio !== camera} aria-label={`${names[camera]} Runde ${lapNumbers[camera]} Onboard`} onLoadedMetadata={event => { event.currentTarget.currentTime = lapComparisonVideoTime(selectedRef.current[camera], relativeRef.current); event.currentTarget.playbackRate = speedRef.current; }} onError={() => setError(`${names[camera]}-Video konnte nicht geladen werden.`)}/><div className="lap-compare-badge"><strong>{names[camera].toUpperCase()} · LAP {lapNumbers[camera]}</strong><span>{formatLapTime(selected[camera].recordedLapTimeMs)} · OFFIZIELL</span></div>{relative >= selected[camera].recordedLapTimeMs / 1000 - 0.02 && <span className="lap-compare-finish">ZIEL</span>}</div>)}</div>
      <div className="lap-compare-controls" onClick={event => event.stopPropagation()}><input type="range" min="0" max={duration} step="0.01" value={Math.min(relative,duration)} style={{ "--onboard-progress": `${relative / duration * 100}%` } as CSSProperties} onChange={event => seek(Number(event.target.value))} aria-label="Gemeinsame Rundenzeit"/><div className="lap-compare-toolbar"><button onClick={toggle} aria-label={playing ? "Pause" : "Play"}>{playing ? <Pause size={19} fill="currentColor"/> : <Play size={19} fill="currentColor"/>}</button><span>{onboardClock(relative)} / {onboardClock(duration)}</span><span className="lap-compare-spacer"/><button onClick={() => setAudio(audio === "mute" ? "tyler" : "mute")} aria-label={audio === "mute" ? "Ton einschalten" : "Stumm schalten"}>{audio === "mute" ? <VolumeX size={19}/> : <Volume2 size={19}/>}</button><select aria-label="Tonquelle" value={audio} onChange={event => setAudio(event.target.value as Audio)}><option value="tyler">Tyler Ton</option><option value="jonah">Jonah Ton</option><option value="mute">Stumm</option></select><select aria-label="Wiedergabegeschwindigkeit" value={speed} onChange={event => { const next = Number(event.target.value); speedRef.current = next; setSpeed(next); cameras.forEach(camera => { if (nodes.current[camera]) nodes.current[camera]!.playbackRate = next; }); }}>{[0.5,0.75,1,1.25,1.5,2].map(value => <option key={value} value={value}>{value}×</option>)}</select><button onClick={() => void fullscreen()} aria-label={full ? "Vollbild verlassen" : "Vollbild"}>{full ? <Minimize size={19}/> : <Maximize size={19}/>}</button></div></div>
    </div>
    <div className="multicam-tools" role="group" aria-label="Rundenwerkzeuge">
      <button onClick={() => chooseLaps({ tyler: fastest("tyler"), jonah: fastest("jonah") })}>Schnellste gegen schnellste</button>
      <button disabled={!canStep(-1)} onClick={() => step(-1)}><SkipBack size={15}/>Runde zurück</button>
      <button disabled={!canStep(1)} onClick={() => step(1)}><SkipForward size={15}/>Nächste Runde</button>
      <button aria-pressed={loop} onClick={() => { loopRef.current = !loop; setLoop(!loop); }}><Repeat size={15}/>Wiederholen</button>
      <button onClick={() => void copyLink()}><Link2 size={15}/>Link kopieren</button>
      <p className="multicam-gap" role="status">{notice}</p>
    </div>
    {error && <p className="onboard-error" role="alert">{error}</p>}
    <p className="onboard-note">{round === 4 ? "Die Rundenmarken beider Kameras passen auf etwa eine Zehntelsekunde zueinander; die Rundenzeiten sind offiziell. Die kürzere Runde bleibt am Ziel stehen, während die längere weiterläuft." : "Die Start/Ziel-Marken sind auf ganze Videosekunden bestätigt bzw. geschätzt. Deshalb ist die Bildposition nur ungefähr synchron; die Rundenzeiten sind offiziell. Die kürzere Runde bleibt am Ziel stehen, während die längere weiterläuft."}</p>
  </div>;
}
