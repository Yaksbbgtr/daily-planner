// More: everything that is not Today or planning, as big round tiles.
import * as store from '../store.js';
import * as D from '../dates.js';
import { esc } from '../ui.js';
import { glyph } from '../emoji.js';

export function render() {
  const lists = store.all('list').filter((l) => !l.proj).length, notes = store.all('note').length;
  const tiles = [
    ['#/lists', 'list-todo', 'Lists', lists ? `${lists} list${lists === 1 ? '' : 's'}` : 'Shopping, packing, ideas'],
    ['#/notes', 'notebook-pen', 'Notes', notes ? `${notes} note${notes === 1 ? '' : 's'}` : 'Write things down'],
    ['#/notes/journal', 'book-open', 'Journal', store.get('j:' + D.iso())?.body ? 'Written today' : 'A line a day'],
    ['#/today/zmanim', 'sunrise', 'Zmanim', 'Today’s times'],
    ['#/settings', 'wrench', 'Settings', 'Look, sync, Apple, reminders'],
  ];
  return `<header class="bar"><h1>More</h1></header><div class="narrow"><div class="moregrid">${tiles.map(([href, g, name, hint]) => `<a class="moretile" href="${href}"><span class="bubble">${glyph(g)}</span><span class="nm">${esc(name)}</span><span class="hint">${esc(hint)}</span></a>`).join('')}</div></div>`;
}
