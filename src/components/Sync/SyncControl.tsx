import { useEffect, useState } from "react";
import { Alert, Button, Checkbox, Dropdown, Form, Modal, Radio, Select, Space, Spin, Tag, Typography } from "antd";
import { DownOutlined, SyncOutlined } from "@ant-design/icons";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { simsApi } from "../../api/sims.api";
import type { SyncJob } from "../../api/sync-runs.api";
import { useSyncRuns } from "../../hooks/useSyncRuns";
import { createSyncInput, JOB_LABELS, resolveSyncJobs, SYNC_JOBS } from "../../utils/syncRuns";

const { Text } = Typography;

function SimScopePicker({ value, onChange, disabled }: { value: string[]; onChange: (value: string[]) => void; disabled: boolean }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  const { data, fetchNextPage, hasNextPage, isFetching, isError, refetch } = useInfiniteQuery({
    queryKey: ["sync-sim-picker", query],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => simsApi.getList({ page: pageParam, pageSize: 20, search: query || undefined }),
    getNextPageParam: last => last.page * last.pageSize < last.total ? last.page + 1 : undefined,
    staleTime: 30_000,
  });
  const options = [...new Map((data?.pages.flatMap(page => page.data) ?? []).map(sim => [sim.phoneNumber || sim.imsi || sim.internalImsi, sim])).values()]
    .filter(sim => sim.phoneNumber || sim.imsi || sim.internalImsi)
    .map(sim => ({ value: sim.phoneNumber || sim.imsi || sim.internalImsi!, label: `${sim.phoneNumber || "Chưa có SĐT"} · IMSI ${sim.imsi || "—"}${sim.internalImsi ? ` · Nội bộ ${sim.internalImsi}` : ""}` }));
  return <>
    <Select mode="tags" id="sync-sim-identifiers" aria-label="SĐT hoặc IMSI cần đồng bộ" value={value} onChange={onChange}
      disabled={disabled} showSearch={{ onSearch: setSearch, filterOption: false }}
      options={options} loading={isFetching} maxCount={100} tokenSeparators={[",", ";", "\n"]}
      placeholder="Tìm local hoặc nhập SĐT/IMSI rồi Enter" style={{ width: "100%" }}
      onPopupScroll={event => { const node = event.currentTarget; if (node.scrollTop + node.clientHeight >= node.scrollHeight - 32 && hasNextPage && !isFetching) void fetchNextPage(); }}
      popupRender={menu => <>{menu}{hasNextPage && <Button block type="text" loading={isFetching} onClick={() => void fetchNextPage()}>Tải thêm SIM</Button>}</>}
      notFoundContent={isFetching ? <Spin size="small" /> : "Nhập định danh rồi Enter để thêm trực tiếp"}
    />
    {isError && <Alert type="warning" showIcon title="Không tải được SIM local. Bạn vẫn có thể nhập định danh trực tiếp." action={<Button size="small" onClick={() => void refetch()}>Tải lại</Button>} />}
  </>;
}

export function SyncControl() {
  const { start, busy, connected, initialized, triggerError } = useSyncRuns();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [jobs, setJobs] = useState<SyncJob[]>([...SYNC_JOBS]);
  const [mode, setMode] = useState<"all" | "selected">("all");
  const [identifiers, setIdentifiers] = useState<string[]>([]);
  const [validation, setValidation] = useState<string>();
  const planned = resolveSyncJobs(jobs);
  const dependencies = planned.filter(job => !jobs.includes(job));
  const disabled = busy || !initialized || !connected;
  const openCustom = () => { setJobs([...SYNC_JOBS]); setMode("all"); setIdentifiers([]); setValidation(undefined); setOpen(true); };
  const submit = async () => {
    try {
      const input = createSyncInput(jobs, mode, identifiers);
      setValidation(undefined);
      await start.mutateAsync(input);
      setOpen(false);
    } catch (error) {
      if (error instanceof Error && !start.isError) setValidation(error.message.startsWith("Chọn") || error.message.includes("100") ? error.message : undefined);
    }
  };
  return <>
    <Space.Compact className="sync-control" aria-label="Điều khiển đồng bộ">
      <Button type="primary" icon={<SyncOutlined spin={busy} />} disabled={disabled} loading={start.isPending}
        title={busy ? "Một lượt đồng bộ đang chạy" : !connected ? "Đang kết nối tiến trình đồng bộ" : "Đồng bộ tất cả tác vụ và tất cả SIM"}
        onClick={() => start.mutate(createSyncInput())} style={{ height: 44 }}>Đồng bộ</Button>
      <Dropdown trigger={["click"]} menu={{ items: [{ key: "custom", label: "Đồng bộ tùy chọn", disabled }, { key: "history", label: "Lịch sử đồng bộ" }], onClick: ({key}) => key === "custom" ? openCustom() : navigate("/sync-runs") }}>
        <Button type="primary" icon={<DownOutlined />} aria-label="Tùy chọn đồng bộ" style={{ height: 44, minWidth: 36 }} />
      </Dropdown>
    </Space.Compact>
    <Modal title="Đồng bộ tùy chọn" open={open} onCancel={() => setOpen(false)} width={620}
      onOk={() => void submit()} okText="Bắt đầu đồng bộ" cancelText="Đóng" confirmLoading={start.isPending}
      okButtonProps={{ disabled }} destroyOnHidden>
      <Form layout="vertical" style={{ marginTop: 16 }}>
        <Form.Item label="Tác vụ" required>
          <Space orientation="vertical">
            {SYNC_JOBS.map(job => {
              const required = (job === "ratingPlans" && planned.includes("sims")) || (job === "sims" && jobs.includes("monthlyUsage"));
              return <Checkbox key={job} checked={planned.includes(job)} disabled={busy || required}
                onChange={event => setJobs(current => event.target.checked ? [...current, job] : current.filter(item => item !== job))}>
                {JOB_LABELS[job]} {required ? <Text type="secondary">(phụ thuộc bắt buộc)</Text> : null}
              </Checkbox>;
            })}
          </Space>
        </Form.Item>
        {dependencies.length > 0 && <Alert type="info" showIcon title={`Tự thêm phụ thuộc: ${dependencies.map(job => JOB_LABELS[job]).join(", ")}`} style={{ marginBottom: 16 }} />}
        <Form.Item label="Phạm vi SIM" required>
          <Radio.Group value={mode} onChange={event => setMode(event.target.value)} disabled={busy}>
            <Space wrap><Radio value="all">Tất cả SIM</Radio><Radio value="selected">SIM được chọn</Radio></Space>
          </Radio.Group>
        </Form.Item>
        {mode === "selected" && <Form.Item label={`SĐT / IMSI (${identifiers.length}/100)`} htmlFor="sync-sim-identifiers"
          help="Nhập SĐT 0xxx/84xxx, IMSI đầy đủ hoặc IMSI nội bộ có trong local. Mỗi định danh phải khớp chính xác. Tối đa 100 định danh duy nhất.">
          <SimScopePicker value={identifiers} onChange={value => { setIdentifiers(value); setValidation(undefined); }} disabled={busy} />
        </Form.Item>}
        <Alert type="info" showIcon title="Phạm vi SIM áp dụng cho dữ liệu SIM và dung lượng."
          description="Danh mục gói cước/nhóm thuê bao luôn đồng bộ toàn tài khoản khi được chọn. Dung lượng cần làm mới SIM/SOG; SIM chủ liên quan có thể được bổ sung làm ngữ cảnh. Các bước chạy tuần tự; đóng cửa sổ không dừng lượt đã bắt đầu." />
        <div style={{ marginTop: 12 }}><Text strong>Kế hoạch: </Text>{planned.map(job => <Tag key={job}>{JOB_LABELS[job]}</Tag>)}</div>
        {(validation || triggerError) && <Alert role="alert" type="error" showIcon title={validation || triggerError} style={{ marginTop: 12 }} />}
      </Form>
    </Modal>
  </>;
}
