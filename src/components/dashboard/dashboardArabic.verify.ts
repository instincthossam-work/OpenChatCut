// The project list shows a relative time ("3 minutes ago"), a search field and
// an empty-search message. In Arabic the time needs the count's plural form,
// the field must follow what is typed, and the query is user text.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { relativeProjectTime } from './useDashboardModel';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const now = Date.now();

// A translator that records what it was asked for, so the count path is visible.
const seen: string[] = [];
const translate = (key: string) => { seen.push(`t:${key}`); return key; };
const count = (key: string, value: number) => { seen.push(`count:${key}=${value}`); return key; };

assert.equal(relativeProjectTime(now, translate, count), '刚刚');
assert.equal(seen.at(-1), 't:刚刚', 'a fresh project says "just now" without a number');

assert.equal(relativeProjectTime(now - 3 * MINUTE, translate, count), '{n} 分钟前');
assert.equal(seen.at(-1), 'count:{n} 分钟前=3', 'minutes go through the counted phrase, not a single form');

assert.equal(relativeProjectTime(now - 5 * HOUR, translate, count), '{n} 小时前');
assert.equal(seen.at(-1), 'count:{n} 小时前=5');

assert.equal(relativeProjectTime(now - 40 * DAY, translate, count), '{n} 天前');
assert.equal(seen.at(-1), 'count:{n} 天前=40');

// Without a count translator the old behaviour is preserved for other callers.
assert.equal(relativeProjectTime(now - 3 * MINUTE, (key, params) => `${key}:${params?.n}`), '{n} 分钟前:3');

const source = readFileSync(new URL('./DashboardViews.tsx', import.meta.url), 'utf8');
assert.match(source, /\{relativeProjectTime\(project\.updatedAt, t, tCount\)\}/, 'the project card hands the counted translator in');
assert.match(source, /type="search"\s*\n\s*dir="auto"/, 'the project search field follows its own text');
assert.match(source, /query: isolateAuto\(model\.query\.trim\(\)\)/, 'the empty-search message isolates what the user typed');

// A project name is user text: the delete notice and the open tooltip keep its own
// direction instead of letting the Arabic sentence decide for it.
assert.match(source, /t\('已永久删除「\{name\}」', \{ name: isolateAuto\(displayProjectName\(project\.name, t\)\) \}\)/, 'the delete notice lets the project name follow its text');
assert.match(source, /title=\{t\('打开 \{name\}', \{ name: isolateAuto\(displayProjectName\(project\.name, t\)\) \}\)\}/, 'the open tooltip lets the project name follow its text');

console.log('dashboardArabic.verify: relative time is counted, the search field and query follow their text');
