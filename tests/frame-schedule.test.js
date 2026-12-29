import test from "node:test";
import assert from "node:assert/strict";
import {FrameSchedule, inWalkerBounds} from "../src/frame-schedule.js";
import {Calendar} from "../src/systems/Calendar.js";

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + " != " + expected);
}

test("one minute at 120 Hz batches simulation and inspectors independently", () => {
  const schedule = new FrameSchedule(), calendar = new Calendar();
  let steps = 0, inspections = 0;
  for (let frame = 0; frame < 7200; frame++) {
    const tick = calendar.tick;
    schedule.advance(calendar, 1/120, true);
    if (calendar.tick !== tick) steps++;
    if (schedule.inspect(frame * 1000 / 120, true, false)) inspections++;
  }
  assert.equal(steps, 1800);
  assert.equal(inspections, 600);
  near(calendar.tick, 20);
});

test("speed changes and editing preserve partial steps without advancing paused time", () => {
  const schedule = new FrameSchedule(), calendar = new Calendar();
  schedule.advance(calendar, .02, true);
  calendar.setSpeed(10);
  schedule.advance(calendar, .01, true);
  schedule.advance(calendar, 15, false);
  near(calendar.tick, (.02 + .1) / 3);
  schedule.advance(calendar, 3, true);
  calendar.setSpeed(0);
  schedule.advance(calendar, 100, true);
  near(calendar.tick, 10.04);
});

test("irregular intervals and a long foreground frame keep the full elapsed time", () => {
  const schedule = new FrameSchedule(), calendar = new Calendar({speed: 3, day: 30});
  for (const dt of [.003, .008, .009, 2.1]) schedule.advance(calendar, dt, true);
  near(calendar.tick, 31.12);
  assert.equal(calendar.month, 2);
});

test("idle inspectors wake on input without waiting for the next interval", () => {
  const schedule = new FrameSchedule();
  assert.equal(schedule.inspect(0, false, true), true);
  assert.equal(schedule.inspect(10, false, true), true);
  assert.equal(schedule.inspect(1000, false, false), false);
  assert.equal(schedule.inspect(1010, true, false), true);
});

test("walker culling preserves edge overlap in projected world coordinates", () => {
  const bounds = [-100, 50, 200, 300];
  assert.ok(inWalkerBounds(-110, 65, bounds));
  assert.ok(inWalkerBounds(200, 331, bounds));
  assert.equal(inWalkerBounds(-200, 120, bounds), false);
  assert.equal(inWalkerBounds(90, 490, bounds), false);
});
