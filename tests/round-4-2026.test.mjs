import test from "node:test";
import assert from "node:assert/strict";
import { season2026 } from "../data/2026/season.ts";
import { round4FullClassification, round4Guests } from "../data/2026/round-4.ts";
import { eventLaps2026, eventPaceAnalytics2026, getStandings2026, kartUsage2026, headToHead2026, participantById2026, pointsForResult, raceFinishers2026, statisticsSnapshot2026 } from "../data/2026/selectors.ts";
import { jonahRound4Onboard as jonah, onboardMoment, onboardVideosForEvent2026, parseMultiCamLink, tylerRound4Onboard as tyler } from "../data/2026/onboards.ts";

const races = ["2026-R04-1", "2026-R04-2"];
const event = (id) => season2026.events.find((item) => item.id === id);

test("R4 scores RKS drivers in order and skips guests", () => {
  assert.deepEqual(event(races[0]).results.map((row) => [row.driverId, row.position, row.overallPosition, pointsForResult(row.position, row.driverId === "DRV_JONAH")]), [
    ["DRV_JONAH", 1, 1, 26], ["DRV_TYLER", 2, 3, 18], ["DRV_LENNAED_W", 3, 4, 15], ["DRV_ELIJAH", 4, 8, 12],
    ["DRV_PETER", 5, 10, 10], ["DRV_KILIAN", 6, 12, 8], ["DRV_MIGUEL", 7, 13, 6], ["DRV_MARCO", 8, 16, 4]]);
  assert.deepEqual(event(races[1]).results.map((row) => row.driverId), ["DRV_TYLER", "DRV_JONAH", "DRV_LENNAED_W", "DRV_ELIJAH", "DRV_KILIAN", "DRV_MIGUEL", "DRV_PETER", "DRV_MARCO"]);
  for (const id of races) {
    const e = event(id), fastest = e.lapTimes.reduce((a, b) => a.lapTimeMs < b.lapTimeMs ? a : b);
    assert.deepEqual(e.fastestLap, { driverId: fastest.driverId, timeMs: fastest.lapTimeMs, lap: fastest.lapNumber });
    assert.equal(round4FullClassification(id).length, 17);
  }
});

test("guests count in the races but never enter the championship", () => {
  assert.equal(round4Guests.length, 9);
  assert.deepEqual(races.map((id) => eventLaps2026(id, true).length), [399, 400]);
  for (const id of races) {
    assert.equal(eventPaceAnalytics2026(id).length, 8);
    const all = eventPaceAnalytics2026(id, true);
    assert.equal(all.length, 17);
    assert.ok(all.every((row) => participantById2026(row.driverId)?.name && Number.isFinite(row.paceVsFieldMedianPercent)));
  }
  assert.deepEqual(participantById2026("GUEST_NOAH_73"), { id: "GUEST_NOAH_73", name: "NOAH_73", slug: null });
  assert.doesNotMatch(JSON.stringify([getStandings2026().map(({ results, qualifying, ...row }) => [row, results.map((item) => item.result), qualifying.map((item) => item.position)]), statisticsSnapshot2026().championshipRankings, kartUsage2026()]), /GUEST_/);
});

test("R4 onboards carry both races on one clock and match the official finish gaps", () => {
  for (const id of races) assert.deepEqual(onboardVideosForEvent2026(id).map((video) => video.id), [tyler.id, jonah.id]);
  for (const video of [tyler, jonah]) {
    assert.equal(video.laps.length, 50);
    video.sessions.forEach((session, index) => { assert.ok(session.end > session.start); if (index) assert.equal(session.start, video.sessions[index - 1].end); });
    assert.equal(video.sessions.at(-1).end, video.duration);
    for (const lap of video.laps) assert.equal(onboardMoment(video, lap.videoStartSeconds).lap, lap);
  }
  const finish = (video, id) => video.laps.filter((lap) => lap.race.eventId === id).at(-1).videoEndSeconds;
  assert.ok(Math.abs(finish(tyler, races[0]) - finish(jonah, races[0]) - 9.401) < 0.0015);
  assert.ok(Math.abs(finish(jonah, races[1]) - finish(tyler, races[1]) - 14.514) < 0.0015);
  assert.equal(parseMultiCamLink("?onboard=tyler&lap=6&race=2", [tyler, jonah]).time, tyler.laps[30].videoStartSeconds);
  assert.equal(parseMultiCamLink("?onboard=tyler&lap=6", [tyler, jonah]).time, tyler.laps[5].videoStartSeconds);
});

test("race positions count guests while points follow the RKS order", () => {
  assert.deepEqual(races.map((id) => raceFinishers2026(id).slice(0, 4).map((row) => row.id)), [
    ["DRV_JONAH", "GUEST_NOAH_73", "DRV_TYLER", "DRV_LENNAED_W"], ["DRV_TYLER", "DRV_JONAH", "GUEST_NOAH_73", "DRV_LENNAED_W"]]);
  const row = (id) => getStandings2026().find((item) => item.id === id);
  assert.deepEqual(["DRV_TYLER", "DRV_JONAH", "DRV_LENNAED_W"].map((id) => [row(id).points, row(id).podiums]), [[114, 5], [103, 5], [63, 2]]);
  assert.deepEqual(headToHead2026("DRV_TYLER", "DRV_JONAH").races.slice(-2).map((race) => [race.positionA, race.positionB]), [[3, 1], [1, 2]]);
});
