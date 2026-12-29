# Implementation Plan: 1.3.0, Simpler Deletion Rules

Temporary file, deleted once the feature is finished. Work happens directly on `main`, without a branch.

## Decisions

1. The plugin keeps its stored link to a completed task whose line is gone. So it knows the task was completed, needs no request for it in later syncs, and a line that comes back, checked, is not turned into a second task. The price is one small entry in `data.json` per such task, which is never cleaned up.
2. A task reopened in Todoist is recognized by that link: it says "completed", while Todoist lists the task as open. It is left to the slow deletion.
3. If a marked task is completed in Todoist, its notice and tag are taken off, since the notice would announce a deletion that no longer happens. This is not possible for a task without a link: Todoist's list leaves out completed tasks, so the plugin never sees it again. It stays, with an outdated notice.
4. Only the wait before a deletion becomes 5 minutes. New lines and copied lines keep their 60 seconds.
5. The 5 minutes start over when Obsidian is closed, since the plugin remembers only while it runs since when a line has been missing. Saving the time could make a device that is opened after a day delete a task before its notes have arrived.

## Slices

### Slice 1: Never delete a completed task
- `missing-line-sync.ts`, line missing past its wait:
  - The link says "completed": do nothing, neither a request nor a deletion. This covers completed tasks as well as reopened ones, which `orphan-housekeeping.ts` already marks and deletes on the slow schedule.
  - The link says "open", but the lookup finds the task completed: take off a mark through `OrphanHousekeeping.restore`, record the task as completed in the link, and keep both.
- `task-sync.ts` passes the housekeeping on to `MissingLineSync`.
- Tests, written before the change:
  - The test "removes a task that turns out to have been completed once its line has already gone missing" expects the opposite.
  - A completed task stays when its line is deleted, moved to a note that is not synced, or loses the filter tag, and later syncs send no request for it.
  - A reopened task is not deleted fast, but marked after 1 hour and deleted 2 days later.
  - A checked line that comes back creates no second task.
  - A marked task loses its notice and tag when it is completed, while a tag it had before stays.
  - The cleanup command lists no completed task, but does list a reopened one.
  - Against the real Todoist: the labels of a completed task can be changed. If not, only the notice is taken off, and decision 3 is adjusted.
- Commit, together with `spec.md`: `feat: keep completed tasks when their line is gone`

### Slice 2: Wait 5 minutes before a deletion
- `task-sync.ts`: a constant of its own for the wait before a deletion, used only by `MissingLineSync`.
- Tests: the ones that wait 60 seconds for a deletion wait 5 minutes. New ones: nothing is deleted after 4 minutes, a line back after 4 minutes keeps its task, a new line still gets its task after 60 seconds, and the cleanup command lists a line deleted 4 minutes ago.
- Commit: `feat: wait 5 minutes before deleting the task of a deleted line`

### Slice 3: Documentation
- `architecture-rules.md`: rule 11 (5 minutes), rules 13, 15 and 31 (only open tasks), and a new rule that the plugin never deletes a completed task itself.
- `DEVELOPMENT.md`: the sections about scope, orphaned tasks and task deletion.
- `README.md`: one short addition to "Deleting", that completed tasks stay in Todoist.
- `claude.md` and `gemini.md` alike: deletion sync, completed tasks, status.
- Run `npm run lint`, `npm run build` and `npm run test:all`, and copy the build into the test vault.
- Commit: `docs: describe the simpler deletion rules`

### Slice 4: Manual test
- Delete the line of an open task: the task is gone after about 5 to 10 minutes.
- Delete the line of a completed task, and move another one out of the synced folder: both tasks are still completed in Todoist after 10 minutes.
- Reopen one of them in Todoist: it is marked after 1 hour. The deletion 2 days later is only covered by the automatic tests.
- Run the cleanup command right after deleting a line: the task is listed.
- **Stop here until you say the test has passed.**
- Commits: one `fix:` per problem

### Slice 5: Version bump and release
- Bump the version to 1.3.0 in `package.json`, `package-lock.json`, `manifest.json` and `versions.json`.
- Delete this plan.
- Commit: `chore: bump the version to 1.3.0`
- Ask before pushing `main` and the tag `1.3.0`. The tag starts the release.
