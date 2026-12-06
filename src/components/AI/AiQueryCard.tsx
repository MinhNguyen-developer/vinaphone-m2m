import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Collapse, Space, Spin, Table, Typography } from "antd";
import { aiApi, aiErrorMessage } from "../../api/ai.api";
import type { AiQuerySummary } from "../../api/ai.api";
import { useAiRequests } from "./useAiRequests";
import { VIN_STATUS_OPTIONS, VINAPHONE_SIM_STATUS_OPTIONS } from "../../utils/constants";

interface Props {
  sessionId: string;
  conversationId: string;
  messageId: string;
  result: AiQuerySummary;
}
const readTime = (value: string) => new Date(value).toLocaleString("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
});
const numberFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
const cellText = (value: string | number | null) =>
  value === null ? "Chưa có dữ liệu"
    : typeof value === "number" ? numberFormat.format(value) : value;
function queryCell(key: string, value: string | number | null) {
  if (value === null) return cellText(value);
  if ((key === "firstUsedAt" || key === "activatedAt") &&
    typeof value === "string" && Number.isFinite(Date.parse(value)))
    return readTime(value);
  const options = key === "status" ? VIN_STATUS_OPTIONS
    : key === "vinaphoneStatus" ? VINAPHONE_SIM_STATUS_OPTIONS : [];
  return options.find((option) => option.value === value)?.label ?? cellText(value);
}

export function AiQueryCard({ sessionId, conversationId, messageId, result }: Props) {
  const [open, setOpen] = useState(false);
  const [paging, setPaging] = useState({ page: 1, pageSize: 20 });
  const { page, pageSize } = paging;
  const begin = useAiRequests();
  const query = useQuery({
    queryKey: ["ai", sessionId, "query-result", conversationId, messageId, result.id, page, pageSize],
    queryFn: async ({ signal }) => {
      const request = begin();
      try {
        const data = await aiApi.getQueryResult(
          conversationId, messageId, result.id, page, pageSize,
          AbortSignal.any([signal, request.signal]),
        );
        if (!request.current() || signal.aborted)
          throw new DOMException("Aborted", "AbortError");
        return data;
      } finally {
        request.finish();
      }
    },
    enabled: open,
    retry: false,
    refetchInterval: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  // A failed reread must not relabel cached rows as the newly requested page.
  const data = !query.isError && query.data?.id === result.id &&
    query.data.page === page && query.data.pageSize === pageSize
    ? query.data : undefined;
  const lastPage = data
    ? Math.min(100000, Math.max(1, Math.ceil(data.total / pageSize))) : page;
  const outOfRange = !!data && page > lastPage;
  useEffect(() => {
    if (outOfRange) setPaging({ page: lastPage, pageSize });
  }, [outOfRange, lastPage, pageSize]);
  const current = data ?? result;
  const changePage = (next: number, size: number) => {
    if (![20, 50, 100].includes(size)) return;
    setPaging({
      page: size === pageSize ? Math.min(100000, Math.max(1, next)) : 1,
      pageSize: size,
    });
  };
  const body = (
    <Card size="small" className="ai-query-card">
      <Space orientation="vertical" size={12} style={{ width: "100%" }}>
        <Typography.Paragraph style={{ margin: 0, whiteSpace: "pre-wrap" }}>
          {current.description}
        </Typography.Paragraph>
        <Typography.Text strong>
          Tổng số: {current.total.toLocaleString("vi-VN")} bản ghi
        </Typography.Text>
        <Typography.Text type="secondary">
          Đọc lúc {readTime(current.readAt)} (giờ Việt Nam). Đây là thời điểm đọc,
          không phải thời điểm đồng bộ. Mỗi trang dùng dữ liệu hiện tại và có thể thay đổi.
        </Typography.Text>
        {current.summary.map((item) => (
          <Typography.Text key={item.key}>
            {item.label}: <strong>{cellText(item.value)}</strong>{item.unit ? ` ${item.unit}` : ""}
          </Typography.Text>
        ))}
        {current.notices.map((notice, index) => (
          <Alert key={index} type="warning" showIcon title={notice} />
        ))}
        {query.isError ? (
          <Alert type="error" showIcon title="Không tải được trang kết quả"
            description={aiErrorMessage(query.error)}
            action={<Button onClick={() => void query.refetch()}>Tải lại trang</Button>}
          />
        ) : outOfRange ? (
          <Typography.Text role="status">
            Dữ liệu đã thay đổi. Đang tải trang {lastPage}…
          </Typography.Text>
        ) : data ? (
          <Table
            aria-label="Kết quả truy vấn dữ liệu hiện tại"
            size="small" bordered rowKey="id"
            loading={query.isFetching}
            dataSource={data.rows}
            columns={data.columns.map((column) => ({
              title: column.label, dataIndex: column.key, key: column.key,
              render: (value: string | number | null) => (
                <span style={{ whiteSpace: "nowrap" }}>
                  {queryCell(column.key, value ?? null)}
                </span>
              ),
            }))}
            scroll={{ x: "max-content" }}
            pagination={{
              current: page, pageSize, total: Math.min(data.total, 100000 * pageSize),
              showSizeChanger: true, pageSizeOptions: [20, 50, 100],
              locale: { items_per_page: "dòng/trang" },
              onChange: changePage, size: "small",
              showTotal: () => `${data.total.toLocaleString("vi-VN")} bản ghi`,
            }}
          />
        ) : <Spin description="Đang tải kết quả…" />}
      </Space>
    </Card>
  );
  return (
    <Collapse
      className="ai-query-collapse"
      activeKey={open ? ["results"] : []}
      onChange={(keys) => setOpen(keys.includes("results"))}
      items={[{
        key: "results",
        label: (
          <div className="ai-action-summary">
            <Typography.Text strong>{result.title}</Typography.Text>
            <Typography.Text>{result.total.toLocaleString("vi-VN")} bản ghi</Typography.Text>
            <Typography.Text type="secondary">
              {readTime(result.readAt)} · Mở để đọc dữ liệu hiện tại
            </Typography.Text>
          </div>
        ),
        children: open ? body : null,
      }]}
    />
  );
}
