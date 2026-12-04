import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { load } from "./load-ts.mjs";

const require = createRequire(import.meta.url);

test("Excel projects only chosen columns, keeps identifiers/text and never evaluates formulas", () => {
  const { createSimExportWorkbook } = load("../src/utils/simExport.ts");
  const XLSX = require("xlsx");
  const workbook = createSimExportWorkbook(
    [
      { key: "phone", label: "Số điện thoại" },
      { key: "imsi", label: "IMSI" },
      { key: "note", label: "Ghi chú" },
    ],
    [
      {
        phone: "0912345678",
        imsi: "001234567890123",
        note: '=HYPERLINK("https://example.org")',
        status: "hidden",
      },
    ],
    1,
  );
  const copy = XLSX.read(
    XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }),
    { type: "buffer" },
  );
  const sheet = copy.Sheets.SIM;
  assert.equal(sheet.A2.v, "0912345678");
  assert.equal(sheet.B2.v, "001234567890123");
  assert.equal(sheet.A2.t, "s");
  assert.equal(sheet.B2.t, "s");
  assert.equal(sheet.C2.f, undefined);
  assert.equal(sheet.C2.v, '=HYPERLINK("https://example.org")');
  assert.equal(sheet["!ref"], "A1:C2");
});

test("Excel refuses partial, unknown and empty projections instead of truncating", () => {
  const { createSimExportWorkbook } = load("../src/utils/simExport.ts");
  assert.throws(
    () =>
      createSimExportWorkbook(
        [{ key: "phone", label: "SĐT" }],
        [{ phone: "0912" }],
        2,
      ),
    /thiếu/i,
  );
  for (const key of ["action", "accountId", "unknown"]) {
    assert.throws(
      () => createSimExportWorkbook([{ key, label: key }], [], 0),
      /cột/i,
    );
  }
  assert.throws(() => createSimExportWorkbook([], [], 0), /cột/i);
});

test("manual SIM formatter preserves existing values and excludes action column", () => {
  const { SIM_EXPORT_COLUMNS, projectSimExportRows } = load(
    "../src/utils/simExport.ts",
  );
  assert.equal(
    SIM_EXPORT_COLUMNS.some((column) => column.key === "action"),
    false,
  );
  const rows = projectSimExportRows(
    [
      {
        phoneNumber: "0123",
        imsi: "001",
        internalImsi: "002",
        status: 3,
        usedMB: 12,
        simGroups: [{ group: { name: "Đội A" } }],
      },
    ],
    ["phone", "imsi", "internalImsi", "status", "simGroups"],
  );
  assert.deepEqual(rows, [
    {
      phone: "0123",
      imsi: "001",
      internalImsi: "002",
      status: "Đang hoạt động",
      simGroups: "Đội A",
    },
  ]);
});

test("polling stops on completion or lease deadline and only user processing messages count", () => {
  const { shouldPollConversation } = load(
    "../src/components/AI/assistantState.ts",
  );
  const now = Date.parse("2026-11-28T00:00:30Z");
  const processing = {
    role: "user",
    status: "processing",
    createdAt: "2026-11-28T00:00:00Z",
  };
  assert.equal(shouldPollConversation([processing], now), true);
  assert.equal(shouldPollConversation([processing], now + 30_001), false);
  assert.equal(
    shouldPollConversation([{ ...processing, role: "assistant" }], now),
    false,
  );
  assert.equal(
    shouldPollConversation([{ ...processing, status: "completed" }], now),
    false,
  );
});

test("only live pending proposals allow explicit approval", () => {
  const { canApproveAction } = load("../src/components/AI/assistantState.ts");
  const now = Date.parse("2026-11-28T00:00:00Z");
  assert.equal(
    canApproveAction(
      { status: "pending", expiresAt: "2026-11-28T00:01:00Z" },
      now,
    ),
    true,
  );
  for (const status of [
    "stale",
    "expired",
    "succeeded",
    "cancelled",
    "failed",
  ]) {
    assert.equal(
      canApproveAction({ status, expiresAt: "2026-11-28T00:01:00Z" }, now),
      false,
    );
  }
  assert.equal(
    canApproveAction(
      { status: "pending", expiresAt: "2026-11-27T00:00:00Z" },
      now,
    ),
    false,
  );
});

test("chat API preserves request identity, 60s timeout and AbortSignal", async () => {
  const calls = [];
  const { aiApi } = load("../src/api/ai.api.ts", {
    "./client": {
      apiClient: {
        post: async (...args) => {
          calls.push(args);
          return { data: { status: "completed" } };
        },
      },
    },
  });
  const controller = new AbortController();
  await aiApi.sendMessage(
    "conversation",
    { requestId: "request-uuid", content: "có" },
    controller.signal,
  );
  assert.deepEqual(calls, [
    [
      "/ai/conversations/conversation/messages",
      { requestId: "request-uuid", content: "có" },
      { timeout: 60_000, signal: controller.signal },
    ],
  ]);
});

test("a lost confirmation response fetches the same action and never executes twice", async () => {
  const calls = [];
  const result = { id: "approved-action", status: "succeeded" };
  const { confirmWithRecovery } = load(
    "../src/components/AI/confirmRecovery.ts",
    {
      "../../api/ai.api": {
        aiApi: {
          confirmAction: async (id) => {
            calls.push(["confirm", id]);
            throw new Error("connection lost after commit");
          },
          getAction: async (id, page) => {
            calls.push(["get", id, page]);
            return result;
          },
        },
        aiErrorMessage: (error) => error.message,
      },
    },
  );
  const recovered = await confirmWithRecovery("approved-action");
  assert.deepEqual(recovered.action, result);
  assert.equal(recovered.warning, "connection lost after commit");
  assert.equal(recovered.uncertain, false);
  assert.deepEqual(calls, [
    ["confirm", "approved-action"],
    ["get", "approved-action", 1],
  ]);
});

test("failed confirmation recovery remains uncertain instead of enabling another approval", async () => {
  const { confirmWithRecovery } = load(
    "../src/components/AI/confirmRecovery.ts",
    {
      "../../api/ai.api": {
        aiApi: {
          confirmAction: async () => {
            throw new Error("timeout");
          },
          getAction: async () => {
            throw new Error("offline");
          },
        },
        aiErrorMessage: (error) => error.message,
      },
    },
  );
  const recovered = await confirmWithRecovery("same-id");
  assert.equal(recovered.uncertain, true);
  assert.equal(recovered.action, undefined);
  assert.equal(recovered.warning, "timeout");
});

test("identifier columns are always Excel text even when a numeric value arrives", () => {
  const { createSimExportWorkbook } = load("../src/utils/simExport.ts");
  const workbook = createSimExportWorkbook(
    [{ key: "phone", label: "SĐT" }],
    [{ phone: 12345 }],
    1,
  );
  assert.equal(workbook.Sheets.SIM.A2.t, "s");
  assert.equal(workbook.Sheets.SIM.A2.v, "12345");
});

test("account changes invalidate in-flight UI results and unmount aborts requests", () => {
  let cleanup;
  let account = { token: "account-a-token", username: "account-a" };
  const { useAiRequests } = load("../src/components/AI/useAiRequests.ts", {
    react: {
      useRef: (current) => ({ current }),
      useEffect: (effect) => {
        cleanup = effect();
      },
    },
    "../../store/useAuthStore": { useAuthStore: { getState: () => account } },
  });
  const begin = useAiRequests();
  const pending = begin();
  assert.equal(pending.current(), true);
  account = { token: "account-b-token", username: "account-b" };
  assert.equal(
    pending.current(),
    false,
    "late responses from previous account must be ignored",
  );
  cleanup();
  assert.equal(pending.signal.aborted, true);
});

test("imports preserve CSV zeroes/BOM/quotes and reject inconsistent or excessive rows", () => {
  const { readImportFile, extractImportRows } = load(
    "../src/components/AI/simImport.ts",
  );
  const input = new TextEncoder().encode(
    '\ufeffSĐT,IMSI,Ghi chú\n"0912345678","001234567890123","a,b"\n',
  );
  const parsed = readImportFile(input.buffer, "sim.csv");
  assert.deepEqual(extractImportRows(parsed, { phone: 0, imsi: 1 }, 1), [
    { row: 2, phone: "0912345678", imsi: "001234567890123" },
  ]);
  const tooMany = readImportFile(
    new TextEncoder().encode("SĐT\n" + Array(501).fill("0912345678").join("\n"))
      .buffer,
    "large.csv",
  );
  assert.throws(() => extractImportRows(tooMany, { phone: 0 }, 1), /500/);
});

test("imports reject formulas and unsafe Excel numbers without silently dropping bad rows", () => {
  const { readImportFile, extractImportRows } = load(
    "../src/components/AI/simImport.ts",
  );
  const XLSX = require("xlsx");
  const wb = XLSX.utils.book_new(),
    sheet = XLSX.utils.aoa_to_sheet([
      ["SĐT", "IMSI"],
      ["0912345678", "001234567890123"],
    ]);
  sheet.A3 = { t: "n", v: 1, f: "1+1" };
  sheet["!ref"] = "A1:B3";
  XLSX.utils.book_append_sheet(wb, sheet, "Danh sách");
  const parsed = readImportFile(
    XLSX.write(wb, { type: "array", bookType: "xlsx" }),
    "sim.xlsx",
  );
  assert.throws(
    () => extractImportRows(parsed, { phone: 0, imsi: 1 }, 1),
    /3.*công thức/i,
  );
});

test("timeline joins all visible action IDs to their own assistant messages", () => {
  const { actionsForMessage } = load("../src/components/AI/assistantState.ts");
  const messages = Array.from({ length: 30 }, (_, i) => ({
    id: `m${i}`,
    role: "assistant",
    actionId: `a${i}`,
  }));
  const actions = messages.map((m) => ({ id: m.actionId }));
  assert.deepEqual(actionsForMessage(messages[0], actions), [{ id: "a0" }]);
  assert.deepEqual(actionsForMessage(messages[29], actions), [{ id: "a29" }]);
  assert.deepEqual(actionsForMessage({ role: "user" }, actions), []);
});

test("imports reject oversized ZIP expansion before parsing workbook entries", () => {
  const { readImportFile } = load("../src/components/AI/simImport.ts");
  const XLSX = require("xlsx"),
    wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([["SĐT"], ["0912345678"]]),
    "SIM",
  );
  const buffer = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  const view = new DataView(buffer);
  for (let i = 0; i < buffer.byteLength - 46; i++) {
    if (view.getUint32(i, true) === 0x02014b50) {
      view.setUint32(i + 24, 21 * 1024 * 1024, true);
      break;
    }
  }
  assert.throws(() => readImportFile(buffer, "expanded.xlsx"), /20 MiB/);
});

test("imports reject CSV data beyond the bounded physical row window", () => {
  const { readImportFile } = load("../src/components/AI/simImport.ts");
  const data = "SĐT\n0912345678\n" + "\n".repeat(10001) + "0912345679";
  assert.throws(
    () => readImportFile(new TextEncoder().encode(data).buffer, "sparse.csv"),
    /10.000/,
  );
});

test("imports reject real worksheet rows beyond the window even when dimension lies", () => {
  const { readImportFile } = load("../src/components/AI/simImport.ts");
  const XLSX = require("xlsx"),
    wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([["SĐT"], ["0912345678"]]),
    "SIM",
  );
  const archive = XLSX.CFB.read(
    new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })),
    { type: "array" },
  );
  const file = archive.FileIndex.find(
    (entry) =>
      /worksheets\/sheet1.xml$/.test(entry.name) ||
      /<worksheet/.test(new TextDecoder().decode(entry.content)),
  );
  const text = new TextDecoder()
    .decode(file.content)
    .replace(
      "</sheetData>",
      '<row r="12000"><c r="A12000" t="str"><v>0912345679</v></c></row></sheetData>',
    );
  file.content = new TextEncoder().encode(text);
  file.size = file.content.length;
  const buffer = Uint8Array.from(
    XLSX.CFB.write(archive, { type: "array", fileType: "zip" }),
  ).buffer;
  assert.throws(() => readImportFile(buffer, "sparse.xlsx"), /10.000/);
});

test("CSV quote and separator ambiguity cannot hide rows from the import budget", () => {
  const { readImportFile } = load("../src/components/AI/simImport.ts");
  for (const prefix of [" ", "x|"]) {
    const value =
      "phone,note\n0912345678," +
      prefix +
      '"start\n' +
      "\n".repeat(10010) +
      'end"\n0912345679,done';
    assert.throws(() =>
      readImportFile(new TextEncoder().encode(value).buffer, "ambiguous.csv"),
    );
  }
});

test("Excel imports preserve explicit zero-padding and select the requested XLS/XLSX sheet", () => {
  const { readImportFile, extractImportRows } = load(
    "../src/components/AI/simImport.ts",
  );
  const XLSX = require("xlsx");
  for (const [extension, bookType] of [
    ["xlsx", "xlsx"],
    ["xls", "biff8"],
  ]) {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([["Khác"]]),
      "Khác",
    );
    const sheet = XLSX.utils.aoa_to_sheet([
      ["SĐT", "IMSI"],
      [912345678, 1234567890123],
    ]);
    sheet.A2.z = "0000000000";
    sheet.B2.z = "000000000000000";
    XLSX.utils.book_append_sheet(workbook, sheet, "SIM");
    const parsed = readImportFile(
      XLSX.write(workbook, { type: "array", bookType }),
      `SIM.${extension}`,
      "SIM",
    );
    assert.deepEqual(extractImportRows(parsed, { phone: 0, imsi: 1 }, 1), [
      { row: 2, phone: "0912345678", imsi: "001234567890123" },
    ]);
  }
});

test("Excel imports refuse numbers whose identifier precision has already been lost", () => {
  const { readImportFile, extractImportRows } = load(
    "../src/components/AI/simImport.ts",
  );
  const XLSX = require("xlsx"),
    workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([["IMSI"], [9007199254740992]]),
    "SIM",
  );
  const parsed = readImportFile(
    XLSX.write(workbook, { type: "array", bookType: "xlsx" }),
    "SIM.xlsx",
  );
  assert.throws(
    () => extractImportRows(parsed, { imsi: 0 }, 1),
    /số nguyên an toàn/,
  );
});
