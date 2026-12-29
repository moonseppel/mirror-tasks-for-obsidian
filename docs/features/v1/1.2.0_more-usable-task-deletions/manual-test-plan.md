# Manual Test Plan: 1.2.0

Written on 28 December 2026 by Claude, and rechecked the same day after the refactoring.
Basis: `spec.md` and commit `2941e90`. All 1,572 offline tests pass there. The tests with Obsidian and Todoist have not been run yet; of section G, some checks are done.

It covers what the automated tests cannot show: the real dialog, the real settings, the real Todoist, and the timing between them.

**Priority:** 1 = must pass before the release, 2 = should pass, 3 = if time allows.

## Decisions

Made by Jan on 28 December 2026.

1. **The dialog shows every task it will delete.** Until then it showed at most 10 titles per group and "and N more". Changed in commit `551bf7e`: both groups are in one list that scrolls, at most 40 % of the window high, with the buttons below it.
2. **No warning about tasks of another vault.** If two vaults sync with the same Todoist project, each sees the tasks of the other as orphaned, and "Delete all" deletes them. This is accepted.

## Preparation

1. Commit `2941e90` or later is built and loaded in the test vault. On 28 December the files there matched this commit. Obsidian has to be restarted, or the plugin switched off and on, so it really runs them.
2. The window of the test vault is open and visible, with the developer console. Chrome is signed in to the Todoist account "Test".
3. Back up the test vault, and note the current plugin settings.
4. Create a Todoist project `MT 1.2.0 test` and select it in the plugin settings. The dialog only offers tasks of the selected project, so "Delete all" cannot reach any other task.
5. **At least 65 minutes before the main part:** sync the notes for the tests that need marked tasks, then take their lines out of the scope. A task is marked only after one hour.
6. Nobody else edits the test vault or the account while the tests run.

Afterwards, the project, the test notes and all changed settings are put back.

## A. Command and dialog

| ID | Prio | Test | Expected |
| --- | --- | --- | --- |
| A1 | 1 | Open the command palette and search for "Delete orphaned tasks" | The command is there and opens the dialog |
| A2 | 1 | Run it with marked and unmarked tasks | Two groups with correct counts and titles, and the buttons "Delete marked only", "Delete all" and "Cancel" |
| A3 | 1 | Choose "Delete marked only" | Exactly the marked tasks are gone in Todoist, the others stay. The message names the right number |
| A4 | 1 | Choose "Delete all" | All tasks shown are gone. Tasks that are still synced stay |
| A5 | 1 | Run it with 30 tasks in both groups together, then "Delete all" | All 30 titles can be read by scrolling, and no line says "and N more". The buttons stay in view while scrolling. All 30 are deleted |
| A6 | 1 | Close the dialog by Cancel, by Escape and by a click beside it | Nothing is deleted each time |
| A7 | 1 | Delete a line and run the command within 60 seconds | The task is listed as "Not marked yet" and can be deleted at once |
| A8 | 1 | Put a line back while the dialog is open, then "Delete all" | Its task survives. The message says that 1 task was left out |
| A9 | 1 | Change title and date of a listed task in Todoist while the dialog is open, then delete | The task is deleted anyway |
| A10 | 1 | Run it when nothing is up for deletion | No dialog, only the message that there is nothing to delete |
| A11 | 2 | Run it while a sync is running, and run it twice in a row | It waits for the sync. Only one dialog opens |
| A12 | 2 | Only marked tasks; only unmarked tasks | Only the button that makes sense is offered, besides Cancel |
| A13 | 2 | Titles that are very long, contain Markdown, a link, HTML or emoji | Readable, shown as plain text, layout not broken |
| A14 | 2 | Let a scheduled sync run while the dialog is open | The dialog stays usable and the result is right |
| A15 | 2 | Look at the dialog with 30 tasks in light and dark mode, in a narrow and in a low window | Everything readable, no button cut off, and it can be seen that the list goes on |
| A16 | 2 | Check the console afterwards, with debug mode on | No task title and no token in the log, no error |
| A17 | 3 | Use the dialog with 30 tasks by keyboard only | The list can be scrolled and every button reached |

## B. Marking and deletion tag

| ID | Prio | Test | Expected |
| --- | --- | --- | --- |
| B1 | 1 | Open the settings | "Deletion tag" is below the project, is empty, and its text is understandable |
| B2 | 1 | Set a tag and let a task get marked | It gets the notice and the tag. Its other labels stay |
| B3 | 1 | Leave the tag empty and let a task get marked | Notice, but no tag |
| B4 | 1 | Set the tag while tasks are already marked | They get it with the next sync. Unmarked ones do not |
| B5 | 1 | Change the tag, then empty it | The old one is replaced, then taken off |
| B6 | 1 | Take the tag off in Todoist | It is not put back. The task still counts as marked and can be deleted |
| B7 | 2 | Enter ` #to-delete `, a tag with a space, one with capitals, one with an umlaut, `@test` | Saved without `#` and spaces around it. Todoist accepts it, or the user is told. No sync fails |
| B8 | 2 | Tag `to-delete` for a task that already has the label `To-Delete` | The label of the user is still there after the mark is taken off. How the real Todoist treats capitals is not known |
| B9 | 2 | Let a sync start while the tag is only half typed | The half tag disappears with the next sync. Check whether it stays in Todoist's list of labels |
| B10 | 2 | Read the notice of a marked task that has a description of its own | Its own text is kept, the notice is there once, the time is local |
| B11 | 3 | Use the same tag as a tag already in the notes, and as the "Tag" setting for the scope | No tag added to or removed from a note, no task wrongly taken into the scope |

## C. A line comes back

| ID | Prio | Test | Expected |
| --- | --- | --- | --- |
| C1 | 1 | Bring the line of a marked and tagged task back | Notice and tag are gone in Todoist. **Neither ever appears in the note** |
| C2 | 1 | The same, with a changed title, date and description in the note | The changes reach Todoist and are not reverted |
| C3 | 1 | The same, for a task that had the tag as its own label before | Its own label stays |
| C4 | 1 | Delete an out-of-scope task by the command, then bring its line back | The line and its description stay and become a new task |
| C5 | 1 | C4 with a restart of Obsidian in between | The same |
| C6 | 2 | Restart Obsidian while tasks are marked | Marks, dates and tags are still known |
| C7 | 2 | Bring back a line whose recurrence Todoist does not support | The sentence naming the rule is there again after at most one more sync |
| C8 | 2 | Bring back a marked parent with sub-tasks | The nesting is right on both sides |
| C9 | 2 | Undo the deletion of a line after its task was deleted by the command | The line stays and becomes a new task |

## D. Scope and safety

| ID | Prio | Test | Expected |
| --- | --- | --- | --- |
| D1 | 1 | Settings that select no note, then run the command | Nothing is deleted, and the message says why |
| D2 | 1 | Take tasks out of the scope in each way: folder, "Tag" setting, ignore pattern, moved note | They are listed, and nothing that is still in the scope |
| D3 | 1 | Delete a parent whose sub-task is still synced | The sub-task survives and becomes a task of its own |
| D4 | 1 | A task whose description carries the id of another vault | It is listed and deleted by "Delete all", without a special warning (decision 2) |
| D5 | 1 | Many tasks out of the scope because of a changed setting, then "Delete all" | Every one of them is named in the dialog before it is deleted, and the count is right |
| D6 | 2 | Marked parent with an unmarked sub-task, "Delete marked only" | Only the parent is deleted |
| D7 | 2 | Whole tree up for deletion, "Delete all" | All of it is gone, without an error |
| D8 | 2 | A listed task is completed, or moved to another project, while the dialog is open | It is not deleted. The message counts it as left out |
| D9 | 2 | Change the project in the settings while tasks are marked, then change it back | Nothing is deleted by mistake. Note whether the two days start again |
| D10 | 2 | The automatic way without the command: marked after one hour, deleted two days later | Works as before. See below |

**D10 is already running:** 17 old tasks in the Inbox are due today, 6 at 20:05 and 11 at 23:35. If the test vault is open then, it can be checked tomorrow whether exactly these are gone.

## E. After the refactoring

The refactoring went further than first planned. Besides the split of `task-sync.ts` it moved the sync of the completion, the collecting of note changes, the messages about the API token and the old setting names, and it rewrote the check of stored links. None of it may change what the user sees. So everything it touched is run once with the real apps.

| Moved to | What it does | Checked by |
| --- | --- | --- |
| `task-line-sync.ts` | Decides what happens to one line | E1, E4, E6, E7, C1 to C5 |
| `note-sync.ts` | Syncs one note, reports its failure | E9, E10 |
| `completion-sync.ts` | Completing, also of recurring tasks | E2, F1, F2, F6 |
| `pass-edits.ts` | Collects the changes to a note | E8, E10, F2 |
| `task-links.ts` | Checks the stored links | E12 |
| `todoist-legacy-settings.ts` | Reads old setting names | E13 |
| `todoist-error.ts` | Messages about the API token | See "Not possible for Claude" |

| ID | Prio | Test | Expected |
| --- | --- | --- | --- |
| E1 | 1 | New line, completed new line, line without text | Only the first becomes a task |
| E2 | 1 | Change title, tag, description, date, priority and checkbox on each side | Arrives on the other side |
| E3 | 1 | Same field changed on both sides | The newer one wins |
| E4 | 1 | Task deleted in Todoist: unchanged line, changed line, changed parent with sub-tasks | Line removed; task created again; sub-tasks created again too |
| E5 | 1 | Line deleted in the note | Task gone after 60 seconds |
| E6 | 1 | Line moved to another note, copied in the same note, copied to another note | Keeps its task; every copy gets its own |
| E7 | 1 | Task moved to another project in Todoist | Keeps syncing |
| E8 | 1 | Sub-tasks added on each side, moved in and out of a parent | Same nesting on both sides |
| E9 | 2 | Two notes, one of which cannot be synced | The other one is still synced, and no task of the failing one is deleted |
| E10 | 2 | Type in a note while a sync runs | No typed text is lost |
| E11 | 2 | Tag filter on, then off | Lines without the tag are left alone, then synced |
| E12 | 1 | Load the new version with the stored data of the old one | Every line keeps its task. No task is created twice, and the console names no unreadable entries |
| E13 | 2 | In a copy of the test vault: stored data with the old names `todoistProjectId` and `todoistProjectName` | The project is still selected |
| E14 | 2 | A note that already carries a sentence about an unreadable rule, and one that gets a new one | The old sentence is not doubled. The new one says "the rule set in Todoist", as in 1.1.0 |
| E15 | 2 | Reading view with debug mode off, then on | The ids `^mt-…` are hidden, then shown |

## F. Problems found in 1.1.0

They were fixed after the last manual test and have not been tested by hand in this session since. All of them run through the refactored code. F1, F2 and F6 matter most, since the sync of the completion was moved to a new file.

| ID | Prio | Test | Expected |
| --- | --- | --- | --- |
| F1 | 1 | `every 3rd workday` set in Todoist, line completed in Obsidian | Series goes on in Todoist, the line is open again with the next date |
| F2 | 1 | `every 2 months on the 15th` in the note, task completed in Todoist | The Tasks plugin adds the line of the next occurrence |
| F3 | 1 | German account: `jeden Montag um 9 Uhr`, `jeden 27.`, `jeden zweiten Freitag` | The right 🔁 in the note. The last one means every other Friday |
| F4 | 1 | Task deleted in Todoist, only the date changed in the line | Line stays, task is created again |
| F5 | 2 | `every other day`, `every quarter`, `every weekend` set in Todoist | The right 🔁 in the note |
| F6 | 2 | Completed recurring line with "delete on completion" 🏁 | No line and no task left over or missing |

## G. Checks without Obsidian

| ID | Prio | Test | Expected | Result on 28 December, commit `2941e90` |
| --- | --- | --- | --- | --- |
| G1 | 1 | Offline tests, lint, type check and build | All pass | OK, 1,572 tests. The build equals the files in the test vault |
| G2 | 1 | Compare the tests with commit `0d31f01` | No expectation changed by the refactoring | OK. Only the test about ten titles in the dialog was replaced, because of decision 1. 13 others moved to another group, 74 are new |
| G3 | 1 | Length of the files that were split | At most about 250 lines | OK. The longest is 253 lines, a test file |
| G4 | 1 | `npm ci` and `npm audit` with Node 24 | No error, no finding | OK |
| G5 | 1 | Version in `manifest.json`, `package.json` and `versions.json` | 1.2.0 everywhere, equal to the tag | **Open:** still 1.1.0 |
| G6 | 2 | README and DEVELOPMENT.md against what was seen | They match | Open until the tests with Obsidian are done |
| G7 | 2 | After the release: workflow and Dependabot | No Node 20 warning, no open alert | Open until the release |

G1, G2 and G4 have to be repeated if the code changes again.

## Not possible for Claude

- **Phone:** dialog and setting on iOS or Android, especially with a long list of tasks.
- **Two devices at once:** run the command on one device while the other has not received the latest notes yet. This matters, because lines still missing there look like orphaned tasks.
- **Without a network:** the command has to say that syncing failed, and delete nothing. Someone has to switch the network off.
- **Messages about the API token:** remove the token from the settings, then select it again. The texts have to be the same as in 1.1.0. Claude does not handle tokens.
- **Integration tests:** they need the Todoist token.
