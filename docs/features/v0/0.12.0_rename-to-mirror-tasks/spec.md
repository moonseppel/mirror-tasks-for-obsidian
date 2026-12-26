# Rename to Mirror Tasks

The plugin is renamed from TaskBridge to Mirror Tasks: name "Mirror Tasks", id `mirror-tasks`, block id prefix `mt-`, footer label "Mirror Tasks ID: ". An update from a 0.x version of TaskBridge carries everything over on its own. Only version 0.12.0 migrates: the next version no longer does, and no longer recognizes anything TaskBridge wrote.

## Scenarios

### Scenario: Settings and links are imported
- **GIVEN** the vault has TaskBridge's `data.json` in `<configDir>/plugins/task-bridge/`
- **AND** Mirror Tasks has no `data.json` of its own yet
- **WHEN** Mirror Tasks loads
- **THEN** it takes over TaskBridge's settings, task links and orphan tracking right away, whether the migration is confirmed yet or not
- **AND** TaskBridge's `data.json` is left unchanged

### Scenario: Mirror Tasks already has data
- **GIVEN** Mirror Tasks already has a `data.json` of its own
- **WHEN** Mirror Tasks loads
- **THEN** nothing is imported, whatever TaskBridge's `data.json` holds

### Scenario: TaskBridge is disabled
- **GIVEN** TaskBridge is enabled on this device
- **WHEN** Mirror Tasks loads
- **THEN** TaskBridge is disabled on this device, before anything else happens, so the two never sync side by side
- **AND** a notice says that TaskBridge was disabled, and whether its settings and links were imported

### Scenario: Confirmation is asked for
- **GIVEN** `data.json` does not record that the migration was confirmed
- **WHEN** Mirror Tasks loads
- **THEN** a modal reads: "Mirror Tasks is the new name of TaskBridge. If TaskBridge still runs on another device of this vault, it would duplicate or delete tasks. Disable TaskBridge on every other device first."
- **AND** it offers two buttons: "TaskBridge is disabled on all my other devices. Start the migration now." and "Not now. I'll do it later in the plugin's settings"
- **AND** pressing Escape, clicking outside the modal or closing it any other way opens it again at once

### Scenario: Waiting for confirmation
- **GIVEN** the migration is not confirmed yet
- **WHEN** Mirror Tasks is loaded
- **THEN** it neither syncs nor migrates, and does nothing else the scenarios below describe
- **AND** its settings tab shows the explanation and the confirmation button above the usual settings

### Scenario: Not now
- **WHEN** the user presses "Not now. I'll do it later in the plugin's settings"
- **THEN** the modal closes and Mirror Tasks stays loaded, waiting for confirmation
- **AND** the modal appears again on the next start of Obsidian

### Scenario: Confirmed
- **WHEN** the user confirms, in the modal or in the settings tab
- **THEN** `data.json` records that the migration was confirmed
- **AND** the migration and syncing start right away, without a restart

### Scenario: Confirmed on another device
- **GIVEN** `data.json`, carried over by a vault-sync tool, records that the migration was confirmed on another device
- **WHEN** Mirror Tasks loads
- **THEN** no confirmation is asked for and it syncs as usual

### Scenario: Device tag is carried over
- **GIVEN** this device has a device tag stored under `task-bridge-device-tag`
- **AND** none under Mirror Tasks' own key
- **WHEN** Mirror Tasks first needs the device tag
- **THEN** it keeps using the same tag, stored under its own key from then on

### Scenario: Old block id in a note
- **GIVEN** a synced task line ending in `^tb-a1b2c3`
- **WHEN** a sync runs
- **THEN** the line ends in `^mt-a1b2c3` and nothing else in it changes
- **AND** it stays linked to the same Todoist task, and no task is created, recreated, removed or flagged as orphaned because of the change

### Scenario: Old footer in Todoist
- **GIVEN** a task in the configured project whose description ends in `TaskBridge ID: ^tb-a1b2c3`
- **WHEN** a sync runs
- **THEN** its footer reads `Mirror Tasks ID: ^mt-a1b2c3`
- **AND** the rest of its description is unchanged
- **AND** the change is not read as an edit on either side

### Scenario: Old id not yet rewritten
- **GIVEN** a block id `tb-a1b2c3` the migration has not rewritten yet
- **WHEN** it is read anywhere: in a note, in `data.json` or in a footer
- **THEN** it is treated exactly as `mt-a1b2c3`
- **AND** a newly minted block id never has the same remainder as one already carried with either prefix

### Scenario: Everything is rewritten
- **WHEN** the migration runs
- **THEN** it rewrites every `tb-` block id in every note of the vault, whether in the configured scope or not
- **AND** the footer and notices of every open task in the configured project and of every task linked in `data.json`, open or completed

### Scenario: Migration complete
- **GIVEN** no note in the vault carries a `tb-` block id any more
- **AND** no open task in the configured project and no task linked in `data.json`, open or completed, carries TaskBridge's footer or notices any more
- **WHEN** a sync ends
- **THEN** a notice says once that the migration is complete and the next version can be installed

### Scenario: Old child notice
- **GIVEN** a completed parent whose description carries TaskBridge's notice about a child waiting to be synced
- **WHEN** a sync runs
- **THEN** the notice is replaced by Mirror Tasks' notice for the same child
- **AND** neither notice is ever read as part of the description

### Scenario: Old orphan notice
- **GIVEN** an orphaned task whose description carries TaskBridge's orphan notice
- **WHEN** the task is re-linked or removed
- **THEN** it is handled exactly like a task carrying Mirror Tasks' orphan notice

### Scenario: Debug mode
- **WHEN** debug mode is off
- **THEN** reading view hides block ids with the prefixes `mt-`, `tb-` and `ots-`

## Requirements
1. `manifest.json` has the name "Mirror Tasks" and the id `mirror-tasks`, and `package.json` the name `mirror-tasks`.
2. Every text the plugin shows or writes uses the new name: settings, notices, the orphan notice, the child notice, the footer label and log prefixes.
3. Every CSS class the plugin uses starts with `mirror-tasks-` instead of `task-bridge-`.
4. The device tag is stored under `mirror-tasks-device-tag`.
5. Newly minted block ids use the prefix `mt-`.
6. README, CONTRIBUTING, the issue and pull request templates, the architecture rules, `.gitignore`, the build's copy to the test vault, the test vault's plugin folder, `claude.md` and `gemini.md` use the new name.
7. The GitHub repository is renamed to `mirror-tasks-for-obsidian`, and every link to it is updated.

## Non-Features
1. TaskBridge's plugin folder is not deleted; uninstalling it is left to the user.
2. Mirror Tasks cannot check whether TaskBridge is really disabled on the other devices; it relies on the user's confirmation.
