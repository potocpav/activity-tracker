// Pure parts of the Tindeq Progressor connection: packet parsing, the recording clock,
// software tare, the command queue and the choice of a device to connect to. No React
// Native imports, so that they can be tested with node.

/** One weight sample: raw weight as the device reports it (signed), time in seconds */
export type Sample = { w: number; t: number };

export type Packet =
  | { type: "weight"; samples: Sample[] }
  | { type: "battery"; millivolts: number }
  | { type: "lowPower" }
  | { type: "unknown"; code: number };

/**
 * Reads a notification of the data characteristic: a type byte, a length byte, then the
 * payload. Weight packets hold (float32 weight, uint32 microseconds) pairs, little endian.
 */
export const parsePacket = (bytes: Uint8Array): Packet => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const code = bytes[0];
  const length = Math.min(bytes[1] ?? 0, bytes.length - 2);
  if (code === 0x01) {
    const samples: Sample[] = [];
    for (let i = 0; i + 8 <= length; i += 8) {
      samples.push({ w: view.getFloat32(2 + i, true), t: view.getUint32(2 + i + 4, true) / 1e6 });
    }
    return { type: "weight", samples };
  }
  if (code === 0x00 && length >= 4) return { type: "battery", millivolts: view.getUint32(2, true) };
  if (code === 0x02) return { type: "lowPower" };
  return { type: "unknown", code };
};

/**
 * Times of one recording, made monotonic. The device's clock may jump back (a restarted
 * measurement, a late packet): instead of dropping everything after the jump, the
 * recording continues from where it was, one sample period later.
 */
export type RecordingClock = { offset: number; last: number | null };

export const newClock = (): RecordingClock => ({ offset: 0, last: null });

const SAMPLE_PERIOD = 1 / 80;

export const clockSamples = (clock: RecordingClock, samples: Sample[]): [RecordingClock, Sample[]] => {
  let { offset, last } = clock;
  const out: Sample[] = [];
  for (const s of samples) {
    let t = s.t + offset;
    if (last !== null && t <= last) {
      offset += last + SAMPLE_PERIOD - t;
      t = last + SAMPLE_PERIOD;
    }
    out.push({ w: s.w, t });
    last = t;
  }
  return [{ offset, last }, out];
};

/** Software tare: the mean raw weight of the last `window` seconds of samples */
export const tareOffset = (recent: Sample[], window = 0.3): number | null => {
  if (recent.length === 0) return null;
  const tEnd = recent[recent.length - 1].t;
  const inWindow = recent.filter((s) => s.t >= tEnd - window);
  return inWindow.reduce((sum, s) => sum + s.w, 0) / inWindow.length;
};

/** The weight to show: raw weight less the software tare, pulling in either direction */
export const tared = (samples: Sample[], offset: number): Sample[] =>
  samples.map((s) => ({ w: Math.abs(s.w - offset), t: s.t }));

/**
 * Runs commands one at a time, in the order given, each after the previous one finished
 * (or failed), so that a quick Pause then Record cannot interleave.
 */
export const commandQueue = (onError: (e: unknown) => void = () => {}) => {
  let tail: Promise<void> = Promise.resolve();
  return <T>(command: () => Promise<T>): Promise<T | undefined> => {
    const run = tail.then(command).catch((e) => {
      onError(e);
      return undefined;
    });
    tail = run.then(() => {});
    return run;
  };
};

export type RememberedDevice = { id: string; name: string };

/** Whether a device seen by the scan is one to connect to by itself */
export const shouldAutoConnect = (remembered: RememberedDevice[], seenId: string): boolean =>
  remembered.some((d) => d.id === seenId);

/** Remembers a device, the most recent first */
export const rememberDevice = (remembered: RememberedDevice[], device: RememberedDevice): RememberedDevice[] => [
  device,
  ...remembered.filter((d) => d.id !== device.id),
];

/** A workout kept from earlier is stale once nothing was recorded for this long */
export const STALE_WORKOUT_MS = 60 * 60 * 1000;

export const isWorkoutStale = (lastActive: number | undefined, now: number): boolean =>
  lastActive === undefined || now - lastActive > STALE_WORKOUT_MS;
