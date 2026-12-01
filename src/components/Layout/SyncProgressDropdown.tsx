import { useState } from "react";
import { Alert, Badge, Button, Dropdown, Space, Spin, Typography } from "antd";
import { BellOutlined } from "@ant-design/icons";
import { Link } from "react-router-dom";
import { useSyncRuns } from "../../hooks/useSyncRuns";
import { SyncRunProgress } from "../Sync/SyncRunProgress";
import { formatLastSyncedAt, isSyncActive, scopeLabel } from "../../utils/syncRuns";

const { Text } = Typography;
export function SyncProgressDropdown() {
  const [open, setOpen] = useState(false);
  const { run, connected, initialized, lastSuccessfulRun, triggerError } = useSyncRuns();
  const active = isSyncActive(run);
  const errors = run?.issues.filter(issue => issue.status === "failed" || issue.status === "blocked" || issue.status === "retrying").length ?? 0;
  return <Dropdown open={open} onOpenChange={setOpen} trigger={["click"]} placement="bottomRight"
    popupRender={() => <div id="sync-progress-dropdown" role="region" aria-label="Tiến trình đồng bộ"
      style={{ width: "min(440px, calc(100vw - 24px))", maxHeight: "min(75vh, 720px)", overflowY: "auto", padding: 16, background: "#fff", borderRadius: 8, boxShadow: "0 6px 16px rgba(0,0,0,.12)" }}>
      <Space orientation="vertical" size={12} style={{ width: "100%" }}>
        <Text strong>Tiến trình đồng bộ</Text>
        {!connected && <Alert type="warning" showIcon title="Đang kết nối lại tiến trình. Dữ liệu hiển thị là lần cập nhật gần nhất; lượt trên server vẫn tiếp tục." />}
        {triggerError && <Alert type="error" showIcon title={triggerError} />}
        {!initialized && !run ? <Spin aria-label="Đang tải tiến trình" /> : <SyncRunProgress run={run} compact />}
        {lastSuccessfulRun && <Text type="secondary">Lần hoàn tất gần nhất: {formatLastSyncedAt(lastSuccessfulRun.finishedAt)} · {scopeLabel(lastSuccessfulRun.scope)}</Text>}
        <Link to={run ? `/sync-runs?runId=${encodeURIComponent(run.id)}` : "/sync-runs"} onClick={() => setOpen(false)}>Xem lịch sử và chi tiết đồng bộ</Link>
      </Space>
    </div>}>
    <span className="sync-bell-control">
      <span role="status" aria-live="polite" aria-atomic="true" className="sync-sr-only">
        Đồng bộ: {active ? "đang chạy" : "không có lượt đang chạy"}; {errors} sự cố chưa phục hồi.
      </span>
    <Badge count={errors || (active ? 1 : 0)} size="small" color={errors ? "orange" : "blue"} offset={[-3, 4]}>
      <Button type="text" shape="circle" icon={<BellOutlined />} aria-label={`Tiến trình đồng bộ; ${active ? "đang chạy" : "không có lượt đang chạy"}; ${errors} sự cố chưa phục hồi`}
        aria-expanded={open} aria-controls="sync-progress-dropdown" aria-haspopup="true" style={{ minWidth: 44, height: 44, fontSize: 18 }} />
    </Badge>
    </span>
  </Dropdown>;
}
