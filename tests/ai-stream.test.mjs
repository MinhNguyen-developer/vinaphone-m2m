import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load-ts.mjs";
import { createRequire } from "node:module";
const replacements = {
  "./client": {
    apiClient: { getUri: ({ url }) => "http://local/api" + url },
    getAccessToken: () => "internal-jwt",
  },
};
const envelope = (event) => ({
  conversationId: "conversation",
  requestId: "request",
  ...event,
});
const frame = (event) =>
  "event: turn\r\ndata: " + JSON.stringify(envelope(event)) + "\r\n\r\n";
function bytesStream(parts) {
  return new ReadableStream({
    start(c) {
      for (const part of parts)
        c.enqueue(
          typeof part === "string" ? new TextEncoder().encode(part) : part,
        );
      c.close();
    },
  });
}

test("SSE decodes split UTF8/CRLF, ignores heartbeat and requires durable terminal result", async () => {
  const { readAiTurnStream } = load("../src/api/ai-stream.ts", replacements);
  const wire = new TextEncoder().encode(
    ": ping\r\n\r\n" +
      frame({ type: "ready", debug: true }) +
      frame({ type: "text", text: "Xin chào 👋" }) +
      frame({ type: "result", status: "completed" }),
  );
  const events = [];
  const status = await readAiTurnStream(
    bytesStream([...wire].map((b) => Uint8Array.of(b))),
    "conversation",
    "request",
    (e) => events.push(e),
  );
  assert.equal(status, "completed");
  assert.equal(events[1].text, "Xin chào 👋");
  await assert.rejects(
    readAiTurnStream(
      bytesStream([frame({ type: "text", text: "Bản nháp" })]),
      "conversation",
      "request",
      () => {},
    ),
    /gián đoạn|kết thúc/i,
  );
});
test("SSE rejects malformed, oversized or cross-request payloads rather than displaying them", async () => {
  const { readAiTurnStream } = load("../src/api/ai-stream.ts", replacements);
  for (const wire of [
    "event: turn\ndata: bad-json\n\n",
    "event: turn\ndata: " +
      JSON.stringify({
        ...envelope({ type: "text", text: "private" }),
        requestId: "other",
      }) +
      "\n\n",
    "event: turn\ndata: " + "x".repeat(65537),
    frame({ type: "text", text: { unsafe: true } }),
    frame({
      type: "activity",
      id: "bad",
      name: "execute_action",
      phase: "start",
      label: "fake",
    }),
  ])
    await assert.rejects(
      readAiTurnStream(
        bytesStream([wire]),
        "conversation",
        "request",
        () => {},
      ),
    );
});
test("stream transport preserves request identity/JWT in header and handles HTTP/auth/abort without replay", async () => {
  const { streamAiMessage } = load("../src/api/ai-stream.ts", replacements);
  const original = global.fetch;
  let calls = 0;
  try {
    global.fetch = async (url, init) => {
      calls++;
      assert.equal(
        url,
        "http://local/api/ai/conversations/conversation/messages/stream",
      );
      assert.equal(init.headers.Authorization, "Bearer internal-jwt");
      assert.deepEqual(JSON.parse(init.body), {
        requestId: "request",
        content: "Chào",
      });
      assert.equal(init.method, "POST");
      return new Response(
        bytesStream([
          frame({ type: "ready", debug: false }),
          frame({ type: "result", status: "completed" }),
        ]),
        { headers: { "content-type": "text/event-stream" } },
      );
    };
    assert.equal(
      await streamAiMessage(
        "conversation",
        { requestId: "request", content: "Chào" },
        () => {},
        new AbortController().signal,
      ),
      "completed",
    );
    assert.equal(calls, 1);
    global.fetch = async () => new Response("{}", { status: 403 });
    await assert.rejects(
      streamAiMessage(
        "conversation",
        { requestId: "request", content: "Chào" },
        () => {},
        new AbortController().signal,
      ),
      (e) => e.status === 403,
    );
    global.fetch = async (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        if (signal.aborted) reject(signal.reason);
        else
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
      });
    const abort = new AbortController();
    const pending = streamAiMessage(
      "conversation",
      { requestId: "request", content: "Chào" },
      () => {},
      abort.signal,
    );
    abort.abort();
    await assert.rejects(pending, (e) => e.name === "AbortError");
  } finally {
    global.fetch = original;
  }
});
test("live turn state is bounded, scoped and provisional; reset discards tool-round text and production hides activities", () => {
  const { startAssistantStream, reduceAssistantStream } = load(
    "../src/components/AI/assistantStream.ts",
  );
  let state = startAssistantStream("conversation", "request", "Chào");
  state = reduceAssistantStream(
    state,
    envelope({ type: "ready", debug: true }),
  );
  state = reduceAssistantStream(
    state,
    envelope({ type: "text", text: "a".repeat(7000) }),
  );
  assert.equal(state.text.length, 6000);
  state = reduceAssistantStream(state, envelope({ type: "reset" }));
  assert.equal(state.text, "");
  for (let n = 0; n < 40; n++)
    state = reduceAssistantStream(
      state,
      envelope({
        type: "activity",
        id: String(n),
        name: "model",
        phase: "start",
        label: "Đang tạo phản hồi",
      }),
    );
  assert.equal(state.activities.length, 32);
  assert.equal(
    reduceAssistantStream(state, {
      ...envelope({ type: "text", text: "private" }),
      requestId: "other",
    }),
    state,
  );
  state = reduceAssistantStream(
    state,
    envelope({
      type: "activity",
      id: "39",
      name: "model",
      phase: "end",
      label: "Đang tạo phản hồi",
      status: "failed",
      elapsedMs: 15,
    }),
  );
  assert.equal(state.activities.at(-1).status, "failed");
  state = reduceAssistantStream(
    state,
    envelope({ type: "result", status: "completed" }),
  );
  assert.equal(state.terminal, "completed");
  let production = startAssistantStream("conversation", "request", "Chào");
  production = reduceAssistantStream(
    production,
    envelope({
      type: "activity",
      id: "private",
      name: "model",
      phase: "start",
      label: "private",
    }),
  );
  assert.equal(production.activities.length, 0);
});
test("direct drop accepts only one bounded Excel/CSV and refuses busy, multiple, wrong or empty inputs", () => {
  const { getChatDropFile } = load("../src/components/AI/chatFileDrop.ts");
  const valid = new File(["phone\n001"], "SIMS.CSV");
  assert.equal(getChatDropFile([valid], false), valid);
  for (const [files, busy] of [
    [[], false],
    [[valid, valid], false],
    [[valid], true],
    [[new File(["x"], "script.html")], false],
    [[{ name: "big.xlsx", size: 2097153 }], false],
  ])
    assert.throws(() => getChatDropFile(files, busy));
});

test("dropping multiple files on the real import dialog never reads a first-file subset through rc-upload", async () => {
  const require = createRequire(import.meta.url);
  const React = require("react"),
    { Upload } = require("antd");
  const AjaxUploader = require("@rc-component/upload/lib/AjaxUploader").default;
  const { default: Dialog } = load("../src/components/AI/AiImportDialog.tsx", {
    react: {
      ...React,
      useState: (value) => [
        typeof value === "function" ? value() : value,
        () => {},
      ],
      useRef: (value) => ({ current: value }),
      useCallback: (fn) => fn,
      useEffect: () => {},
    },
    "./useAiRequests": { useAiRequests: () => () => {} },
    "../../api/ai.api": { aiApi: {}, aiErrorMessage: (e) => e.message },
  });
  const tree = Dialog({
    conversationId: "conversation",
    onClose: () => {},
    onImported: () => {},
  });
  const nodes = [];
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    nodes.push(node);
    React.Children.forEach(node.props?.children, walk);
  };
  walk(tree);
  const dropzone = nodes.find(
    (node) => typeof node.props?.onDropCapture === "function",
  );
  const dragger = nodes.find((node) => node.type === Upload.Dragger);
  let reads = 0,
    stopped = false;
  const files = ["first.csv", "second.csv"].map((name) => {
    const file = new File(["phone\n001"], name);
    file.arrayBuffer = async () => {
      reads++;
      throw new Error("Do not read test bytes");
    };
    return file;
  });
  const event = {
    type: "drop",
    dataTransfer: { types: ["Files"], files },
    preventDefault() {},
    stopPropagation() {
      stopped = true;
    },
  };
  dropzone?.props.onDropCapture(event);
  if (!stopped) {
    const uploader = new AjaxUploader({
      ...dragger.props,
      multiple: dragger.props.multiple ?? false,
      onBatchStart: () => {},
    });
    await uploader.onFileDrop(event);
  }
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(
    reads,
    0,
    "multiple files must be rejected before any file.arrayBuffer call",
  );
});

test('query activity and canonical result recovery keep incoming SSE identity strict', async () => {
  const { readAiTurnStream } = load('../src/api/ai-stream.ts', replacements);
  const canonicalRequestId = '00000000-0000-4000-8000-000000000006';
  const events = [];
  await readAiTurnStream(bytesStream([frame({ type: 'activity', id: 'q', name: 'query_statistics', phase: 'start', label: 'Thống kê' }), frame({ type: 'result', status: 'processing', canonicalRequestId })]), 'conversation', 'request', (e) => events.push(e));
  assert.equal(events.at(-1).canonicalRequestId, canonicalRequestId);
  for (const event of [
    { type: 'result', status: 'completed', canonicalRequestId: 'bad' },
    { type: 'result', status: 'completed', canonicalRequestId: null },
    { type: 'text', text: 'foreign', requestId: canonicalRequestId },
    { type: 'text', text: 'foreign', canonicalRequestId },
  ]) await assert.rejects(readAiTurnStream(bytesStream([frame(event), frame({ type: 'result', status: 'completed' })]), 'conversation', 'request', () => {}));
  const { startAssistantStream, reduceAssistantStream } = load('../src/components/AI/assistantStream.ts');
  const recovered = reduceAssistantStream(startAssistantStream('conversation', 'request', 'choice'), envelope({ type: 'result', status: 'processing', canonicalRequestId }));
  assert.equal(recovered.requestId, 'request');
  assert.equal(recovered.canonicalRequestId, canonicalRequestId);
});
