import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  Collapse,
  Descriptions,
  Space,
  Table,
  Tag,
  Typography,
  message as antdMessage,
} from "antd";
import {
  CheckOutlined,
  CloseOutlined,
  DownloadOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { aiApi, aiErrorMessage } from "../../api/ai.api";
import type { AiActionView } from "../../api/ai.api";
import { downloadSimExport } from "../../utils/simExport";
import { AI_INVALIDATION_ROOTS, canApproveAction } from "./assistantState";
import { useAiRequests } from "./useAiRequests";
import { confirmWithRecovery } from "./confirmRecovery";

const statusLabels: Record<AiActionView["status"], string> = {
  pending: "Chờ duyệt",
  succeeded: "Đã hoàn tất",
  cancelled: "Đã hủy",
  expired: "Đã hết hạn",
  stale: "Dữ liệu đã thay đổi",
  failed: "Thất bại",
};
const statusColors: Record<AiActionView["status"], string> = {
  pending: "gold",
  succeeded: "success",
  cancelled: "default",
  expired: "warning",
  stale: "warning",
  failed: "error",
};

interface Props {
  action: AiActionView;
  sessionId: string;
  onChanged: () => Promise<unknown>;
}

export function AiActionCard({
  action: initialAction,
  sessionId,
  onChanged,
}: Props) {
  const [expansion, setExpansion] = useState(() => ({
    status: initialAction.status,
    open: canApproveAction(initialAction),
  }));
  const [now, setNow] = useState(Date.now);
  const status =
    initialAction.status === "pending" && !canApproveAction(initialAction, now)
      ? "expired"
      : initialAction.status;
  // A status transition closes once; opening again records the new status.
  const open = expansion.status === status && expansion.open;
  useEffect(() => {
    if (initialAction.status !== "pending" || !canApproveAction(initialAction))
      return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (!canApproveAction(initialAction)) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [initialAction]);
  return (
    <Collapse
      className="ai-action-collapse"
      activeKey={open ? ["details"] : []}
      onChange={(keys) =>
        setExpansion({ status, open: keys.includes("details") })
      }
      destroyOnHidden
      items={[
        {
          key: "details",
          label: (
            <div className="ai-action-summary">
              <Typography.Text strong>
                {initialAction.preview.title}
              </Typography.Text>
              <Typography.Text>
                {initialAction.preview.description}
              </Typography.Text>
              <Typography.Text>
                {initialAction.preview.total.toLocaleString("vi-VN")} SIM
              </Typography.Text>
              <Tag color={statusColors[status]}>{statusLabels[status]}</Tag>
              <Typography.Text type="secondary">
                {new Date(initialAction.createdAt).toLocaleString("vi-VN")}
              </Typography.Text>
            </div>
          ),
          children: (
            <AiActionDetails
              action={initialAction}
              sessionId={sessionId}
              onChanged={onChanged}
            />
          ),
        },
      ]}
    />
  );
}

function AiActionDetails({
  action: initialAction,
  sessionId,
  onChanged,
}: Props) {
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<"confirm" | "cancel" | "export" | null>(
    null,
  );
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [now, setNow] = useState(Date.now);
  const queryClient = useQueryClient();
  const [message, messageContext] = antdMessage.useMessage();
  const busyRef = useRef(false);
  const begin = useAiRequests();
  const queryKey = ["ai", sessionId, "action", initialAction.id, page];
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => aiApi.getAction(initialAction.id, page, signal),
    initialData: page === initialAction.page ? initialAction : undefined,
    retry: false,
  });
  const action = query.data;
  useEffect(() => {
    queryClient.setQueryData(
      ["ai", sessionId, "action", initialAction.id, initialAction.page],
      initialAction,
    );
    // Keep status authoritative across preview pages without replacing their rows.
    queryClient.setQueriesData<AiActionView>(
      { queryKey: ["ai", sessionId, "action", initialAction.id] },
      (previous) =>
        previous
          ? {
              ...previous,
              status: initialAction.status,
              result: initialAction.result,
              expiresAt: initialAction.expiresAt,
            }
          : previous,
    );
  }, [initialAction, queryClient, sessionId]);
  useEffect(() => {
    if (initialAction.status !== "pending") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [initialAction.status]);

  const refreshAction = async () => {
    const request = begin();
    try {
      const response = await query.refetch();
      if (!request.current()) return response;
      if (!response.isError && response.data) {
        setUncertain(false);
        if (response.data.status === "succeeded") {
          await Promise.all(
            AI_INVALIDATION_ROOTS.map((root) =>
              queryClient.invalidateQueries({ queryKey: [root] }),
            ),
          );
        }
        await onChanged();
      }
      return response;
    } finally {
      request.finish();
    }
  };

  const perform = async (kind: "confirm" | "cancel" | "export") => {
    if (busyRef.current || !action) return;
    if (kind !== "cancel" && !canApproveAction(action)) return;
    const request = begin();
    busyRef.current = true;
    setBusy(kind);
    setError("");
    try {
      if (kind === "export") {
        const payload = await aiApi.exportAction(action.id, request.signal);
        if (!request.current()) return;
        const filename = downloadSimExport(
          payload.columns,
          payload.rows,
          payload.total,
        );
        message.success(`Đã tạo ${filename} với ${payload.total} SIM.`);
        await refreshAction();
      } else {
        const confirmation =
          kind === "confirm"
            ? await confirmWithRecovery(action.id, request.signal)
            : {
                action: await aiApi.cancelAction(action.id, request.signal),
                uncertain: false,
                warning: undefined,
              };
        if (!request.current()) return;
        setUncertain(confirmation.uncertain);
        if (confirmation.warning) setError(confirmation.warning);
        const result = confirmation.action;
        if (!result) return;
        queryClient.setQueryData(queryKey, {
          ...action,
          status: result.status,
          result: result.result,
          expiresAt: result.expiresAt,
        });
        if (result.status === "succeeded") {
          await Promise.all(
            AI_INVALIDATION_ROOTS.map((root) =>
              queryClient.invalidateQueries({ queryKey: [root] }),
            ),
          );
        }
      }
      if (request.current() && kind !== "export") await onChanged();
    } catch (cause) {
      if (!request.current()) return;
      setError(aiErrorMessage(cause));
      // A lost response may follow a successful commit. Always GET this same action;
      // never prepare or execute a replacement automatically.
      setUncertain(kind === "confirm");
      const recovered = await query.refetch();
      if (!request.current()) return;
      if (!recovered.isError && recovered.data) {
        setUncertain(false);
        if (recovered.data.status === "succeeded") {
          await Promise.all(
            AI_INVALIDATION_ROOTS.map((root) =>
              queryClient.invalidateQueries({ queryKey: [root] }),
            ),
          );
        }
        await onChanged();
      }
    } finally {
      if (request.current()) {
        setBusy(null);
        busyRef.current = false;
      }
      request.finish();
    }
  };

  if (!action)
    return (
      <Alert
        type="error"
        showIcon
        title="Không thể tải bản xem trước"
        description={aiErrorMessage(query.error)}
        action={
          <Button
            onClick={() => void refreshAction()}
            icon={<ReloadOutlined />}
          >
            Tải lại
          </Button>
        }
      />
    );
  const live = canApproveAction(action, now);
  const expired = action.status === "pending" && !live;
  const isExport = action.operation === "export_sims";
  const displayedStatus = expired ? "expired" : action.status;
  return (
    <Card
      size="small"
      className="ai-action-card"
      title={action.preview.title}
      extra={
        <Tag color={statusColors[displayedStatus]}>
          {statusLabels[displayedStatus]}
        </Tag>
      }
    >
      {messageContext}
      <Space orientation="vertical" size={12} style={{ width: "100%" }}>
        <Typography.Paragraph style={{ margin: 0, whiteSpace: "pre-wrap" }}>
          {action.preview.description}
        </Typography.Paragraph>
        <Typography.Text strong>
          Tổng số: {action.preview.total.toLocaleString("vi-VN")} bản ghi
        </Typography.Text>
        {action.preview.changes?.length ? (
          <Descriptions
            size="small"
            bordered
            column={1}
            items={action.preview.changes.map((change, index) => ({
              key: `${change.field}-${index}`,
              label: change.field,
              children: (
                <span>
                  {change.before ?? "Chưa có"}
                  <Typography.Text type="secondary"> → </Typography.Text>
                  <strong>{change.after ?? "Chưa có"}</strong>
                </span>
              ),
            }))}
          />
        ) : null}
        {action.preview.notices?.map((notice, index) => (
          <Alert key={index} type="warning" showIcon title={notice} />
        ))}
        {action.preview.columns.length ? (
          <Table
            aria-label="Danh sách bản ghi thực tế trong đề xuất"
            size="small"
            bordered
            loading={query.isFetching}
            dataSource={action.preview.rows.map((row, index) => ({
              ...row,
              __aiRowKey: `${action.id}-${page}-${index}`,
            }))}
            columns={action.preview.columns.map((column) => ({
              title: column.label,
              dataIndex: column.key,
              key: column.key,
              render: (value: string | number | null) => (
                <span style={{ whiteSpace: "nowrap" }}>
                  {value ??
                    (column.key.toLowerCase().includes("imsi")
                      ? "Chưa có IMSI"
                      : "—")}
                </span>
              ),
            }))}
            rowKey="__aiRowKey"
            scroll={{ x: "max-content" }}
            pagination={{
              current: page,
              pageSize: action.pageSize,
              total: action.preview.total,
              showSizeChanger: false,
              onChange: setPage,
              size: "small",
              showTotal: (total) => `${total} bản ghi`,
            }}
          />
        ) : null}
        <div aria-live="polite">
          {action.result ? (
            <Alert
              showIcon
              type={action.status === "succeeded" ? "success" : "info"}
              title={action.result.message}
            />
          ) : null}
          {expired || action.status === "stale" ? (
            <Alert
              showIcon
              type="warning"
              title={
                expired
                  ? "Đề xuất đã hết hạn."
                  : "Dữ liệu đã thay đổi kể từ bản xem trước."
              }
              description="Gửi lại yêu cầu để tạo bản xem trước và duyệt lại phạm vi mới."
            />
          ) : null}
          {error ? (
            <Alert
              showIcon
              type="error"
              title={error}
              style={{ marginTop: 8 }}
            />
          ) : null}
          {uncertain ? (
            <Alert
              showIcon
              type="warning"
              title="Chưa xác định kết quả xác nhận"
              description="Cần tải lại trạng thái trước khi xác nhận tiếp."
            />
          ) : null}
        </div>
        <Space wrap>
          {action.status === "pending" ? (
            <>
              <Button
                type="primary"
                icon={isExport ? <DownloadOutlined /> : <CheckOutlined />}
                loading={busy === (isExport ? "export" : "confirm")}
                disabled={
                  !live ||
                  !!busy ||
                  uncertain ||
                  query.isFetching ||
                  query.isError
                }
                onClick={() => void perform(isExport ? "export" : "confirm")}
              >
                {isExport
                  ? action.result
                    ? "Tải lại Excel"
                    : "Xuất Excel"
                  : "Xác nhận thực hiện"}
              </Button>
              <Button
                danger
                icon={<CloseOutlined />}
                loading={busy === "cancel"}
                disabled={!!busy || !live}
                onClick={() => void perform("cancel")}
              >
                Hủy đề xuất
              </Button>
            </>
          ) : null}
          <Button
            icon={<ReloadOutlined />}
            disabled={!!busy}
            loading={query.isFetching}
            onClick={() => void refreshAction()}
          >
            Tải lại trạng thái
          </Button>
        </Space>
        {action.status === "pending" && live ? (
          <Typography.Text type="secondary">
            Hết hạn lúc {new Date(action.expiresAt).toLocaleString("vi-VN")}.
            Chỉ nút trên mới xác nhận thao tác.
          </Typography.Text>
        ) : null}
      </Space>
    </Card>
  );
}
