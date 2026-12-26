import { MarkdownRenderChild, Menu, Modal, Notice, Plugin, PluginSettingTab, Setting, TFile } from 'obsidian';
import { dayNumber, estimateOvulation, parseTracker, summarize, todayDate } from './cycles.js';
import { updateTracker } from './block.js';

const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'long',
  timeZone: 'UTC',
});
const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

function formatDate(date) {
  return date ? dateFormat.format(new Date(`${date}T00:00:00Z`)) : '—';
}

const monthDayFormat = new Intl.DateTimeFormat(undefined, {
  month: 'long', day: 'numeric', timeZone: 'UTC',
});

function countdown(offset) {
  if (!offset) return 'Today';
  const days = Math.abs(offset);
  const duration = days + (days === 1 ? ' day' : ' days');
  return offset < 0 ? duration + ' ago' : 'in ' + duration;
}

function renderOvulation(parent, range) {
  const tile = parent.createDiv({ cls: 'cycletracker-estimate' });
  tile.createEl('h4', { text: 'Estimated ovulation range' });
  const dates = tile.createDiv({ cls: 'cycletracker-estimate-date cycletracker-range' });
  const parts = dateFormat.formatRangeToParts?.(new Date(range.start), new Date(range.end));
  const split = parts?.findIndex((part) => part.source === 'endRange');
  // Keep the localized separator with the start and any shared suffix with the end.
  const groups = split > 0
    ? [parts.slice(0, split), parts.slice(split)].map((group) => group.map((part) => part.value).join(''))
    : [formatDate(range.start) + ' – ', formatDate(range.end)];
  const start = groups[0].trimEnd();
  dates.createSpan({ text: start });
  dates.appendText(groups[0].slice(start.length));
  dates.createEl('wbr');
  dates.createSpan({ text: groups[1] });
  const info = tile.createDiv({ cls: 'cycletracker-actions cycletracker-estimate-info' });
  info.createSpan({ text: 'Around ' + monthDayFormat.format(new Date(range.central)) });
  info.createSpan({ cls: 'cycletracker-past', text: range.past ? 'Past estimate' : countdown(range.daysUntil) });
}

function formatDays(value) {
  return value === undefined ? '—' : `${numberFormat.format(value)} days`;
}

function button(parent, text, action, cls) {
  const element = parent.createEl('button', { text, cls, attr: { type: 'button' } });
  element.addEventListener('click', action);
  return element;
}

class DateDialog extends Modal {
  constructor(app, existing, save) {
    super(app);
    this.existing = existing;
    this.save = save;
  }

  onOpen() {
    this.setTitle(this.existing ? 'Edit period start' : 'Add period start');
    const form = this.contentEl.createEl('form');
    const label = form.createEl('label', { text: 'Period start date' });
    const input = label.createEl('input', { attr: { type: 'date', required: '' } });
    input.value = this.existing ?? todayDate();
    const error = form.createEl('p', { attr: { role: 'alert' } });
    const submit = form.createEl('button', {
      text: 'Save',
      cls: 'mod-cta',
      attr: { type: 'submit' },
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      error.textContent = '';
      try {
        dayNumber(input.value);
        await this.save(input.value);
        this.close();
      } catch (failure) {
        error.textContent = failure.message;
      } finally {
        submit.disabled = false;
      }
    });
    input.focus();
  }

  onClose() {
    this.contentEl.empty();
  }
}

class RemoveDialog extends Modal {
  constructor(app, date, remove) {
    super(app);
    this.date = date;
    this.remove = remove;
  }

  onOpen() {
    this.setTitle('Remove period start');
    this.contentEl.createEl('p', { text: `Remove ${formatDate(this.date)} from the log?` });
    const error = this.contentEl.createEl('p', { attr: { role: 'alert' } });
    button(this.contentEl, 'Cancel', () => this.close());
    const confirm = button(this.contentEl, 'Remove', async () => {
      confirm.disabled = true;
      try {
        await this.remove();
        this.close();
      } catch (failure) {
        error.textContent = failure.message;
        confirm.disabled = false;
      }
    }, 'mod-warning');
  }

  onClose() {
    this.contentEl.empty();
  }
}

class TrackerView extends MarkdownRenderChild {
  constructor(plugin, element, source, context) {
    super(element);
    this.plugin = plugin;
    this.app = plugin.app;
    this.source = source;
    this.context = context;
    this.busy = false;
  }

  onload() {
    this.plugin.views.add(this);
    this.register(() => this.plugin.views.delete(this));
    this.render();
    this.registerInterval(window.setInterval(() => {
      if (this.renderDate !== todayDate() && !this.busy) this.render();
    }, 30_000));
  }

  async write(update) {
    if (this.busy) throw new Error('A CycleTracker update is already in progress.');
    const file = this.app.vault.getAbstractFileByPath(this.context.sourcePath);
    if (!(file instanceof TFile)) throw new Error('CycleTracker could not find this note.');
    const section = this.context.getSectionInfo(this.containerEl);
    if (!section) throw new Error('Open the tracker in Reading view before editing.');
    this.busy = true;
    try {
      let nextSource = this.source;
      await this.app.vault.process(file, (markdown) => {
        const next = updateTracker(markdown, this.source, section.lineStart, update);
        nextSource = next.source;
        return next.markdown;
      });
      this.source = nextSource;
      this.render();
    } finally {
      this.busy = false;
    }
  }

  select(rows, included) {
    if (!rows.length) return;
    this.write(({ choices }) => {
      for (const row of rows) choices.set(row.key, included);
    }).catch((failure) => {
      this.render();
      new Notice(failure.message);
    });
  }

  editDate(previous) {
    new DateDialog(this.app, previous, (date) => this.write(({ dates }) => {
      if (date !== previous && dates.includes(date)) throw new Error('That period start is already recorded.');
      if (previous) {
        const index = dates.indexOf(previous);
        if (index === -1) throw new Error('That period start has changed. Reopen the editor and try again.');
        dates[index] = date;
      } else {
        dates.push(date);
      }
    })).open();
  }

  removeDate(date) {
    new RemoveDialog(this.app, date, () => this.write(({ dates }) => {
      const index = dates.indexOf(date);
      if (index === -1) throw new Error('That period start is no longer recorded.');
      dates.splice(index, 1);
    })).open();
  }

  showSelectionMenu(event, input, rows, index) {
    const flagged = rows.filter((row) => row.flag);
    const actions = [
      ['Use all above', rows.slice(0, index), true],
      ['Use all below', rows.slice(index + 1), true],
      ['Include flagged cycles', flagged, true],
      ['Exclude flagged cycles', flagged, false],
    ];
    const menu = new Menu();
    for (const [title, targets, included] of actions) {
      menu.addItem((item) => item.setTitle(title).setDisabled(!targets.length)
        .onClick(() => this.select(targets, included)));
    }
    if (event.type === 'contextmenu') {
      menu.showAtMouseEvent(event);
    } else {
      const rect = input.getBoundingClientRect();
      menu.showAtPosition({ x: rect.left, y: rect.bottom });
    }
  }

  render() {
    const root = this.containerEl;
    root.empty();
    root.addClass('cycletracker');
    this.renderDate = todayDate();

    let state;
    try {
      state = parseTracker(this.source);
    } catch (failure) {
      root.createEl('p', { text: failure.message, attr: { role: 'alert' } });
      return;
    }
    const summary = summarize(state, this.renderDate);
    const header = root.createDiv({ cls: 'cycletracker-heading' });
    header.createEl('h3', { text: 'CycleTracker' });
    button(header, 'Add period start', () => this.editDate(), 'mod-cta');

    const estimates = root.createDiv({ cls: 'cycletracker-estimates' });
    const estimate = estimates.createDiv({ cls: 'cycletracker-estimate' });
    estimate.createEl('h4', { text: 'Estimated next period' });
    estimate.createDiv({ text: formatDate(summary.estimate), cls: 'cycletracker-estimate-date' });
    if (summary.daysPast || summary.daysUntil) {
      estimate.createDiv({
        text: countdown(summary.daysUntil - summary.daysPast),
        cls: 'cycletracker-past',
      });
    }
    if (this.plugin.showOvulation) {
      const range = estimateOvulation(summary, this.renderDate);
      if (range) renderOvulation(estimates, range);
    }
    if (!summary.count) {
      estimate.createDiv({
        text: 'No completed cycles included',
        cls: 'cycletracker-estimate-info',
      });
    }

    const stats = root.createEl('dl', { cls: 'cycletracker-stats' });
    const metrics = [
      ['Last period', formatDate(summary.last)],
      ['Average cycle length', formatDays(summary.mean)],
      ['Median', formatDays(summary.median)],
      ['Variability (SD)', formatDays(summary.sd)],
    ];
    for (const [label, value] of metrics) {
      const group = stats.createDiv();
      group.createEl('dt', { text: label });
      group.createEl('dd', { text: value });
    }

    const history = root.createDiv({ cls: 'cycletracker-heading' });
    const historyText = history.createDiv();
    historyText.createEl('h4', { text: 'Cycle history' });
    historyText.createDiv({
      text: `${summary.count} of ${summary.rows.length} cycles used in calculations`,
      cls: 'cycletracker-history-info',
    });
    const controls = history.createDiv({ cls: 'cycletracker-actions' });
    button(controls, 'Select all', () => this.select(summary.rows, true)).disabled = !summary.rows.length;
    button(controls, 'Clear selection', () => this.select(summary.rows, false)).disabled = !summary.rows.length;

    this.renderTable(root, state, summary.rows);
    const about = root.createEl('details', { cls: 'cycletracker-help' });
    about.createEl('summary', { text: 'About these estimates' });
    about.createEl('p', {
      text: 'Your cycle length is the number of days from the first day of one period to the first day of the next.',
    });

    const estimateHelp = about.createEl('p', {
      text: 'To estimate when your next period might start, CycleTracker averages the lengths of the cycles checked in the ',
    });
    estimateHelp.createEl('strong', { text: 'Include' });
    estimateHelp.appendText(' column. It rounds that average to a whole number of days and counts forward from your most recent recorded period start. If no cycles are checked, there’s no estimate.');

    about.createEl('p', {
      text: 'Once you’ve logged four complete cycles, CycleTracker can mark a cycle as unusually short or long compared with your other recorded cycles. Marked cycles are left out by default. You can check or uncheck any cycle to choose which ones count toward your summary and estimated date.',
    });

    const variabilityHelp = about.createEl('p');
    variabilityHelp.createEl('strong', { text: 'Variability (SD)' });
    variabilityHelp.appendText(' shows how much the cycle lengths you’ve included differ from one another. A smaller number means they’re closer in length.');
    if (this.plugin.showOvulation) {
      about.createEl('p', {
        text: 'With at least three completed cycles selected, we estimate ovulation about 14 days before your estimated next period. The range shows 10 to 16 days before that date. Your next period may come earlier or later, especially if your cycles vary. Ovulation can fall outside this range even with regular cycles. Period dates alone cannot confirm ovulation. Do not use this estimate for contraception.',
      });
    }
  }

  renderTable(root, state, rows) {
    const table = root.createDiv({ cls: 'cycletracker-table' }).createEl('table');
    const headings = table.createEl('thead').createEl('tr');
    for (const label of ['Period start', 'Cycle length', 'Include']) {
      headings.createEl('th', { text: label, attr: { scope: 'col' } });
    }
    const body = table.createEl('tbody');
    const entries = [...rows];
    if (state.dates.length) entries.push({ end: state.dates[0] });
    for (const [index, row] of entries.entries()) {
      const line = body.createEl('tr');
      const dateCell = line.createEl('td');
      const edit = button(dateCell, formatDate(row.end), () => this.editDate(row.end), 'cycletracker-date');
      edit.setAttribute('aria-label', `Edit period start ${formatDate(row.end)}`);
      const remove = button(dateCell, '×', () => this.removeDate(row.end), 'cycletracker-date');
      remove.setAttribute('aria-label', `Remove period start ${formatDate(row.end)}`);
      const length = line.createEl('td', { text: formatDays(row.length) });
      if (row.flag) length.createSpan({ text: row.flag, cls: 'cycletracker-flag' });
      const selection = line.createEl('td');
      if (!row.key) {
        selection.textContent = '—';
        continue;
      }
      const check = selection.createEl('input', {
        attr: {
          type: 'checkbox',
          'aria-label': `Include cycle ending ${formatDate(row.end)}`,
          'aria-haspopup': 'menu',
          'aria-keyshortcuts': 'Shift+F10',
        },
      });
      check.checked = row.included;
      check.addEventListener('change', () => this.select([row], check.checked));
      check.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        this.showSelectionMenu(event, check, rows, index);
      });
      check.addEventListener('keydown', (event) => {
        if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
        event.preventDefault();
        this.showSelectionMenu(event, check, rows, index);
      });
    }
  }
}

class TrackerSettings extends PluginSettingTab {
  constructor(plugin) {
    super(plugin.app, plugin);
    this.plugin = plugin;
  }

  display() {
    const plugin = this.plugin;
    this.containerEl.empty();
    new Setting(this.containerEl)
      .setName('Show estimated ovulation')
      .setDesc('Display the estimated range in all trackers with at least three included cycles.')
      .addToggle((toggle) => {
        toggle.setValue(plugin.showOvulation).setDisabled(!plugin.settings || plugin.saving);
        toggle.onChange(async (enabled) => {
          plugin.saving = true;
          toggle.setDisabled(true);
          const settings = { ...plugin.settings, showOvulation: enabled };
          try {
            await plugin.saveData(settings);
            plugin.settings = settings;
          } catch {
            new Notice('Could not save CycleTracker settings. Try again.');
          } finally {
            plugin.saving = false;
          }
          if (!plugin.active) return;
          this.display();
          for (const view of plugin.views) view.render();
        });
      });
  }
}

export default class CycleTracker extends Plugin {
  get showOvulation() {
    return this.settings != null && this.settings.showOvulation !== false;
  }

  async onload() {
    this.active = true;
    this.views = new Set();
    this.register(() => {
      this.active = false;
      this.views.clear();
    });
    try {
      this.settings = (await this.loadData()) ?? {};
    } catch {
      this.settings = null;
      new Notice('Could not load CycleTracker settings. Reload the plugin to retry.');
    }
    if (!this.active) return;
    this.addSettingTab(new TrackerSettings(this));
    this.addCommand({
      id: 'insert-tracker',
      name: 'Insert cycle tracker',
      editorCallback: (editor) => editor.replaceSelection('\n```cycletracker\n```\n'),
    });
    this.registerMarkdownCodeBlockProcessor('cycletracker', (source, element, context) => {
      context.addChild(new TrackerView(this, element, source, context));
    });
  }
}
