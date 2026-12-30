# Mirror Tasks

Mirror Tasks keeps the tasks in your Obsidian notes in sync with Todoist. Write tasks as checkboxes in your notes and complete, edit or delete them on either side.

Created by [Jan Pralle](https://www.linkedin.com/in/jan-pralle/). Please [report any bugs you find](https://github.com/moonseppel/mirror-tasks-for-obsidian/issues).

## Features

- Syncs titles, completion, descriptions, tags, subtasks and deletions in both directions
- Syncs the whole vault, a folder or a single note, optionally only tasks with a certain tag
- Works on desktop and mobile
- Compatible with the [Tasks](https://publish.obsidian.md/tasks/) plugin: syncs its due date, recurrence, priority and completion date

## Installation

Requires Obsidian 1.16.0 or newer. Older Obsidian versions stay on the last plugin version before 1.4.0.

1. In Obsidian, open **Settings → Community plugins** and select **Browse**.
2. Search for **Mirror Tasks**, install it and enable it.
3. [Connect it to Todoist](#connecting-to-todoist).

### Alternative: BRAT

1. Install and enable the BRAT community plugin.
2. Run **BRAT: Add a beta plugin for testing** from the command palette.
3. Enter `moonseppel/mirror-tasks-for-obsidian` and confirm.
4. Enable **Mirror Tasks** under **Settings → Community plugins**.

### Alternative: manual installation

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/moonseppel/mirror-tasks-for-obsidian/releases/latest).
2. Copy them into `<your vault>/.obsidian/plugins/mirror-tasks/`.
3. Restart Obsidian and enable **Mirror Tasks** under **Settings → Community plugins**.

## Connecting to Todoist

1. In Todoist, go to **Settings → Integrations → Developer** and copy your API token.
2. In Obsidian, open **Settings → Mirror Tasks**.
3. Next to **API token**, add the token as a secret and select it.

Repeat this on every device you use.

## Choosing what to sync

In **Settings → Mirror Tasks**:

- **Sync the whole vault** or **Note or folder**: where your tasks are. A folder includes its subfolders.
- **Tag**: sync only tasks with this tag.
- **Ignore file patterns**: files to skip, such as `*.sync-conflict-*`.
- **Project**: the Todoist project for new tasks. The default is your Inbox.
- **Deletion tag**: a label for tasks in Todoist that are marked for deletion, see below. Empty by default.

## How it works

| In your note | In Todoist |
| --- | --- |
| `- [ ] Buy milk` | Task |
| Checked box | Completed task |
| `#tag` in the task | Label |
| Indented text below the task | Description |
| Indented task below the task | Sub-task |

- **When it syncs**: when Obsidian starts, shortly after you edit a note, at the interval you set, and when you run **Sync now** from the command palette.
- **Changes on both sides**: the newer one wins, separately for title, completion, description, tags, parent task and each field of the Tasks plugin.
- **Deleting**: a task deleted on one side is deleted on the other. Only a line you changed in the meantime is kept, and its task is created again. Completed tasks stay in Todoist when they are deleted in Obsidian.
- **Moving a task out of the synced notes**: its Todoist task is marked for deletion after an hour, with a notice in its description and your deletion tag, and removed two days later, unless you move it back.
- **Deleting such tasks at once**: run **Delete orphaned tasks** from the command palette. It shows a list of these tasks and deletes all of them once you confirm. Tasks you created in Todoist yourself are not touched.

## With the Tasks plugin

Mirror Tasks is compatible with the [Tasks](https://publish.obsidian.md/tasks/) plugin. While it is enabled, these of its fields sync in both directions, in its emoji and its Dataview format:

| Tasks plugin | In Todoist |
| --- | --- |
| Due date | Due date. A time set in Todoist is kept there |
| Recurrence | Recurring due date |
| Priority: highest or high / medium / low or lowest / none | Priority 1 / 2 / 3 / 4 |
| Completion date | Completion date, sent when you complete the task |

- **Completing a recurring task**: in Obsidian, the task is completed in Todoist and the new line of the Tasks plugin becomes a new task. In Todoist, the line stays open and gets the next due date.
- **Recurrence the other side does not support**, such as `every 2 months on the 15th` in Todoist: it is only named in the task's description there. Recurrence rules from Todoist are read in English and German only.
- **Not synced**: a completion date you change later, and all other fields, such as the created, scheduled and start dates.

## Good to know

- Tasks created in Todoist are not added to your notes, except sub-tasks of a synced task.
- Todoist has no trash. Tasks that Mirror Tasks removes there are deleted permanently.
- Tasks that are already completed when they would first sync are left out.
- Changes to a completed task sync only after you reopen it.
- An open task below a completed one is not created in Todoist until the parent is reopened.
- Any mark in the checkbox counts as completed, including custom ones such as `[/]`.
- Todoist labels that are not valid Obsidian tags, such as labels with spaces, stay in Todoist only.

## Disclosures

- **Account**: a Todoist account is required.
- **Network use**: the plugin connects only to Todoist, to read and write your tasks and to read your projects and account name.
- **Telemetry**: none.
- **Changes to your notes**: the plugin adds a short id such as `^mt-a1b2c3` to the end of every synced task. Reading view hides it.

## Debug mode

Turn on **Debug mode** in the settings when you need to diagnose a problem. It writes a detailed log to the developer console, where the **Verbose** level has to be enabled.

The log never contains your API token or the text of your tasks and notes, but it does contain note paths. Please attach it to bug reports.

## Development

[DEVELOPMENT.md](DEVELOPMENT.md) covers the architecture, the sync behavior in detail, and how to build and test the plugin. To contribute, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MPL-2.0](LICENSE): free for any use, including commercial. Changes to this project's files must be shared under the same license.
