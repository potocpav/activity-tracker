# Planned features

- [ ] Persistent timers as notifications
  - [ ] Show running timers on activity screen
- [ ] Automatic backups
- [ ] Minor features
  - [ ] Remember last tags for each activity
  - [ ] Unit conversions: kg <-> lbs, etc. This could include the ability to input values in different units - useful for climbing grades.
  - [ ] Desktop shortcuts for activities
  - [ ] Show stars in calendar instead of numbers for star ratings

# Changelog

### 4.2.0 (2026-12-24)

#### Major

- **Tiles layout per tab**: in Edit Tabs, tap a tab to show its activities as a list or as tiles. A tile shows the first stat and which of the last 7 days have a point. List cards lose their shadow and get rounder corners
- **Edit several data points at once**: select them in the data list and tap the pencil. Tick the fields to change on all of them; the rest stay as they are
- **Progressor connects by itself**: once connected, the Progressor screen reconnects to your device whenever it is nearby, and shows whether it is connected. Connect Device lists your devices (with battery, Disconnect and Forget) and the ones nearby. Recording starts reliably, and losing the device mid-recording says so
- **Clearer Progressor graph**: each pull is a shaded band with its average weight and length, the current pull is highlighted once it's long enough to count, and the scale adapts smoothly from under a kilo to a hundred, with your minimum pull weight as a dashed line

#### Minor

- **Clearer graph selections**: the selected bars stand on a soft band while the rest fade, and the trend runs across the whole graph, solid over the selection. Above the graph, a box gives the dates, the points, the average and the trend per bar, and on a graph colored by tags, a row per tag with its points, sum and share
- Duplicate a calendar or graph with the button beside its name, instead of from the rename dialog
- **Alternate tags after each pull**: for Progressor activities, pick a tag group (say Left → Right) and the selected tag moves on to the next one after every pull
- Data list: flatter cards without shadows, the value above its name, quieter day headers, and selection that is hard to miss: a check on each selected point and a tinted, outlined card
- Progressor: Tare works while recording; the screen stays on while recording; recording pauses when the app goes to the background
- Progressor: the Rest timer turns into a Pull timer during a pull, and the next rep shows on one line with its tags and, during a pull, its average weight
- Progressor: a compact layout without the graph for split screen
- Progressor: a workout left for over an hour starts afresh, instead of showing odd times
- Smoother screens throughout the app, the Progressor screen in particular, which could lag by seconds
- Reorder the overview's stats by long-pressing and dragging them; the first one is the one shown in the activity list
- Drag-and-drop no longer flickers when an item is dropped
- Period editor: lighter buttons and arrows, and From/To above their pickers
- In the data list, a day's checkbox selects all its points when only some are selected

#### Bug fixes

- Fix graphs sometimes drawing only their most recent bars, e.g. right after duplicating a graph
- Fix hairline gaps between the colors of tag-colored bars and calendar days, and uneven gaps between calendar days
- Fix duplicating a stat leaving out its unsaved edits: they are saved, and the copy opens

### 4.1.0 (2026-12-20)

#### Major

- New period editor for stats and the data list: days, weeks, months, quarters or years, counted from today ("Last month", "In 2 weeks") or fixed ("June 2026"), or a range from one to another. Drag sideways over a period to move it quickly
- Color calendar days and graph bars by the tags of a tag group, with a legend
- Analyse or edit your data in an AI chat: export activities, let the chat work on them, and bring the result back. See the FAQ
- Settings sorted into Data (Export Data, Import from File, Import from Clipboard) and Backup (Data Backup, Restore from Backup, Import from Loop Habit Tracker). Export Data lets you pick which activities to share
- No more lost edits: leaving a data point with unsaved changes asks first, and anything left unsaved (say, when the app closes) waits as a draft on the activity screen

#### Minor

- A calendar day, a graph selection ("Show points") and "Show data" open the data list with just those points, leaving the data list's own filter as it was
- Export CSV names each column with its unit, writes climbing grades as you know them, and adds notes, rating labels and tags
- Share a single activity from its ⋯ menu with Share JSON
- Open exported files with Activities, or share files and text to it from other apps
- Importing fixes small mistakes in edited files and tells you what it fixed
- Pick activities tab by tab when exporting or restoring
- "Export locked activities" is now "Backup locked activities". Export Data lists locked activities once unlocked
- On Android 13 and newer, screenshots work while locked activities are unlocked; the app switcher still hides them
- In filters, a single-tag group's "None" option reads "Not"

### 4.0.0 (2026-12-19)

#### Tabs

- Show activity tabs in a strip under the header; tap or swipe to switch tabs
- Add, rename, reorder and delete tabs in the new Tabs screen
- Move selected activities to another tab or a new one, or delete them together

#### Backup

- Replace Data Import with Restore from Backup: choose which activities and settings to restore, and whether to keep activities the backup doesn't have
- Add an "Export locked activities" setting
- Keep the identifiers of tabs, activities, data points and tags in exports, to allow merging exports in the future
- Record deleted items, to allow merging exports in the future

#### Filtering

- Filter graphs, calendars and stats like the data list: by tags, value bounds and notes. The data list shows its filter at the top, with a link to clear it
- Add a stat, calendar or graph from any filter, or show the data a graph's, calendar's or stat's filter matches
- Show the number of shown and total points on the data screen, and color the filter icon when filtering is active
- Search notes in any filter, ignoring case and accents
- Keep value filters when a sub-unit is renamed, and drop only those a unit change makes meaningless

#### Tag groups

- Put tags in groups, of which a point carries at most one tag each. Existing tags start in groups of their own
- Pick tags group by group, as rows of segmented buttons, when editing a point, on the BLE scale screen, and in filters
- Filter by any set of a group's tags, or by points without a tag of the group
- Saving merged groups lists the points with two tags of a group, which keep the leftmost, and can show them in the data list

#### Data points

- Step the data point date with arrows, and show the day's name
- A setting for when the day ends: at midnight, or at 3 a.m. for those who log late

#### Bug fixes

- Fix renaming a tag leaving the data list filtering on the old name
- Fix value filters leaving out points that show as the bound, such as a grade stored as 7.999 shown as 8
- Fix V-scale values just below a half grade showing the grade below, such as 1.4 as V0/V1 instead of V1/V2
- Fix fractional seconds showing a second too many, such as 0.74 s as 0:01.74

### 3.8.4 (2026-12-16)

- Fixed unsaved changes of a new data point being restored into a new data point on another day
- Opening the data point screen without changing anything no longer leaves unsaved changes behind

### 3.8.3 (2026-12-16)

- Fixed a bug where, after exporting data, deleting one data point could delete all data points of the activity, and editing one could duplicate it

### 3.8.2 (2026-11-19)

- Added obfuscation, upgraded expo

### 3.8.1 (2026-11-15)

- Keep the data point draft when going back, until it is saved or deleted

### 3.8.0 (2026-11-12)

- Tweaks and fixes
- Add future date input
- Filter and sort the data list by date, value, tags and notes
- Save a draft data point when the app is closed

### 3.7.0 (2026-09-14)

- Add ratings
- Add locked activities
- Show a small dot in calendar where a note is present

### 3.6.1 (2026-08-30)

- Fixed a bug which could cause data loss

### 3.6.0 (2026-08-30)

- Removed the react-native-paper dependency
- Improved taking long notes to enable the diary use-case
- Improved dialogs and keyboard avoidance
- Fixed several bugs

### 3.5.0 (2026-08-26)

- Upgrade to Expo SDK 57
- Import Loop Habit Tracker data into a new tab
- Substantial performance improvements
- Fixed a crash on duplicated point handling
- More robust context menus

### 3.4.1 (2026-01-01)

- Remove Tindeq Progressor from experimental features

### 3.4.0 (2025-12-21)

- Add French and Font slash grades
- Multiline data point notes
- Add "This Quarter" time period to statistics
- Fix a bug in "Daily %" calculations
- Fix a bug with the last month of the year being excluded from statistics

### 3.3.1 (2025-11-30)

- Renaming activity tabs
- Fix a screen navigation bug

### 3.3.0 (2025-10-23)

- Activity tabs
- New data point list design
- Swipe to delete data points
- Polish Bluetooth integration with Tindeq Progressor
- Allow duplicate activity names

### 3.2.0 (2025-10-13)

- Fix data import (3.1.0 bug)
- Replace Date picker with a native widget
- Add Time picker for hourly time units
- Add chart mode "Points" where every data point is displayed individually
- Improve default graph display

### 3.1.0 (2025-10-10)

- Import data from [Loop Habit Tracker](https://loophabits.org/)
- Add statistics and regression line to selected ranges in graphs
- Experimental [Tindeq Progressor](https://tindeq.com/product/progressor/) support
- New icons, UX tweaks

### 3.0.0 (2025-09-29)

- Improve graph scrolling
- Properly display units in graphs
- Remove line-mean graph type (temporarily?)
- Redesign the data list screen
- Move clone buttons for stats, calendars and graphs into their modals
- Add links to Google Play, FAQ and Privacy Policy in Settings
- Add percentage units

### 2.4.0 (2025-09-22)

- Redesign unit selection dialog
- Add YDS, French and Font climbing grade systems
- Introduce new weight and distance units

### 2.3.1 (2025-09-19)

- Fix crash when adding a third measurement unit
- Prevent content from being cut off by the system bars
- Various improvements and fixes based on user feedback

### 2.2.1 (2025-09-11)

- General improvments based on user feedback
- JSON import validation & data point sorting

### 2.2.0

- Introduce beginner hints
- Forms now indicate which fields are filled incorrectly
- Introduce distance units

### 2.1.0

- Improve beginner user experience
- Climbing grade unit picker
- Stopwatch for time measurements

### 2.0.0

- Multiple calendars and graphs per activity
- Introduce rich units and specialized value input
  - New unit types: counter, time units, weight, climbing grades

### 1.0.0

- Activity management
- Data point management
- Tags, filtering
- Summary values, calendars and graphs
- Settings
- Data import and export
