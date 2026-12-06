import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Form,
  Modal,
  Select,
  Space,
  Table,
  Typography,
  Upload,
} from "antd";
import { UploadOutlined } from "@ant-design/icons";
import axios from "axios";
import { aiApi, aiErrorMessage } from "../../api/ai.api";
import type { AiImportSummary } from "../../api/ai.api";
import { extractImportRows } from "./simImport";
import type { ImportField, ImportMapping, ImportPreview } from "./simImport";
import { useAiRequests } from "./useAiRequests";
import { getChatDropFile } from "./chatFileDrop";

const labels: Record<ImportField, string> = {
  phone: "Số điện thoại",
  imsi: "IMSI",
  internalImsi: "IMSI nội bộ",
};
export default function AiImportDialog({
  conversationId,
  onClose,
  onImported,
  initialFile,
}: {
  conversationId: string;
  onClose: () => void;
  onImported: (value: AiImportSummary) => void;
  initialFile?: File;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [header, setHeader] = useState(1);
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [reading, setReading] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const worker = useRef<Worker | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    revision = useRef(0);
  const requestId = useRef(crypto.randomUUID());
  const begin = useAiRequests();
  const stop = useCallback(() => {
    worker.current?.terminate();
    worker.current = null;
    clearTimeout(timer.current);
  }, []);
  useEffect(
    () => () => {
      revision.current++;
      worker.current?.terminate();
      clearTimeout(timer.current);
    },
    [],
  );
  const read = useCallback(
    async (next: File, sheet?: string) => {
      stop();
      const current = ++revision.current;
      setFile(next);
      setPreview(null);
      setError("");
      setMapping({});
      setReading(true);
      requestId.current = crypto.randomUUID();
      try {
        getChatDropFile([next], false);
        const buffer = await next.arrayBuffer();
        if (current !== revision.current) return;
        const parser = new Worker(
          new URL("./simImport.worker.ts", import.meta.url),
          { type: "module" },
        );
        worker.current = parser;
        const fail = (message: string) => {
          if (current !== revision.current) return;
          stop();
          setError(message);
          setReading(false);
        };
        timer.current = setTimeout(
          () => fail("Đọc file quá 5 giây; hãy dùng file nhỏ và đơn giản hơn."),
          5000,
        );
        parser.onerror = () =>
          fail("Không thể đọc file. Hãy kiểm tra định dạng.");
        parser.onmessage = ({
          data,
        }: MessageEvent<{ preview?: ImportPreview; error?: string }>) => {
          if (current !== revision.current) return;
          stop();
          setReading(false);
          if (data.error || !data.preview) {
            setError(data.error ?? "Không đọc được dữ liệu.");
            return;
          }
          const result = data.preview;
          setPreview(result);
          setHeader(result.rows[0].row);
          const guessed: ImportMapping = {};
          result.rows[0].cells.forEach((value, column) => {
            const key = value
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .toLowerCase()
              .replace(/đ/g, "d")
              .replace(/[^a-z0-9]/g, "");
            if (
              ["phone", "phonenumber", "sdt", "sodienthoai", "msisdn"].includes(
                key,
              ) &&
              guessed.phone == null
            )
              guessed.phone = column;
            else if (
              ["internalimsi", "imsinoibo"].includes(key) &&
              guessed.internalImsi == null
            )
              guessed.internalImsi = column;
            else if (key === "imsi" && guessed.imsi == null)
              guessed.imsi = column;
          });
          setMapping(guessed);
        };
        parser.postMessage({ buffer, filename: next.name, sheet }, [buffer]);
      } catch {
        if (current === revision.current) {
          stop();
          setReading(false);
          setError("Không thể mở file. Chọn Excel/CSV không quá 2 MiB.");
        }
      }
    },
    [stop],
  );
  useEffect(() => {
    if (initialFile) void read(initialFile);
  }, [initialFile, read]);
  const save = async () => {
    if (!preview || !file || saving || reading) return;
    const request = begin();
    setSaving(true);
    setError("");
    try {
      const rows = extractImportRows(preview, mapping, header);
      const result = await aiApi.createImport(
        conversationId,
        {
          requestId: requestId.current,
          filename: file.name,
          sheet: preview.sheet,
          mapping,
          rows,
        },
        request.signal,
      );
      if (request.current()) onImported(result);
    } catch (cause) {
      if (!request.current()) return;
      const body: unknown = axios.isAxiosError(cause)
        ? cause.response?.data
        : null;
      const issues =
        body &&
        typeof body === "object" &&
        "issues" in body &&
        Array.isArray(body.issues)
          ? (body.issues as { row?: number; path?: string; message: string }[])
          : [];
      setError(
        [
          aiErrorMessage(cause),
          ...issues
            .slice(0, 20)
            .map(
              (issue) =>
                `Dòng ${issue.row ?? issue.path ?? "?"}: ${issue.message}`,
            ),
        ].join("\n"),
      );
    } finally {
      if (request.current()) setSaving(false);
      request.finish();
    }
  };
  return (
    <Modal
      open
      title="Nhập danh sách SIM từ file"
      width={800}
      onCancel={onClose}
      keyboard={!saving}
      mask={{ closable: !saving }}
      closable={!saving}
      cancelButtonProps={{ disabled: saving }}
      okText="Kiểm tra và dùng danh sách"
      cancelText="Huỷ"
      confirmLoading={saving}
      okButtonProps={{
        disabled: !preview || !Object.keys(mapping).length || reading,
      }}
      onOk={() => void save()}
    >
      <Space orientation="vertical" style={{ width: "100%" }} size={16}>
        <Alert
          type="info"
          showIcon
          title="Không lưu file gốc"
          description="Chọn sheet và cột định danh. Chỉ danh sách đã chọn được gửi tới server để đối chiếu; nhập file chưa thay đổi SIM. Tối đa 2 MiB / 500 dòng."
        />
        <div
          onDropCapture={(event) => {
            // rc-upload truncates/filter drops before beforeUpload; inspect the original list first.
            event.preventDefault();
            event.stopPropagation();
            try {
              void read(
                getChatDropFile(
                  Array.from(event.dataTransfer.files),
                  reading || saving,
                ),
              );
            } catch (cause) {
              setError(aiErrorMessage(cause));
              if (!reading && !saving) {
                setFile(null);
                setPreview(null);
              }
            }
          }}
        >
          <Upload.Dragger
            accept=".xlsx,.xls,.csv"
            maxCount={1}
            disabled={reading || saving}
            showUploadList={false}
            beforeUpload={(next, files) => {
              try {
                getChatDropFile(files, reading || saving);
              } catch (cause) {
                setError(aiErrorMessage(cause));
                if (!reading && !saving) {
                  setFile(null);
                  setPreview(null);
                }
                return Upload.LIST_IGNORE;
              }
              void read(next);
              return false;
            }}
          >
            <UploadOutlined aria-hidden />
            <p>
              {reading
                ? "Đang đọc file…"
                : (file?.name ?? "Chọn hoặc kéo Excel/CSV vào đây")}
            </p>
          </Upload.Dragger>
        </div>
        {error ? (
          <Alert
            type="error"
            showIcon
            title="Chưa nhập danh sách"
            description={
              <span style={{ whiteSpace: "pre-wrap" }}>{error}</span>
            }
          />
        ) : null}
        {preview ? (
          <>
            <Form layout="vertical">
              <Form.Item label="Sheet">
                <Select
                  aria-label="Sheet dữ liệu"
                  value={preview.sheet}
                  disabled={saving}
                  options={preview.sheets.map((name) => ({
                    value: name,
                    label: name,
                  }))}
                  onChange={(sheet) => {
                    if (file) void read(file, sheet);
                  }}
                />
              </Form.Item>
              <Form.Item label="Dòng tiêu đề">
                <Select
                  aria-label="Dòng tiêu đề"
                  value={header}
                  disabled={saving}
                  options={[
                    { value: 0, label: "Không có tiêu đề" },
                    ...preview.rows.slice(0, 20).map((row) => ({
                      value: row.row,
                      label: `Dòng ${row.row}: ${row.cells.filter(Boolean).slice(0, 3).join(" | ")}`,
                    })),
                  ]}
                  onChange={(value) => {
                    setHeader(value);
                    requestId.current = crypto.randomUUID();
                  }}
                />
              </Form.Item>
              {(Object.keys(labels) as ImportField[]).map((field) => (
                <Form.Item label={labels[field]} key={field}>
                  <Select
                    aria-label={`Cột ${labels[field]}`}
                    allowClear
                    value={mapping[field]}
                    disabled={saving}
                    placeholder="Không dùng cột này"
                    options={Array.from(
                      { length: preview.columns },
                      (_, column) => ({
                        value: column,
                        label: `${column + 1}: ${preview.rows.find((row) => row.row === header)?.cells[column] ?? "Không tên"}`,
                      }),
                    )}
                    onChange={(column: number | undefined) => {
                      setMapping((before) => {
                        const next = { ...before };
                        if (column == null) delete next[field];
                        else next[field] = column;
                        return next;
                      });
                      requestId.current = crypto.randomUUID();
                    }}
                  />
                </Form.Item>
              ))}
            </Form>
            <Typography.Text type="secondary">
              Bản xem trước 5 dòng đầu; định danh giữ dạng text. File Excel đã
              làm mất số 0 đầu không thể tự khôi phục.
            </Typography.Text>
            <Table
              size="small"
              pagination={false}
              scroll={{ x: "max-content" }}
              rowKey="row"
              dataSource={preview.rows
                .filter((row) => row.row > header)
                .slice(0, 5)}
              columns={[
                { title: "Dòng", dataIndex: "row" },
                ...(Object.entries(mapping) as [ImportField, number][]).map(
                  ([field, column]) => ({
                    title: labels[field],
                    key: field,
                    render: (_: unknown, row: ImportPreview["rows"][number]) =>
                      row.errors[column] ?? row.cells[column] ?? "—",
                  }),
                ),
              ]}
            />
          </>
        ) : null}
      </Space>
    </Modal>
  );
}
