import { Alert, Empty, Progress, Space, Steps, Tag, Typography } from "antd";
import type { SyncRunView } from "../../api/sync-runs.api";
import { formatSyncDate, ISSUE_LABELS, isSyncActive, RUN_COLORS, RUN_LABELS, scopeLabel, STEP_LABELS, STEP_STATE_LABELS } from "../../utils/syncRuns";

const { Text } = Typography;

export function SyncRunProgress({ run, compact = false }: { run: SyncRunView | null; compact?: boolean }) {
  if (!run) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có lượt đồng bộ." />;
  const outstanding = run.issues.filter(issue => issue.status !== "recovered");
  const recovered = run.issues.filter(issue => issue.status === "recovered");
  const visibleIssues = [...outstanding.slice(-6), ...recovered.slice(-2)];
  return <Space orientation="vertical" size={12} style={{ width: "100%", minWidth: 0, overflowWrap: "anywhere" }}>
    <Space wrap><Tag color={RUN_COLORS[run.status]}>{RUN_LABELS[run.status]}</Tag><Text>{scopeLabel(run.scope)}</Text><Text type="secondary">Tháng {run.month}</Text></Space>
    <Progress percent={Math.max(0, Math.min(100, Math.round(run.progressPercent)))} status={isSyncActive(run) ? "active" : run.status === "completed" ? "success" : "exception"}
      aria-label={`Tiến trình đồng bộ ${Math.round(run.progressPercent)} phần trăm`} />
    <Text>Đã xử lý {run.processed} · Đã lưu {run.saved} · Lỗi {run.failed} · Bỏ qua {run.skipped}</Text>
    <Text type="secondary">Bắt đầu: {formatSyncDate(run.startedAt || run.createdAt)}{run.finishedAt ? ` · Kết thúc: ${formatSyncDate(run.finishedAt)}` : ""}</Text>
    {visibleIssues.map(issue => <Alert key={issue.id} showIcon type={issue.status === "recovered" ? "success" : issue.status === "retrying" ? "warning" : "error"}
      role={issue.status === "recovered" ? "status" : "alert"}
      title={`${STEP_LABELS[issue.stepId]} · ${ISSUE_LABELS[issue.status]} · Lần ${issue.attempt}/${issue.maxAttempts}`}
      description={<><div>{issue.operation} · {issue.target.key}{issue.target.page != null ? ` · Trang ${issue.target.page}` : ""}</div><div>{issue.message}</div>{issue.retryAt && issue.status === "retrying" ? <div>Thử lại lúc {formatSyncDate(issue.retryAt)}</div> : null}</>} />)}
    {run.issueCount > visibleIssues.length && <Text type="secondary">Có {run.issueCount} sự cố trong lượt này. Xem chi tiết lịch sử để lọc và phân trang đầy đủ.</Text>}
    <Steps orientation="vertical" size="small" current={Math.max(0, run.steps.findIndex(step => step.state === "running"))}
      items={run.steps.map(step => ({
        title: <Space wrap size={4}><span>{step.title}</span><Text type={step.state === "failed" || step.state === "partial" ? "danger" : "secondary"}>· {STEP_STATE_LABELS[step.state]}</Text></Space>,
        status: step.state === "running" ? "process" : step.state === "completed" ? "finish" : step.state === "failed" || step.state === "partial" ? "error" : "wait",
        content: <Space orientation="vertical" size={2} style={{ width: "100%", paddingBottom: 8 }}>
          <Text type="secondary">{step.progress || STEP_STATE_LABELS[step.state]}</Text>
          <Text type="secondary">Xử lý {step.processed}{step.total !== null ? `/${step.total}` : ""} · Lưu {step.saved} · Lỗi {step.failed} · Bỏ qua {step.skipped}</Text>
          {!compact && <Text type="secondary">{formatSyncDate(step.startedAt)} → {formatSyncDate(step.finishedAt)}</Text>}
        </Space>,
      }))} />
  </Space>;
}
