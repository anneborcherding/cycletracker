# CycleTracker

## What is this?

Record the first day of each period in an Obsidian note. CycleTracker shows how long your cycles are, how much they vary, and when your next period might start. Once you include three completed cycles, you can also see an estimated ovulation range.

![CycleTracker in Obsidian showing the estimated next period and ovulation range side by side above cycle statistics and history](images/screenshot.png)

## Features

- **Track your cycle in a note.** Add a tracker with **Insert cycle tracker** from the Command Palette and open the note in Reading view.
- **Log and edit period starts.** Record the first day of each period, correct dates, or remove entries in **Cycle history**. Each completed cycle shows how many days passed between two recorded starts.
- **See how your cycles vary.** The summary shows your average cycle length, the median, and how closely your included cycles match in length.
- **Choose which cycles count.** Use the **Include** checkboxes, **Select all**, or **Clear selection** to update the summary and estimate. Once you have four completed cycles, CycleTracker can flag unusually short or long cycles and leave them out by default. You can include them anytime.
- **See when your next period might start.** CycleTracker estimates the date from your most recent period start and the average length of the cycles you included. Open **About these estimates** below the table to see how the numbers are calculated.
- **See an estimated ovulation range.** With at least three completed cycles included, CycleTracker shows a range 10–16 days before the estimated next period. The countdown refers to the approximate date 14 days before that period. Actual timing can fall outside the range. Period dates cannot confirm ovulation. Do not use this estimate for contraception. Turn off **Show estimated ovulation** in CycleTracker settings to hide it across this vault.

## Where are my dates stored?

CycleTracker saves dates and your cycle selections as Markdown in the note. The dates stay readable in the note's source if you disable the plugin. Calculations run on your device and work offline. Your note follows your vault's usual sync and sharing settings. The visibility switch is saved in plugin settings. Estimated dates are never stored.

## Troubleshooting

| Problem | What to try |
| --- | --- |
| You see a code block with dates. | Switch the note to **Reading view** to use the tracker. |
| There's no next-period estimate. | Record at least two period starts and check that at least one completed cycle is selected in the **Include** column. |
| The ovulation range is missing. | Check that **Settings → CycleTracker → Show estimated ovulation** is on. Record at least four period starts and check that **Cycle history** shows at least three included cycles. CycleTracker also hides the range if it would begin before your most recent period start. |

## Installation Instructions

You'll need Obsidian 1.4.4 or later.

1. Open **Settings → Community plugins**. Select **Turn on community plugins** if prompted.
2. Select **Browse** and search for **CycleTracker**.
3. Select **Install**, then **Enable**.

To use CycleTracker on your phone, open the same vault there and install or enable the plugin. If you use Obsidian Sync, you can sync your plugins by enabling **Installed community plugin list** and **Active community plugin list** under **Settings → Sync** on both devices. Let the vault sync, then fully quit and reopen Obsidian on your phone. [Obsidian Sync settings](https://help.obsidian.md/sync/settings)

### Build from source

From the folder containing `package.json`, run these commands with Node.js and npm installed.

```sh
npm install
npm test
npm run build
```

The build writes `main.js` next to `manifest.json` and `styles.css`.

## Development

CycleTracker was developed with coding agents using a spec-driven approach. If you run into a problem, open an issue with your Obsidian version, device, and steps to reproduce it. If an example would help, use made-up dates.

## License

CycleTracker is available under the [MIT License](LICENSE).
