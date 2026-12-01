import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSyncRunFrame, createSyncEventDecoder, reduceSyncRun, resolveSyncJobs, createSyncInput, getMonthlyUsage, formatSyncDate, getSyncDateRange, getSyncRequestError, formatSyncDuration } from '../src/utils/syncRuns.ts';
import { getCurrentMonth } from '../src/utils/index.ts';

const run = (id = 'a', revision = 2, createdAt = '2026-11-30T01:00:00Z') => ({ id, revision, createdAt, issues: [], status: 'running' });

test('parses typed named SSE events, multiline data, ping and malformed frames safely', () => {
  const event = { type: 'sync-run', run: run() };
  assert.deepEqual(parseSyncRunFrame(`event: sync-run\r\ndata: ${JSON.stringify(event)}\r\n`), event);
  assert.equal(parseSyncRunFrame(': keep alive'), null);
  assert.equal(parseSyncRunFrame('event: ping\ndata: {}'), null);
  assert.equal(parseSyncRunFrame('event: sync-run\ndata: {bad'), null);
  assert.equal(parseSyncRunFrame('event: sync-issue\ndata: {"type":"sync-issue"}'), null);
  assert.equal(parseSyncRunFrame('event: sync-run\ndata: {"type":"sync-run","run":null}').run, null);
});

test('SSE decoder preserves partial CRLF frames and dispatches multiple named events', () => {
  const events = [];
  const decoder = createSyncEventDecoder(event => events.push(event));
  decoder.push('event: sync-run\r\ndata: {"type":"sync-run",\r\ndata: "run":null}\r');
  assert.equal(events.length, 0);
  decoder.push('\n\r\nevent: ping\ndata: {}\n\nevent: sync-run\ndata: ');
  assert.deepEqual(events, [{type: 'sync-run', run: null}]);
  const second = {type: 'sync-run', run: run()};
  decoder.push(JSON.stringify(second), true);
  assert.deepEqual(events, [{type: 'sync-run', run: null}, second]);
});

test('reconnect snapshots and old-run events cannot overwrite newer revisions or newer runs', () => {
  const current = run();
  assert.equal(reduceSyncRun(current, { type: 'sync-run', run: run('a', 1) }), current);
  assert.equal(reduceSyncRun(current, { type: 'sync-run', run: null }), current);
  assert.equal(reduceSyncRun(current, { type: 'sync-run', run: run('old', 99, '2026-11-29T01:00:00Z') }), current);
  const next = run('new', 0, '2026-12-01T00:00:00Z');
  assert.equal(reduceSyncRun(current, { type: 'sync-run', run: next }), next);
});

test('immediate issue survives snapshot until a newer revision reports recovery and preview stays bounded', () => {
  const issue = { id: 'issue', status: 'retrying' };
  const next = reduceSyncRun(run(), { type: 'sync-issue', run: run('a', 3), issue });
  assert.deepEqual(next.issues, [issue]);
  assert.deepEqual(reduceSyncRun(next, { type: 'sync-run', run: run('a', 4) }).issues, [issue]);
  const recovered = { ...issue, status: 'recovered' };
  assert.deepEqual(reduceSyncRun(next, { type: 'sync-issue', run: run('a', 5), issue: recovered }).issues, [recovered]);
  const many = { ...run(), issues: Array.from({length: 100}, (_, i) => ({id: String(i)})) };
  assert.equal(reduceSyncRun(many, { type: 'sync-issue', run: { ...run('a', 3), issues: many.issues }, issue }).issues.length, 100);
});

test('default input is all jobs/all SIMs and dependencies are disclosed in execution order', () => {
  assert.deepEqual(createSyncInput(), { jobs: ['ratingPlans', 'groupSims', 'sims', 'monthlyUsage'], scope: {mode: 'all'} });
  assert.deepEqual(resolveSyncJobs(['monthlyUsage']), ['ratingPlans', 'sims', 'monthlyUsage']);
  assert.deepEqual(resolveSyncJobs(['sims', 'groupSims']), ['ratingPlans', 'groupSims', 'sims']);
  assert.deepEqual(resolveSyncJobs(['groupSims']), ['groupSims']);
});

test('selected scope deduplicates without losing leading zeros and never silently becomes all', () => {
  assert.deepEqual(createSyncInput(['sims'], 'selected', [' 0912345678 ', '0912345678', '452020000000001']).scope,
    { mode: 'selected', identifiers: ['0912345678', '452020000000001'] });
  assert.throws(() => createSyncInput(['sims'], 'selected', []), /ít nhất/);
  assert.throws(() => createSyncInput([], 'all'), /tác vụ/);
  assert.throws(() => createSyncInput(['sims'], 'selected', Array.from({length: 101}, (_,i) => String(i))), /100/);
});

test('missing or invalid monthly pair stays unknown while zero is valid and values are already MB', () => {
  assert.equal(getMonthlyUsage({dataUsedMB: null, totalData: 50}), null);
  assert.equal(getMonthlyUsage({dataUsedMB: 4, totalData: null}), null);
  assert.equal(getMonthlyUsage({dataUsedMB: NaN, totalData: 50}), null);
  assert.equal(getMonthlyUsage({dataUsedMB: -1, totalData: 50}), null);
  assert.deepEqual(getMonthlyUsage({dataUsedMB: 17.81, totalData: 1024}), {used: 17.81, total: 1024, remaining: 1006.19});
  assert.deepEqual(getMonthlyUsage({dataUsedMB: 0, totalData: 0}), {used: 0, total: 0, remaining: 0});
});

test('month and dates use Ho Chi Minh timezone across UTC month boundary', () => {
  assert.equal(getCurrentMonth(new Date('2026-11-30T18:00:00Z')), '2026-12');
  assert.match(formatSyncDate('2026-11-30T18:00:00Z'), /01\/12\/2026/);
  assert.deepEqual(getSyncDateRange('2026-12-01', '2026-12-01'), {from: '2026-11-30T17:00:00.000Z', to: '2026-12-01T16:59:59.999Z'});
});


test('development shows only server response messages while production and raw failures stay generic', () => {
  const generic = 'Không thể bắt đầu đồng bộ. Vui lòng thử lại.';
  assert.equal(getSyncRequestError(400, 'Chọn ít nhất một SĐT.', true), 'Chọn ít nhất một SĐT.');
  assert.equal(getSyncRequestError(429, ['Chờ 4 giây.', 'Giới hạn lượt đồng bộ.'], true), 'Chờ 4 giây.; Giới hạn lượt đồng bộ.');
  assert.equal(getSyncRequestError(429, 'Thông báo chi tiết.', false), generic);
  assert.equal(getSyncRequestError(undefined, new Error('raw transport token'), true), generic);
  assert.equal(getSyncRequestError(500, {message: 'nested transport detail'}, true), generic);
  assert.equal(getSyncRequestError(400, ['safe', {config: 'unsafe'}], true), generic);
  assert.equal(getSyncRequestError(400, '   ', true), generic);
  assert.match(getSyncRequestError(409, 'server detail', false), /đang chạy/);
});

test('long sync durations use hours/minutes while shorter runs keep minutes/seconds', () => {
  const startedAt = '2026-11-30T07:14:15Z';
  assert.equal(formatSyncDuration({ startedAt, finishedAt: '2026-11-30T13:50:11Z' }), '6 giờ 35 phút');
  assert.equal(formatSyncDuration({ startedAt, finishedAt: '2026-11-30T08:14:15Z' }), '1 giờ 0 phút');
  assert.equal(formatSyncDuration({ startedAt, finishedAt: '2026-11-30T08:14:14Z' }), '59 phút 59 giây');
  assert.equal(formatSyncDuration({ startedAt, finishedAt: '2026-11-30T07:14:27Z' }), '12 giây');
  assert.equal(formatSyncDuration({ startedAt, finishedAt: null }), 'Đang chạy');
  assert.equal(formatSyncDuration({ startedAt: null, finishedAt: null }), '—');
});
