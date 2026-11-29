import { Collapse, Tag, Typography } from "antd";
import {
  LoadingOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
} from "@ant-design/icons";
import type { AiActivity } from "../../api/ai-stream";

export default function AiActivityTrace({
  activities,
  running,
  interrupted,
}: {
  activities: AiActivity[];
  running: boolean;
  interrupted: boolean;
}) {
  if (!activities.length) return null;
  const active = activities.findLast((row) => row.phase === "start");
  return (
    <Collapse
      className="ai-activity-trace"
      size="small"
      defaultActiveKey={["activity"]}
      items={[
        {
          key: "activity",
          label: (
            <span>
              Hoạt động agent ·{" "}
              {running
                ? (active?.name ?? "đang xử lý")
                : interrupted
                  ? "kết nối gián đoạn"
                  : "đã kết thúc"}
            </span>
          ),
          children: (
            <>
              <Typography.Paragraph type="secondary">
                Chỉ quan sát tác vụ. Chuẩn bị đề xuất chưa thay đổi dữ liệu;
                thao tác chỉ chạy sau khi bạn xác nhận.
              </Typography.Paragraph>
              <ol
                className="ai-activity-list"
                aria-label="Hoạt động thực tế của agent"
              >
                {activities.map((row) => (
                  <li key={row.id}>
                    <span aria-hidden>
                      {row.phase === "start" && running ? (
                        <LoadingOutlined spin />
                      ) : row.status === "failed" ? (
                        <CloseCircleOutlined />
                      ) : (
                        <CheckCircleOutlined />
                      )}
                    </span>
                    <div>
                      <Typography.Text code>{row.name}</Typography.Text>
                      <div>{row.label}</div>
                      <Typography.Text
                        type={row.status === "failed" ? "danger" : "secondary"}
                      >
                        {row.phase === "start"
                          ? running
                            ? "Đang xử lý…"
                            : "Chưa nhận được kết quả qua kết nối này"
                          : row.status === "failed"
                            ? "Thất bại"
                            : "Hoàn tất"}
                        {row.elapsedMs != null
                          ? ` · ${row.elapsedMs.toLocaleString("vi-VN")} ms`
                          : ""}
                        {row.count != null
                          ? ` · ${row.count.toLocaleString("vi-VN")} kết quả`
                          : ""}
                      </Typography.Text>
                    </div>
                  </li>
                ))}
              </ol>
              <Tag>Local / Staging</Tag>
            </>
          ),
        },
      ]}
    />
  );
}
