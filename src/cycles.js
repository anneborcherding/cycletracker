const dayMilliseconds = 86_400_000;
const isoDate = '\\d{4}-\\d{2}-\\d{2}';
const trackerDate = new RegExp(`^${isoDate}$`);
const dateLine = new RegExp(`^- (${isoDate})$`);
const choiceLine = new RegExp(`^- (Include|Exclude) (${isoDate}) → (${isoDate})$`);

export function dayNumber(date) {
  if (!trackerDate.test(date)) throw new Error('Enter a valid calendar date.');
  const time = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) {
    throw new Error('Enter a valid calendar date.');
  }
  return time / dayMilliseconds;
}

export function todayDate(now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${String(now.getFullYear()).padStart(4, '0')}-${month}-${day}`;
}

export function parseTracker(source) {
  const dates = new Set();
  const choices = new Map();
  for (const line of source.split(/\r?\n/)) {
    const text = line.trim();
    if (!text) continue;
    const entry = dateLine.exec(text);
    if (entry) {
      const date = entry[1];
      dayNumber(date);
      if (dates.has(date)) throw new Error('The tracker contains a duplicate period start.');
      dates.add(date);
      continue;
    }
    const choice = choiceLine.exec(text);
    if (!choice) throw new Error('A tracker line is invalid. Check the Markdown source.');
    const [, action, start, end] = choice;
    if (dayNumber(start) >= dayNumber(end)) throw new Error('A saved cycle interval is invalid.');
    const key = intervalKey(start, end);
    if (choices.has(key)) throw new Error('The tracker contains a duplicate inclusion choice.');
    choices.set(key, action === 'Include');
  }
  return { dates: [...dates].sort(), choices };
}

function intervalKey(start, end) {
  return `${start} → ${end}`;
}

export function serializeTracker({ dates, choices }) {
  const sorted = [...dates].sort();
  const lines = sorted.map((date) => `- ${date}`);
  for (const [index, end] of sorted.entries()) {
    if (index === 0) continue;
    const key = intervalKey(sorted[index - 1], end);
    if (choices.has(key)) lines.push(`- ${choices.get(key) ? 'Include' : 'Exclude'} ${key}`);
  }
  return lines.join('\n');
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function summarize({ dates, choices }, today) {
  const lengths = dates.slice(1).map((end, index) => dayNumber(end) - dayNumber(dates[index]));
  const center = lengths.length >= 4 ? median(lengths) : null;
  const threshold = center === null ? Infinity :
    Math.max(3, 3.5 * 1.4826 * median(lengths.map((length) => Math.abs(length - center))));
  const rows = lengths.map((length, index) => {
    const start = dates[index];
    const end = dates[index + 1];
    const key = intervalKey(start, end);
    const flagged = center !== null && Math.abs(length - center) > threshold;
    return {
      key, start, end, length,
      flag: flagged ? (length > center ? 'Unusually long' : 'Unusually short') : null,
      included: choices.get(key) ?? !flagged,
    };
  }).reverse();
  const included = rows.filter((row) => row.included).map((row) => row.length);
  const count = included.length;
  const last = dates[dates.length - 1];
  if (!count) return { rows, count, last };
  const mean = included.reduce((sum, length) => sum + length, 0) / count;
  const sd = Math.sqrt(included.reduce((sum, length) => sum + (length - mean) ** 2, 0) / count);
  const next = new Date((dayNumber(last) + Math.round(mean)) * dayMilliseconds);
  const estimate = next.toISOString().split('T')[0];
  const daysUntil = next.getTime() / dayMilliseconds - dayNumber(today);
  const daysPast = Math.max(0, -daysUntil);
  return { rows, count, last, mean, median: median(included), sd, estimate, daysPast, daysUntil: Math.max(0, daysUntil) };
}

export function estimateOvulation({ count, estimate, last }, today) {
  // A valid last start can produce an extended ISO year beyond 9999.
  if (count < 3 || !trackerDate.test(estimate)) return null;
  const next = dayNumber(estimate);
  if (next - 16 < dayNumber(last)) return null;
  const dateBefore = (days) => new Date((next - days) * dayMilliseconds).toISOString().slice(0, 10);
  const current = dayNumber(today);
  return {
    start: dateBefore(16),
    end: dateBefore(10),
    central: dateBefore(14),
    daysUntil: next - 14 - current,
    past: current > next - 10,
  };
}
