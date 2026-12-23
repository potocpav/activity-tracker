# Plan: reviewable import (merge instead of replace) — Phases 2 and 3

Done already: Phase 1 (uuids, normalised model, tombstones), the tabs rework, and the 3.8.3/3.8.4 fixes.
Exports already write the normalised shape plus tombstones, versioned by the store's migration version (41).
Mockup: https://claude.ai/artifact/4i2kJ93GfaaM67uTPT1gtM

## What counts as a change from the backup

- `+` added: in the backup, not on this device, and not deleted on this device.
- `−` removed: deleted in the backup (tombstone), still on this device.
- `~` modified: on both sides, different.
- Items only on this device, and items deleted on this device but still in the backup, are left alone (a note reports the latter).
- Counts shown as `+4 −2 ~10`, green / red / blue, zeros omitted. Same for tabs, activities, points and tags.

## Phase 2: comparison and merge logic (pure, unit-tested, no UI)

- First: editing a data point keeps its uuid (today Save gives it a new one, so an edited point would merge back as a duplicate); only new and cloned points get fresh uuids. Unit test for `updateActivityDataPoint`.
- `Model/ImportCheck.ts`: migrate the backup, then validate into messages with a level each.
- Errors (import impossible): backup from a newer app version, invalid structure, unreadable dates, a modified activity whose unit changed (not supported yet).
- Warnings: uuids repeated inside the backup (re-generated), points using tags the activity lacks.
- Notes: items deleted here but still in the backup; tags merged by name; activity order differs.
- `Model/ImportDiff.ts`: per section — Settings (differs or not), Tabs (+ − ~), Activities (+ − ~).
- Per modified activity: points + − ~, tags + − ~ (matched by uuid, then by name), and labels: renamed, moved, settings modified (graphs, calendars, stats, filter, color, lock, description).
- `Model/ImportApply.ts`: `applyImport(device, backup, choices, env)` → new model.
- Choices: Settings on/off, Tabs on/off, Activities on/off, and per listed activity on/off.
- Modified activity, on: backup's fields (name, tab, settings, tags) win; points merged by uuid, backup wins when both changed a point; both sides' tombstones applied.
- Added activity, on: inserted with its backup order key; if its tab is missing here, the tab is created even with Tabs off.
- Removed activity, on: deleted with a tombstone.
- Tabs on: new tabs added, renames and order taken from the backup; a removed tab is deleted only if it ends up empty.
- Tombstones after import: union of both sides (only for changes applied).
- Tests: fixtures for every kind of change and choice; export then import into the same state gives no changes; your real backup compared against itself.

## Phase 3: import screen

- Settings → Import opens the review screen; nothing changes until Import is tapped.
- Backup held in memory (module variable), not passed through navigation params.
- Messages section, collapsed by default, hidden when empty; its icon is the worst level present; any error disables Import.
- Sections, each with a checkbox (on by default): Settings ("Some settings are different"), Tabs ("backup: +5 −2 ~3 tabs"), Activities ("backup: +2 −6 ~3 activities").
- Activities expands to every added, removed and modified activity, each with a checkbox (on = take the backup's change, off = leave this device's activity as it is) and its point/tag counts and labels.
- Sections with no changes are hidden; with no changes at all, the screen says the backup matches.
- "Replace everything" stays as a separate button with a confirmation.
- Locked activities: names hidden unless authenticated; importing requires unlock if any affected activity is locked.
- Summary toast after import.

## Open questions

- A unit change blocks the whole import as an error; alternatively it could only disable that one activity's checkbox. Block, as specified?
