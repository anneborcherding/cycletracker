import { parseTracker, serializeTracker } from './cycles.js';

function normalize(source) {
  return source.replace(/\r\n/g, '\n').trim();
}

export function updateTracker(markdown, renderedSource, lineStart, update) {
  let fence = null;
  let match = null;
  let commentEnd = null;
  let lineNumber = -1;
  for (const line of markdown.matchAll(/[^\n]*(?:\n|$)/g)) {
    lineNumber += 1;
    const text = line[0].replace(/\r?\n$/, '');
    if (fence) {
      const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(text);
      if (!closing || closing[1][0] !== fence.marker[0] || closing[1].length < fence.marker.length) continue;
      if (fence.target && normalize(markdown.slice(fence.start, line.index)) === normalize(renderedSource)) {
        match = { ...fence, end: line.index };
      }
      if (fence.target || lineNumber >= lineStart) break;
      fence = null;
      continue;
    }
    if (lineNumber > lineStart) break;
    if (commentEnd) {
      if (text.includes(commentEnd)) commentEnd = null;
      continue;
    }
    const comment = /^ {0,3}(<!--|%%)/.exec(text);
    if (comment) {
      const end = comment[1] === '<!--' ? '-->' : '%%';
      if (!text.includes(end, comment[0].length)) commentEnd = end;
      continue;
    }
    const opening = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)$/.exec(text);
    if (!opening || (opening[1][0] === '`' && opening[2].includes('`'))) continue;
    fence = {
      marker: opening[1],
      target: lineNumber === lineStart && opening[2].trim() === 'cycletracker',
      start: line.index + line[0].length,
      eol: line[0].endsWith('\r\n') ? '\r\n' : '\n',
    };
  }
  if (!match) throw new Error('The tracker changed or could not be located. Reopen the note or edit the dates in Source mode.');
  const state = parseTracker(markdown.slice(match.start, match.end));
  update(state);
  const source = serializeTracker(state);
  const body = source ? source.replaceAll('\n', match.eol) + match.eol : '';
  return { source, markdown: markdown.slice(0, match.start) + body + markdown.slice(match.end) };
}
