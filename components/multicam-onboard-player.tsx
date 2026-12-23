"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "@/components/site-link";
import { OnboardDraw } from "@/components/onboard-draw";
import { LapComparisonPlayer } from "@/components/lap-comparison-player";
import { Maximize, Minimize, Pause, Play, RectangleHorizontal, Pencil, Repeat, SkipBack, SkipForward, Link2, Volume2, VolumeX } from "lucide-react";
import { lapsOfRace, onboardClock, onboardMoment, parseMultiCamLink, playbackDriftCorrection, type MultiCamMode, type OnboardVideo } from "@/data/2026/onboards";
import { season2026 } from "@/data/2026/season";
import { gapBetween2026 } from "@/data/2026/race-insights";
import { formatLapTime, racePosition2026 } from "@/data/2026/selectors";

type Camera = "tyler" | "jonah";
type AudioSource = Camera | "mute";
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
  const shortcut = useRef<(key: string) => boolean>(() => false);
  const loopRange = useRef<{ start: number; end: number } | null>(null);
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
  const [comparing, setComparing] = useState(false);
  const [linkedComparison, setLinkedComparison] = useState<{ race: number; tyler: number; jonah: number } | null>(null);
  const duration = Math.max(...videos.map(video => video.duration));
  const activeCameras: Camera[] = mode === "split" ? ["tyler", "jonah"] : [mode];
  const activeLap = onboardMoment(byCamera[lapCamera], time).lap;
  const round = videos[0]!.round;
  const roundLabel = `ROUND ${String(round).padStart(2, "0")}`;
  const races = videos[0]!.laps.flatMap((lap, index, laps) => lap.race && lap.race.eventId !== laps[index - 1]?.race?.eventId ? [lap.race] : []);
  const [pickedRace, setPickedRace] = useState<string | undefined>(races[0]?.eventId);
  const lapRace = activeLap?.race?.eventId ?? pickedRace;
  const displayedLaps = lapsOfRace(byCamera[lapCamera], lapRace);
  const finishes = (camera: Camera) => (byCamera[camera].eventIds ?? [byCamera[camera].eventId]).map(id => { const row = season2026.events.find(event => event.id === id)?.results.find(result => result.driverId === byCamera[camera].driverId); return row ? `P${racePosition2026(row)}` : "—"; }).join(" + ");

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
      const target = next;
      if (node && node.readyState >= 1 && target < node.duration) {
        if (Math.abs(node.currentTime - target) > 0.03) node.currentTime = target;
        pending.current[camera] = null;
      } else pending.current[camera] = target;
    }
  }, [duration]);
  const writeLink = useCallback((nextMode: MultiCamMode, nextTime?: number) => {
    const url = new URL(window.location.href);
    url.searchParams.set("onboard", nextMode);
    url.searchParams.delete("compare");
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
        const target = sharedCurrentTime.current;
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
    if (comparing) { setComparing(false); pending.current = { tyler: sharedCurrentTime.current, jonah: sharedCurrentTime.current }; }
    if (next === modeRef.current) { if (comparing) writeLink(next); return; }
    const wasPlaying = desiredPlaying.current;
    const oldMaster: Camera = modeRef.current === "jonah" ? "jonah" : "tyler";
    const oldNode = elements.current[oldMaster];
    if (oldNode && oldNode.readyState >= 1) sharedCurrentTime.current = oldNode.currentTime;
    setTime(sharedCurrentTime.current);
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
  }, [comparing, drawing, playActive, writeLink]);
  const seek = (seconds: number) => {
    if (drawing) return;
    if (loopRange.current) {
      const lap = onboardMoment(byCamera[lapCamera], seconds).lap;
      loopRange.current = lap ? { start: lap.videoStartSeconds, end: lap.videoEndSeconds } : null;
      if (!lap) setLoop(false);
    }
    syncTime(seconds);
    writeLink(modeRef.current, seconds);
  };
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
      const linked = /^(\d+)-(\d+)$/.exec(params.get("compare") ?? "");
      if (linked) { setLinkedComparison({ race: params.get("race") === "2" ? 1 : 0, tyler: Number(linked[1]), jonah: Number(linked[2]) }); setComparing(true); }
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
      const correction = playbackDriftCorrection(master.currentTime, follower.currentTime, speedRef.current);
      if (correction.seekTo !== null && correction.seekTo < follower.duration) follower.currentTime = correction.seekTo;
      follower.playbackRate = correction.playbackRate;
    }, 750);
    return () => { window.clearInterval(timer); for (const camera of ["tyler", "jonah"] as const) if (nodes[camera]) nodes[camera].playbackRate = speedRef.current; };
  }, [holdForBuffering, mode, playing]);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.target as HTMLElement)?.closest?.("input,select,textarea,button,a,[contenteditable=true]") || drawing || comparing || event.defaultPrevented) return;
      const bounds = section.current?.getBoundingClientRect();
      if (document.fullscreenElement !== stage.current && (!bounds || bounds.bottom <= 0 || bounds.top >= window.innerHeight)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === "Space") { event.preventDefault(); event.stopPropagation(); if (!event.repeat) toggle(); }
      else if (shortcut.current(event.key.toLowerCase())) { event.preventDefault(); event.stopPropagation(); }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [comparing, drawing, toggle]);
  useEffect(() => () => { if (controlsTimer.current !== null) window.clearTimeout(controlsTimer.current); }, []);

  const stepLap = (direction: 1 | -1) => {
    const now = time;
    const all = byCamera[lapCamera].laps;
    // Like a music player: "back" first returns to the start of the current lap.
    const target = direction === 1 ? all.find(lap => lap.videoStartSeconds > now + 0.05) : all.findLast(lap => lap.videoStartSeconds < now - 2);
    if (target) seek(target.videoStartSeconds);
  };
  const toggleLoop = () => {
    if (loop) { loopRange.current = null; setLoop(false); return; }
    const range = activeLap ? { start: activeLap.videoStartSeconds, end: activeLap.videoEndSeconds } : null;
    if (!range) return;
    loopRange.current = { start: range.start, end: range.end };
    setLoop(true);
  };
  const copyLink = async () => {
    const url = new URL(window.location.pathname, window.location.origin);
    url.searchParams.set("onboard", mode);
    url.searchParams.set("t", sharedCurrentTime.current.toFixed(1));
    url.hash = "onboard";
    try { await navigator.clipboard.writeText(url.href); setNotice("Link kopiert"); } catch { setNotice(url.href); }
  };
  // The gap is only known where both drivers cross the line, so it updates once per lap.
  const gapLap = byCamera.tyler.laps.findLast(lap => lap.videoEndSeconds <= time && (byCamera.jonah.laps.find(other => other.lapNumber === lap.lapNumber && other.race?.eventId === lap.race?.eventId)?.videoEndSeconds ?? Infinity) <= time);
  const gapRace = gapLap?.race?.eventId ?? videos[0]!.eventId;
  const gapMs = gapLap && (!activeLap || (activeLap.race?.eventId ?? gapRace) === gapRace) ? gapBetween2026(gapRace, "DRV_TYLER", "DRV_JONAH", gapLap.lapNumber) : null;
  const handleShortcut = (key: string) => {
    if (key === "arrowright") seek(sharedCurrentTime.current + 5); else if (key === "arrowleft") seek(sharedCurrentTime.current - 5); else if (key === "n") stepLap(1); else if (key === "p") stepLap(-1); else if (key === "l") toggleLoop(); else return false;
    return true;
  };
  useEffect(() => { shortcut.current = handleShortcut; });

  return <section id="onboard" ref={section} className={`onboard multicam ${theater ? "is-theater" : ""}`} tabIndex={0} aria-label={`Round ${round} MultiCam onboards`} onKeyDown={event => {
    if (drawing || comparing) return;
    if ((event.target as HTMLElement).closest("input,select,textarea,button,a,[contenteditable=true]") || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === " " || event.key.toLowerCase() === "k") { event.preventDefault(); toggle(); }
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); seek(sharedCurrentTime.current + (event.key === "ArrowRight" ? 5 : -5)); }
    else if (event.key.toLowerCase() === "f") { event.preventDefault(); void fullscreen(); }
    else if (handleShortcut(event.key.toLowerCase())) event.preventDefault();
    else if (event.key.toLowerCase() === "t") { event.preventDefault(); setTheater(value => !value); }
  }}>
    <header className="onboard-heading"><div><span className="eyebrow">RKS 2026 · {roundLabel}</span><h2>MultiCam onboard <span>Daytona · Bahn 2</span></h2><p>Two original cameras · one shared video timeline</p></div><span className="onboard-runtime">{onboardClock(duration)}<small>FULL SESSION FOOTAGE</small></span></header>
    <div className="multicam-modebar" role="group" aria-label="Camera view">{(["tyler", "jonah", "split"] as const).map(option => <button key={option} aria-pressed={!comparing && mode === option} onClick={() => changeMode(option)}>{option === "split" ? "Split screen" : `${names[option]} POV`}</button>)}<button aria-pressed={comparing} onClick={() => { if (comparing) { pending.current = { tyler: sharedCurrentTime.current, jonah: sharedCurrentTime.current }; setComparing(false); } else { pauseAll(); setComparing(true); } }}>Rundenvergleich</button></div>
    {comparing && <LapComparisonPlayer videos={byCamera} initial={linkedComparison ?? { race: Math.max(0, races.findIndex(race => race.eventId === lapRace)), tyler: activeLap?.lapNumber ?? 1, jonah: activeLap?.lapNumber ?? 1 }}/>}
    {!comparing && <>
    <div className={`onboard-stage multicam-stage ${mode === "split" ? "is-split" : ""} ${playing && !buffering && !controlsVisible ? "controls-hidden" : ""}`} ref={stage} onPointerMove={revealControls} onPointerDown={revealControls} onKeyDownCapture={revealControls} onFocusCapture={revealControls}>
      <div className="multicam-panes">{(["tyler", "jonah"] as const).map(camera => {
        const video = byCamera[camera];
        const moment = onboardMoment(video, time);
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
          }} onWaiting={() => { if (visible) holdForBuffering(); }} onCanPlay={holdForBuffering} onPlaying={holdForBuffering} onEnded={() => { if (camera === (modeRef.current === "jonah" ? "jonah" : "tyler")) pauseAll(); }} onError={() => setError(`${names[camera]} video could not be loaded. Check your connection.`)}/>
          <div className="multicam-camera-name">{names[camera].toUpperCase()} · KART {video.kartNumber}</div>
          <div className="multicam-status"><small>RKS 2026 · {roundLabel}</small><strong>{status}</strong>{moment.lap && <span>OFFICIAL LAP TIME {formatLapTime(moment.lap.recordedLapTimeMs)}{moment.lap.recordedLapTimeMs === fastest ? " · FASTEST" : ""}</span>}</div>
        </div>;
      })}</div>
      {drawing && <OnboardDraw onClose={() => setDrawing(false)}/>}
      {buffering && <p className="onboard-buffering" role="status">Buffering…</p>}
      <div className="onboard-controls" onClick={event => event.stopPropagation()} onPointerMove={revealControls}>
        <div className="onboard-seek"><label className="sr-only" htmlFor="multicam-progress">Video position</label><input id="multicam-progress" type="range" min="0" max={duration} step="0.001" value={time} style={{ "--onboard-progress": `${time / duration * 100}%` } as CSSProperties} aria-valuetext={onboardClock(time)} onChange={event => seek(Number(event.target.value))}/><div className="onboard-markers" aria-hidden="true">{byCamera[lapCamera].laps.map(lap => <i key={lap.videoStartSeconds} style={{ left: `${lap.videoStartSeconds / duration * 100}%` }}/>)}</div></div>
        <div className="onboard-toolbar"><button className="onboard-icon-button" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>{playing ? <Pause size={22} fill="currentColor"/> : <Play size={22} fill="currentColor"/>}</button><span className="onboard-clock">{onboardClock(time)} <span>/ {onboardClock(duration)}</span></span><div className="onboard-toolbar-spacer"/><button className="onboard-icon-button" onClick={() => setAudio(value => value === "mute" ? "tyler" : "mute")} aria-label={audio === "mute" ? "Unmute" : "Mute"}>{audio === "mute" ? <VolumeX size={20}/> : <Volume2 size={20}/>}</button><label className="multicam-audio"><span className="sr-only">Audio source</span><select value={audio} onChange={event => setAudio(event.target.value as AudioSource)}><option value="tyler">Tyler audio</option><option value="jonah">Jonah audio</option><option value="mute">Muted</option></select></label><input className="onboard-volume" type="range" min="0" max="1" step="0.05" value={volume} aria-label="Volume" onChange={event => setVolume(Number(event.target.value))}/><label className="onboard-speed"><span className="sr-only">Playback speed</span><select value={speed} onChange={event => { const next = Number(event.target.value); speedRef.current = next; setSpeed(next); for (const camera of ["tyler", "jonah"] as const) if (elements.current[camera]) elements.current[camera].playbackRate = next; }}>{[0.5, 0.75, 1, 1.25, 1.5, 2].map(rate => <option key={rate} value={rate}>{rate}×</option>)}</select></label><button className="onboard-icon-button" onClick={() => { pauseAll(); setDrawing(true); setControlsVisible(true); }} aria-label="Zeichenmodus" title="Standbild zeichnen"><Pencil size={20}/></button><button className="onboard-icon-button onboard-theater-button" onClick={() => setTheater(value => !value)} aria-label={theater ? "Exit theater mode" : "Theater mode"} aria-pressed={theater}><RectangleHorizontal size={20}/></button><button className="onboard-icon-button" onClick={() => void fullscreen()} aria-label={fullscreenActive ? "Exit fullscreen" : "Fullscreen"}>{fullscreenActive ? <Minimize size={20}/> : <Maximize size={20}/>}</button></div>
      </div>
    </div>
    {error && <p className="onboard-error" role="alert">{error}</p>}
    <div className="multicam-tools" role="group" aria-label="Rundenwerkzeuge">
      <button onClick={() => stepLap(-1)}><SkipBack size={15}/>Runde zurück</button>
      <button onClick={() => stepLap(1)}><SkipForward size={15}/>Nächste Runde</button>
      <button aria-pressed={loop} disabled={!loop && !activeLap} onClick={toggleLoop}><Repeat size={15}/>Runde wiederholen</button>
      <button onClick={() => void copyLink()}><Link2 size={15}/>Link kopieren</button>
      <p className="multicam-gap" role="status">{notice || (gapMs !== null && gapLap ? `Nach Runde ${gapLap.lapNumber}: ${gapMs >= 0 ? "Tyler" : "Jonah"} ${(Math.abs(gapMs) / 1000).toFixed(3).replace(".", ",")} s vor ${gapMs >= 0 ? "Jonah" : "Tyler"}` : "")}</p>
    </div>
    <div className="multicam-details"><div><span className="eyebrow">CAMERAS</span><p><Link href="/drivers/tyler">Tyler</Link> · Kart {byCamera.tyler.kartNumber} · {finishes("tyler")} &nbsp; / &nbsp; <Link href="/drivers/jonah">Jonah</Link> · Kart {byCamera.jonah.kartNumber} · {finishes("jonah")}</p></div><div className="multicam-lap-source" role="group" aria-label="Lap navigation driver"><button aria-pressed={lapCamera === "tyler"} onClick={() => setLapCamera("tyler")}>Tyler laps</button><button aria-pressed={lapCamera === "jonah"} onClick={() => setLapCamera("jonah")}>Jonah laps</button></div></div>
    <nav className="onboard-sessions" aria-label="Onboard sessions">{byCamera[lapCamera].sessions.filter(item => item.quick).map(session => <button key={session.id} aria-current={onboardMoment(byCamera[lapCamera], time).session?.id === session.id ? "true" : undefined} onClick={() => seek(session.start)}><b>{session.title}</b><small>{onboardClock(session.start)}</small></button>)}</nav>
    <div className="onboard-now"><b>{activeLap ? `${names[lapCamera]} · ${activeLap.race ? `${activeLap.race.label} · ` : ""}LAP ${activeLap.lapNumber}` : `${names[lapCamera]} · ${onboardMoment(byCamera[lapCamera], time).session?.title ?? "Session"}`}</b><span>{activeLap ? `${formatLapTime(activeLap.recordedLapTimeMs)} · official lap time` : "Video footage"}</span></div>
    <div className="onboard-lap-panel"><div className="onboard-lap-heading"><b>{names[lapCamera]} · {races.find(race => race.eventId === lapRace)?.label ?? "race"} laps</b><span>{displayedLaps.length} LAPS · OFFICIAL LAP TIMES</span></div>{races.length > 1 && <div className="multicam-lap-source onboard-race-source" role="group" aria-label="Race">{races.map(race => <button key={race.eventId} aria-pressed={lapRace === race.eventId} onClick={() => { setPickedRace(race.eventId); if (activeLap && activeLap.race?.eventId !== race.eventId) seek(lapsOfRace(byCamera[lapCamera], race.eventId)[0]!.videoStartSeconds); }}>{race.label}</button>)}</div>}<div className="onboard-laps">{displayedLaps.map(lap => <button key={lap.lapNumber} aria-current={activeLap === lap ? "true" : undefined} onClick={() => seek(lap.videoStartSeconds)}><span><b>LAP {lap.lapNumber}</b><small>{onboardClock(lap.videoStartSeconds)}</small></span><span><strong>{formatLapTime(lap.recordedLapTimeMs)}</strong>{lap.recordedLapTimeMs === Math.min(...displayedLaps.map(item => item.recordedLapTimeMs)) && <small className="onboard-fastest">FASTEST</small>}</span></button>)}</div></div>
    <p className="onboard-note">{round === 4 ? "Beide Videos sind über die Tonspur synchronisiert und laufen auf derselben Uhr. Rundenmarken folgen den offiziellen Rundenzeiten ab der Zeitmessschleife." : <>Both videos use the same absolute video clock. Lap labels use each driver’s official lap durations and a start marker supplied to the nearest video second. Jonah’s qualifying/formation boundary remains provisional. Official lap times are recorded results, not live telemetry.</>}</p>
    </>}
  </section>;
}
