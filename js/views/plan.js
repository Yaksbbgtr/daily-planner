// Tasks and projects, one place with a switch on top. The calendar has its own tab, so it is not in the switch.
import * as store from '../store.js';
export const PLAN = [['tasks', '#/tasks', 'Tasks'], ['projects', '#/tasks/projects', 'Projects']];
export const planOf = (r) => (r[0] === 'tasks' ? (r[1] === 'projects' ? 'projects' : 'tasks') : null);
// The Plan tab goes back to whichever of the three was open last.
export const lastPlan = () => store.local.get('planTab') || '#/tasks';
export const switcher = (on) => `<nav class="seg planswitch" aria-label="Plan">${PLAN.map(([k, href, n]) => `<a href="${href}" aria-current="${k === on ? 'page' : 'false'}">${n}</a>`).join('')}</nav>`;
