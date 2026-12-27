# Mirror Tasks

Mirror Tasks keeps the tasks in your Obsidian notes in sync with Todoist. Write tasks as checkboxes in your notes and complete, edit or delete them on either side.

Created by [Jan Pralle](https://www.linkedin.com/in/jan-pralle/). Please [report any bugs you find](https://github.com/moonseppel/mirror-tasks-for-obsidian/issues).

## Features

- Syncs titles, completion, descriptions, tags, subtasks and deletions in both directions
- Syncs the whole vault, a folder or a single note, optionally only tasks with a certain tag
- Works on desktop and mobile
- Works alongside the [Tasks](https://publish.obsidian.md/tasks/) plugin

## Installation

Requires Obsidian 1.11.4 or newer.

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

## How it works

| In your note | In Todoist |
| --- | --- |
| `- [ ] Buy milk` | Task |
| Checked box | Completed task |
| `#tag` in the task | Label |
| Indented text below the task | Description |
| Indented task below the task | Sub-task |

- **When it syncs**: when Obsidian starts, shortly after you edit a note, at the interval you set, and when you run **Sync now** from the command palette.
- **Changes on both sides**: the newer one wins, separately for title, completion, description, tags and parent task.
- **Deleting**: a task deleted on one side is deleted on the other, unless it was renamed there in the meantime.
- **Moving a task out of the synced notes**: its Todoist task is removed after about two days, unless you move it back.

## Good to know

- Tasks created in Todoist are not added to your notes, except sub-tasks of a synced task.
- Todoist has no trash. Tasks that Mirror Tasks removes there are deleted permanently.
- Tasks that are already completed when they would first sync are left out.
- Changes to a completed task sync only after you reopen it.
- An open task below a completed one is not created in Todoist until the parent is reopened.
- Any mark in the checkbox counts as completed, including custom ones such as `[/]`.
- Dates and other fields of the Tasks plugin stay in your notes, but are not synced yet.
- Todoist labels that are not valid Obsidian tags, such as labels with spaces, stay in Todoist only.

## Disclosures

- **Account**: a Todoist account is required.
- **Network use**: the plugin connects only to Todoist, to read and write your tasks and to read your projects and account name.
- **Telemetry**: none.
- **Changes to your notes**: the plugin adds a short id such as `^mt-a1b2c3` to the end of every synced task. Reading view hides it.

## Debug mode

Turn on **Debug mode** in the settings when you need to diagnose a problem. It shows the ids in reading view and writes a detailed log to the developer console, where the **Verbose** level has to be enabled.

The log never contains your API token or the text of your tasks and notes, but it does contain note paths. Please attach it to bug reports.

## Development

[DEVELOPMENT.md](DEVELOPMENT.md) covers the architecture, the sync behavior in detail, and how to build and test the plugin. To contribute, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MPL-2.0](LICENSE): free for any use, including commercial. Changes to this project's files must be shared under the same license.
