# Require Obsidian 1.16.0

The plugin requires Obsidian 1.16.0 instead of 1.11.4 and is built and type-checked against that version. Code that only served older versions is removed.

## Scenarios

### Scenario: Older Obsidian version
- **GIVEN** a device runs an Obsidian version older than 1.16.0
- **WHEN** the plugin is installed or updated there from the Community directory
- **THEN** it gets the newest plugin version that still supports its Obsidian version, which is the last one before 1.4.0

### Scenario: Settings tab
- **WHEN** the user opens the plugin's settings
- **THEN** they look and work as they did in the previous version on Obsidian 1.13 and later

## Requirements
1. `minAppVersion` is 1.16.0 in `manifest.json`, and `versions.json` maps 1.4.0 to it while keeping every older entry unchanged.
2. `obsidian` is pinned to 1.16.0 in `package.json`, with `@codemirror/state` at 6.7.6 and `@codemirror/view` at 6.43.13, the exact versions it requires.
3. The settings tab is drawn only from `getSettingDefinitions()`. The `display()` fallback for versions before 1.13 and the version check are removed.
4. The README names 1.16.0 as the oldest supported version and says that older Obsidian versions stay on the last plugin version before 1.4.0.
5. The override for `moment` in `package.json`, added in 1.2.0, is removed, since `obsidian` 1.16.0 brings in 2.31.0 itself, and `npm audit` still reports nothing.
6. `npm run lint` reports no errors and no warnings.
7. `npm run build` and `npm run test:all` pass.
8. Loading the plugin, its settings tab and a sync are tested by hand in Obsidian 1.16 on desktop and on mobile.
9. Reading view never shows the block ids, whether debug mode is on or off. Obsidian hides them there by itself since 1.15.1, and the plugin hides the ones Obsidian leaves: those of a task directly followed by an indented line of plain text. Debug mode only turns on the detailed log.

## Non-Features
1. No API that is new since 1.13.1 is adopted, such as the `secret` setting control or `registerPropertyType`.
