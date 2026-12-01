import { useState } from "react";
import { Alert, Button, Card, DatePicker, Descriptions, Drawer, Empty, Modal, Select, Space, Spin, Table, Tag, Typography } from "antd";
import { ReloadOutlined } from "@ant-design/icons";
import { useSearchParams } from "react-router-dom";
import type { ColumnsType } from "antd/es/table";
import type { RetryPlan, SyncIssueView, SyncIssuesParams, SyncJob, SyncRunView, SyncRunsParams, SyncStepId } from "../api/sync-runs.api";
import { useSyncRunDetail, useSyncRunIssues, useSyncRunList, useSyncRuns } from "../hooks/useSyncRuns";
import { SyncRunProgress } from "../components/Sync/SyncRunProgress";
import { formatSyncDate, formatSyncDuration, getSyncDateRange, resolveSyncJobs, ISSUE_LABELS, isSyncActive, JOB_LABELS, RUN_COLORS, RUN_LABELS, scopeLabel, STEP_LABELS } from "../utils/syncRuns";

const { Title, Text } = Typography;
const SOURCE_LABELS = { manual: "Thủ công", cron: "Theo lịch", retry: "Thử lại" };
const statusOptions = Object.entries(RUN_LABELS).map(([value, label]) => ({ value, label }));
const sourceOptions = Object.entries(SOURCE_LABELS).map(([value, label]) => ({ value, label }));
const jobOptions = Object.entries(JOB_LABELS).map(([value, label]) => ({ value, label }));
const issueOptions = Object.entries(ISSUE_LABELS).map(([value, label]) => ({ value, label }));

export default function SyncHistory() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get("runId");
  const [params, setParams] = useState<SyncRunsParams>({ page: 1, pageSize: 20 });
  const [issueParams, setIssueParams] = useState<SyncIssuesParams>({ page: 1, pageSize: 20 });
  const [retryPlan, setRetryPlan] = useState<RetryPlan>();
  const [retryRunId, setRetryRunId] = useState<string>();
  const [retryError, setRetryError] = useState<string>();
  const [checkingRetry, setCheckingRetry] = useState(false);
  const [retryPage, setRetryPage] = useState({ runId: selectedId, page: 1 });
  const childPage = retryPage.runId === selectedId ? retryPage.page : 1;
  const { run: latest, busy, connected, retry } = useSyncRuns();
  const list = useSyncRunList(params);
  const childRetries = useSyncRunList({ retryOfRunId: selectedId ?? undefined, page: childPage, pageSize: 20 }, !!selectedId);
  const detail = useSyncRunDetail(selectedId);
  const issues = useSyncRunIssues(selectedId, issueParams);
  const run = detail.data?.id === selectedId ? detail.data : latest?.id === selectedId ? latest : null;
  const updateFilter = (value: Partial<SyncRunsParams>) => setParams(current => ({ ...current, ...value, page: 1 }));
  const openRun = (id: string) => { setIssueParams({ page: 1, pageSize: 20 }); setSearchParams({ runId: id }); };
  const openRetry = async () => {
    setCheckingRetry(true);
    setRetryError(undefined);
    try {
      const result = await detail.refetch();
      const current = result.data;
      if (!current || result.isError || !current.retryPlan) { setRetryError("Không tải được kế hoạch thử lại. Vui lòng tải lại chi tiết."); return; }
      setRetryPlan(current.retryPlan);
      setRetryRunId(current.id);
    } finally { setCheckingRetry(false); }
  };
  const confirmRetry = async () => {
    if (!retryRunId || !retryPlan?.canRetry || busy || !connected) return;
    try {
      const result = await retry.mutateAsync(retryRunId);
      setRetryPlan(undefined);
      setRetryRunId(undefined);
      openRun(result.runId);
    } catch { setRetryError("Không thể bắt đầu thử lại. Kiểm tra tiến trình tài khoản rồi thử lại."); }
  };

  const columns: ColumnsType<SyncRunView> = [
    { title: "Thời điểm (GMT+7)", key: "time", width: 220, render: (_, item) => <Space orientation="vertical" size={2}>
      <Button type="link" style={{ padding: 0, height: "auto", whiteSpace: "normal", textAlign: "left" }} onClick={() => openRun(item.id)}>{formatSyncDate(item.startedAt || item.createdAt)}</Button>
      <Text type="secondary">Kết thúc: {formatSyncDate(item.finishedAt)}</Text><Text type="secondary">{formatSyncDuration(item)}</Text>
    </Space> },
    { title: "Tác vụ / Phạm vi", key: "jobs", width: 220, render: (_, item) => <Space orientation="vertical" size={4}>
      <div>{item.jobs.map(job => <Tag key={job}>{JOB_LABELS[job]}</Tag>)}</div><Text>{scopeLabel(item.scope)}</Text>
      <Text type="secondary">{SOURCE_LABELS[item.source]} · Tháng {item.month}</Text>
    </Space> },
    { title: "Trạng thái", key: "status", width: 190, render: (_, item) => <Space orientation="vertical" size={4}>
      <Tag color={RUN_COLORS[item.status]}>{RUN_LABELS[item.status]}</Tag>
      {item.steps.find(step => step.state === "running")?.title}
    </Space> },
    { title: "Kết quả", key: "counters", width: 170, render: (_, item) => <Space orientation="vertical" size={2}>
      <Text>Xử lý {item.processed} · Lưu {item.saved}</Text><Text>Lỗi {item.failed} · Bỏ qua {item.skipped}</Text><Text type="secondary">{item.issueCount} sự cố</Text>
    </Space> },
    { title: "Mã lượt / Liên kết", key: "id", width: 230, render: (_, item) => <Space orientation="vertical" size={4}>
      <Text copyable={{ text: item.id }} style={{ fontSize: 12, overflowWrap: "anywhere" }}>{item.id}</Text>
      <Button size="small" onClick={() => openRun(item.id)}>Xem chi tiết</Button>
      {item.retryOfRunId && <Button type="link" size="small" style={{ padding: 0 }} onClick={() => openRun(item.retryOfRunId!)}>Xem lượt gốc</Button>}
    </Space> },
  ];
  const issueColumns: ColumnsType<SyncIssueView> = [
    { title: "Bước / Đơn vị", key: "target", width: 230, render: (_, issue) => <Space orientation="vertical" size={2}>
      <Text strong>{STEP_LABELS[issue.stepId]}</Text><Text>{issue.operation}</Text>
      <Text style={{ overflowWrap: "anywhere" }}>{issue.target.key}{issue.target.page != null ? ` · Trang ${issue.target.page}` : ""}</Text>
      {issue.target.msisdns?.length ? <Text>{issue.target.msisdns.join(", ")}</Text> : null}
      {issue.target.identifiers?.length ? <Text>{issue.target.identifiers.join(", ")}</Text> : null}
    </Space> },
    { title: "Sự cố", key: "message", width: 300, render: (_, issue) => <Space orientation="vertical" size={4}>
      <Tag color={issue.status === "recovered" ? "success" : issue.status === "retrying" ? "warning" : "error"}>{ISSUE_LABELS[issue.status]}</Tag>
      <Text>{issue.message}</Text><Text type="secondary">{issue.code}{issue.httpStatus ? ` · HTTP ${issue.httpStatus}` : ""} · Lần {issue.attempt}/{issue.maxAttempts}</Text>
    </Space> },
    { title: "Thời điểm (GMT+7)", key: "date", width: 220, render: (_, issue) => <Space orientation="vertical" size={2}>
      <Text>Đầu: {formatSyncDate(issue.firstOccurredAt)}</Text><Text>Gần nhất: {formatSyncDate(issue.lastOccurredAt)}</Text>
      {issue.retryAt && issue.status === "retrying" && <Text>Thử lại: {formatSyncDate(issue.retryAt)}</Text>}
      {issue.resolvedAt && <Text>Phục hồi: {formatSyncDate(issue.resolvedAt)}</Text>}
    </Space> },
  ];
  return <Space orientation="vertical" size={16} style={{ width: "100%", minWidth: 0 }}>
    <Title level={3}>Lịch sử đồng bộ</Title>
    <Text type="secondary">Các lượt đồng bộ từ khi bật tính năng. Thời gian theo Asia/Ho_Chi_Minh. Lượt đã lưu vẫn còn sau khi tải lại trang.</Text>
    <Card>
      <div className="sync-history-filters">
        <label>Trạng thái<Select allowClear aria-label="Lọc trạng thái lượt đồng bộ" placeholder="Tất cả trạng thái" options={statusOptions} value={params.status} onChange={status => updateFilter({ status })} /></label>
        <label>Nguồn<Select allowClear aria-label="Lọc nguồn đồng bộ" placeholder="Tất cả nguồn" options={sourceOptions} value={params.source} onChange={source => updateFilter({ source })} /></label>
        <label>Tác vụ<Select allowClear aria-label="Lọc tác vụ đồng bộ" placeholder="Tất cả tác vụ" options={jobOptions} value={params.job} onChange={(job: SyncJob) => updateFilter({ job })} /></label>
        <label>Ngày chạy (GMT+7)<DatePicker.RangePicker aria-label="Khoảng ngày chạy" placeholder={["Ngày bắt đầu", "Ngày kết thúc"]} format="DD/MM/YYYY" onChange={dates => updateFilter(getSyncDateRange(dates?.[0]?.format("YYYY-MM-DD"), dates?.[1]?.format("YYYY-MM-DD")))} /></label>
        <Button icon={<ReloadOutlined />} onClick={() => void list.refetch()} loading={list.isFetching}>Tải lại</Button>
      </div>
    </Card>
    {list.isError && <Alert type="error" showIcon title="Không tải được lịch sử đồng bộ." action={<Button onClick={() => void list.refetch()}>Thử lại</Button>} />}
    <Card><Table rowKey="id" size="small" columns={columns} dataSource={list.data?.data ?? []} loading={list.isLoading} scroll={{ x: 1050 }}
      locale={{ emptyText: <Empty description="Chưa có lượt phù hợp với bộ lọc." /> }}
      pagination={{ current: params.page, pageSize: params.pageSize, total: list.data?.total, showSizeChanger: true, pageSizeOptions: [20, 50, 100],
        onChange: (page, pageSize) => setParams(current => ({ ...current, page, pageSize })) }} /></Card>
    <Drawer title="Chi tiết lượt đồng bộ" open={!!selectedId} onClose={() => setSearchParams({})} size="large" width="min(880px, 100vw)" destroyOnHidden>
      {detail.isLoading && !run ? <Spin aria-label="Đang tải chi tiết lượt" /> : null}
      {detail.isError && <Alert type="error" showIcon title="Không tải được chi tiết lượt đồng bộ." action={<Button onClick={() => void detail.refetch()}>Tải lại</Button>} />}
      {run && <Space orientation="vertical" size={20} style={{ width: "100%", minWidth: 0 }}>
        <Descriptions column={1} size="small" bordered items={[
          { key: "id", label: "Mã lượt", children: <Text copyable={{ text: run.id }} style={{ overflowWrap: "anywhere" }}>{run.id}</Text> },
          { key: "source", label: "Nguồn", children: SOURCE_LABELS[run.source] },
          { key: "jobs", label: "Tác vụ", children: run.jobs.map(job => JOB_LABELS[job]).join(", ") },
          { key: "time", label: "Thời gian chạy", children: formatSyncDuration(run) },
          ...(run.scope.identifiers?.length ? [{ key: "scope", label: "Định danh", children: <Text style={{ overflowWrap: "anywhere" }}>{run.scope.identifiers.join(", ")}</Text> }] : []),
          ...(run.retryOfRunId ? [{ key: "parent", label: "Lượt gốc", children: <Button type="link" onClick={() => openRun(run.retryOfRunId!)}>Xem lượt gốc</Button> }] : []),
        ]} />
        <Title level={4} style={{ margin: 0 }}>Lượt thử lại từ lượt này ({childRetries.data?.total ?? 0})</Title>
        {childRetries.isError && <Alert type="error" showIcon title="Không tải được các lượt thử lại."
          action={<Button onClick={() => void childRetries.refetch()}>Tải lại</Button>} />}
        <Table rowKey="id" size="small" columns={[columns[0], columns[2], columns[4]]} dataSource={childRetries.data?.data ?? []}
          loading={childRetries.isFetching} scroll={{ x: 640 }} locale={{ emptyText: "Chưa có lượt thử lại từ lượt này." }}
          pagination={{ current: childPage, pageSize: 20, total: childRetries.data?.total, showSizeChanger: false,
            onChange: page => setRetryPage({ runId: selectedId, page }) }} />
        {!connected && <Alert type="warning" showIcon title="Đang kết nối lại tiến trình; dữ liệu hiện tại có thể chưa mới nhất." />}
        <SyncRunProgress run={run} />
        <div>
          <Button type="primary" icon={<ReloadOutlined />} loading={checkingRetry || retry.isPending} disabled={busy || isSyncActive(run) || !run.retryPlan?.canRetry || !connected}
            onClick={() => void openRetry()}>Thử lại phần lỗi</Button>
          {isSyncActive(run) || busy ? <div><Text type="secondary">Chờ lượt đang chạy hoàn tất trước khi thử lại.</Text></div> : null}
          {run.retryPlan?.blockedReasons.map((reason, index) => <div key={index}><Text type="secondary">{reason}</Text></div>)}
          {!isSyncActive(run) && run.retryPlan && !run.retryPlan.canRetry && !run.retryPlan.blockedReasons.length ? <div><Text type="secondary">Không còn phần lỗi phù hợp để thử lại.</Text></div> : null}
          {retryError && <Alert type="error" showIcon title={retryError} style={{ marginTop: 8 }} />}
        </div>
        <Title level={4} style={{ margin: 0 }}>Sự cố của lượt ({issues.data?.total ?? run.issueCount})</Title>
        <Space wrap>
          <Select aria-label="Lọc sự cố theo bước" allowClear placeholder="Tất cả bước" value={issueParams.stepId} style={{ minWidth: 190 }}
            options={run.steps.map(step => ({ value: step.id, label: STEP_LABELS[step.id] }))} onChange={(stepId: SyncStepId) => setIssueParams(current => ({ ...current, stepId, page: 1 }))} />
          <Select aria-label="Lọc trạng thái sự cố" allowClear placeholder="Tất cả trạng thái sự cố" value={issueParams.status} style={{ minWidth: 190 }} options={issueOptions}
            onChange={(status: SyncIssueView["status"]) => setIssueParams(current => ({ ...current, status, page: 1 }))} />
          <Button onClick={() => void issues.refetch()} loading={issues.isFetching}>Tải lại sự cố</Button>
        </Space>
        {issues.isError && <Alert type="error" showIcon title="Không tải được danh sách sự cố." />}
        <Table rowKey="id" size="small" columns={issueColumns} dataSource={issues.data?.data ?? []} loading={issues.isLoading} scroll={{ x: 750 }}
          pagination={{ current: issueParams.page, pageSize: issueParams.pageSize, total: issues.data?.total, showSizeChanger: true, pageSizeOptions: [20, 50, 100],
            onChange: (page, pageSize) => setIssueParams(current => ({ ...current, page, pageSize })) }} />
      </Space>}
    </Drawer>
    <Modal title="Xác nhận kế hoạch thử lại" open={!!retryPlan} onCancel={() => setRetryPlan(undefined)} onOk={() => void confirmRetry()}
      okText="Bắt đầu lượt thử lại" cancelText="Đóng" confirmLoading={retry.isPending} width={600} okButtonProps={{ disabled: busy || !retryPlan?.canRetry || !connected }}>
      {retryPlan && <Space orientation="vertical" size={12} style={{ width: "100%", marginTop: 16 }}>
        <Text>Tác vụ và phụ thuộc: {resolveSyncJobs(retryPlan.jobs).map(job => JOB_LABELS[job]).join(", ")}</Text>
        <Text>Phạm vi: {scopeLabel(retryPlan.scope)} · {retryPlan.targetCount} target · Tháng {retryPlan.month}</Text>
        {retryPlan.scope.identifiers?.length ? <Text style={{ overflowWrap: "anywhere" }}>{retryPlan.scope.identifiers.join(", ")}</Text> : null}
        {retryPlan.replaySteps.length ? <Alert type="warning" showIcon title="Kế hoạch có chạy lại toàn bước trong phạm vi gốc"
          description={retryPlan.replaySteps.map(step => STEP_LABELS[step]).join(", ")} /> : null}
        {retryPlan.reasons.map((reason, index) => <Text key={index}>{reason}</Text>)}
        {retryPlan.blockedReasons.map((reason, index) => <Alert key={index} type="error" showIcon title={reason} />)}
        <Text type="secondary">Lượt mới giữ liên kết tới lượt gốc. Kết quả và dữ liệu đã lưu của lượt gốc vẫn được giữ trong lịch sử.</Text>
        {retryError && <Alert type="error" showIcon title={retryError} />}
      </Space>}
    </Modal>
  </Space>;
}
