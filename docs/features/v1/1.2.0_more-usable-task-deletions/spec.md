# More Usable Task Deletions

A task is **marked for deletion** once it carries the removal notice. It is **up for deletion, but not marked yet** while it is orphaned or out of scope without a notice, or while its line was deleted less than 60 seconds ago.

## Scenarios

### Scenario: Quick Clean Up
- **GIVEN** the user wants to clean up the tasks in Todoist after changes in Obsidian
- **WHEN** a quick deletion command in Obsidian is run
- **THEN** a sync runs first, after any sync already running, so the choice reflects the current state
- **AND** the user is told in plain words that all tasks are deleted from Todoist that came from the notes but are no longer synced from there, and is shown their titles
- **AND** he can only delete all of them or cancel: the dialog neither tells marked tasks from unmarked ones nor lets him pick tasks
- **AND** every task that can be deleted is listed, however many there are, in a list that scrolls while the buttons stay in view
- **AND** once he confirms, all of them are deleted from Todoist instantly, marked or not

### Scenario: Task Comes Back While the User Is Asked
- **GIVEN** the user is asked whether to delete the tasks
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
4. The deletion tag is at most as long as Todoist stores it, 128 characters, so it is always recognized and taken off again.
5. Emoji and scripts held together by invisible characters, such as 👩‍👩‍👧 or Persian words, stay whole in titles and descriptions.

## Maintenance Requirements

1. No Dependabot alert is open. All four current ones are of medium severity and concern development dependencies only:
   - `minimatch`: at least 11.0.8 (alerts 10 and 19)
   - `glob`: at least 14.0.6 (alert 9)
   - `moment`: at least 2.31.0 (alert 17), which `obsidian` 1.13.1 brings in as 2.29.4
2. The release workflow uses no action that targets Node.js 20. Currently these do: `actions/checkout@v4`, `actions/setup-node@v4` and `softprops/action-gh-release@v2`.

## Refactoring

None of this changes what the plugin does or what the user reads.

1. `task-sync.ts` has 502 lines and does three jobs. It is split by job:
   - `task-sync.ts` keeps the whole run: project, scope, order of the steps, saving.
   - A new file syncs one note: read it, go through its lines, write its edits, report its failure.
   - A new file decides what happens to one task line: skip, create, re-link, sync, recreate or remove.
2. Syncing the completion of a task moves out of `linked-line-sync.ts` into a file of its own, as the parent and the Tasks plugin's fields already have one.
3. The tests about nested tasks move out of `todoist-provider.test.ts` (672 lines) into a file of their own.
4. `sync-pass.ts` only describes a sync pass. Collecting the changes to a note moves into a file of its own.
5. The id of the Tasks plugin and the block id prefix `mt-` are each defined in one place only.
6. No text outside the Todoist module names Todoist or assumes an API token:
   - The sentence about an unreadable recurrence and the log messages of the sync take the name from the provider.
   - The messages about a missing or rejected API token come from the Todoist module.
   - The old setting names that contain `todoist` are still read, but by the Todoist module.
7. Every helper the plugin hands to `TaskSync` is required, so the build fails if one is missing. The tests supply their own defaults.
8. `isTaskLink()` in `task-links.ts` is simplified from a cyclomatic complexity of 20 to at most 10. It still accepts and rejects the same stored links.
9. The files split here have at most about 250 lines each, and the existing tests pass with their expectations unchanged.
