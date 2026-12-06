import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Pagination,
  Segmented,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
} from "antd";
import {
  DeleteOutlined,
  FolderOutlined,
  HistoryOutlined,
  PlusOutlined,
  ReloadOutlined,
  RobotOutlined,
  SendOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { aiApi, aiErrorMessage } from "../../api/ai.api";
import { streamAiMessage } from "../../api/ai-stream";
import { startAssistantStream, reduceAssistantStream } from "./assistantStream";
import type { AssistantStream } from "./assistantStream";
import AiActivityTrace from "./AiActivityTrace";
import { AiQueryCard } from "./AiQueryCard";
import { AiResourceChoice } from "./AiResourceChoice";
import { getChatDropFile } from "./chatFileDrop";
import type { AiImportSummary, AiMessageView, AiResourceSelection } from "../../api/ai.api";
import { actionsForMessage, shouldPollConversation, pendingAiRequest, aiMessageBody, matchesAiRequest } from "./assistantState";
import type { PendingAiRequest } from "./assistantState";
import { useAiRequests } from "./useAiRequests";
import "./assistant.css";

const AiActionCard = lazy(() =>
  import("./AiActionCard").then((module) => ({ default: module.AiActionCard })),
);
const AiImportDialog = lazy(() => import("./AiImportDialog"));

function ExportColumns({
  message,
  disabled,
  onChoose,
}: {
  message: AiMessageView;
  disabled: boolean;
  onChoose: (content: string) => Promise<void>;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const columns = message.exportColumns ?? [];
  if (!columns.length) return null;
  return (
    <div className="ai-export-columns">
      <Typography.Text strong>Chọn các cột cần xuất</Typography.Text>
      <Checkbox.Group
        aria-label="Các cột cần xuất Excel"
        value={selected}
        disabled={disabled}
        onChange={(values) => setSelected(values as string[])}
        options={columns.map(({ key, label }) => ({ value: key, label }))}
      />
      <Button
        disabled={!selected.length || disabled}
        onClick={() =>
          void onChoose(
            `Tôi chọn các cột xuất Excel: ${columns
              .filter(({ key }) => selected.includes(key))
              .map(({ key, label }) => `${label} (${key})`)
              .join(
                ", ",
              )}. Giữ phạm vi tôi đã yêu cầu; nếu chưa rõ phạm vi thì hãy hỏi lại.`,
          )
        }
      >
        Dùng các cột đã chọn
      </Button>
    </div>
  );
}

interface SessionProps {
  open: boolean;
  docked: boolean;
  onClose: () => void;
  panelControls: React.ReactNode;
}
export default function AiAssistantPanel({
  open,
  docked,
  onClose,
  panelControls,
}: SessionProps) {
  const [sessionId] = useState(() => crypto.randomUUID());
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversationPage, setConversationPage] = useState(1);
  const [messagePage, setMessagePage] = useState(1);
  const [input, setInput] = useState("");
  const [creating, setCreating] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [stream, setStream] = useState<AssistantStream | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const [archived, setArchived] = useState(false),
    [mutating, setMutating] = useState(false),
    [deleteOpen, setDeleteOpen] = useState(false),
    [importOpen, setImportOpen] = useState(false);
  const [selectedImport, setSelectedImport] = useState<AiImportSummary | null>(
      null,
    ),
    [importPage, setImportPage] = useState(1);
  const [pendingRequest, setPendingRequest] = useState<PendingAiRequest | null>(null);
  const pendingRef = useRef(false);
  const queryClient = useQueryClient();
  const begin = useAiRequests();
  const messagesEnd = useRef<HTMLDivElement>(null);
  const inputRef = useRef<React.ComponentRef<typeof Input.TextArea>>(null);
  const conversations = useQuery({
    queryKey: ["ai", sessionId, "conversations", archived, conversationPage],
    queryFn: ({ signal }) =>
      aiApi.listConversations(conversationPage, signal, archived),
    retry: false,
  });
  const imports = useQuery({
    queryKey: ["ai", sessionId, "imports", conversationId, importPage],
    queryFn: ({ signal }) =>
      aiApi.listImports(conversationId!, importPage, signal),
    enabled: !!conversationId,
    retry: false,
  });
  const detail = useQuery({
    queryKey: ["ai", sessionId, "conversation", conversationId, messagePage],
    queryFn: ({ signal }) =>
      aiApi.getConversation(conversationId!, messagePage, signal),
    enabled: !!conversationId,
    retry: false,
    refetchInterval: (query) =>
      !sending && shouldPollConversation(query.state.data?.messages ?? [])
        ? 2_000
        : false,
    refetchIntervalInBackground: false,
  });
  const processing =
    detail.data?.messages.some(
      (message) => message.role === "user" && message.status === "processing",
    ) ?? false;
  const polling = shouldPollConversation(detail.data?.messages ?? []);
  const busy = sending || creating || polling || mutating || importOpen;
  const selectConversation = (id: string) => {
    setConversationId(id);
    setMessagePage(1);
    setInput("");
    setError("");
    setPendingRequest(null);
    setSelectedImport(null);
    setImportPage(1);
    setStream(null);
  };
  useEffect(() => {
    if (!conversationId && conversations.data?.data.length) {
      setConversationId(conversations.data.data[0].id);
    }
  }, [conversationId, conversations.data]);
  useEffect(() => {
    return () => {
      void queryClient.cancelQueries({ queryKey: ["ai", sessionId] });
      queryClient.removeQueries({ queryKey: ["ai", sessionId] });
    };
  }, [queryClient, sessionId]);
  useEffect(() => {
    if (open && messagePage === 1)
      messagesEnd.current?.scrollIntoView({ block: "nearest" });
  }, [detail.data?.messages.length, messagePage, open, docked, stream?.text]);
  useEffect(() => {
    if (open && docked) inputRef.current?.focus({ preventScroll: true });
  }, [open, docked]);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["ai", sessionId, "conversations"],
      }),
      queryClient.invalidateQueries({
        queryKey: ["ai", sessionId, "conversation", conversationId],
      }),
    ]);
  };

  const createConversation = async () => {
    if (pendingRef.current || busy) return;
    const request = begin();
    pendingRef.current = true;
    setCreating(true);
    setError("");
    try {
      const conversation = await aiApi.createConversation(request.signal);
      if (!request.current()) return;
      selectConversation(conversation.id);
      setArchived(false);
      setConversationPage(1);
      await queryClient.invalidateQueries({
        queryKey: ["ai", sessionId, "conversations"],
      });
      if (request.current()) inputRef.current?.focus();
      return conversation.id;
    } catch (cause) {
      if (request.current()) setError(aiErrorMessage(cause));
    } finally {
      if (request.current()) {
        setCreating(false);
        pendingRef.current = false;
      }
      request.finish();
    }
  };

  const send = async (content: string, retry = false, selection?: AiResourceSelection) => {
    const trimmed = content.trim();
    if (!trimmed || busy || detail.data?.archivedAt || pendingRef.current || trimmed.length > 6_000)
      return;
    const request = begin();
    pendingRef.current = true;
    setSending(true);
    setError("");
    try {
      let id = conversationId;
      if (!id) {
        const conversation = await aiApi.createConversation(request.signal);
        if (!request.current()) return;
        id = conversation.id;
        setConversationId(id);
      }
      // Preserve the same requestId after a lost response; retry cannot call the model twice.
      const body =
        retry && pendingRequest && pendingRequest.conversationId === id
          ? pendingRequest
          : pendingAiRequest(id, crypto.randomUUID(), trimmed, selectedImport?.id, selection);
      setPendingRequest(body);
      setMessagePage(1);
      setStream(startAssistantStream(id, body.requestId, body.content));
      const status = await streamAiMessage(
        id,
        aiMessageBody(body),
        (event) => {
          if (!request.current()) return;
          setStream((before) =>
            before ? reduceAssistantStream(before, event) : before,
          );
          if (event.type === "result" && event.canonicalRequestId) {
            const canonicalRequestId = event.canonicalRequestId;
            setPendingRequest((before) => before?.conversationId === id && before.requestId === body.requestId
              ? { ...before, canonicalRequestId } : before);
          }
          if (event.type === "accepted") {
            void queryClient.invalidateQueries({
              queryKey: ["ai", sessionId, "conversation", id],
            });
            void queryClient.invalidateQueries({
              queryKey: ["ai", sessionId, "conversations"],
            });
          }
        },
        request.signal,
      );
      if (!request.current()) return;
      if (status !== "processing") {
        setInput("");
        setPendingRequest(null);
      }
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["ai", sessionId, "conversations"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["ai", sessionId, "conversation", id],
        }),
      ]);
    } catch (cause) {
      if (!request.current()) return;
      setStream((before) =>
        before ? { ...before, text: "", interrupted: true } : before,
      );
      setError(aiErrorMessage(cause));
      await queryClient.invalidateQueries({
        queryKey: ["ai", sessionId, "conversation"],
      });
    } finally {
      if (request.current()) {
        setSending(false);
        pendingRef.current = false;
      }
      request.finish();
    }
  };

  const changeArchive = async () => {
    if (!conversationId || busy) return;
    const request = begin();
    setMutating(true);
    setError("");
    try {
      const row = await aiApi.archiveConversation(
        conversationId,
        !detail.data?.archivedAt,
        request.signal,
      );
      if (!request.current()) return;
      setArchived(!!row.archivedAt);
      setConversationPage(1);
      await refresh();
    } catch (cause) {
      if (request.current()) setError(aiErrorMessage(cause));
    } finally {
      if (request.current()) setMutating(false);
      request.finish();
    }
  };
  const deleteConversation = async () => {
    if (!conversationId || busy) return;
    const request = begin();
    setMutating(true);
    setError("");
    const id = conversationId;
    try {
      await aiApi.deleteConversation(id, request.signal);
      if (!request.current()) return;
      setDeleteOpen(false);
      queryClient.removeQueries({
        queryKey: ["ai", sessionId, "conversation", id],
      });
      queryClient.removeQueries({ queryKey: ["ai", sessionId, "imports", id] });
      queryClient.removeQueries({ queryKey: ["ai", sessionId, "query-result", id] });
      // Remove the deleted item before clearing selection; the selection effect must not pick it again.
      queryClient.setQueriesData<{ data: { id: string }[]; total: number }>(
        { queryKey: ["ai", sessionId, "conversations"] },
        (before) =>
          before
            ? {
                ...before,
                data: before.data.filter((row) => row.id !== id),
                total: Math.max(
                  0,
                  before.total -
                    (before.data.some((row) => row.id === id) ? 1 : 0),
                ),
              }
            : before,
      );
      setConversationId(null);
      setSelectedImport(null);
      setPendingRequest(null);
      setInput("");
      setMessagePage(1);
      await queryClient.invalidateQueries({
        queryKey: ["ai", sessionId, "conversations"],
      });
    } catch (cause) {
      if (request.current()) setError(aiErrorMessage(cause));
    } finally {
      if (request.current()) setMutating(false);
      request.finish();
    }
  };
  const openImport = async () => {
    if (busy) return;
    const id = conversationId ?? (await createConversation());
    if (id) {
      setImportFile(null);
      setImportOpen(true);
    }
  };
  const dropFile = async (files: File[]) => {
    try {
      const file = getChatDropFile(files, busy);
      const id = conversationId ?? (await createConversation());
      if (id) {
        setImportFile(file);
        setImportOpen(true);
      }
    } catch (cause) {
      setError(aiErrorMessage(cause));
    }
  };

  const visibleMessages = detail.data?.messages ?? [];
  const knownPending =
    pendingRequest &&
    visibleMessages.find(
      (message) => matchesAiRequest(pendingRequest, message),
    );
  const actions = detail.data?.actions ?? [];
  const currentStream =
    stream?.conversationId === conversationId ? stream : null;
  const showDraft =
    sending &&
    currentStream &&
    !currentStream.interrupted &&
    !visibleMessages.some(
      (message) =>
        message.role === "assistant" &&
        matchesAiRequest(currentStream, message),
    );
  const content = (
    <div
      className="ai-chat-surface"
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        dragDepth.current++;
        setDragging(true);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = busy ? "none" : "copy";
      }}
      onDragLeave={(event) => {
        event.preventDefault();
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        if (event.dataTransfer.types.includes("Files"))
          void dropFile(Array.from(event.dataTransfer.files));
      }}
    >
      {dragging ? (
        <div className="ai-drop-overlay" role="status">
          <UploadOutlined aria-hidden />
          <strong>
            {busy
              ? "Đang xử lý — hãy thả file sau"
              : "Thả một file Excel/CSV để chọn dữ liệu SIM"}
          </strong>
          <span>Tối đa 2 MiB · Chọn cột trước khi sử dụng</span>
        </div>
      ) : null}
      <div className="ai-conversation-controls">
        <div className="ai-conversation-heading">
          <Typography.Text strong>
            <HistoryOutlined aria-hidden /> Hội thoại
          </Typography.Text>
          <Button
            icon={<PlusOutlined />}
            loading={creating}
            disabled={busy}
            onClick={() => void createConversation()}
          >
            Hội thoại mới
          </Button>
        </div>
        <div className="ai-session-actions">
          <Segmented
            aria-label="Loại hội thoại"
            disabled={busy}
            value={archived ? "archived" : "active"}
            options={[
              { value: "active", label: "Đang dùng" },
              { value: "archived", label: "Đã lưu trữ" },
            ]}
            onChange={(value) => {
              setArchived(value === "archived");
              setConversationId(null);
              setConversationPage(1);
              setMessagePage(1);
              setSelectedImport(null);
              setInput("");
              setError("");
              setPendingRequest(null);
              setStream(null);
            }}
          />
          <Space>
            <Button
              icon={<FolderOutlined />}
              disabled={!conversationId || busy || !detail.data}
              onClick={() => void changeArchive()}
            >
              {detail.data?.archivedAt ? "Bỏ lưu trữ" : "Lưu trữ"}
            </Button>
            <Button
              danger
              icon={<DeleteOutlined />}
              disabled={!conversationId || busy}
              onClick={() => setDeleteOpen(true)}
            >
              Xoá
            </Button>
          </Space>
        </div>
        <Select
          aria-label="Chọn hội thoại"
          placeholder="Bắt đầu một hội thoại mới"
          value={conversationId ?? undefined}
          onChange={selectConversation}
          disabled={busy}
          loading={conversations.isFetching}
          style={{ width: "100%" }}
          options={[
            ...(conversations.data?.data ?? []).map((conversation) => ({
              value: conversation.id,
              label: conversation.title || "Hội thoại mới",
            })),
            ...(conversationId &&
            !conversations.data?.data.some(
              (conversation) => conversation.id === conversationId,
            )
              ? [
                  {
                    value: conversationId,
                    label: detail.data?.title || "Hội thoại đang chọn",
                  },
                ]
              : []),
          ]}
          notFoundContent={
            conversations.isFetching ? (
              <Spin size="small" />
            ) : (
              "Chưa có hội thoại"
            )
          }
        />
        {conversations.data &&
        conversations.data.total > conversations.data.pageSize ? (
          <Pagination
            aria-label="Trang lịch sử hội thoại"
            size="small"
            current={conversationPage}
            pageSize={conversations.data.pageSize}
            total={conversations.data.total}
            showSizeChanger={false}
            disabled={busy}
            onChange={setConversationPage}
          />
        ) : null}
        {conversations.isError ? (
          <Alert
            type="error"
            showIcon
            title="Không tải được lịch sử hội thoại"
            action={
              <Button onClick={() => void conversations.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : null}
      </div>
      <div
        className="ai-message-history"
        aria-label="Nội dung hội thoại"
        aria-busy={detail.isFetching || sending}
      >
        <Alert
          type="info"
          showIcon
          title="Quản lý nhóm, mã SIM và trạng thái nội bộ"
          description="Mọi thay đổi cần duyệt bản xem trước bằng nút xác nhận. Dữ liệu gốc Vinaphone chỉ được đọc. Khi xuất Excel, hãy nêu phạm vi và chọn cột."
        />
        {conversationId && detail.isPending ? (
          <div className="ai-loading">
            <Spin description="Đang tải hội thoại…" />
          </div>
        ) : null}
        {detail.isError ? (
          <Alert
            type="error"
            showIcon
            title={aiErrorMessage(detail.error)}
            action={
              <Button
                icon={<ReloadOutlined />}
                onClick={() => void detail.refetch()}
              >
                Tải lại
              </Button>
            }
          />
        ) : null}
        {(!conversationId || !detail.isPending) && !visibleMessages.length ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Ví dụ: Tạo nhóm Thiết bị miền Bắc hoặc xuất Excel SIM trong nhóm Kho A."
          />
        ) : null}
        {visibleMessages.map((message) => (
          <article
            className={`ai-message ai-message-${message.role}`}
            key={message.id}
          >
            <div className="ai-message-meta">
              <Typography.Text strong>
                {message.role === "user" ? "Bạn" : "Trợ lý AI"}
              </Typography.Text>
              <Typography.Text type="secondary">
                {new Date(message.createdAt).toLocaleString("vi-VN")}
              </Typography.Text>
            </div>
            <Typography.Paragraph className="ai-message-text">
              {message.content}
            </Typography.Paragraph>
            {message.importId ? (
              <Tag icon={<UploadOutlined />} style={{ marginTop: 8 }}>
                {message.importName ?? "Danh sách đã nhập"} ·{" "}
                {message.importTotal} SIM
              </Tag>
            ) : null}
            {message.status === "failed" ? (
              <Tag color="error">
                Lượt xử lý thất bại — bạn có thể gửi yêu cầu mới
              </Tag>
            ) : null}
            {message.role === "assistant" ? (
              <ExportColumns
                message={message}
                disabled={busy}
                onChoose={send}
              />
            ) : null}
            {message.role === "assistant" && conversationId ? <>
              {message.queryResults?.map((result) => <AiQueryCard
                key={result.id} sessionId={sessionId} conversationId={conversationId}
                messageId={message.id} result={result}
              />)}
              {message.resolution ? <AiResourceChoice
                messageId={message.id} resolution={message.resolution}
                disabled={busy || !!detail.data?.archivedAt}
                onChoose={(selection) => send("Chọn phạm vi đã chỉ định", false, selection)}
                onReenter={() => inputRef.current?.focus({ preventScroll: true })}
              /> : null}
            </> : null}
            <Suspense fallback={<Spin description="Đang tải tác vụ…" />}>
              {actionsForMessage(message, actions).map((action) => (
                <AiActionCard
                  key={action.id}
                  action={action}
                  sessionId={sessionId}
                  onChanged={refresh}
                />
              ))}
            </Suspense>
          </article>
        ))}
        {showDraft &&
        !visibleMessages.some(
          (message) =>
            message.role === "user" &&
            matchesAiRequest(currentStream, message),
        ) ? (
          <article className="ai-message ai-message-user">
            <Typography.Text strong>Bạn</Typography.Text>
            <Typography.Paragraph className="ai-message-text">
              {currentStream.content}
            </Typography.Paragraph>
          </article>
        ) : null}
        {currentStream?.debug ? (
          <AiActivityTrace
            key={currentStream.requestId}
            activities={currentStream.activities}
            running={
              sending && !currentStream.terminal && !currentStream.interrupted
            }
            interrupted={currentStream.interrupted}
          />
        ) : null}
        {showDraft && currentStream.text ? (
          <article
            className="ai-message ai-message-assistant ai-stream-draft"
            aria-label="Phản hồi đang soạn"
          >
            <Typography.Text type="secondary">
              Trợ lý AI · đang soạn, chưa hoàn tất
            </Typography.Text>
            <Typography.Paragraph className="ai-message-text">
              {currentStream.text}
            </Typography.Paragraph>
          </article>
        ) : null}
        <div role="status" aria-live="polite">
          {sending || polling ? (
            <Space className="ai-processing">
              <Spin size="small" />
              <Typography.Text>Trợ lý đang xử lý yêu cầu…</Typography.Text>
            </Space>
          ) : null}
          {processing && !polling && !sending ? (
            <Alert
              type="warning"
              showIcon
              title="Lượt xử lý đã quá thời gian chờ"
              description="Đã dừng tự tải. Tải lại trạng thái hoặc gửi yêu cầu mới sau khi server kết thúc lượt cũ."
              action={
                <Button onClick={() => void detail.refetch()}>Tải lại</Button>
              }
            />
          ) : null}
        </div>
        {detail.data && detail.data.total > detail.data.pageSize ? (
          <div className="ai-message-pagination">
            <Typography.Text type="secondary">
              Trang 1 là tin nhắn mới nhất
            </Typography.Text>
            <Pagination
              aria-label="Trang tin nhắn"
              size="small"
              current={messagePage}
              pageSize={detail.data.pageSize}
              total={detail.data.total}
              disabled={busy}
              showSizeChanger={false}
              onChange={setMessagePage}
            />
          </div>
        ) : null}
        <div ref={messagesEnd} />
      </div>
      <div className="ai-composer">
        <div className="ai-import-controls">
          <Button
            icon={<UploadOutlined />}
            disabled={busy}
            onClick={() => void openImport()}
          >
            Nhập Excel/CSV
          </Button>
          {imports.data?.total ? (
            <Select
              aria-label="Danh sách SIM đã nhập"
              allowClear
              value={selectedImport?.id}
              disabled={busy}
              placeholder="Chọn danh sách trong hội thoại"
              style={{ minWidth: 220, flex: 1 }}
              onChange={(id: string | undefined) =>
                setSelectedImport(
                  imports.data?.data.find((row) => row.id === id) ?? null,
                )
              }
              options={[
                ...imports.data.data.map((row) => ({
                  value: row.id,
                  label: `${row.filename} · ${row.simCount} SIM`,
                })),
                ...(selectedImport &&
                !imports.data.data.some((row) => row.id === selectedImport.id)
                  ? [
                      {
                        value: selectedImport.id,
                        label: `${selectedImport.filename} · ${selectedImport.simCount} SIM`,
                      },
                    ]
                  : []),
              ]}
            />
          ) : null}
        </div>
        {selectedImport ? (
          <Tag closable={!busy} onClose={() => setSelectedImport(null)}>
            {selectedImport.filename} · {selectedImport.rowCount} dòng /{" "}
            {selectedImport.simCount} SIM
          </Tag>
        ) : null}
        {imports.data && imports.data.total > imports.data.pageSize ? (
          <Pagination
            aria-label="Trang danh sách đã nhập"
            size="small"
            current={importPage}
            total={imports.data.total}
            pageSize={imports.data.pageSize}
            showSizeChanger={false}
            disabled={busy}
            onChange={setImportPage}
          />
        ) : null}
        {imports.isError ? (
          <Alert
            type="warning"
            title="Không tải được danh sách đã nhập"
            action={
              <Button onClick={() => void imports.refetch()}>Thử lại</Button>
            }
          />
        ) : null}
        {error ? (
          <Alert
            type="error"
            showIcon
            title={error}
            action={
              pendingRequest && !knownPending && !busy ? (
                <Button onClick={() => void send(pendingRequest.content, true)}>
                  Thử lại cùng yêu cầu
                </Button>
              ) : undefined
            }
          />
        ) : null}
        {knownPending && !sending ? (
          <Typography.Text type="secondary">
            Yêu cầu đã được server ghi nhận. Hãy xem kết quả trong hội thoại.
          </Typography.Text>
        ) : null}
        <Form onFinish={() => void send(input)}>
          <Form.Item style={{ marginBottom: 8 }}>
            <Input.TextArea
              ref={inputRef}
              id="ai-message-input"
              aria-label="Yêu cầu của bạn"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              autoSize={{ minRows: 2, maxRows: 5 }}
              maxLength={6_000}
              disabled={busy}
              placeholder="Nhập SĐT/IMSI hoặc mô tả thao tác cần thực hiện…"
              onPressEnter={(event) => {
                if (
                  (event.ctrlKey || event.metaKey) &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  void send(input);
                }
              }}
            />
          </Form.Item>
          <div className="ai-composer-actions">
            <Typography.Text type="secondary">
              Ctrl/⌘ + Enter để gửi
            </Typography.Text>
            <Button
              type="primary"
              htmlType="submit"
              icon={<SendOutlined />}
              loading={sending}
              disabled={!input.trim() || busy}
            >
              Gửi yêu cầu
            </Button>
          </div>
        </Form>
      </div>
    </div>
  );
  const title = (
    <Space>
      <RobotOutlined aria-hidden />
      Trợ lý AI
    </Space>
  );
  return (
    <>
      {docked ? (
        <aside
          id="ai-assistant-panel"
          className="ai-assistant-panel"
          aria-label="Trợ lý AI"
          hidden={!open}
        >
          <div className="ai-panel-header">
            <Typography.Text strong>{title}</Typography.Text>
            {panelControls}
          </div>
          {content}
        </aside>
      ) : (
        <Drawer
          open={open}
          title={title}
          onClose={onClose}
          size="min(520px, 100vw)"
          className="ai-assistant-drawer"
          forceRender
          afterOpenChange={(visible) => {
            if (visible) inputRef.current?.focus({ preventScroll: true });
          }}
          styles={{
            body: {
              padding: 0,
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
            },
          }}
        >
          {content}
        </Drawer>
      )}
      {importOpen && conversationId ? (
        <Suspense fallback={<Spin />}>
          <AiImportDialog
            key={conversationId}
            conversationId={conversationId}
            initialFile={importFile ?? undefined}
            onClose={() => {
              setImportOpen(false);
              setImportFile(null);
            }}
            onImported={(value) => {
              setSelectedImport(value);
              setImportPage(1);
              setImportOpen(false);
              setImportFile(null);
              void queryClient.invalidateQueries({
                queryKey: ["ai", sessionId, "imports", conversationId],
              });
              void queryClient.invalidateQueries({
                queryKey: ["ai", sessionId, "conversations"],
              });
            }}
          />
        </Suspense>
      ) : null}
      <Modal
        open={deleteOpen}
        title="Xoá vĩnh viễn hội thoại?"
        okText="Xoá hội thoại"
        cancelText="Huỷ"
        okButtonProps={{ danger: true }}
        confirmLoading={mutating}
        closable={!mutating}
        cancelButtonProps={{ disabled: mutating }}
        mask={{ closable: !mutating }}
        onCancel={() => setDeleteOpen(false)}
        onOk={() => void deleteConversation()}
      >
        <Typography.Paragraph>
          Lịch sử chat, đề xuất và danh sách SIM đã nhập của hội thoại sẽ bị
          xoá. Thao tác này không hoàn tác hoặc xoá dữ liệu SIM, nhóm, mã SIM đã
          cập nhật thành công.
        </Typography.Paragraph>
      </Modal>
    </>
  );
}
