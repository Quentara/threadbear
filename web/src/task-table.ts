// The Tasks page's table: its columns, how wide they are, which fit, and the
// two orders a click on each heading gives. A port of the Mac's
// desktop/core/src/task_table.rs; the orders run through
// shared/cases/task-table.json in both. No React here, so the tests run it bare.

const PAIRS = {
  title: ['title', 'titleReversed'],
  priority: ['priority', 'priorityReversed'],
  status: ['status', 'statusReversed'],
  tags: ['tags', 'tagsReversed'],
  project: ['project', 'projectReversed'],
  due: ['due', 'dueReversed'],
  threads: ['threads', 'threadsReversed'],
  added: ['added', 'oldest'],
  changed: ['changed', 'changedReversed'],
} as const;

export type TaskColumn = keyof typeof PAIRS;
// Each column's order, then that one turned round.
export type TaskSort = (typeof PAIRS)[TaskColumn][number];

// Each order's name in a menu, and in words for a heading's tip ("Sort by due
// date, soonest first").
const ORDERS: Record<TaskSort, { label: string; words: string }> = {
  added: { label: 'Newest added', words: 'when it was added, newest first' },
  oldest: { label: 'Oldest added', words: 'when it was added, oldest first' },
  changed: { label: 'Recently changed', words: 'when it last changed, newest first' },
  changedReversed: { label: 'Longest unchanged', words: 'when it last changed, oldest first' },
  priority: { label: 'Priority', words: 'priority, highest first' },
  priorityReversed: { label: 'Lowest priority', words: 'priority, lowest first' },
  due: { label: 'Due date', words: 'due date, soonest first' },
  dueReversed: { label: 'Latest due date', words: 'due date, latest first' },
  title: { label: 'Name, A to Z', words: 'name, A to Z' },
  titleReversed: { label: 'Name, Z to A', words: 'name, Z to A' },
  status: { label: 'Status', words: 'status, Needs you first' },
  statusReversed: { label: 'Status, reversed', words: 'status, Needs you last' },
  tags: { label: 'Tags, A to Z', words: 'tags, A to Z' },
  tagsReversed: { label: 'Tags, Z to A', words: 'tags, Z to A' },
  project: { label: 'Project, A to Z', words: 'project, A to Z' },
  projectReversed: { label: 'Project, Z to A', words: 'project, Z to A' },
  threads: { label: 'Most threads', words: 'threads, most first' },
  threadsReversed: { label: 'Fewest threads', words: 'threads, fewest first' },
};

export const isTaskSort = (v: unknown): v is TaskSort => typeof v === 'string' && Object.hasOwn(ORDERS, v);
export const nameSort = (sort: TaskSort) => ORDERS[sort].label;
export const describeSort = (sort: TaskSort) => ORDERS[sort].words;

const COLUMNS = Object.keys(PAIRS) as TaskColumn[];

export const columnOf = (sort: TaskSort): TaskColumn => COLUMNS.find((c) => (PAIRS[c] as readonly TaskSort[]).includes(sort))!;
export const isReversed = (sort: TaskSort) => PAIRS[columnOf(sort)][1] === sort;

// What a click on a column's heading sorts by, with `now` the order in use.
export const clickHeading = (column: TaskColumn, now: TaskSort): TaskSort => PAIRS[column][now === PAIRS[column][0] ? 1 : 0];

// The arrow by a heading points up for the smallest, soonest or A first.
export function pointsUp(sort: TaskSort): boolean {
  const fallsFirst = (['priority', 'threads', 'added', 'changed'] as TaskColumn[]).includes(columnOf(sort));
  return fallsFirst === isReversed(sort);
}

// The orders a menu offers, which every app knows, from before the table too.
export const MENU_SORTS = ['added', 'oldest', 'changed', 'priority', 'due'] as const satisfies readonly TaskSort[];
type MenuSort = (typeof MENU_SORTS)[number];
export const isMenuSort = (v: unknown): v is MenuSort => (MENU_SORTS as readonly unknown[]).includes(v);

// The nearest one a menu offers.
export function getMenuSort(sort: TaskSort): MenuSort {
  if (isMenuSort(sort)) return sort;
  const first = PAIRS[columnOf(sort)][0];
  return isMenuSort(first) ? first : 'added';
}

// A saved view's order. One a menu doesn't offer is kept in `order`, which an
// app from before the table keeps as it is, with the nearest it knows in
// `sort`. An `order` that isn't `sort`'s was left by one of them picking
// another sort, so `sort` holds.
export function readSortedBy(view: { sort?: unknown; order?: unknown }): TaskSort | undefined {
  if (isTaskSort(view.order) && getMenuSort(view.order) === view.sort) return view.order;
  return isMenuSort(view.sort) ? view.sort : undefined;
}

export function writeSortedBy<V extends Record<string, unknown>>(view: V, sort: TaskSort): V {
  const { order: _, ...rest } = view;
  const menu = getMenuSort(sort);
  return { ...rest, sort: menu, ...(menu === sort ? {} : { order: sort }) } as unknown as V;
}

export const HEADINGS: Record<TaskColumn, string> = { title: 'Task', priority: 'Priority', status: 'Status', tags: 'Tags', project: 'Project', due: 'Due', threads: 'Threads', added: 'Added', changed: 'Changed' };

// How wide each column is; the title's takes what's left, and gives way to
// the others until it's TITLE_MIN.
const WIDTHS: Record<Exclude<TaskColumn, 'title'>, number> = { priority: 66, status: 112, tags: 180, project: 142, due: 92, threads: 66, added: 62, changed: 74 };
export const getColumnWidth = (column: TaskColumn) => (column === 'title' ? undefined : WIDTHS[column]);
const COLUMN_GAP = 10;
const TITLE_MIN = 240;
// Narrower than this there's no table: the list's rows take two lines each.
export const TABLE_MIN = 560;

// The order they go in when there's no room, the least missed first.
const DROPPED: TaskColumn[] = ['threads', 'tags', 'project', 'added', 'priority', 'due', 'changed', 'status'];

// The columns a table `width` pixels wide has room for, left to right. The
// one it's sorted by never goes: with it gone, nothing would say why the rows
// are in the order they are. Changed is only there while it's that one.
export function fitColumns(width: number, sort: TaskSort): TaskColumn[] {
  const by = columnOf(sort);
  let columns = COLUMNS.filter((c) => c !== 'changed' || by === 'changed');
  const needs = () => columns.reduce((sum, c) => sum + (c === 'title' ? TITLE_MIN : WIDTHS[c] + COLUMN_GAP), 0);
  for (const column of DROPPED) {
    if (needs() <= width) break;
    if (column !== by) columns = columns.filter((c) => c !== column);
  }
  return columns;
}
