import { Decoration, EditorView, ViewPlugin, WidgetType } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { wikiPattern, wikiReference } from '../../lib/wiki-link.mjs';

export const wikiLinks = {
  defineNodes: ['WikiLink'],
  parseInline: [{
    name: 'WikiLink', before: 'Link',
    parse(context, next, pos) {
      if (next !== 91 || context.char(pos + 1) !== 91) return -1;
      const match = wikiPattern.exec(context.slice(pos, context.end));
      return match ? context.addElement(context.elt('WikiLink', pos, pos + match[0].length)) : -1;
    },
  }],
};

class Marker extends WidgetType {
  constructor(text, type) { super(); this.text = text; this.type = type; }
  eq(other) { return this.text === other.text && this.type === other.type; }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'live-marker';
    if (this.type === 'QuoteMark') span.classList.add('live-blockquote-marker');
    span.textContent = this.text;
    return span;
  }
  ignoreEvent() { return false; }
}

const taskSyntax = /^\[[ xX]\]$/;

export function taskMarker(item, slice) {
  const bullet = item.firstChild;
  const body = bullet?.nextSibling;
  if (bullet?.name !== 'ListMark' || !body || !/^[ \t]+$/.test(slice(bullet.to, body.from))) return null;
  const marker = body.getChild('TaskMarker');
  if (marker?.from === body.from || (body.name === 'Paragraph' && /^\[[ xX]\][ \t]*(?:\n|$)/.test(slice(body.from, body.to)))) {
    return { bullet: bullet.from, from: body.from, checked: slice(body.from + 1, body.from + 2) !== ' ' };
  }
  return null;
}

export function taskCheckbox(checked, label) {
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'markdown-task';
  checkbox.setAttribute('aria-label', label ? `Toggle task: ${label}` : 'Toggle task');
  checkbox.checked = checked;
  return checkbox;
}

export function toggleTask(view, from, userEvent) {
  const marker = view.state.sliceDoc(from, from + 3);
  if (!taskSyntax.test(marker)) return false;
  view.dispatch({ changes: { from: from + 1, to: from + 2, insert: marker[1] === ' ' ? 'x' : ' ' }, userEvent });
  return true;
}

class TaskCheckbox extends WidgetType {
  constructor(offset, checked) { super(); this.offset = offset; this.checked = checked; }
  eq(other) { return this.offset === other.offset && this.checked === other.checked; }
  toDOM() {
    const checkbox = taskCheckbox(this.checked);
    checkbox.dataset.taskMarker = this.offset;
    return checkbox;
  }
  ignoreEvent() { return false; }
}

const hidden = Decoration.replace({});
const mark = (className, attributes) => Decoration.mark({ class: className, attributes });
const inline = {
  Emphasis: ['live-emphasis', 'EmphasisMark'],
  StrongEmphasis: ['live-strong', 'EmphasisMark'],
  Strikethrough: ['live-strike', 'StrikethroughMark'],
  InlineCode: ['live-code', 'CodeMark'],
};
const decorateLine = (ranges, className, from) =>
  ranges.push(Decoration.line({ class: className }).range(from));
const containsSelection = (state, from, to) =>
  state.selection.ranges.some(range => range.from <= to && range.to >= from);

export function linkAt(state, position) {
  for (const side of [-1, 1]) {
    for (let node = syntaxTree(state).resolveInner(position, side); node; node = node.parent) {
      const link = linkParts(state, node);
      if (link) return link;
    }
  }
  return null;
}

function linkParts(state, node) {
  const { name, from, to } = node;
  if (name === 'WikiLink') {
    const reference = wikiReference(state.sliceDoc(from + 2, to - 2));
    return reference && { href: reference.href, wiki: true,
      start: from + 2 + reference.labelStart, end: from + 2 + reference.labelEnd };
  }
  if (!['Link', 'Autolink', 'URL'].includes(name)) return null;
  if (name === 'URL') {
    if (['Link', 'Autolink', 'Image', 'LinkReference'].includes(node.parent?.name)) return null;
    const value = state.sliceDoc(from, to);
    return { href: value.startsWith('www.') ? 'https://' + value : value, start: from, end: to };
  }
  const url = node.getChild('URL');
  if (!url) return null;
  const value = state.sliceDoc(url.from, url.to).replace(/^<(.*)>$/, '$1');
  const href = name === 'Autolink' && value.includes('@') && !value.includes(':') ? 'mailto:' + value : value;
  const end = name === 'Autolink' ? url.to : node.getChildren('LinkMark')[1]?.from;
  return href && end > from + 1 && { href, start: from + 1, end };
}

function decorations(view, preview) {
  const { state } = view, ranges = [];
  const slice = (from, to) => state.sliceDoc(from, to);
  const hide = (from, to) => { if (from < to) ranges.push(hidden.range(from, to)); };
  const visited = new Set();
  const tree = syntaxTree(state);
  for (const visible of view.visibleRanges) tree.iterate({
    from: visible.from, to: visible.to,
    enter({ name, from, to, node }) {
      const key = name + ':' + from + ':' + to;
      if (visited.has(key)) return;
      visited.add(key);
      const active = preview && containsSelection(state, from, to);
      if (!preview) {
        const link = linkParts(state, node);
        if (link) ranges.push(mark('source-link', { 'data-live-link': link.href, 'data-wiki': String(!!link.wiki) }).range(from, to));
        return;
      }
      if (inline[name]) {
        const [style, delimiter] = inline[name];
        if (!active) for (const token of node.getChildren(delimiter)) hide(token.from, token.to);
        ranges.push(mark(style).range(from, to));
      } else if (/^(ATX|Setext)Heading[1-6]$/.test(name)) {
        const line = state.doc.lineAt(from);
        decorateLine(ranges, 'live-heading live-h' + name.at(-1), line.from);
        if (!active) for (const token of node.getChildren('HeaderMark')) {
          const markerLine = state.doc.lineAt(token.from);
          const spaces = state.sliceDoc(token.to, markerLine.to).match(/^[ \t]*/)[0].length;
          hide(token.from, token.to + spaces);
        }
      } else if (name === 'QuoteMark' || name === 'ListMark') {
        const line = state.doc.lineAt(from);
        if (name === 'QuoteMark') decorateLine(ranges, 'live-quote', line.from);
        if (!containsSelection(state, line.from, line.to)) {
          const task = name === 'ListMark' && taskMarker(node.parent, slice);
          if (task) {
            const widget = new TaskCheckbox(task.from - from, task.checked);
            const space = slice(task.from + 3, task.from + 4);
            ranges.push(Decoration.replace({ widget }).range(from, task.from + (/[ \t]/.test(space) ? 4 : 3)));
            return;
          }
          const value = slice(from, to);
          const glyph = name === 'QuoteMark' ? '▎' : /\d/.test(value) ? value : '•';
          ranges.push(Decoration.replace({ widget: new Marker(glyph, name) }).range(from, to));
        }
      } else if (name === 'FencedCode') {
        for (let line = state.doc.lineAt(Math.max(from, visible.from)); line.from < Math.min(to, visible.to); line = state.doc.line(line.number + 1)) {
          const edge = line.from <= from ? ' live-fence-start' : line.to >= to ? ' live-fence-end' : '';
          decorateLine(ranges, 'live-fence' + edge, line.from);
          if (line.number === state.doc.lines) break;
        }
      }
      const link = linkParts(state, node);
      if (link) {
        ranges.push(mark('live-link', { 'data-live-link': link.href, 'data-wiki': String(!!link.wiki) }).range(link.start, link.end));
        if (!active) {
          hide(from, link.start);
          hide(link.end, to);
        }
      }
    },
  });
  return Decoration.set(ranges, true);
}

export function liveMarkdown(follow, preview) {
  return [
    ViewPlugin.fromClass(class {
      constructor(view) { this.decorations = decorations(view, preview); }
      update(update) {
        if (update.docChanged || update.selectionSet || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
          this.decorations = decorations(update.view, preview);
        }
      }
    }, { decorations: plugin => plugin.decorations }),
    EditorView.domEventHandlers({
      mousedown(event) {
        if (event.button !== 0) return false;
        if (event.target.closest('[data-task-marker]')) {
          event.preventDefault();
          return true;
        }
        return !!((event.metaKey || event.ctrlKey) && event.target.closest('[data-live-link]'));
      },
      click(event, view) {
        const marker = event.target.closest('[data-task-marker]');
        if (marker) {
          return toggleTask(view, view.posAtDOM(marker) + Number(marker.dataset.taskMarker), 'input.task');
        }
        const link = event.target.closest('[data-live-link]');
        if (!link || (!event.ctrlKey && !event.metaKey)) return false;
        follow({ href: link.dataset.liveLink, wiki: link.dataset.wiki === 'true', newTab: event.shiftKey });
        return true;
      },
    }),
  ];
}
