# Manual Test Report: 1.1.0

Tested on 27 December 2026 by Claude, with the real Obsidian (test vault), the real Tasks plugin 8.4.0 and the real Todoist (account "Test").
Build: commit `625651c`. All 1,268 offline tests and all 45 integration tests passed before the manual tests.
A second session tested the same commit partly without Obsidian (see [How it was tested](#how-it-was-tested-and-what-was-not)). It added problems 6 and 7.

## Result

The fields of the Tasks plugin sync reliably in both directions, and all conflicts were resolved as specified.
Seven problems were found. The first one should be fixed before the release, because recurring tasks silently stop.

| # | Problem | Severity |
| --- | --- | --- |
| 1 | Completing a task in Obsidian ends its series for good, if only Todoist understands the rule | High |
| 2 | German recurrence rules from Todoist are not supported | Medium, but causes 1 for every German rule |
| 3 | A recurring task with only a scheduled or start date gets an invented due date | Medium |
| 4 | A line is deleted although its due date was just changed in the note | Medium |
| 5 | Some everyday English rules are treated as not supported | Medium, also causes 1 |
| 6 | The removal notice of an orphaned task can appear twice | Low, not caused by 1.1.0 |
| 7 | The removal notice shows its time in UTC without saying so | Low, not caused by 1.1.0 |

Problems 1 and 2 need separate fixes: even with German support, some rules will stay unsupported and must not end a series.

## Retest after the fixes

Repeated on 27 December 2026 with commit `aa23080`, in the real Obsidian 1.12.7 with the real Tasks plugin 8.4.0 and the real Todoist: once with the account set to English, once to German, with the same results. It ran in a separate Obsidian with a vault and a Todoist project of its own, both deleted afterwards. The account is set to English again.

| # | Result |
| --- | --- |
| 1 | Fixed: `every 3rd workday` moves on to its next date when the line is completed in Obsidian. The other way round, a rule only the Tasks plugin knows (`every 2 months on the 15th`) gets its next line when the task is completed in Todoist, also with 🏁 delete |
| 2 | Fixed: `jeden Montag um 9 Uhr`, `jeden 27.`, `jedes Quartal` and `jeden zweiten Freitag` arrive as rules, and their wording in Todoist stays |
| 3 | Kept on purpose, and described in DEVELOPMENT.md |
| 4 | Fixed: a line with only a new due date, or only a new tag, is kept and its task created again, together with its sub-task |
| 5 | Fixed: `every other day` arrives as `every 2 days`. `every weekend` and `jedes Wochenende`, added after this retest and checked against the real API only, arrive as `every week on Saturday` |
| 6 | Fixed: a task that already had two notices has one |
| 7 | Fixed: the notice names the local time |
| 8 | New, found and fixed: Todoist accepts `every 2 weeks on monday, thursday`, but repeats it every week. The rule is now named in the description instead |

Completing in Obsidian used the function of the Tasks plugin that its command uses too, and its answer was written into the note.

What Todoist makes of the German wordings, seen in the real API:

| Entered | Stored | Meaning by its dates |
| --- | --- | --- |
| `täglich`, `wöchentlich`, `monatlich` | `jeden Tag`, `jede Woche`, `jeden Monat` | as worded |
| `jährlich` | `jährlich` | as worded |
| `jedes Quartal`, `vierteljährlich` | `jedes 3 Monate`, `alle 3 Monate` | every 3 months |
| `jeden zweiten Tag` | `jeden andere Tag` | every 2 days |
| `jede zweite Woche`, `jeden zweiten Monat` | `jede 2. Woche`, `alles 2 Monate` | every 2 weeks, every 2 months |
| `jeden zweiten Freitag` | `jeden nächsten Freitag` | every 14 days |
| `jeden 1. Tag` | unchanged | the 1st of every month |
| `alle 2 Wochen Montag, Donnerstag` | unchanged | every week, against its wording |
| `jeden Montag oder Freitag`, `jedes zweite Jahr`, `jeden zweiten Mo` | refused | – |

## Problems

### 1. Completing in Obsidian ends the series in Todoist

**Steps**
1. Sync `- [ ] Water the plants`.
2. In Todoist, set its date to `every 3rd workday`. The note gets the due date and the sentence "could not add the recurrence".
3. Complete the line in Obsidian.

**Expected:** The task comes back on its next date, as it does when it is completed in Todoist.

**Actual:** The Todoist task is completed for good. The Tasks plugin adds no new line either, because the line has no 🔁. The recurring task is gone on both sides, without a warning.

**Seen with:** `every 3rd workday` and the German `jeden 27.`. Completing the same kind of task in Todoist works correctly.

**Cause:** While the Tasks plugin is enabled, every completion is sent as "complete for good" (`complete` in `linked-line-sync.ts`). That is only right if the line itself recurs, so that a new line follows.

**Possible fix:** If the Todoist task recurs by a rule the line does not have, complete only this occurrence, as 1.0.1 did, and reopen the line with the next due date.

### 2. German recurrence rules from Todoist are not supported

**Steps**
1. Set the language of the Todoist account to German.
2. Give a synced task the date `jeden Montag um 9 Uhr`, or choose **Wiederholen → Jeden Monat** in the date picker.

**Expected:** The line gets `🔁 every week on Monday`, or `🔁 every month on the 27th`, and its due date.

**Actual:** The line only gets the due date, and this sentence: "Mirror Tasks could not add the recurrence of this task, because the Tasks plugin does not support it: jeden Montag um 9 Uhr". That is misleading: the Tasks plugin supports the rule, only the wording was not understood. Completing the line then ends the series (problem 1).

**Cause:** Todoist sends a rule in the language it was entered in, and names that language in `lang`. `recurrenceOf` in `todoist-recurrence.ts` treats every rule whose `lang` is not `en` as not supported. A test in `recurrence-wording.test.ts` currently expects this for `jeden Tag`.

**Needed fix:** Read German rules (`lang` is `de`) into the same `RecurrenceRule` as English ones. Only reading is needed. Rules written by the plugin can stay English: this worked in a German account, also when such a task was completed or moved there.

**Wordings to support**

The first two rows were seen in the test, as sent by Todoist. All others are based on Todoist's German help page and still have to be checked against the real API.

| German rule in Todoist | In the note | Source |
| --- | --- | --- |
| `jeden Montag um 9 Uhr` | `every week on Monday` | Seen in the test |
| `jeden 27.` | `every month on the 27th` | Seen in the test |
| `jeden Tag`, `täglich` | `every day` | Help page |
| `jeden Werktag` | `every weekday` | Help page |
| `jede Woche`, `wöchentlich` | `every week` | Help page |
| `jeden Monat`, `monatlich` | `every month` | Help page |
| `jedes Jahr`, `jährlich` | `every year` | Help page |
| `jeden Montag, Freitag`, `jeden Mo, Fr` | `every week on Monday, Friday` | Help page |
| `jeden 2., 15., 27.` | `every month on the 2nd, 15th and 27th` | Help page |
| `jeden zweiten Tag` | `every 2 days` | Help page |
| `alle zwei Wochen`, `alle zwei Monate`, `alle zwei Jahre` | `every 2 weeks`, `every 2 months`, `every 2 years` | Help page |
| `jedes Quartal`, `vierteljährlich` | `every 3 months` | Help page |
| `alle! 2 Monate`, and `jeden!` in general | `every 2 months when done` | Help page |

**Take care**
- `jeden zweiten Freitag` means every other Friday according to the help page. The English `every 2nd friday` is read as the second Friday of the month. Do not translate this word by word.
- Rules with a start or end (`ab`, `bis`, `für 3 Wochen`), hours, and counted working days (`alle 3 Werktage`) have no counterpart here and should stay unsupported, like in English.
- A time of day (`um 9 Uhr`) is left out of the rule, like in English.

**Done when**
- The rules above arrive in the note, and the German wording in Todoist stays untouched as long as the rule is not changed in the note.
- Completing such a line in Obsidian adds the next occurrence, and that one is synced as a new task.
- A line that already carries the sentence loses it and gets its 🔁 with the next sync.
- An unknown rule in any language still gets the sentence. It should say that the rule could not be read, not that the Tasks plugin does not support it.
- The README names the supported languages.

Help page: https://todoist.com/de/help/articles/set-a-recurring-due-date-YUYVJJAV

### 3. An invented due date for tasks with only a scheduled or start date

**Steps:** Sync these two lines on 27 December 2026.

| Before | After |
| --- | --- |
| `🔁 every week ⏳ 2027-02-10` | `🔁 every week ⏳ 2027-02-10 📅 2026-12-27` |
| `🔁 every week on Monday 🛫 2027-03-01` | `🔁 every week on Monday 🛫 2027-03-01 📅 2026-12-28` |

**Expected:** No due date that lies before the scheduled or start date.

**Actual:** The task is due weeks before it is planned or may start. DEVELOPMENT.md does say that a rule without a due date gets the first date Todoist finds, but not for lines that have another date.

**Possible fix:** Use the scheduled or start date as the first date in Todoist, and do not write a due date into the note.

### 4. A line with a changed due date is deleted

**Steps**
1. Delete a synced task in Todoist.
2. Change only the due date of its line, before the next sync.

**Expected:** The README says: "Only a line you changed in the meantime is kept, and its task is created again."

**Actual:** The line is deleted and the change is lost. With a changed title, the same test works: the task is created again with all its fields.

**Cause:** Only title and checkbox are compared (`task-sync.ts`, line 370). By the code, this also applies to priority, recurrence, tags and description. DEVELOPMENT.md describes exactly that, so the two documents disagree.

**Possible fix:** Compare the other fields as well, or correct the README.

### 5. Some everyday English rules are not understood

**Steps:** Give a synced task the date `every other day` in Todoist.

**Expected:** The line gets `🔁 every 2 days`, which means the same.

**Actual:** No recurrence, and the sentence that the Tasks plugin does not support it. Completing the line then ends the series (problem 1).

**Also affected:** `every other week`, `every quarter` and `every month on the 27th`, which all have a counterpart in the Tasks plugin, and `every weekend`. These were only checked against the code, so Todoist may store them in another wording. `daily`, for example, arrived as a supported rule.

**Possible fix:** Add these wordings to `todoist-wording.ts`.

### 6. The removal notice of an orphaned task can appear twice

**Seen:** 11 of the 17 orphaned tasks in the Inbox of the test account carry the notice "This task was created by Mirror Tasks. It is now orphaned …" twice. They come from earlier tests.

**Expected:** One notice with the current removal date.

**Cause:** `flagIfDue` in `orphan-housekeeping.ts` takes over the whole description as the user's text, including a notice that is already there. This happens when the plugin's own record of the first notice is lost, for example when `data.json` is reset. This was read from the code, not reproduced, and why the record was lost for these tasks is not known.

**Possible fix:** Remove an existing notice with `stripOrphanNotice` before writing the new one, as is already done when a task is re-linked. That function removes only one notice per call, so tasks that already have two need it repeated.

### 7. The removal notice shows its time in UTC

**Seen:** A notice names 19:05 as the time of removal. The stored time is 20:05 in Germany.

**Expected:** The local time, or a time marked as UTC.

**Actual:** The time is one hour early in winter and two in summer. The stored removal date itself is right.

**Cause:** `orphanNoticeDescription` in `orphan-notice.ts` formats the date with `toISOString()`.

**Possible fix:** Format it in the time zone of the device.

## To decide

These behave as built, but may surprise users.

1. **"Delete on completion" (🏁 delete):** The Tasks plugin removes the completed line, so Mirror Tasks deletes the Todoist task instead of completing it. It is then missing from the completed tasks in Todoist.
2. **Completing a parent task in Obsidian:** Todoist also completes its open sub-tasks, and the next sync checks them off in the note. For a recurring parent, the new line has no sub-tasks. Completing it in Todoist instead resets them.
3. **Replacing a rule that was not supported:** The old sentence stays in the note until the following sync, which can take up to the sync interval.
4. **Removing only the due date of a recurring line:** The line gets a new date, as documented. In the test it was later than the removed one (8 February instead of 4 February).
5. **Completion dates in the past:** Todoist's activity list shows the completion under the day of the sync, not under the date in the note.

## Test cases

| Area | Tested | Result |
| --- | --- | --- |
| First sync | 11 new tasks with all fields, tag, description and sub-task, in Obsidian | OK |
| Due date | Obsidian to Todoist and back, change, remove, 📅 and 🗓️ | OK |
| Due date | A time set in Todoist is kept when the day changes in the note | OK |
| Due date | Impossible date `2027-02-31`, date in the middle of the text | OK |
| Priority | All levels, change and remove on each side | OK |
| Priority | 🔺 and ⏫ do not overwrite each other | OK |
| Recurrence | Common rules in both directions, `when done`, rule without any date | OK |
| Recurrence | Rule without a due date, but with a scheduled or start date | Problem 3 |
| Recurrence | German rule from Todoist | Problem 2 |
| Recurrence | `every other day` from Todoist | Problem 5 |
| Recurrence | `daily` from Todoist | OK |
| Recurrence | English rule completed or moved in a German account | OK |
| Not supported in Todoist | Sentence added, stays when the description is edited, new occurrence | OK |
| Not supported in Obsidian | Sentence added, removed after a supported rule was set | OK |
| Not supported in Obsidian | Completed in Todoist | OK |
| Not supported in Obsidian | Completed in Obsidian | Problem 1 |
| Complete in Obsidian | Simple, recurring, overdue, `when done`, with description and sub-tasks | OK |
| Complete in Obsidian | Cancelled `[-]` and in progress `[/]`, reopened afterwards | OK |
| Complete in Todoist | Simple, recurring, "complete forever", with reset of sub-tasks | OK |
| Conflicts | Same field, newer in the note and newer in Todoist | OK |
| Conflicts | Different fields; date there and rule here; date removed there and rule changed here | OK |
| Conflicts | Completed there while the date changed here, simple and recurring | OK |
| Dataview format | Read, write, complete, round brackets, line still in emoji format | OK |
| Tasks plugin off and on | Titles cleaned again, date changed in Todoist meanwhile is kept | OK |
| Deletion | Line deleted after an edit in Todoist (latest commit) | OK |
| Deletion | Task deleted in Todoist, title changed in the note | OK |
| Deletion | Task deleted in Todoist, due date changed in the note | Problem 4 |
| Deletion | Parent line deleted, sub-task kept | OK |
| Moving and copying | Line to another note, copies in the same and another note, task to another project | OK |
| Sub-tasks | Created in Todoist with priority, time and rule | OK |
| Tags | Before, between and after the fields | OK |
| Not synced fields | ➕, ⏳ and 🛫 without a rule stay in the line only | OK |
| Sync without changes | Writes nothing to the note or to Todoist | OK |
| Orphaned tasks | Removal notice of tasks from earlier tests | Problems 6 and 7 |

## How it was tested, and what was not

- Completing, cancelling and setting in progress used the real commands of the Tasks plugin. Later completions, including those of problem 1, wrote the same text into the note directly, because the Obsidian window was no longer reachable.
- Changes in the note were written to the file, not typed in the editor.
- Dataview format and switching the Tasks plugin off were set in the settings files, not in Obsidian's settings.
- "Newer in Todoist" was tested by setting the note's modification time back by five minutes.
- The second session ran the plugin's sync code directly against the real Todoist, in a temporary project that was deleted afterwards. It covered creating, changes from each side, completing, reopening and deleting. The next line of a completed recurring task was written by the test, not by the Tasks plugin. In Obsidian itself, this session only checked the first sync of `Manual test 1.1.0.md`.
- Not tested: mobile, two devices at once, the edit dialog of the Tasks plugin and other time zones.
