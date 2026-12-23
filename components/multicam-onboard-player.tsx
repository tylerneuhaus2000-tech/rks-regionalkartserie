"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "@/components/site-link";
import { OnboardDraw } from "@/components/onboard-draw";
import { Maximize, Minimize, Pause, Play, RectangleHorizontal, Pencil, Repeat, SkipBack, SkipForward, Swords, Link2, Volume2, VolumeX } from "lucide-react";
import { lapsOfRace, onboardClock, onboardMoment, parseMultiCamLink, playbackDriftCorrection, type MultiCamMode, type OnboardVideo } from "@/data/2026/onboards";
import { season2026 } from "@/data/2026/season";
import { gapBetween2026 } from "@/data/2026/race-insights";
import { formatLapTime } from "@/data/2026/selectors";

type Camera = "tyler" | "jonah";
type AudioSource = Camera | "mute";
/** Two laps started at the same moment. Times are on the shared clock, which is Tyler's. */
type Duel = { eventId?: string; tyler: number; jonah: number; start: number; end: number; offset: number };
type MobileVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
const cameraOf = (video: OnboardVideo): Camera => video.driverId === "DRV_JONAH" ? "jonah" : "tyler";
const names: Record<Camera, string> = { tyler: "Tyler", jonah: "Jonah" };

export function MultiCamOnboardPlayer({ videos }: { videos: OnboardVideo[] }) {
  const byCamera = { tyler: videos.find(video => cameraOf(video) === "tyler")!, jonah: videos.find(video => cameraOf(video) === "jonah")! };
  const elements = useRef<Record<Camera, MobileVideo | null>>({ tyler: null, jonah: null });
  const stage = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);
  const sharedCurrentTime = useRef(0);
  const desiredPlaying = useRef(false);
  const pending = useRef<Record<Camera, number | null>>({ tyler: null, jonah: null });
  /** Added to the shared clock for Jonah while a lap duel is running, otherwise 0. */
  const jonahOffset = useRef(0);
  const shortcut = useRef<(key: string) => boolean>(() => false);
  const loopRange = useRef<{ start: number; end: number } | null>(null);
  const [duel, setDuel] = useState<Duel | null>(null);
  const [loop, setLoop] = useState(false);
  const [notice, setNotice] = useState("");
  const controlsTimer = useRef<number | null>(null);
  const [mode, setMode] = useState<MultiCamMode>("tyler");
  const modeRef = useRef<MultiCamMode>("tyler");
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [audio, setAudio] = useState<AudioSource>("tyler");
  const audioRef = useRef<AudioSource>("tyler");
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef(1);
  const [volume, setVolume] = useState(1);
  const [lapCamera, setLapCamera] = useState<Camera>("tyler");
  const [theater, setTheater] = useState(false);
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [buffering, setBuffering] = useState(false);
  const [error, setError] = useState("");
  const [drawing, setDrawing] = useState(false);
  const duration = Math.max(...videos.map(video => video.duration));
  const activeCameras: Camera[] = mode === "split" ? ["tyler", "jonah"] : [mode];
  const cameraTime = (camera: Camera) => time + (camera === "jonah" ? duel?.offset ?? 0 : 0);
  const activeLap = onboardMoment(byCamera[lapCamera], cameraTime(lapCamera)).lap;
  const round = videos[0]!.round;
  const roundLabel = `ROUND ${String(round).padStart(2, "0")}`;
  const races = videos[0]!.laps.flatMap((lap, index, laps) => lap.race && lap.race.eventId !== laps[index - 1]?.race?.eventId ? [lap.race] : []);
  const [pickedRace, setPickedRace] = useState<string | undefined>(races[0]?.eventId);
  const lapRace = activeLap?.race?.eventId ?? pickedRace;
  const displayedLaps = lapsOfRace(byCamera[lapCamera], lapRace);
  const finishes = (camera: Camera) => (byCamera[camera].eventIds ?? [byCamera[camera].eventId]).map(id => { const row = season2026.events.find(event => event.id === id)?.results.find(result => result.driverId === byCamera[camera].driverId); return row ? `P${row.position}` : "—"; }).join(" + ");

  const applyAudio = useCallback((source: AudioSource, gain: number) => {
    for (const camera of ["tyler", "jonah"] as const) {
      const node = elements.current[camera];
      if (node) { node.muted = source !== camera; node.volume = gain; }
    }
  }, []);
  const syncTime = useCallback((seconds: number) => {
    const next = Math.max(0, Math.min(duration, seconds));
    sharedCurrentTime.current = next;
    setTime(next);
    for (const camera of ["tyler", "jonah"] as const) {
      const node = elements.current[camera];
      const target = next + (camera === "jonah" ? jonahOffset.current : 0);
      if (node && node.readyState >= 1 && target < node.duration) {
        if (Math.abs(node.currentTime - target) > 0.03) node.currentTime = target;
        pending.current[camera] = null;
      } else pending.current[camera] = target;
    }
  }, [duration]);
  const writeLink = useCallback((nextMode: MultiCamMode, nextTime?: number) => {
    const url = new URL(window.location.href);
    url.searchParams.set("onboard", nextMode);
    url.searchParams.delete("duel");
    if (nextTime !== undefined) { url.searchParams.delete("lap"); url.searchParams.set("t", String(nextTime)); }
    url.hash = "onboard";
    window.history.replaceState(window.history.state, "", url);
  }, []);
  const playActive = useCallback(async (nextMode: MultiCamMode = modeRef.current) => {
    const cameras: Camera[] = nextMode === "split" ? ["tyler", "jonah"] : [nextMode];
    if (audioRef.current !== "mute" && !cameras.includes(audioRef.current)) cameras.push(audioRef.current);
    desiredPlaying.current = true;
    setPlaying(true);
    try {
      await Promise.all(cameras.map(async camera => {
        const node = elements.current[camera];
        if (!node) return;
        const target = sharedCurrentTime.current + (camera === "jonah" ? jonahOffset.current : 0);
        if (node.readyState >= 1 && target < node.duration && Math.abs(node.currentTime - target) > 0.15) node.currentTime = target;
        node.playbackRate = speedRef.current;
        await node.play();
      }));
      setError("");
    } catch (reason) {
      // pause() during a pending play() is expected while one camera waits for the other.
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      desiredPlaying.current = false;
      for (const camera of cameras) elements.current[camera]?.pause();
      setPlaying(false);
      setError("Playback could not start. Try Play again or check your connection.");
    }
  }, []);
  const pauseAll = useCallback(() => {
    desiredPlaying.current = false;
    for (const camera of ["tyler", "jonah"] as const) elements.current[camera]?.pause();
    setPlaying(false);
  }, []);
  /** Split screen: if one camera has to load, the other waits, so both stay on the same moment. */
  const holdForBuffering = useCallback(() => {
    const cameras: Camera[] = modeRef.current === "split" ? ["tyler", "jonah"] : [modeRef.current];
    const nodes = cameras.flatMap(camera => elements.current[camera] ?? []);
    const waiting = nodes.some(node => node.readyState < 3 && !node.ended && !node.error);
    setBuffering(waiting && desiredPlaying.current);
    if (!desiredPlaying.current || nodes.length < 2) return;
    if (waiting) { for (const node of nodes) if (node.readyState >= 3 && !node.paused) node.pause(); }
    else if (nodes.some(node => node.paused && !node.ended)) void playActive();
  }, [playActive]);
  const toggle = useCallback(() => { if (drawing) return; if (desiredPlaying.current) pauseAll(); else void playActive(); }, [drawing, pauseAll, playActive]);
  const changeMode = useCallback((next: MultiCamMode) => {
    if (drawing) return;
    if (next === modeRef.current) return;
    const wasPlaying = desiredPlaying.current;
    const oldMaster: Camera = modeRef.current === "jonah" ? "jonah" : "tyler";
    const oldNode = elements.current[oldMaster];
    if (oldNode && oldNode.readyState >= 1) sharedCurrentTime.current = oldNode.currentTime;
    setTime(sharedCurrentTime.current);
    jonahOffset.current = 0;
    setDuel(null);
    modeRef.current = next;
    setMode(next);
    if (next !== "split") setLapCamera(next);
    for (const camera of ["tyler", "jonah"] as const) {
      const node = elements.current[camera];
      if (!node) continue;
      if (node.readyState >= 1 && sharedCurrentTime.current < node.duration && Math.abs(node.currentTime - sharedCurrentTime.current) > 0.03) node.currentTime = sharedCurrentTime.current;
      if (next !== "split" && camera !== next && camera !== audioRef.current) node.pause();
    }
    writeLink(next);
    if (wasPlaying) void playActive(next);
  }, [drawing, playActive, writeLink]);
  /** Leaves the duel and puts both cameras back on the same moment. */
  const endDuel = useCallback(() => {
    if (jonahOffset.current === 0) { setDuel(null); return; }
    jonahOffset.current = 0;
    loopRange.current = null;
    setLoop(false);
    setDuel(null);
    syncTime(sharedCurrentTime.current);
  }, [syncTime]);
  const startDuel = (eventId: string | undefined, tylerLap: number, jonahLap: number) => {
    if (drawing) return;
    const a = lapsOfRace(byCamera.tyler, eventId).find(lap => lap.lapNumber === tylerLap);
    const b = lapsOfRace(byCamera.jonah, eventId).find(lap => lap.lapNumber === jonahLap);
    if (!a || !b) return;
    const next: Duel = { eventId, tyler: tylerLap, jonah: jonahLap, start: a.videoStartSeconds, offset: b.videoStartSeconds - a.videoStartSeconds, end: a.videoStartSeconds + Math.max(a.recordedLapTimeMs, b.recordedLapTimeMs) / 1000 };
    jonahOffset.current = next.offset;
    if (loop) loopRange.current = next;
    setDuel(next);
    setNotice("");
    modeRef.current = "split";
    setMode("split");
    syncTime(next.start);
    if (desiredPlaying.current) void playActive("split");
  };
  const seek = (seconds: number) => {
    if (drawing) return;
    jonahOffset.current = 0;
    setDuel(null);
    if (loopRange.current) {
      const lap = onboardMoment(byCamera[lapCamera], seconds).lap;
      loopRange.current = lap ? { start: lap.videoStartSeconds, end: lap.videoEndSeconds } : null;
      if (!lap) setLoop(false);
    }
    syncTime(seconds);
    writeLink(modeRef.current, seconds);
  };
  const seekWithin = (seconds: number) => { if (duel && seconds >= duel.start && seconds <= duel.end) syncTime(seconds); else seek(seconds); };
  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (controlsTimer.current !== null) window.clearTimeout(controlsTimer.current);
    if (desiredPlaying.current) controlsTimer.current = window.setTimeout(() => setControlsVisible(false), 2800);
  }, []);
  const fullscreen = useCallback(async () => {
    const node = stage.current;
    if (!node) return;
    try { if (document.fullscreenElement === node) await document.exitFullscreen(); else await node.requestFullscreen({ navigationUI: "hide" }); }
    catch { try { elements.current[modeRef.current === "jonah" ? "jonah" : "tyler"]?.webkitEnterFullscreen?.(); } catch { setError("Fullscreen is unavailable in this browser."); } }
  }, []);

  useEffect(() => {
    const readLink = () => {
      const link = parseMultiCamLink(window.location.search, videos);
      modeRef.current = link.mode;
      setMode(link.mode);
      setLapCamera(link.mode === "jonah" ? "jonah" : "tyler");
      const params = new URLSearchParams(window.location.search);
      const linkedDuel = /^(\d+)-(\d+)$/.exec(params.get("duel") ?? "");
      if (linkedDuel) startDuel(races.length ? races[params.get("race") === "2" ? 1 : 0]?.eventId : undefined, Number(linkedDuel[1]), Number(linkedDuel[2]));
      else if (link.time !== null) syncTime(link.time);
      else syncTime(0);
      if (window.location.hash === "#onboard" || new URLSearchParams(window.location.search).has("onboard")) window.requestAnimationFrame(() => section.current?.scrollIntoView({ block: "start", behavior: "instant" }));
    };
    const timer = window.setTimeout(readLink, 0);
    window.addEventListener("popstate", readLink);
    return () => { window.clearTimeout(timer); window.removeEventListener("popstate", readLink); };
    // Read URL state once on mount and when browser history changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    audioRef.current = audio;
    applyAudio(audio, volume);
    if (desiredPlaying.current) {
      for (const camera of ["tyler", "jonah"] as const) if (modeRef.current !== "split" && camera !== modeRef.current && camera !== audio) elements.current[camera]?.pause();
      void playActive();
    }
  }, [audio, volume, applyAudio, playActive]);
  useEffect(() => { document.body.classList.toggle("onboard-theater", theater); return () => document.body.classList.remove("onboard-theater"); }, [theater]);
  useEffect(() => {
    const update = () => { setFullscreenActive(document.fullscreenElement === stage.current); revealControls(); };
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, [revealControls]);
  useEffect(() => {
    if (!playing || buffering) return;
    const timer = window.setTimeout(() => setControlsVisible(false), 2800);
    return () => window.clearTimeout(timer);
  }, [playing, buffering, fullscreenActive]);
  useEffect(() => {
    if (!playing) return;
    const nodes = elements.current;
    const timer = window.setInterval(() => {
      holdForBuffering();
      const masterCamera: Camera = mode === "jonah" ? "jonah" : "tyler";
      const followerCamera: Camera = masterCamera === "tyler" ? "jonah" : "tyler";
      const master = elements.current[masterCamera];
      const follower = elements.current[followerCamera];
      if (!master || !follower || master.readyState < 2 || follower.readyState < 2 || master.paused || follower.paused) return;
      const correction = playbackDriftCorrection(master.currentTime, follower.currentTime - (followerCamera === "jonah" ? jonahOffset.current : 0), speedRef.current);
      const target = correction.seekTo === null ? null : correction.seekTo + (followerCamera === "jonah" ? jonahOffset.current : 0);
      if (target !== null && target < follower.duration) follower.currentTime = target;
      follower.playbackRate = correction.playbackRate;
    }, 750);
    return () => { window.clearInterval(timer); for (const camera of ["tyler", "jonah"] as const) if (nodes[camera]) nodes[camera].playbackRate = speedRef.current; };
  }, [holdForBuffering, mode, playing]);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!fullscreenActive || (event.target as HTMLElement)?.closest?.("input,select,textarea,button,a,[contenteditable=true]")) return;
      if (event.code === "Space" && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); event.stopPropagation(); toggle(); }
      else if (!event.ctrlKey && !event.metaKey && !event.altKey && !drawing && shortcut.current(event.key.toLowerCase())) { event.preventDefault(); event.stopPropagation(); }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [drawing, fullscreenActive, toggle]);
  useEffect(() => () => { if (controlsTimer.current !== null) window.clearTimeout(controlsTimer.current); }, []);

  const stepLap = (direction: 1 | -1) => {
    if (duel) { startDuel(duel.eventId, duel.tyler + direction, duel.jonah + direction); return; }
    const now = cameraTime(lapCamera);
    const all = byCamera[lapCamera].laps;
    // Like a music player: "back" first returns to the start of the current lap.
    const target = direction === 1 ? all.find(lap => lap.videoStartSeconds > now + 0.05) : all.findLast(lap => lap.videoStartSeconds < now - 2);
    if (target) seek(target.videoStartSeconds);
  };
  const toggleLoop = () => {
    if (loop) { loopRange.current = null; setLoop(false); return; }
    const range = duel ?? (activeLap ? { start: activeLap.videoStartSeconds, end: activeLap.videoEndSeconds } : null);
    if (!range) return;
    loopRange.current = { start: range.start, end: range.end };
    setLoop(true);
  };
  const copyLink = async () => {
    const url = new URL(window.location.pathname, window.location.origin);
    url.searchParams.set("onboard", mode);
    if (duel) {
      if (races.length) url.searchParams.set("race", duel.eventId === races[1]?.eventId ? "2" : "1");
      url.searchParams.set("duel", `${duel.tyler}-${duel.jonah}`);
    } else url.searchParams.set("t", sharedCurrentTime.current.toFixed(1));
    url.hash = "onboard";
    try { await navigator.clipboard.writeText(url.href); setNotice("Link kopiert"); } catch { setNotice(url.href); }
  };
  const fastestLapOf = (camera: Camera, eventId?: string) => lapsOfRace(byCamera[camera], eventId).reduce((best, lap) => lap.recordedLapTimeMs < best.recordedLapTimeMs ? lap : best);
  const duelLap = (camera: Camera) => duel ? lapsOfRace(byCamera[camera], duel.eventId).find(lap => lap.lapNumber === duel[camera]) : undefined;
  const duelDelta = duel ? duelLap("tyler")!.recordedLapTimeMs - duelLap("jonah")!.recordedLapTimeMs : 0;
  // The gap is only known where both drivers cross the line, so it updates once per lap.
  const gapLap = byCamera.tyler.laps.findLast(lap => lap.videoEndSeconds <= time && (byCamera.jonah.laps.find(other => other.lapNumber === lap.lapNumber && other.race?.eventId === lap.race?.eventId)?.videoEndSeconds ?? Infinity) <= time);
  const gapRace = gapLap?.race?.eventId ?? videos[0]!.eventId;
  const gapMs = !duel && gapLap && (!activeLap || (activeLap.race?.eventId ?? gapRace) === gapRace) ? gapBetween2026(gapRace, "DRV_TYLER", "DRV_JONAH", gapLap.lapNumber) : null;
  const handleShortcut = (key: string) => {
    if (key === "n") stepLap(1); else if (key === "p") stepLap(-1); else if (key === "l") toggleLoop(); else return false;
    return true;
  };
  useEffect(() => { shortcut.current = handleShortcut; });

  return <section id="onboard" ref={section} className={`onboard multicam ${theater ? "is-theater" : ""}`} tabIndex={0} aria-label={`Round ${round} MultiCam onboards`} onKeyDown={event => {
    if (drawing) return;
    if ((event.target as HTMLElement).closest("input,select,textarea,button,a,[contenteditable=true]") || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === " " || event.key.toLowerCase() === "k") { event.preventDefault(); toggle(); }
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); seekWithin(sharedCurrentTime.current + (event.key === "ArrowRight" ? 5 : -5)); }
    else if (event.key.toLowerCase() === "f") { event.preventDefault(); void fullscreen(); }
    else if (handleShortcut(event.key.toLowerCase())) event.preventDefault();
    else if (event.key.toLowerCase() === "t") { event.preventDefault(); setTheater(value => !value); }
  }}>
    <header className="onboard-heading"><div><span className="eyebrow">RKS 2026 · {roundLabel}</span><h2>MultiCam onboard <span>Daytona · Bahn 2</span></h2><p>Two original cameras · one shared video timeline</p></div><span className="onboard-runtime">{onboardClock(duration)}<small>FULL SESSION FOOTAGE</small></span></header>
    <div className="multicam-modebar" role="group" aria-label="Camera view">{(["tyler", "jonah", "split"] as const).map(option => <button key={option} aria-pressed={mode === option} onClick={() => changeMode(option)}>{option === "split" ? "Split screen" : `${names[option]} POV`}</button>)}</div>
    <div className={`onboard-stage multicam-stage ${mode === "split" ? "is-split" : ""} ${playing && !buffering && !controlsVisible ? "controls-hidden" : ""}`} ref={stage} onPointerMove={revealControls} onPointerDown={revealControls} onKeyDownCapture={revealControls} onFocusCapture={revealControls}>
      <div className="multicam-panes">{(["tyler", "jonah"] as const).map(camera => {
        const video = byCamera[camera];
        const moment = onboardMoment(video, cameraTime(camera));
        const racing = duelLap(camera);
        const elapsedMs = racing && duel ? Math.max(0, (time - duel.start) * 1000) : 0;
        const inGoal = racing !== undefined && elapsedMs >= racing.recordedLapTimeMs;
        const visible = activeCameras.includes(camera);
        const fastest = Math.min(...lapsOfRace(video, moment.lap?.race?.eventId).map(lap => lap.recordedLapTimeMs));
        const status = moment.lap ? `${moment.lap.race?.label ?? "RACE"} · LAP ${moment.lap.lapNumber} / ${lapsOfRace(video, moment.lap.race?.eventId).length}` : moment.session?.id === "formation" ? "FORMATION LAP" : moment.session?.id === "finish" ? "FINISH" : moment.session?.title.toUpperCase() ?? "";
        return <div key={camera} className={`multicam-pane ${visible ? "is-visible" : ""}`} aria-hidden={!visible} onClick={() => { if (!drawing) toggle(); }}>
          <video ref={node => { elements.current[camera] = node; }} src={video.source.playbackUrl ?? undefined} poster={video.poster} preload="metadata" playsInline muted={audio !== camera} aria-label={`${names[camera]} Round ${round} onboard`} onLoadedMetadata={event => {
            const node = event.currentTarget;
            const at = pending.current[camera];
            if (at !== null && at < node.duration) { node.currentTime = at; pending.current[camera] = null; }
            node.playbackRate = speedRef.current;
            applyAudio(audio, volume);
          }} onTimeUpdate={event => {
            if (camera !== (modeRef.current === "jonah" ? "jonah" : "tyler")) return;
            const now = event.currentTarget.currentTime;
            sharedCurrentTime.current = now;
            setTime(now);
            if (!desiredPlaying.current) return;
            if (loopRange.current && now >= loopRange.current.end) syncTime(loopRange.current.start);
            else if (duel && now >= duel.end) {
              const follow = duel.tyler === duel.jonah && byCamera.tyler.laps.some(lap => lap.race?.eventId === duel.eventId && lap.lapNumber === duel.tyler + 1);
              if (follow) startDuel(duel.eventId, duel.tyler + 1, duel.jonah + 1); else pauseAll();
            }
          }} onWaiting={() => { if (visible) holdForBuffering(); }} onCanPlay={holdForBuffering} onPlaying={holdForBuffering} onEnded={() => { if (camera === (modeRef.current === "jonah" ? "jonah" : "tyler")) pauseAll(); }} onError={() => setError(`${names[camera]} video could not be loaded. Check your connection.`)}/>
          <div className="multicam-camera-name">{names[camera].toUpperCase()} · KART {video.kartNumber}</div>
          <div className="multicam-status"><small>RKS 2026 · {roundLabel}</small><strong>{racing ? `${racing.race?.label ?? "RACE"} · LAP ${racing.lapNumber}` : status}</strong>{racing && <span className="multicam-stopwatch">{inGoal ? `ZIEL ${formatLapTime(racing.recordedLapTimeMs)}` : (elapsedMs / 1000).toFixed(1)}</span>}{!racing && moment.lap && <span>OFFICIAL LAP TIME {formatLapTime(moment.lap.recordedLapTimeMs)}{moment.lap.recordedLapTimeMs === fastest ? " · FASTEST" : ""}</span>}</div>
        </div>;
      })}</div>
      {drawing && <OnboardDraw onClose={() => setDrawing(false)}/>}
      {buffering && <p className="onboard-buffering" role="status">Buffering…</p>}
      <div className="onboard-controls" onClick={event => event.stopPropagation()} onPointerMove={revealControls}>
        <div className="onboard-seek"><label className="sr-only" htmlFor="multicam-progress">Video position</label><input id="multicam-progress" type="range" min="0" max={duration} step="0.001" value={time} style={{ "--onboard-progress": `${time / duration * 100}%` } as CSSProperties} aria-valuetext={onboardClock(time)} onChange={event => seekWithin(Number(event.target.value))}/><div className="onboard-markers" aria-hidden="true">{byCamera[lapCamera].laps.map(lap => <i key={lap.videoStartSeconds} style={{ left: `${lap.videoStartSeconds / duration * 100}%` }}/>)}</div></div>
        <div className="onboard-toolbar"><button className="onboard-icon-button" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>{playing ? <Pause size={22} fill="currentColor"/> : <Play size={22} fill="currentColor"/>}</button><span className="onboard-clock">{onboardClock(time)} <span>/ {onboardClock(duration)}</span></span><div className="onboard-toolbar-spacer"/><button className="onboard-icon-button" onClick={() => setAudio(value => value === "mute" ? "tyler" : "mute")} aria-label={audio === "mute" ? "Unmute" : "Mute"}>{audio === "mute" ? <VolumeX size={20}/> : <Volume2 size={20}/>}</button><label className="multicam-audio"><span className="sr-only">Audio source</span><select value={audio} onChange={event => setAudio(event.target.value as AudioSource)}><option value="tyler">Tyler audio</option><option value="jonah">Jonah audio</option><option value="mute">Muted</option></select></label><input className="onboard-volume" type="range" min="0" max="1" step="0.05" value={volume} aria-label="Volume" onChange={event => setVolume(Number(event.target.value))}/><label className="onboard-speed"><span className="sr-only">Playback speed</span><select value={speed} onChange={event => { const next = Number(event.target.value); speedRef.current = next; setSpeed(next); for (const camera of ["tyler", "jonah"] as const) if (elements.current[camera]) elements.current[camera].playbackRate = next; }}>{[0.5, 0.75, 1, 1.25, 1.5, 2].map(rate => <option key={rate} value={rate}>{rate}×</option>)}</select></label><button className="onboard-icon-button" onClick={() => { pauseAll(); setDrawing(true); setControlsVisible(true); }} aria-label="Zeichenmodus" title="Standbild zeichnen"><Pencil size={20}/></button><button className="onboard-icon-button onboard-theater-button" onClick={() => setTheater(value => !value)} aria-label={theater ? "Exit theater mode" : "Theater mode"} aria-pressed={theater}><RectangleHorizontal size={20}/></button><button className="onboard-icon-button" onClick={() => void fullscreen()} aria-label={fullscreenActive ? "Exit fullscreen" : "Fullscreen"}>{fullscreenActive ? <Minimize size={20}/> : <Maximize size={20}/>}</button></div>
      </div>
    </div>
    {error && <p className="onboard-error" role="alert">{error}</p>}
    <div className="multicam-tools" role="group" aria-label="Rundenwerkzeuge">
      <button onClick={() => stepLap(-1)}><SkipBack size={15}/>Runde zurück</button>
      <button onClick={() => stepLap(1)}><SkipForward size={15}/>Nächste Runde</button>
      <button aria-pressed={loop} disabled={!loop && !duel && !activeLap} onClick={toggleLoop}><Repeat size={15}/>Runde wiederholen</button>
      <button aria-pressed={duel !== null} onClick={() => { if (duel) endDuel(); else { const lap = activeLap?.lapNumber ?? 1; startDuel(lapRace, lap, lap); } }}><Swords size={15}/>Rundenduell</button>
      <button onClick={() => void copyLink()}><Link2 size={15}/>Link kopieren</button>
      <p className="multicam-gap" role="status">{notice || (gapMs !== null && gapLap ? `Nach Runde ${gapLap.lapNumber}: ${gapMs >= 0 ? "Tyler" : "Jonah"} ${(Math.abs(gapMs) / 1000).toFixed(3).replace(".", ",")} s vor ${gapMs >= 0 ? "Jonah" : "Tyler"}` : "")}</p>
    </div>
    {duel && <div className="multicam-duel" role="group" aria-label="Rundenduell">
      {(["tyler", "jonah"] as const).map(camera => <label key={camera}>{names[camera]}{" "}<select value={duel[camera]} onChange={event => { const lap = Number(event.target.value); startDuel(duel.eventId, camera === "tyler" ? lap : duel.tyler, camera === "jonah" ? lap : duel.jonah); }}>{lapsOfRace(byCamera[camera], duel.eventId).map(lap => <option key={lap.lapNumber} value={lap.lapNumber}>Runde {lap.lapNumber} · {formatLapTime(lap.recordedLapTimeMs)}</option>)}</select></label>)}
      <button onClick={() => startDuel(duel.eventId, fastestLapOf("tyler", duel.eventId).lapNumber, fastestLapOf("jonah", duel.eventId).lapNumber)}>Schnellste gegen schnellste</button>
      <strong>{duelDelta === 0 ? "Gleich schnell" : `${duelDelta < 0 ? "Tyler" : "Jonah"} ${(Math.abs(duelDelta) / 1000).toFixed(3).replace(".", ",")} s schneller`}</strong>
      <p>Beide Runden starten gleichzeitig an der Ziellinie. {round === 4 ? "Das Startbild passt auf etwa eine Zehntelsekunde." : "Die Rundenmarken dieses Rennens sind auf die Videosekunde genau, das Startbild kann also bis zu einer Sekunde abweichen."} Das Ergebnis kommt aus den offiziellen Rundenzeiten.</p>
    </div>}
    <div className="multicam-details"><div><span className="eyebrow">CAMERAS</span><p><Link href="/drivers/tyler">Tyler</Link> · Kart {byCamera.tyler.kartNumber} · {finishes("tyler")} &nbsp; / &nbsp; <Link href="/drivers/jonah">Jonah</Link> · Kart {byCamera.jonah.kartNumber} · {finishes("jonah")}</p></div><div className="multicam-lap-source" role="group" aria-label="Lap navigation driver"><button aria-pressed={lapCamera === "tyler"} onClick={() => setLapCamera("tyler")}>Tyler laps</button><button aria-pressed={lapCamera === "jonah"} onClick={() => setLapCamera("jonah")}>Jonah laps</button></div></div>
    <nav className="onboard-sessions" aria-label="Onboard sessions">{byCamera[lapCamera].sessions.filter(item => item.quick).map(session => <button key={session.id} aria-current={onboardMoment(byCamera[lapCamera], time).session?.id === session.id ? "true" : undefined} onClick={() => seek(session.start)}><b>{session.title}</b><small>{onboardClock(session.start)}</small></button>)}</nav>
    <div className="onboard-now"><b>{activeLap ? `${names[lapCamera]} · ${activeLap.race ? `${activeLap.race.label} · ` : ""}LAP ${activeLap.lapNumber}` : `${names[lapCamera]} · ${onboardMoment(byCamera[lapCamera], cameraTime(lapCamera)).session?.title ?? "Session"}`}</b><span>{activeLap ? `${formatLapTime(activeLap.recordedLapTimeMs)} · official lap time` : "Video footage"}</span></div>
    <div className="onboard-lap-panel"><div className="onboard-lap-heading"><b>{names[lapCamera]} · {races.find(race => race.eventId === lapRace)?.label ?? "race"} laps</b><span>{displayedLaps.length} LAPS · OFFICIAL LAP TIMES</span></div>{races.length > 1 && <div className="multicam-lap-source onboard-race-source" role="group" aria-label="Race">{races.map(race => <button key={race.eventId} aria-pressed={lapRace === race.eventId} onClick={() => { setPickedRace(race.eventId); if (activeLap && activeLap.race?.eventId !== race.eventId) seek(lapsOfRace(byCamera[lapCamera], race.eventId)[0]!.videoStartSeconds); }}>{race.label}</button>)}</div>}<div className="onboard-laps">{displayedLaps.map(lap => <button key={lap.lapNumber} aria-current={activeLap === lap ? "true" : undefined} onClick={() => seek(lap.videoStartSeconds)}><span><b>LAP {lap.lapNumber}</b><small>{onboardClock(lap.videoStartSeconds)}</small></span><span><strong>{formatLapTime(lap.recordedLapTimeMs)}</strong>{lap.recordedLapTimeMs === Math.min(...displayedLaps.map(item => item.recordedLapTimeMs)) && <small className="onboard-fastest">FASTEST</small>}</span></button>)}</div></div>
    <p className="onboard-note">{round === 4 ? "Beide Videos sind über die Tonspur synchronisiert, nachträglich stabilisiert und laufen auf derselben Uhr. Rundenmarken folgen den offiziellen Rundenzeiten ab der Zeitmessschleife." : <>Both videos use the same absolute video clock. Lap labels use each driver’s official lap durations and a start marker supplied to the nearest video second. Jonah’s qualifying/formation boundary remains provisional. Official lap times are recorded results, not live telemetry.</>}</p>
  </section>;
}
