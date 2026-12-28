# More Usable Task Deletions

A task is **marked for deletion** once it carries the removal notice. It is **up for deletion, but not marked yet** while it is orphaned or out of scope without a notice, or while its line was deleted less than 60 seconds ago.

## Scenarios

### Scenario: Quick Clean Up
- **GIVEN** the user wants to clean up the tasks in Todoist after changes in Obsidian
- **WHEN** a quick deletion command in Obsidian is run
- **THEN** a sync runs first, after any sync already running, so the choice reflects the current state
- **AND** the user is shown the titles of the tasks and asked whether to delete just the tasks already marked for deletion, or any task that is up for deletion, but not marked yet, as well
- **AND** depending on the choice all matching tasks are deleted from Todoist instantly

### Scenario: Task Comes Back While the User Is Asked
- **GIVEN** the user is asked which tasks to delete
- **WHEN** the line of one of these tasks comes back before the user answers
- **THEN** that task is not deleted, since only tasks the user was shown and a second sync still finds up for deletion are

### Scenario: No Notes in Scope
- **GIVEN** the settings leave no note to sync
- **WHEN** the quick deletion command is run
- **THEN** nothing is deleted and the user is told why

### Scenario: Deletion Tag
- **WHEN** the user is entering the settings
- **THEN** he is able to configure a special tag that is put on tasks that are marked for deletion
- **AND** the default value for that tag is empty

- **WHEN** a task is marked for deletion
- **AND** a deletion tag is configured
- **THEN** it gets the deletion tag

- **WHEN** a task is marked for deletion
- **AND** the deletion tag is empty
- **THEN** the task does not get a deletion tag

- **WHEN** the deletion tag is changed or emptied while tasks are marked
- **THEN** the next sync replaces the old tag on these tasks or takes it off

- **WHEN** a marked task is back in scope or linked to a line again
- **THEN** the deletion tag is taken off, unless the task already had that tag before it was marked

## Requirements

1. The deletion tag never reaches a note.
2. The deletion tag is informational only: taking it off in Todoist does not stop the deletion.
3. An edit made in Todoist does not save a task from the quick deletion command.

## Maintenance Requirements

1. No Dependabot alert is open. All four current ones are of medium severity and concern development dependencies only:
   - `minimatch`: at least 11.0.8 (alerts 10 and 19)
   - `glob`: at least 14.0.6 (alert 9)
   - `moment`: at least 2.31.0 (alert 17), which `obsidian` 1.13.1 brings in as 2.29.4
2. The release workflow uses no action that targets Node.js 20. Currently these do: `actions/checkout@v4`, `actions/setup-node@v4` and `softprops/action-gh-release@v2`.
