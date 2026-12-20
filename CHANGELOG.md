# Planned features

- [ ] Handle large number of data points
  - [x] Bulk selection
  - [ ] Bulk editing
  - [ ] Bulk deletion
- [ ] Persistent timers as notifications
  - [ ] Show running timers on activity screen
- [ ] Performance improvements
  - [ ] Debug BLE Input performance
- [ ] Optimize for tablets
- [ ] Automatic backups
- [ ] Minor features
  - [ ] Remember last tags for each activity
  - [ ] BLE Input font size debugging
  - [ ] Unit conversions: kg <-> lbs, etc. This could include the ability to input values in different units - useful for climbing grades.
  - [ ] Desktop shortcuts for activities
  - [ ] Show stars in calendar instead of numbers for star ratings
  - [x] Allow opening data list from graph by a link in the stats overlay
- [ ] Bugs
  - [ ] Opening data list from calendar opens an empty data screen

# Changelog

### 4.1.0 (In Progress)

- Color calendar days and graph bars by the tags of a tag group, in proportion to each tag's part of the value, with a legend
- In filters, a single-tag group's "None" option reads "Not"
- New period editor for stats and the data list: all time or the last active day, or days, weeks, months, quarters or years, either relative to today (Last month, In 2 weeks) or absolute (June 2026), optionally from one to another; drag sideways over a period to scroll it
- A calendar day, a graph selection ("Show points"), a tag conflict and "Show data" open the data list with their own filter, leaving the data list's saved filter alone
- Leaving the data point editor with changes asks to discard them. Unsaved input left behind otherwise (e.g. the app killed) is kept as a draft, up to 5 per activity, shown on the activity screen to open again or delete
- Export CSV has a single header row naming each value with its unit, climbing grades as written and as numbers, rating labels, notes, and a column per tag group
- Exported files describe their own format, so AI chats can read and edit them; see the FAQ
- Settings: Export Data picks the activities (and settings) to export; Data Backup saves everything (locked activities as the renamed "Backup locked activities" setting says); Import from File and Import from Clipboard bring edited data back through the Restore Backup screen
- Share an activity as JSON from its ⋯ menu
- Open or share JSON files and text to Activities from other apps
- Importing fixes small slips in edited files (unknown fields, missing uuids, stray tags, hex colors) and lists what it fixed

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
