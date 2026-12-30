# Development

How Mirror Tasks works on the inside, and how to build and test it. What it does for its users is in the [README](README.md), and the rules for contributing are in [CONTRIBUTING.md](CONTRIBUTING.md).

The features are specified in [docs/features](docs/features). Some may be specified there before they are implemented.

## Setup

### Prerequisites

- Node.js 24+
- npm or yarn
- Obsidian 1.16.0+ (for testing)

### Scripts

- `npm run dev` — Watch mode for development; every build is also copied into `obsidian-test-vault`
- `npm run build` — Production build
- `npm test` — Run the offline suite, no token needed
- `npm run test:all` — Run every test, offline and integration. Requires `OBSIDIAN_TASK_SYNC_TODOIST_API_TOKEN`
- `npm run test:watch` — Run the offline suite in watch mode
- `npm run test:integration` — Run only the tests that call the real Todoist API. Requires `OBSIDIAN_TASK_SYNC_TODOIST_API_TOKEN`

### Building and installing by hand

1. Clone this repository
2. Run `npm install`
3. Build with `npm run build`
4. Copy `dist/main.js`, `manifest.json` and `styles.css` into `<your vault>/.obsidian/plugins/mirror-tasks/`
5. Enable **Mirror Tasks** under **Settings → Community plugins**

## Testing

All changes must pass the test suite:

```bash
npm test
```

### Integration tests

The integration suite calls the real Todoist API to catch changes on Todoist's side. Run it on
its own with `npm run test:integration`, or together with the offline suite with
`npm run test:all`, which runs both in one Jest command through its `--projects` option, so a
single summary covers the lot. `npm test`, and therefore the pre-commit hook, runs only the
offline suite. The release workflow runs `npm run test:all`, reading the token from the
repository secret `OBSIDIAN_TASK_SYNC_TODOIST_API_TOKEN`.

The token is read from the `OBSIDIAN_TASK_SYNC_TODOIST_API_TOKEN` environment variable. Get one
in Todoist under **Settings → Integrations → Developer**. Without it one test fails on purpose
with a message explaining what to do, and the rest of the integration suite is skipped. The
offline suite still runs and reports normally. It is never skipped silently, because a guard that
quietly does nothing is no guard at all.

There are three ways to supply it. None of them put the token in the repository, and none of them
should: the token grants full access to your Todoist account.

#### One run at a time

Prefix the command. The token lives only for that process and is never written anywhere.

```bash
OBSIDIAN_TASK_SYNC_TODOIST_API_TOKEN=your-token npm run test:integration
```

Best for an occasional check. The drawback is your shell history: in zsh, start the line with a
space to keep it out of the history file, provided `HIST_IGNORE_SPACE` is set.

#### One terminal session

Export it once, then run the tests as often as you like in that terminal.

```bash
export OBSIDIAN_TASK_SYNC_TODOIST_API_TOKEN=your-token
npm run test:integration
```

It is gone when you close the terminal.

#### Every session

Add the export line to `~/.zshrc` (or `~/.bashrc`). This is the most convenient option, and the
only one that reaches tests started from an editor rather than a terminal, since the editor
inherits the token at launch.

```bash
echo 'export OBSIDIAN_TASK_SYNC_TODOIST_API_TOKEN=your-token' >> ~/.zshrc
```

The cost is that the token sits in a plaintext file in your home directory and is exported into
every process you start. Restrict the file with `chmod 600 ~/.zshrc`, and remember that an editor
already running will not see the change until it is restarted.

#### What the suite does to your account

It creates its own temporary project, does the whole task round trip inside it, and deletes that
project when it finishes. Your existing projects and tasks are never read or modified, and nothing
is left behind. If a run is killed part way through, a project named `mirror-tasks test <timestamp>`
may survive and can be deleted by hand.

## Architecture

The plugin uses a provider abstraction pattern to support multiple task managers.

- **Task manager provider interface** — `TaskProvider` is the only thing the plugin talks to; everything Todoist-specific is confined to `src/services/todoist/`, including every text that names Todoist or its API token
- **Providers authenticate themselves** — how a provider is authenticated varies too much to model centrally, so the provider draws its own credential rows and owns the values behind them; the settings tab only asks whether it is ready to connect
- **Transport port** — provider clients speak to an `HttpClient` rather than to a concrete transport, so the plugin can use Obsidian's `requestUrl` (CORS-free, works on desktop and mobile) while the integration tests drive the identical code over `fetch`
- **Clear error handling and user feedback** — failures are typed (`not-configured`, `project-missing`, `invalid-credentials`, `rate-limited`, `unreachable`, `server-error`, `unexpected`) and surfaced in the settings tab
- **Sync engine** — `src/services/sync/sync-pass/` is split by what a file decides about: `task-sync.ts` runs a whole sync, `note-sync.ts` syncs one note, `task-line-sync.ts` decides what happens to one task line, and `linked-line-sync.ts` syncs the fields of a line that has a task
- **Tasks plugin support** — reading whether the Tasks plugin is enabled and which format it writes, and reading and writing its fields, lives in a module of its own, `src/services/tasks-plugin/`; how priorities and recurrence rules translate is the provider's business, in `src/services/todoist/`
- **Task source** — one module decides which tasks are in scope and which vault changes matter, derived fresh from the settings every time rather than stored
- **Task identity** — each synced line carries an Obsidian block id such as `^mt-a1b2c3`, and `data.json` maps that id to the provider's task id plus what both sides last agreed on for each field. The provider's id never enters the note, so switching providers rewrites one file rather than every note
- **Duplicate avoidance** — the same block id is also embedded in the provider task's description, so a line `data.json` has lost track of can be found and re-linked instead of duplicated, and a per-device tag keeps two devices from ever minting the same id in the first place
- **Orphan lifecycle** — a task that loses its link, or whose line moves out of scope, is flagged, then removed, on a schedule tracked entirely in the plugin's own data; the description notice it gets is a courtesy only
- **Deletion sync** — a linked line missing from every scanned note, or a linked task missing from the project's fetched list, is resolved past a grace period via `TaskProvider.getTask`, which tells a genuine deletion apart from the task simply having moved to a different project

## How syncing works

Choose which tasks to sync and a Todoist project in the settings, and every checkbox line in scope
is kept in step with a task in that project.

```markdown
- [ ] Buy milk #errands ^mt-a1b2c3
	Oat milk, not regular
- [x] Call the dentist ^mt-d4e5f6
```

The `^mt-...` suffix is an ordinary Obsidian block identifier. The plugin appends it the first time
it syncs a line, and it is what ties that line to its Todoist task, so the title can change on
either side without the link breaking. `[[Tasks#^mt-a1b2c3]]` links to that task from anywhere in
the vault, and uninstalling the plugin leaves valid Obsidian markup behind.

Checking the box completes the Todoist task, and completing it in Todoist checks the box. The lines
indented at least one level deeper than a task line are its Todoist description — bullets, their
continuation lines, paragraphs, and lines holding nothing but whitespace, which count as blank lines inside
it — until the first line indented no deeper than the task itself, an empty line included. It reaches
Todoist with one indent level removed, so any deeper indentation inside it is kept. An indent level is
a tab or a full run of as many spaces as your editor's tab size, so the soft-break continuation Obsidian
writes with spaces stays part of the description it belongs to. A
`#tag`, wherever it stands in the task's own text, is a Todoist label. A task indented one level under another is its
Todoist sub-task. All five fields — title, state, description, tags, parent — sync both ways and
independently of each other. See [Nested tasks](#nested-tasks) for how nesting itself works.

The anchor is hidden in reading view; Live Preview always shows it. See
[Block ids in the note](#block-ids-in-the-note) for why.

A sync runs when the plugin loads, ten seconds after you stop editing a note in scope, on the poll
interval, and whenever you run **Sync now** from the command palette. Editing a note while a sync is
already running schedules another pass, so a change made in that window is not left waiting for the
next poll.

### How task status is interpreted

An empty checkbox (`[ ]`) means "todo" state. Everything else inside the brackets means "done", whether or not the [Tasks](https://publish.obsidian.md/tasks/) plugin is installed.

### Fields of the Tasks plugin

While the Tasks plugin is enabled, its due date, recurrence, priority and completion date sync as well.
Without it, they are ordinary text in the title. A changed field is replaced where it stands, and a
new one is written where the Tasks plugin would put it, in the format its settings name.

- **Due date** — only the day is compared, in the device's time zone. A time of day in Todoist is kept when a new day is pushed
- **Recurrence** — compared by meaning, so your own wording stays. `when done` is Todoist's `every!`. Todoist keeps date and rule as one value, so both are always written together. A rule without a due date gets the first date Todoist finds for it, also when the line has a scheduled or start date: those mean something else and are never sent as a due date. So the first date can lie before them, and taking only the due date out of a recurring line gives it a new one
- **Priority** — highest and high are both Todoist's priority 1, low and lowest both 3. A pulled 1 is written as high and a pulled 3 as low, and neither replaces a level that already means the same
- **Completion date** — sent together with the completion, as midnight. Todoist ignores a later change, so that stays in the note. Completing in Todoist writes the date along with the checkbox, and reopening there removes it

A line that recurs is completed in Todoist for good, since the Tasks plugin writes the next occurrence
as a line of its own, which becomes a new task. Completing it in Todoist moves the due date instead, and
the line follows.

A rule only one side can express stays there. The other side does not recur, and its description gets a
sentence naming the rule, which is never synced back and goes away when it no longer applies, which can
take until the following sync. The rules both sides can express are listed in `recurrence-wording.test.ts`.
`every 2 weeks on Monday, Thursday` is not one of them: Todoist accepts it, but repeats it every week.

Todoist keeps a rule in the language it was entered in. English and German ones are read, the German
ones listed in `german-wording.test.ts`; rules the plugin writes are always English, which works in an
account of any language. Todoist also rewords some rules, and not every wording means what it seems to,
so only those are read whose dates were checked against Todoist. `every weekend` always becomes
`every week on Saturday`, also in an account whose settings start the weekend on another day.

A series only one side knows goes on when the task is completed on the other:

- **Only Todoist knows the rule** — completing the line, with any checkbox mark, moves the task to its next date. The line is opened again with that date, and a done or cancelled date is taken off. After the last occurrence it stays checked
- **Only the Tasks plugin knows the rule** — completing the task in Todoist completes the line through the Tasks plugin, which adds the next occurrence where its settings say. If those lead through other statuses first, such as `[/]`, the line goes on until it is done. A rule with `when done` counts from the day of the sync. If the Tasks plugin cannot be asked, the line is only checked, with a warning in the log. A line with `🏁 delete` is removed as the Tasks plugin would, and the completed task stays in Todoist

Some consequences of how the two plugins and Todoist work together:

- Completing a line with `🏁 delete` in Obsidian makes the Tasks plugin remove it, so its task is deleted in Todoist rather than completed
- Completing a parent task in Obsidian completes its open sub-tasks in Todoist, and the next sync checks them in the note. The next occurrence of a recurring parent has no sub-tasks, whereas completing the parent in Todoist reopens them
- Todoist's activity list shows a completion under the day of the sync, not under the completion date

### Text below tasks in reading view

In reading view, the Tasks plugin replaces each task with one built from the task's line alone. From
below the task it takes over only lists, puts callouts above the task, and drops the rest
([#1259](https://github.com/obsidian-tasks-group/obsidian-tasks/issues/1259), closed as not planned).
So while it is running, `text-below-tasks.ts` puts everything else into a list styled not to look like
one, before the Tasks plugin gets to it. This applies to every task, synced or not, and changes only
the rendered copy. It depends on how the Tasks plugin 8.4.0 works: that it registers its own
processing without a sort order, and that it moves every `ul`. With "Strict line breaks" on, such text
starts on a line of its own, while Obsidian alone would join it to the task's line.

### Which tasks are synced

- **Note or folder** — a note syncs just that note; a folder syncs every note under it, however deeply nested
- **Sync the whole vault** — syncs every note in the vault; the note or folder field stays visible but disabled while this is on
- **Tag** — only task lines carrying this `#tag`, anywhere in their own text, are synced, on top of whichever of the above applies; leave it empty to sync every task in scope
- **Ignore file patterns** — comma-separated file names skipped when scanning a folder or the whole vault, such as the conflict copies a third-party sync tool creates; `*` matches any run of characters, and matching ignores case

A note you selected explicitly is always synced, even if an ignore pattern matches it, and the
settings warn you when that happens. Scope is worked out fresh on every sync. The configured note or
folder is followed when it is renamed or moved, and cleared with a notice when it is deleted.

A task line that moves out of scope, into a note outside the configured folder, is not treated as
deleted. Its open Todoist task is flagged and removed on the same schedule as an
[orphaned task](#orphaned-tasks), and picked up again if the line comes back into scope first.
A completed task [stays in Todoist](#task-deletion).
Ignored files count as if they did not exist, so a line moved into one is treated as deleted.

A note that fails to sync — because Obsidian could not read it, or because Todoist rejected one of
its tasks — does not hold up the rest of the vault: every other note in scope is still synced,
that note's tasks stay exactly where they are rather than being treated as deleted or out of scope,
and it is tried again on the next sync.

### Which project tasks go to

Your Inbox, until you choose otherwise. The project setting starts on the
Inbox as soon as the connection is established, and picking a suggestion is the only way to change
it, so it can never be left empty. Leaving the field without picking one
shows the name of the selected project again. A sync therefore never stalls for want of a project.

If the project you chose is later deleted in Todoist, syncing falls back to the Inbox, remembers
that, and tells you once so the change is never silent.

### What wins when both sides changed

Title, state, description, tags, parent, priority, due date and recurrence are each judged on their own: a conflict on one field
never affects what happens to another. A change on only one side always wins outright: it is pushed
or pulled, no contest. When both sides changed a field since they last agreed, and to different
values, it is a genuine conflict, and the newer edit wins — the note's modification time against
the Todoist task's. When recency can't be told, because the remote timestamp is missing or the two
are exactly equal, the Obsidian edit wins, deterministically, so the outcome never flips back and
forth from one sync to the next. When both sides happened to change a field to the *same* value,
there is nothing to reconcile and neither side is touched.

### Orphaned tasks

A task that carries this plugin's block id but has no live link back to it — because the line was
edited out from under it, or `data.json` (the plugin's internal settings store) was reset — is orphaned.
After an hour, its description is updated with a notice that it will be removed in two days, naming
the time on the device that wrote it, and that date is recorded in the plugin's own data at once,
never read back from the notice text. A notice already there, its record lost, is replaced. If it is
re-linked before then, the notice is reverted and nothing more happens; otherwise it is removed
once the date passes. You can stop the deletion process if you delete the ID from the task's
description.

If a deletion tag is configured, a marked task carries it as a label for as long as it is marked.
Changing or emptying the setting applies to the tasks already marked with the next sync. The plugin
records which tag it added, so it only ever takes off its own: a label the task already had stays, and
a tag you take off in Todoist is not put back, nor does that stop the deletion. When the line comes back,
notice and tag are taken off before anything else of the task is synced, so neither reaches the note.
They are taken off as well when a marked task is completed in Todoist, since it is no longer deleted. Only
a task without a link keeps its outdated notice, as Todoist's list leaves out completed tasks and the
plugin never sees it again.

The command **Delete orphaned tasks** skips the wait. It syncs first, shows the titles of all tasks that
are up for deletion, marked or not, including those whose line was deleted in the last 5 minutes, and
syncs again to delete all of them once you confirm. There is no choice between them. Only tasks it showed are deleted, and only if that second sync still
finds them up for deletion; an edit made in Todoist meanwhile does not save them. With no notes in scope
it deletes nothing, since every task would look orphaned.

### Task deletion

Deleting a task line in a note removes its linked open Todoist task with the first sync after the line
has been missing for 5 minutes. The wait starts over when Obsidian is closed, so a device opened after a
while does not delete a task before its notes have arrived. If Obsidian is only ever open for a few
minutes, the task is still deleted, on the schedule of an [orphaned task](#orphaned-tasks). Deleting a task
in Todoist removes its linked line with the next sync.

A completed task is never deleted because its line is gone, whether the line was deleted or left the scope.
The plugin keeps a small entry for it in `data.json`, so a line that comes back is not turned into a second
task. If the task is reopened in Todoist while its line is still gone, it is treated like an orphaned task.
Unchecking a sub-task in Todoist reopens its completed parent as well, with the same effect. Two cases
remain in which a completed task can be lost:

- A line that is checked and then deleted or moved out of scope before the next sync still counts as open. So does a line with `🏁 delete` completed in Obsidian, which the Tasks plugin removes at once
- A completed sub-task is deleted along with its open parent, since Todoist deletes sub-tasks with their parent

Moving a task to a different Todoist project is not a deletion: it stays in that project and keeps
syncing with its line as before. Only if you then delete the line as well is the task left alone in
Todoist instead of being removed.

Deleting a line always wins over an edit made in Todoist in the meantime: the task is deleted with
that edit, and the line never comes back. The other way round, the line wins as well: if you changed
its title, checkbox, description, tags, due date, priority or recurrence since the last sync, its task
deleted in Todoist is created again. Moving the line below another task does not count, and neither
does swapping one rule Todoist does not support for another.

Todoist deletes sub-tasks along with their parent. When a parent is created again, its deleted
sub-tasks are too, at every depth and as the note shows them; the ones already checked stay as they are.
When a line is removed, its description goes with it, and any sub-task that remains, because it was
changed, completed or never synced, moves up to its level.

A task created again has everything its line shows. What only Todoist knew is lost: comments, the time
of day, labels that are no valid tags, and a recurrence rule the line could not express, together with
the sentence naming it.

Deleting a task line whose sub-tasks are still synced does not take them down with it: they are
promoted to top-level in Todoist first, since Todoist itself would otherwise delete every descendant
of a removed task along with it.

### Nested tasks

A task indented one level under another syncs as that task's sub-task in Todoist, and a sub-task in
Todoist syncs into the note as a line indented one tab under its parent — recursively, so a whole
tree of tasks nests the same way on both sides.

```markdown
- [ ] Plan the trip ^mt-a1b2c3
	- [ ] Book flights ^mt-d4e5f6
	- [ ] Book hotel ^mt-g7h8i9
```

Which task is a line's parent is read fresh from indentation every sync, never stored as a separate
setting, so moving a task to a different indentation level moves it to a different parent in
Todoist too, on whichever side the change was made. A task that loses its parent entirely — its
line is unindented, or its Todoist parent is cleared — becomes a standalone task on the other side
as well, while whatever is nested under it stays exactly where it is. A sub-task added directly in
Todoist, under a task already synced from Obsidian, is pulled into the note too; a task created
directly in Todoist with no synced task anywhere above it in its chain still isn't.

Nesting ends where a description does: at the first line indented no deeper than the parent, an
empty line included, while a line holding nothing but whitespace keeps it going. Within a task's
description, a checkbox line indented two or more levels under the task, or with spaces left over
past its last level, is part of the description rather than a sub-task — Obsidian doesn't display it
as a task either. A task already synced from a line that became description text this way is flagged and
removed in Todoist on the same schedule as a task moved out of scope, while its text lives on in the
parent's description.

## Token storage

The token is held in Obsidian's secret storage, never in the plugin's `data.json`. That storage is
local to the vault on each device, so the token is not carried along by vault sync, backups, or a git
repository.

## Compatibility

From version 1.0.0 on, the data the plugin stores and the format it writes into your notes and into
Todoist stay compatible. An incompatible change comes with a migration or a new major version.

## Debug mode

One switch in the settings, off by default, for when something needs diagnosing. It prints this
plugin's debug logging to the developer console.

The debug log records every decision a sync makes — which field was pushed or pulled and why, every
task created, re-linked or removed, every step of the orphan lifecycle — and every
request to Todoist with its status and duration. Tasks are named by block id and Todoist task id
only: titles, descriptions, tags, note text and your API token never appear in it, so it is safe to
attach to a bug report. Without debug mode the plugin still logs its loading, every task and task
line created or deleted, failures, and a summary of every sync that changed something. The console
shows everything but failures only while its level filter includes **Verbose**.

## Block ids in the note

Obsidian hides block identifiers in reading view itself, except where an indented line of plain text
directly follows the task: there it does not recognize the identifier and displays it as text. It
offers no CSS hook for that text, so the plugin edits the rendered text instead, matching on the
`mt-` prefix. Only its own anchors are touched, and only the rendered copy: the note on disk keeps its
anchor.

Live Preview shows the anchors on every task line. Hiding them only on
the lines the cursor is not on made the end of a line jump around as the cursor moved onto and off
of it.

## Known limitations in detail

- Any checkbox character other than a space counts as done, so a custom state such as `[/]` or `[-]` syncs as a completed task
- Of the Tasks plugin's fields, only the due date, recurrence, priority and completion date are synced; the others stay in the line untouched. The created date cannot be synced, since Todoist does not allow setting it
- A due date that does not exist, such as `2026-02-31`, is left alone on both sides
- A Todoist label containing a space, any other character a `#tag` cannot hold, or nothing but digits is left untouched in Todoist rather than synced into the note
- Tasks created directly in Todoist are not pulled into a note, unless they are a sub-task nested under a task this plugin already syncs. Otherwise, only tasks this plugin created are followed, which is what "partial two-way sync" means
- Conflicts are resolved by comparing the device's clock with Todoist's, so a device whose clock is badly off can pick the wrong winner
- Todoist offers no trash for tasks, so a task this plugin removes is deleted permanently
- The notes and `data.json` are separate files. If they get out of step, through a partial restore or a third-party vault sync running slightly behind, task identity and the 60-second grace period usually re-link the line to its existing task rather than duplicating it — but a link that never catches up still ends up creating a second task eventually
- Obsidian does not recognize the block id of a task directly followed by an indented line of plain text, so a link to that id does not work, while the sync does. A line between the two that holds only the indentation makes the link work
- An indent level is a tab or a complete run of the editor's tab size in spaces; spaces left over past the last complete run are part of the line's text, so a line indented with fewer spaces than the tab size neither forms a description nor nests under a task
- The editor's tab size is read once per sync run, so changing it takes effect on the next sync rather than immediately
- A tag's place inside a task's text is not preserved when the title is changed in Todoist and pulled: the tag moves to the end of the line, since the text it stood in no longer exists
- An open task indented under a parent that is completed in Todoist is not created at all, since Todoist itself never allows that; a courtesy notice on the parent explains why, until the parent is reopened
- A task completed on both sides is no longer looked up in Todoist. It needs to be reopened on at least one side to be synced again.

## Use of AI

Most of this repository is AI coded. I started this project to improve my skills using AI coding
and out of need for an actually working task sync tool for Obsidian. I tried to get the AI to develop
the project according to Software Craftsmanship standards. It is not vibe-coded in a sense that you
just prompt the AI what to do and then what to change and so on. Every step is started by a feature
description in 'docs/features/' and governed by a set of coding guidelines in 'docs/coding-guides'
of which I committed only a part. Rules on Clean Code and general development best practices are 
missing. 'style_guide.md' is a file that Claude generated by and for itself. I did not review that 
one.

Since my TypeScript skills are limited, I did not review the code extensively and after some tries
to permanently get the AI to improve naming and structure, I gave up on this. So the code and the
use of comments is somewhat mediocre, as most projects are (guess where the AI learned, huh?).
