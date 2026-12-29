# Manual Test Report: 1.2.0

Tested on 28 December 2026 by Claude, with the real Obsidian 1.15.1 (test vault), the real Tasks plugin and the real Todoist (account "Test").
Build: commit `2941e90`. The test cases are those of `manual-test-plan.md`.

## Result

The new command, the dialog and the deletion tag work as specified. The refactoring changed nothing that a user sees, and all six problems of 1.1.0 stay fixed.
Seven problems were found. The first one should be fixed before the release, because a single key press can delete tasks for good.

| # | Problem | Severity |
| --- | --- | --- |
| 1 | The dialog opens with the delete button already selected, so Enter deletes at once | High, new in 1.2.0 |
| 2 | Ignoring a file deletes its tasks after a minute, and neither the settings nor the README say so | Accepted, no change (decision 1) |
| 3 | A completed task is deleted for good when its line moves to a note that is not synced | Medium, not caused by 1.2.0, solved by 1.3.0 (decision 2) |
| 4 | Emoji made of several parts are taken apart, also in the note | Medium, not caused by 1.2.0 |
| 5 | A new line in a note that cannot be written gets another task with every sync | Low, not caused by 1.2.0 |
| 6 | A deletion tag with more than 128 characters is never taken off again | Low, new in 1.2.0 |
| 7 | A very long word in a title makes the list of the dialog scroll sideways | Low, new in 1.2.0 |

**Also open for the release:** the version is still 1.1.0 in `manifest.json`, `package.json` and `versions.json` (G5).

## Problems

### 1. Enter deletes the tasks as soon as the dialog opens

**Steps**
1. Take some tasks out of the synced notes.
2. Run "Delete orphaned tasks".
3. When the dialog appears, press Enter once.

**Expected:** Nothing is deleted without a deliberate choice.

**Actual:** The tasks are deleted permanently. In the test, one Enter deleted 30 tasks.

**Why it matters:** The dialog opens only after a sync, so a few seconds after the command. Someone who goes on typing in a note meanwhile can press Enter just when it appears. The button is not visibly selected either.

**Cause:** Obsidian selects the first button of a dialog. In `cleanup-modal.ts` that is "Delete marked only", or "Delete all" if no task is marked yet.

**Possible fix:** Select "Cancel" when the dialog opens. Selecting the list would also work, and would let the arrow keys scroll it at once.

### 2. Ignoring a file deletes its tasks after a minute

**Steps**
1. Sync a note with tasks.
2. Enter a pattern in "Ignore file patterns" that matches this note, or rename the note so that a pattern matches it.
3. Wait a little more than a minute.

**Expected:** From the README ("Moving a task out of the synced notes"): the tasks are marked after an hour and deleted two days later.

**Actual:** All tasks of the note are deleted in Todoist, without a notice. This also happens to a task that is marked already: one that was promised to stay until 30 December was gone at once.

**Cause:** This is on purpose. Rule 31 of the architecture rules, and the draft of 1.3.0, treat an ignored file as if it did not exist. But the user is not told. The README and the setting only speak of files "to skip". The setting is also saved with every letter typed, so an unfinished pattern such as `M*` counts if a sync runs at that moment.

**Decision:** Accepted as it is. Neither a warning nor a change of the behavior is needed.

### 3. A completed task is deleted when its line moves to a note that is not synced

**Steps**
1. Sync only one folder.
2. Complete a task, and let it sync.
3. Move its line to a note outside this folder, for example into an archive.

**Expected:** The task stays completed in Todoist, or at least takes the slow way with a notice.

**Actual:** After a minute it is deleted permanently, and with it the entry in the history of completed tasks. The same happens to a task that is up for deletion and is completed in Todoist while the dialog is open (D8).

**Cause:** `resolveAgainstAbsentTask` in `missing-line-sync.ts` deletes a completed task without checking whether its line still exists elsewhere. The same code is in 1.1.0.

**Decision:** Not part of 1.2.0. Rule 1 of the draft for 1.3.0 ("Completed tasks stay in Todoist") solves it.

### 4. Emoji made of several parts are taken apart

**Steps**
1. Write `- [ ] Family dinner 👩‍👩‍👧` into a note.
2. Let it sync.

**Expected:** The line stays as it is.

**Actual:** The plugin changes the line in the note: 👩‍👩‍👧 becomes 👩 👩 👧.

**Cause:** Such emoji are held together by an invisible character. `sanitizeTitle` in `external-text.ts` replaces every invisible character of a title that comes from Todoist by a space. The result differs from the note, so it is written there. The same code is in 1.1.0. By the code, this also affects descriptions, some flags and professions, and languages such as Persian that need these characters. Only the family emoji in a title was tested.

**Possible fix:** Replace only control characters and line breaks (`\p{Cc}`) and the invisible characters that change the direction of text, but keep U+200D and U+200C and the tag characters of flags.

### 5. A note that cannot be written gets new tasks with every sync

**Steps**
1. Make a note read-only.
2. Give it a task line without an id.
3. Let several syncs run.

**Expected:** At most one task.

**Actual:** Every sync creates another task: three after three syncs. They stay as long as the note cannot be written. About a minute after it can be written again, the extra ones are deleted and one is left.

**Cause:** The task is created before its id is written into the note. If writing fails, the next sync finds a line without an id again.

**Possible fix:** Remember for the failed note that a task was created for this line, or do not create tasks in a note whose last write failed. This is rare, so it can wait.

### 6. A deletion tag with more than 128 characters stays on the tasks

**Steps**
1. Enter a tag with 154 characters while tasks are marked.
2. Empty the setting again.

**Expected:** The tag is taken off.

**Actual:** Todoist shortens the tag to 128 characters without an error. The plugin looks for the long one, does not find it, and leaves the short one on the tasks.

**Possible fix:** Limit the setting to 128 characters.

### 7. A very long word makes the list scroll sideways

A title with 260 letters and no space made the list three times as wide as the dialog. Everything else stays usable.

**Possible fix:** `overflow-wrap: anywhere` for `.mirror-tasks-cleanup-list` in `styles.css`.

### Small remarks

- The README sentence "It lists all of them and asks whether to delete only the marked ones or all of them" is hard to read. Suggestion: "It shows a list of these tasks and lets you delete all of them, or only the marked ones."
- In the reading view, this version of Obsidian hides every block id by itself, also with the plugin switched off. So debug mode no longer makes the ids visible there (E15).

## Decisions

Made by Jan on 29 December 2026.

1. **Ignored files (problem 2):** Accepted. Ignored files count as if they did not exist, as the draft of 1.3.0 says too. No warning in the setting or the README.
2. **Completed tasks (problem 3):** Waits for 1.3.0.

## Test cases

OK = as expected. A number points to the problem above.

| ID | Result |
| --- | --- |
| A1, A2 | OK |
| A3, A4 | OK, exactly the chosen tasks were deleted |
| A5 | OK with 30 tasks |
| A6 | OK for Cancel, Escape and a click beside the dialog |
| A7 | OK, deleted 15 seconds after the line |
| A8, A9, A10 | OK |
| A11 | OK, only one dialog |
| A12 | OK |
| A13 | OK, everything is plain text. Very long words: 7. The family emoji: 4 |
| A14, A15 | OK in dark, light, low (430 px) and narrow (420 px) |
| A16 | OK, no title and no token in the log |
| A17 | OK, the list is reached with Shift+Tab and scrolls with the arrow keys. But see 1 |
| B1 to B6 | OK |
| B7 | OK for `#`, spaces, capitals, umlaut and `@`. Too long: 6 |
| B8 | OK, Todoist keeps `to-delete` and `To-Delete` as two labels |
| B9 | OK, the half tag was replaced, and Todoist's list of labels no longer had it |
| B10, B11 | OK |
| C1 to C4 | OK, notice and tag never appeared in a note |
| C5, C6 | OK, with a restart of the plugin instead of Obsidian |
| C7, C8, C9 | OK |
| D1 | OK for no folder, a missing folder and a pattern that ignores everything |
| D2 | OK for the tag setting and moved lines. Ignore pattern: 2 |
| D3 to D7 | OK |
| D8 | Moved task: OK. Completed task: 3 |
| D9 | OK, nothing was deleted. The two days start again |
| D10 | First half OK: exactly the 6 tasks due at 20:05 were deleted. The other 11 are due at 23:35, after the test |
| E1 to E8 | OK. In E3, both directions |
| E9 | OK, the other note was synced and nothing was deleted. But see 5 |
| E10 to E14 | OK |
| E15 | Hidden: OK. Shown: no longer possible, see the small remarks |
| F1 to F6 | OK |
| G1 to G4 | OK, see the plan |
| G5 | **Open:** still 1.1.0 |
| G6 | README checked, see 2 and the small remarks. DEVELOPMENT.md was being edited and was not checked |
| G7 | After the release |

## How it was tested, and what was not

- Most steps in Obsidian were run by a small helper script inside the test vault. It used the real commands, the real settings field and the real dialog. Changes in Todoist were made in its web app.
- One group of 12 tasks was marked after a real hour: 59 minutes after it left the synced notes it was not marked, after the full hour it was. For the other groups, the stored time was moved back by 61 minutes.
- The deletion tests ran in two Todoist projects of their own.
- The window of the test vault was hidden from about 19:52 on. The pictures of the dialog were taken by Obsidian itself.

**Not tested:** phone, two devices at once, no network, the messages about the API token, and the integration tests. The plan says what to look for.

**Restored afterwards:** settings, notes and stored links of the test vault, and the language of the account. My test notes (also "MT auto K" and "MT auto M"), tasks and projects are deleted. The 11 old tasks still carry the long tag of problem 6, and disappear with the first sync after 23:35.
