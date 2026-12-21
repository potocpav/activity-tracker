import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clockSamples,
  commandQueue,
  isWorkoutStale,
  newClock,
  parsePacket,
  rememberDevice,
  shouldAutoConnect,
  tared,
  tareOffset,
  STALE_WORKOUT_MS,
} from "./Progressor.ts";

const weightPacket = (samples: { w: number; us: number }[]) => {
  const bytes = new Uint8Array(2 + samples.length * 8);
  const view = new DataView(bytes.buffer);
  bytes[0] = 0x01;
  bytes[1] = samples.length * 8;
  samples.forEach((s, i) => {
    view.setFloat32(2 + i * 8, s.w, true);
    view.setUint32(2 + i * 8 + 4, s.us, true);
  });
  return bytes;
};

test("parsePacket reads weight samples, keeping the sign", () => {
  const packet = parsePacket(
    weightPacket([
      { w: 1.5, us: 1_000_000 },
      { w: -2.25, us: 1_012_500 },
    ]),
  );
  assert.deepEqual(packet, {
    type: "weight",
    samples: [
      { w: 1.5, t: 1 },
      { w: -2.25, t: 1.0125 },
    ],
  });
});

test("parsePacket reads the battery voltage", () => {
  const bytes = new Uint8Array([0x00, 4, 0, 0, 0, 0]);
  new DataView(bytes.buffer).setUint32(2, 3950, true);
  assert.deepEqual(parsePacket(bytes), { type: "battery", millivolts: 3950 });
});

test("parsePacket ignores a length beyond the packet", () => {
  const bytes = weightPacket([{ w: 1, us: 0 }]);
  bytes[1] = 200;
  assert.equal((parsePacket(bytes) as any).samples.length, 1);
});

test("clockSamples passes increasing times through", () => {
  const [clock, out] = clockSamples(newClock(), [
    { w: 1, t: 0 },
    { w: 2, t: 0.1 },
  ]);
  assert.deepEqual(out, [
    { w: 1, t: 0 },
    { w: 2, t: 0.1 },
  ]);
  assert.equal(clock.last, 0.1);
});

test("clockSamples continues after the clock jumps back, instead of dropping", () => {
  const [clock] = clockSamples(newClock(), [{ w: 1, t: 100 }]);
  const [clock2, out] = clockSamples(clock, [
    { w: 2, t: 0 },
    { w: 3, t: 0.5 },
  ]);
  assert.equal(out[0].t, 100 + 1 / 80);
  assert.equal(out[1].t, 100 + 1 / 80 + 0.5);
  // Later packets keep the shift
  const [, out2] = clockSamples(clock2, [{ w: 4, t: 1 }]);
  assert.equal(out2[0].t, 100 + 1 / 80 + 1);
});

test("tareOffset averages the last 0.3 s", () => {
  const recent = [
    { w: 10, t: 0 },
    { w: 1, t: 0.8 },
    { w: 2, t: 0.9 },
    { w: 3, t: 1.0 },
  ];
  assert.equal(tareOffset(recent), 2);
  assert.equal(tareOffset([]), null);
});

test("tared subtracts the offset and shows the magnitude", () => {
  assert.deepEqual(
    tared(
      [
        { w: 5, t: 0 },
        { w: -3, t: 1 },
      ],
      1,
    ),
    [
      { w: 4, t: 0 },
      { w: 4, t: 1 },
    ],
  );
});

test("commandQueue runs commands one after another, past failures", async () => {
  const log: string[] = [];
  const errors: unknown[] = [];
  const enqueue = commandQueue((e) => errors.push(e));
  const slow = (name: string, ms: number) => () =>
    new Promise<string>((resolve) =>
      setTimeout(() => {
        log.push(name);
        resolve(name);
      }, ms),
    );
  const a = enqueue(slow("stop", 30));
  const b = enqueue(async () => {
    throw new Error("boom");
  });
  const c = enqueue(slow("start", 1));
  assert.equal(await a, "stop");
  assert.equal(await b, undefined);
  assert.equal(await c, "start");
  assert.deepEqual(log, ["stop", "start"]);
  assert.equal(errors.length, 1);
});

test("auto-connect picks remembered devices only", () => {
  const remembered = [{ id: "A", name: "Progressor_1" }];
  assert.equal(shouldAutoConnect(remembered, "A"), true);
  assert.equal(shouldAutoConnect(remembered, "B"), false);
});

test("rememberDevice puts the device first, once", () => {
  const remembered = [
    { id: "A", name: "a" },
    { id: "B", name: "b" },
  ];
  assert.deepEqual(rememberDevice(remembered, { id: "B", name: "b2" }), [
    { id: "B", name: "b2" },
    { id: "A", name: "a" },
  ]);
});

test("a workout is stale after an hour without recording, or without a time", () => {
  assert.equal(isWorkoutStale(undefined, 1000), true);
  assert.equal(isWorkoutStale(0, STALE_WORKOUT_MS), false);
  assert.equal(isWorkoutStale(0, STALE_WORKOUT_MS + 1), true);
});
