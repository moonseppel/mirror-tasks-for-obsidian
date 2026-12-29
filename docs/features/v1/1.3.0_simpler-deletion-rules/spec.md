# Simpler Deletion Rules

1. **Completed tasks** stay in Todoist.
2. **Line deleted:** its open task is deleted after 5 minutes.
3. **Line in a place where it is no longer synced:** its open task is marked after 1 hour and deleted 2 days later.
4. **Task deleted in Todoist:** its line is removed, unless it was changed since the last sync.

Only rule 1 and the 5 minutes in rule 2, previously 60 seconds, are new.

## Scenarios

### Scenario: Line of a Completed Task Is Gone
- **GIVEN** a task is completed in Todoist
- **WHEN** its line is deleted, moved to a note that is not synced, or loses the filter tag
- **THEN** the task stays in Todoist, unmarked

- **WHEN** the task is reopened in Todoist while its line is still gone
- **THEN** it is marked after 1 hour and deleted 2 days later

- **GIVEN** an open task is marked for deletion
- **WHEN** it is completed in Todoist
- **THEN** the notice and the deletion tag are taken off, and the task stays

### Scenario: Line of an Open Task Is Deleted
- **GIVEN** a task is open in Todoist
- **WHEN** its line has been missing from every note for 5 minutes
- **THEN** the next sync deletes the task

- **WHEN** the line comes back within these 5 minutes
- **THEN** the task is kept and syncs as before

### Scenario: Line Is Moved to an Ignored File
- **WHEN** the line of an open task is moved to an ignored file
- **THEN** it counts as deleted, since ignored files are treated as if they did not exist

### Scenario: Quick Clean Up
- **WHEN** the command "Delete orphaned tasks" is run
- **THEN** it also lists open tasks whose line was deleted less than 5 minutes ago
- **AND** it never lists completed tasks

## Requirements
1. Only the wait before a deletion changes. The 60 seconds that a line with an unknown block id waits before a task is created for it stay.
2. The README, `DEVELOPMENT.md` and the architecture rules describe the new rules.

## Non-Features
1. A completed sub-task is still deleted when its open parent is, since Todoist deletes sub-tasks along with their parent.
2. A line that is checked and then deleted or moved out of the synced notes before the next sync still counts as open, so its task is deleted.
3. A line that comes back after more than 5 minutes, or reaches a device that late, may get a new task. What only Todoist knew, such as comments, is lost.
