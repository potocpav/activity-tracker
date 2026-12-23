import type { DataPoint, ISODate, TagName, Unit } from "./StoreTypes";
import { fromISODate } from "./Date.ts";
import { dayLabel } from "./Period.ts";

/**
 * Unsaved input of the Edit Data Point screen. Kept so that the input survives the
 * screen going away without the user leaving it: the app being killed, or a locked
 * activity locking up when the app is backgrounded. Leaving on purpose asks to discard
 * the changes instead, so drafts are rare, and each activity shows its own.
 *
 * Pure (no React Native imports), so it can be tested under plain node.
 */

/** What the Edit Data Point screen is opened on. */
export type InputData =
  | {
      type: "new";
      dataPoint: Partial<DataPoint>;
    }
  | {
      type: "edit";
      // The points' uuids; the screen reads the points themselves from the store
      uuids: string[];
      // Edit them as several points even if only one is left (a reopened multi-point draft)
      multi?: boolean;
    };

/** The input fields of the screen. Values are keyed by sub-unit name, "" for a single unit. */
export type DraftInput = {
  day: ISODate | null;
  note: string;
  tags: TagName[];
  values: Record<string, string>;
  // Multi-point edits only: the fields chosen for change, see `Model/MultiEdit`
  edited?: string[];
};

/** What a draft was being edited on, so the activity screen can open it again */
export type DraftTarget = { type: "new"; date: ISODate | null; tags: TagName[] } | { type: "edit"; uuids: string[] };

export type EditDraft = DraftInput & {
  /** Which screen the draft belongs to, see `draftKey` */
  key: string;
  activityUuid: string;
  target: DraftTarget;
  /** When it was last written, in ms since the epoch */
  savedAt: number;
  /** The activity's unit when the draft was taken; values are only restored while it holds */
  unit: Unit;
};

/** Every kept draft, by key */
export type Drafts = Record<string, EditDraft>;

/** How many drafts each activity keeps; the oldest go first */
export const MAX_DRAFTS_PER_ACTIVITY = 5;

export const draftTarget = (inputData: InputData): DraftTarget =>
  inputData.type === "new"
    ? { type: "new", date: inputData.dataPoint.date ?? null, tags: inputData.dataPoint.tags ?? [] }
    : { type: "edit", uuids: inputData.uuids };

/** An activity's drafts, newest first */
export const activityDrafts = (drafts: Drafts, activityUuid: string): EditDraft[] =>
  Object.values(drafts)
    .filter((draft) => draft.activityUuid === activityUuid)
    .sort((a, b) => b.savedAt - a.savedAt);

/** Adds or replaces a draft, then drops its activity's oldest beyond `MAX_DRAFTS_PER_ACTIVITY` */
export const putDraft = (drafts: Drafts, draft: EditDraft): Drafts => {
  const next: Drafts = { ...drafts, [draft.key]: draft };
  for (const old of activityDrafts(next, draft.activityUuid).slice(MAX_DRAFTS_PER_ACTIVITY)) {
    delete next[old.key];
  }
  return next;
};

export const removeDraft = (drafts: Drafts, key: string): Drafts => {
  if (!(key in drafts)) return drafts;
  const { [key]: _, ...rest } = drafts;
  return rest;
};

/** Drops the drafts of activities that are gone */
export const pruneDrafts = (drafts: Drafts, activityUuids: Set<string>): Drafts => {
  const kept = Object.values(drafts).filter((draft) => activityUuids.has(draft.activityUuid));
  return kept.length === Object.keys(drafts).length ? drafts : Object.fromEntries(kept.map((d) => [d.key, d]));
};

/**
 * What the editor opens on to continue a draft. An edit whose points are partly gone
 * continues on the rest; with all of them gone, it becomes a new point.
 */
export const reopenInputData = (draft: EditDraft, dataPoints: DataPoint[]): InputData => {
  if (draft.target.type === "edit") {
    const uuids = new Set(draft.target.uuids);
    const remaining = dataPoints.filter((dp) => uuids.has(dp.uuid));
    if (remaining.length > 0) {
      return {
        type: "edit",
        uuids: remaining.map((dp) => dp.uuid),
        ...(draft.edited !== undefined ? { multi: true } : {}),
      };
    }
    return { type: "new", dataPoint: { date: draft.day ?? undefined, tags: draft.tags } };
  }
  return {
    type: "new",
    dataPoint: { ...(draft.target.date === null ? {} : { date: draft.target.date }), tags: draft.target.tags },
  };
};

/** The activity screen's line for a draft: "New point · Sun, 20 Dec 2026 · OS", "Edit of 2 points · …" */
export const describeDraft = (draft: EditDraft): string => {
  const parts = [
    draft.target.type === "new"
      ? "New point"
      : draft.target.uuids.length === 1
        ? "Edit of a point"
        : `Edit of ${draft.target.uuids.length} points`,
  ];
  const day = draft.day === null ? null : fromISODate(draft.day);
  if (day !== null) parts.push(dayLabel(day));
  if (draft.tags.length > 0) parts.push(draft.tags.join(", "));
  return parts.join(" · ");
};

/**
 * Identifies the edit target: a new data point of an activity, started on a given day with
 * given tags (a calendar fills in its own), or a particular set of its data points. A new
 * point started elsewhere is another target: restoring a draft started on today into
 * yesterday's empty calendar day would show the wrong date. Uses the activity uuid rather
 * than its (index-based) path, so reordering activities does not break the match.
 */
export const draftKey = (activityUuid: string, inputData: InputData): string =>
  inputData.type === "new"
    ? `${activityUuid}:new:${inputData.dataPoint.date ?? ""}:${[...(inputData.dataPoint.tags ?? [])].sort().join(",")}`
    : `${activityUuid}:edit:${[...inputData.uuids].sort().join(",")}`;

const sameSet = (a: string[], b: string[]): boolean => {
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.length === sb.length && sa.every((x, i) => x === sb[i]);
};

/** Whether two inputs hold the same data. Tag order does not matter. */
export const sameInput = (a: DraftInput, b: DraftInput): boolean => {
  const valueKeys = new Set([...Object.keys(a.values), ...Object.keys(b.values)]);
  return (
    a.day === b.day &&
    a.note === b.note &&
    sameSet(a.tags, b.tags) &&
    [...valueKeys].every((k) => (a.values[k] ?? "") === (b.values[k] ?? "")) &&
    sameSet(a.edited ?? [], b.edited ?? [])
  );
};
