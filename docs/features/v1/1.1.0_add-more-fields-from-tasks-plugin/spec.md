# Add More Fields From the Tasks Plugin

## Scenarios

### Scenario: Add Due Date
- **GIVEN** a task in Obsidian has a due date
- **WHEN** a task is synced
- **THEN** the task in the task provider also gets the due date from Obsidian

- **GIVEN** a task in the task provider has a due date
- **WHEN** a task is synced
- **THEN** the task in Obsidian also gets the due date from taks provider

### Scenario: Add Recurrence
- **GIVEN** a task in Obsidian is recurring
- **WHEN** these changes are synced
- **THEN** the task in the task provider also gets the recurrence setting from Obsidian

- **GIVEN** a task in the task provider is recurring
- **WHEN** these changes are synced
- **THEN** the task in Obsidian also gets the recurrence setting from task provider

### Scenario: Complete a Recurring Task
- **GIVEN** a recurring task is synced
- **WHEN** it is completed in Obsidian, where the Tasks plugin adds a new line for the next occurrence
- **THEN** the task in the task provider is completed for good
- **AND** the new line is synced as a new task

- **WHEN** it is completed in the task provider, which moves it to its next date
- **THEN** the line in Obsidian stays open and gets the next due date

### Scenario: Recurrence the Other Side Does Not Support
- **GIVEN** a task has a recurrence setting that cannot be expressed on the other side
- **WHEN** the task is synced
- **THEN** a warning is logged and a sentence naming that recurrence setting is added to the description on the other side
- **AND** the sentence is never synced back, is updated when the recurrence setting changes, and is removed when it no longer applies
- **AND** all other fields of the task are still synced

### Scenario: Complete a Recurring Task Whose Rule Only One Side Knows
- **GIVEN** only the task provider knows the rule a task recurs by
- **WHEN** the line is completed in Obsidian, with any checkbox mark
- **THEN** the task moves to its next date in the task provider
- **AND** the line is unchecked again and gets that date

- **GIVEN** only the Tasks plugin knows the rule a task recurs by
- **WHEN** the task is completed in the task provider
- **THEN** the line is completed through the Tasks plugin, which adds the line of the next occurrence

### Scenario: Task Deleted in the Task Provider
- **GIVEN** a task is deleted in the task provider
- **WHEN** its line did not change since the last sync
- **THEN** the line is removed together with its description, and remaining sub-tasks move up to its level

- **WHEN** its line changed since the last sync
- **THEN** the task is created again from the line, and so are the deleted tasks of its sub-tasks

### Scenario: Add Completion Date
- **GIVEN** a task in Obsidian has a completion date
- **WHEN** a task is synced
- **THEN** the task in the task provider also gets the completion date from Obsidian

- **GIVEN** a task in the task provider has a completion date
- **WHEN** a task is synced
- **THEN** the task in Obsidian also gets the completion date from taks provider

### Scenario: Add Priority
- **GIVEN** a task in Obsidian has a priority
- **WHEN** these changes are synced
- **THEN** the task in the task provider also gets the priority from Obsidian

- **GIVEN** a task in the task provider has a priority
- **WHEN** these changes are synced
- **THEN** the task in Obsidian also gets the priority from task provider

### Scenario: Sync Conflicts
- **GIVEN** any of the new fields is synced between the task provider and Obsidian
- **WHEN** a sync conflit arises
- **THEN** the conflict is handled by the established conflict resolution

## Architecture
1. Priorities are matched like in the list below (Obsidian to Todoist). When syncing back from Todoist, be sure that a 1 does not overwrite a "high" and so on.
- Highest = 1
- High = 1
- Medium = 2
- Low = 3
- Lowest = 3
- None = 4
2. Datetimes just lose their time, when synced to date, but may not overwrite a time whne being synced back. When date syncs to datetime, datetime gets 0:00:00 time. Timezone is always local time of the device in which the code runs.

## Requirements
1. The new fields are synced only while the Tasks plugin is enabled. Without it, everything works as before.
2. A completion date is sent to Todoist together with the completion. Changing it afterwards has no effect in Todoist, so such a change stays in the note.
3. Recurrence rules set in Todoist are read in English and German only. A rule whose meaning cannot be confirmed against Todoist counts as not supported.
4. A line counts as changed when its title, checkbox, description, tags, due date, priority or recurrence changed. Moving it below another task does not count.
5. A recurrence rule without a due date gets the first date Todoist finds, also when the line has a scheduled or start date. Those two are never sent as a due date.

## Non-Features
1. The created date is not synced in either direction. Todoist does not allow setting it.
