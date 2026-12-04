import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { load } from './load-ts.mjs';
const require = createRequire(import.meta.url);
const ids = {
  conversation: '00000000-0000-4000-8000-000000000001',
  message: '00000000-0000-4000-8000-000000000002',
  result: '00000000-0000-4000-8000-000000000003',
  resolution: '00000000-0000-4000-8000-000000000004',
  candidate: '00000000-0000-4000-8000-000000000005',
  request: '00000000-0000-4000-8000-000000000006',
};
const summary = { id: ids.result, title: 'SIM', description: 'Nhóm VN38 · tháng 2026-11', readAt: '2026-11-30T18:00:00Z', total: 26, notices: ['SIM chủ tách riêng', 'Thiếu dữ liệu: 1 SIM'], summary: [{ key: 'sum', label: 'Dung lượng', value: 0, unit: 'MB' }, { key: 'missing', label: 'Chưa có', value: null }] };
const page = (overrides = {}) => ({ ...summary, version: 1, columns: [{ key: 'phone', label: 'SĐT' }, { key: 'monthlyUsedMB', label: 'MB' }, { key: 'firstUsedAt', label: 'Lần đầu' }, { key: 'status', label: 'Nội bộ' }, { key: 'vinaphoneStatus', label: 'VNPT' }], rows: [{ id: 'row1', phone: '001234', monthlyUsedMB: 0 }, { id: 'row2', phone: '<img src=x onerror=alert(1)>', monthlyUsedMB: null }], page: 1, pageSize: 20, ...overrides });
const resolution = (overrides = {}) => ({ id: ids.resolution, resource: 'groups', requested: 'VN37', slot: 'filters.groups.0', candidates: [{ id: ids.candidate, label: 'VN38', simCount: 26 }], notices: ['Không tự thay thế tên yêu cầu'], status: 'pending', ...overrides });

for (const boundary of ['history', 'result page']) {
  test(`${boundary} accepts backend query descriptions above 6000 through 12000 characters`, async () => {
    let description;
    const { aiApi } = load('../src/api/ai.api.ts', { './client': { apiClient: { get: async () => ({ data: boundary === 'history'
      ? { messages: [{ id: ids.message, queryResults: [{ ...summary, description }] }] }
      : page({ description }) }) } } });
    for (const length of [6538, 12000]) {
      description = 'A'.repeat(length);
      const result = boundary === 'history'
        ? (await aiApi.getConversation(ids.conversation)).messages[0].queryResults[0]
        : await aiApi.getQueryResult(ids.conversation, ids.message, ids.result, 1, 20);
      assert.equal(result.description, description);
    }
  });

  test(`${boundary} rejects query descriptions above the backend 12000-character limit`, async () => {
    const description = 'A'.repeat(12001);
    const { aiApi } = load('../src/api/ai.api.ts', { './client': { apiClient: { get: async () => ({ data: boundary === 'history'
      ? { messages: [{ id: ids.message, queryResults: [{ ...summary, description }] }] }
      : page({ description }) }) } } });
    await assert.rejects(boundary === 'history'
      ? aiApi.getConversation(ids.conversation)
      : aiApi.getQueryResult(ids.conversation, ids.message, ids.result, 1, 20), /hợp lệ/i);
  });
}

// Catches accidental model/send transport, missing scope or malformed response acceptance.
test('query paging uses the authenticated read client with full scope, bounds and AbortSignal', async () => {
  const calls = [], signal = new AbortController().signal;
  const { aiApi } = load('../src/api/ai.api.ts', { './client': { apiClient: { get: async (url, options) => { calls.push({ url, options }); return { data: page({ page: 2, pageSize: 50 }) }; }, post: () => assert.fail('paging must not send a chat turn') } } });
  const result = await aiApi.getQueryResult(ids.conversation, ids.message, ids.result, 2, 50, signal);
  assert.equal(result.page, 2);
  assert.deepEqual(calls, [{ url: `/ai/conversations/${ids.conversation}/messages/${ids.message}/results/${ids.result}`, options: { params: { page: 2, pageSize: 50 }, signal } }]);
  for (const [p, size] of [[0,20],[100001,20],[1,30]]) await assert.rejects(aiApi.getQueryResult(ids.conversation, ids.message, ids.result, p, size));
  assert.equal(calls.length, 1);
});

test('query reader rejects wrong identity/page, unsafe cells and bounds, preserving text, zero and null', async () => {
  let response = page();
  const { aiApi } = load('../src/api/ai.api.ts', { './client': { apiClient: { get: async () => ({ data: response }) } } });
  const read = () => aiApi.getQueryResult(ids.conversation, ids.message, ids.result, 1, 20);
  assert.equal((await read()).rows[0].phone, '001234');
  assert.equal((await read()).rows[0].monthlyUsedMB, 0);
  assert.equal((await read()).rows[1].monthlyUsedMB, null);
  for (const bad of [
    { id: ids.message }, { version: 2 }, { page: 2 }, { pageSize: 50 }, { total: -1 }, { readAt: 'bad' }, { readAt: '1' },
    { total: 0 }, { rows: [{ id: 'r', phone: 123 }] }, { rows: [{ id: 'r', phone: { html: 'x' } }] },
    { rows: [{ id: 'r' }, { id: 'r' }] }, { rows: Array.from({ length: 21 }, (_, i) => ({ id: String(i) })) },
    { columns: [{ key: 'phone', label: 'A' }, { key: 'phone', label: 'B' }] }, { summary: [{ key: 'n', label: 'N', value: Infinity }] },
    { title: 'A'.repeat(513) }, { notices: ['A'.repeat(6001)] }, { rows: [{ id: 'r', phone: 'A'.repeat(6001) }] },
  ]) { response = page(bad); await assert.rejects(read(), /hợp lệ/i); }
});

test('message history validates new public payloads without accepting internal intent or invalid selected candidates', async () => {
  let payload = { queryResults: [summary], resolution: { ...resolution(), intent: { secret: true } } };
  const { aiApi } = load('../src/api/ai.api.ts', { './client': { apiClient: { get: async () => ({ data: { messages: [{ id: ids.message, ...payload }] } }) } } });
  const read = () => aiApi.getConversation(ids.conversation);
  assert.equal((await read()).messages[0].resolution.intent, undefined);
  payload = { resolution: resolution({ candidates: [] }) };
  assert.deepEqual((await read()).messages[0].resolution.candidates, []);
  for (const bad of [{ status: 'selected' }, { candidates: [{ id: 'bad', label: 'VN38', simCount: 1 }] }, { selectedId: ids.candidate }]) {
    payload = { resolution: resolution(bad) }; await assert.rejects(read(), /hợp lệ/i);
  }
});

test('pending choice and retry preserve the entire frozen selection and request, without current import', () => {
  const { pendingAiRequest, aiMessageBody, matchesAiRequest } = load('../src/components/AI/assistantState.ts');
  const choice = { sourceMessageId: ids.message, resolutionId: ids.resolution, candidateId: ids.candidate };
  const pending = pendingAiRequest(ids.conversation, ids.request, 'Chọn VN38', 'unrelated-import', choice);
  choice.candidateId = ids.message;
  assert.deepEqual(aiMessageBody(pending), { requestId: ids.request, content: 'Chọn VN38', selection: { sourceMessageId: ids.message, resolutionId: ids.resolution, candidateId: ids.candidate } });
  assert.deepEqual(aiMessageBody({ ...pending, canonicalRequestId: ids.result }), aiMessageBody(pending));
  assert.equal(matchesAiRequest({ ...pending, canonicalRequestId: ids.result }, { requestId: ids.result }), true);
  assert.equal(matchesAiRequest(pending, { requestId: ids.result }), false);
  assert.equal(aiMessageBody(pendingAiRequest(ids.conversation, ids.request, 'X', 'ordinary-import')).importId, 'ordinary-import');
  for (const selection of [{ ...choice, candidateId: 'bad' }, { ...choice, intent: {} }]) assert.throws(() => pendingAiRequest(ids.conversation, ids.request, 'X', undefined, selection));
});

function hookHarness(extra = {}) {
  const React = require('react');
  let slots = [], cursor = 0, effects = [], pendingEffects = [];
  return {
    react: { ...React,
      useState(initial) { const n = cursor++; if (!(n in slots)) slots[n] = typeof initial === 'function' ? initial() : initial; return [slots[n], (value) => { slots[n] = typeof value === 'function' ? value(slots[n]) : value; }]; },
      useRef(initial) { const n = cursor++; if (!(n in slots)) slots[n] = { current: initial }; return slots[n]; },
      useEffect(effect, deps) { const n = cursor++; const old = effects[n]; if (!old || deps.some((dep, i) => dep !== old.deps[i])) pendingEffects.push(() => { old?.cleanup?.(); effects[n] = { deps, cleanup: effect() }; }); },
      ...extra,
    },
    render(component, props) { cursor = 0; pendingEffects = []; const tree = component(props); pendingEffects.forEach((f) => f()); return tree; },
    unmount() { effects.forEach((effect) => effect?.cleanup?.()); },
  };
}
function nodes(tree) {
  const all = [];
  const visit = (node) => { if (!node || typeof node !== 'object') return; all.push(node); require('react').Children.forEach(node.props?.children, visit); };
  visit(tree); return all;
}
function textOf(tree) {
  if (typeof tree === 'string' || typeof tree === 'number') return String(tree);
  if (Array.isArray(tree)) return tree.map(textOf).join(' ');
  return tree?.props ? textOf(tree.props.children) : '';
}

test('real resource choice requires an explicit click even for one candidate, shows actual scope and guards selected/busy controls', () => {
  const { Button } = require('antd'), chosen = [];
  const { AiResourceChoice } = load('../src/components/AI/AiResourceChoice.tsx');
  let focused = 0;
  const props = { messageId: ids.message, resolution: resolution(), disabled: false, onChoose: (choice) => chosen.push(choice), onReenter: () => focused++ };
  let tree = AiResourceChoice(props), buttons = nodes(tree).filter((n) => n.type === Button);
  assert.equal(chosen.length, 0);
  assert.match(textOf(tree), /VN37/); assert.match(textOf(tree), /VN38/); assert.match(textOf(tree), /26/);
  buttons.find((b) => b.props.children === 'Chọn').props.onClick();
  assert.deepEqual(chosen, [{ sourceMessageId: ids.message, resolutionId: ids.resolution, candidateId: ids.candidate }]);
  buttons.find((b) => textOf(b).includes('nhập lại')).props.onClick(); assert.equal(focused, 1);
  const same = { id: ids.result, label: 'VN38', simCount: 0 };
  tree = AiResourceChoice({ ...props, resolution: resolution({ candidates: [...resolution().candidates, same] }) });
  assert.match(textOf(tree), new RegExp(ids.candidate)); assert.match(textOf(tree), new RegExp(ids.result));
  for (const changed of [{ disabled: true }, { resolution: resolution({ status: 'selected', selectedId: ids.candidate }) }]) {
    tree = AiResourceChoice({ ...props, ...changed });
    assert.equal(nodes(tree).filter((n) => n.type === Button).every((n) => n.props.disabled), true);
  }
});

test('real query card opens lazily, pages independently, resets size and hides old rows after errors or out-of-range totals', async () => {
  const { Collapse, Table } = require('antd'), { QueryClient } = require('@tanstack/react-query');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const harness = hookHarness(); let options, response = { isPending: true, isError: false }, reads = [];
  const { AiQueryCard } = load('../src/components/AI/AiQueryCard.tsx', {
    react: harness.react,
    '@tanstack/react-query': { useQuery: (value) => { options = value; return { ...response, refetch: () => client.fetchQuery(value) }; } },
    '../../api/ai.api': { aiApi: { getQueryResult: async (...args) => { reads.push(args); return page({ page: args[3], pageSize: args[4] }); } }, aiErrorMessage: (e) => e?.message ?? 'error' },
    './useAiRequests': { useAiRequests: () => () => ({ signal: new AbortController().signal, current: () => true, finish() {} }) },
  });
  const props = { sessionId: 'account-a', conversationId: ids.conversation, messageId: ids.message, result: summary };
  let tree = harness.render(AiQueryCard, props);
  assert.equal(options.enabled, false); assert.equal(reads.length, 0);
  nodes(tree).find((n) => n.type === Collapse).props.onChange(['results']);
  tree = harness.render(AiQueryCard, props); assert.equal(options.enabled, true);
  response = { data: await client.fetchQuery(options), isError: false };
  tree = harness.render(AiQueryCard, props);
  // The body is part of the actual Collapse item, rendered only when expanded.
  const body = nodes(tree).find((n) => n.type === Collapse).props.items[0].children;
  const table = nodes(body).find((n) => n.type === Table);
  assert.equal(table.props.dataSource[0].phone, '001234');
  assert.equal(textOf(table.props.columns[1].render(0)), '0');
  assert.notEqual(textOf(table.props.columns[1].render(null)), '0');
  assert.equal(table.props.columns.some((c) => c.sorter), false);
  assert.equal(table.props.scroll.x, 'max-content');
  assert.equal(textOf(table.props.columns[1].render(32.45454545454545)), '32,45');
  assert.equal(table.props.pagination.locale.items_per_page, 'dòng/trang');
  assert.equal(textOf(table.props.columns[2].render('2026-11-30T18:00:00Z')), '01:00:00 1/12/2026');
  assert.equal(textOf(table.props.columns[3].render(2)), 'Chờ xác nhận');
  assert.equal(textOf(table.props.columns[3].render(3)), 'Đang hoạt động');
  assert.equal(textOf(table.props.columns[4].render(3)), 'Khoá 1 chiều');
  const { renderToStaticMarkup } = require('react-dom/server');
  assert.match(renderToStaticMarkup(table.props.columns[0].render('<img src=x>')), /&lt;img src=x&gt;/);
  assert.doesNotMatch(renderToStaticMarkup(table.props.columns[0].render('<img src=x>')), /<img/);
  assert.match(textOf(body), /2026-11/); assert.ok(nodes(body).some((n) => n.props?.title === 'SIM chủ tách riêng'));
  table.props.pagination.onChange(2, 20);
  harness.render(AiQueryCard, props); response = { data: await client.fetchQuery(options), isError: false };
  tree = harness.render(AiQueryCard, props);
  let newBody = nodes(tree).find((n) => n.type === Collapse).props.items[0].children;
  nodes(newBody).find((n) => n.type === Table).props.pagination.onChange(2, 50);
  harness.render(AiQueryCard, props); assert.equal(options.queryKey.at(-2), 1); assert.equal(options.queryKey.at(-1), 50);
  const priorKey = options.queryKey;
  harness.render(AiQueryCard, { ...props, messageId: ids.result }); assert.notDeepEqual(options.queryKey, priorKey);
  harness.render(AiQueryCard, { ...props, sessionId: 'account-b' }); assert.notDeepEqual(options.queryKey, priorKey);
  response = { data: page(), isError: true, error: new Error('page unavailable') };
  tree = harness.render(AiQueryCard, props); newBody = nodes(tree).find((n) => n.type === Collapse).props.items[0].children;
  assert.equal(nodes(newBody).some((n) => n.type === Table), false);
  assert.ok(nodes(newBody).some((n) => n.props?.description === 'page unavailable'));
  response = { data: page({ page: 1, pageSize: 50, total: 26 }), isError: false };
  tree = harness.render(AiQueryCard, props); newBody = nodes(tree).find((n) => n.type === Collapse).props.items[0].children;
  nodes(newBody).find((n) => n.type === Table).props.pagination.onChange(3, 50);
  response = { data: page({ page: 3, pageSize: 50, total: 1, rows: [] }), isError: false };
  tree = harness.render(AiQueryCard, props); newBody = nodes(tree).find((n) => n.type === Collapse).props.items[0].children;
  assert.equal(nodes(newBody).some((n) => n.type === Table), false);
  harness.render(AiQueryCard, props); assert.equal(options.queryKey.at(-2), 1);
  assert.deepEqual(reads.map((r) => r.slice(0, 5)), [[ids.conversation, ids.message, ids.result, 1, 20], [ids.conversation, ids.message, ids.result, 2, 20]]);
  assert.ok(reads.every((r) => r[5] instanceof AbortSignal));
  harness.unmount(); client.clear();
});

test('real panel sends choices through its stream pipeline, preserves retry body and reconciles canonical processing history', async () => {
  const { Button, Select, Input } = require('antd');
  const harness = hookHarness();
  const calls = []; let attempt = 0, focused = 0, archivedAt = null;
  const canonical = ids.result;
  const detail = { id: ids.conversation, messages: [
    { id: ids.message, role: 'assistant', requestId: ids.request, status: 'completed', content: 'Chọn phạm vi', createdAt: summary.readAt, queryResults: [summary], resolution: resolution() },
    { id: ids.result, role: 'assistant', requestId: canonical, status: 'completed', content: 'Khác', createdAt: summary.readAt, queryResults: [{ ...summary, id: ids.message }] },
  ], actions: [], total: 2, pageSize: 50 };
  const client = { cancelQueries: async () => {}, removeQueries: () => {}, invalidateQueries: async () => {} };
  const { default: Panel } = load('../src/components/AI/AiAssistantPanel.tsx', {
    react: harness.react,
    '@tanstack/react-query': { useQueryClient: () => client, useQuery: ({ queryKey }) => ({ data: queryKey[2] === 'conversations' ? { data: [{ id: ids.conversation, title: 'Test' }], total: 1, pageSize: 20 } : queryKey[2] === 'imports' ? { data: [{ id: 'unrelated-import', filename: 'other.csv', simCount: 5 }], total: 1, pageSize: 20 } : { ...detail, archivedAt }, isPending: false, refetch: async () => {} }) },
    '../../api/ai.api': { aiApi: {}, aiErrorMessage: (e) => e.message },
    '../../api/ai-stream': { streamAiMessage: async (conversationId, body, onEvent, signal) => {
      calls.push({ conversationId, body, signal });
      if (++attempt === 1) throw new Error('lost response');
      onEvent({ conversationId, requestId: body.requestId, type: 'result', status: 'processing', canonicalRequestId: canonical });
      return 'processing';
    } },
    './useAiRequests': { useAiRequests: () => () => ({ signal: new AbortController().signal, current: () => true, finish() {} }) },
    './assistant.css': {},
  });
  const props = { open: true, docked: true, onClose() {}, panelControls: null };
  harness.render(Panel, props);
  let tree = harness.render(Panel, props);
  const input = nodes(tree).find((n) => n.type === Input.TextArea);
  input.props.ref.current = { focus: () => focused++ };
  nodes(tree).find((n) => n.type === Select && n.props['aria-label'] === 'Danh sách SIM đã nhập').props.onChange('unrelated-import');
  tree = harness.render(Panel, props);
  const cards = nodes(tree).filter((n) => n.type?.name === 'AiQueryCard');
  assert.deepEqual(cards.map((n) => [n.props.messageId, n.props.result.id]), [[ids.message, ids.result], [ids.result, ids.message]]);
  const choice = nodes(tree).find((n) => n.type?.name === 'AiResourceChoice');
  assert.equal(choice.props.messageId, ids.message);
  choice.props.onReenter(); assert.equal(focused, 1); assert.equal(calls.length, 0);
  await choice.props.onChoose({ sourceMessageId: ids.message, resolutionId: ids.resolution, candidateId: ids.candidate });
  tree = harness.render(Panel, props);
  const retry = nodes(tree).flatMap((n) => n.props?.action ? nodes(n.props.action) : []).find((n) => n.type === Button && textOf(n).includes('Thử lại cùng'));
  assert.ok(retry, 'lost response offers an explicit retry');
  await retry.props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.length, 2);
  assert.equal(calls[0].conversationId, ids.conversation);
  assert.deepEqual(calls[1].body, calls[0].body);
  assert.deepEqual(calls[0].body.selection, { sourceMessageId: ids.message, resolutionId: ids.resolution, candidateId: ids.candidate });
  assert.equal(calls[0].body.importId, undefined);
  assert.ok(calls.every((call) => call.signal instanceof AbortSignal));
  tree = harness.render(Panel, props);
  assert.match(textOf(tree), /server ghi nhận/);
  assert.equal(calls.length, 2, 'canonical result must never auto-replay');
  archivedAt = summary.readAt;
  tree = harness.render(Panel, props);
  assert.equal(nodes(tree).find((n) => n.type?.name === 'AiResourceChoice').props.disabled, true);
  harness.unmount();
});

test('real query card discards previous-account reads and aborts outstanding reads on unmount', async () => {
  for (const reason of ['account', 'unmount', 'query-cancel']) {
    const harness = hookHarness(); let options, release, capturedSignal;
    let account = { token: 'a', username: 'a' };
    const { AiQueryCard } = load('../src/components/AI/AiQueryCard.tsx', {
      react: harness.react,
      '@tanstack/react-query': { useQuery: (value) => { options = value; return { isPending: true }; } },
      '../../api/ai.api': { aiApi: { getQueryResult: async (...args) => { capturedSignal = args[5]; return new Promise((resolve) => { release = () => resolve(page()); }); } }, aiErrorMessage: (e) => e?.message },
      '../../store/useAuthStore': { useAuthStore: { getState: () => account } },
    });
    harness.render(AiQueryCard, { sessionId: 'a', conversationId: ids.conversation, messageId: ids.message, result: summary });
    const cancel = new AbortController();
    const pending = options.queryFn({ signal: cancel.signal });
    if (reason === 'account') account = { token: 'b', username: 'b' };
    if (reason === 'unmount') harness.unmount();
    if (reason === 'query-cancel') cancel.abort();
    if (reason !== 'account') assert.equal(capturedSignal.aborted, true);
    release();
    await assert.rejects(pending, (error) => error.name === 'AbortError');
    harness.unmount();
  }
});
