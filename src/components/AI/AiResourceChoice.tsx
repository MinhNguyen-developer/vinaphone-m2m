import { Alert, Button, Card, Space, Tag, Typography } from 'antd';
import type { AiResolutionView, AiResourceSelection } from '../../api/ai.api';

interface Props {
  messageId: string;
  resolution: AiResolutionView;
  disabled: boolean;
  onChoose: (selection: AiResourceSelection) => unknown;
  onReenter: () => void;
}
export function AiResourceChoice({ messageId, resolution, disabled, onChoose, onReenter }: Props) {
  const selected = resolution.status === 'selected';
  const locked = disabled || selected;
  const resource = resolution.resource === 'groups' ? 'nhóm' : 'mã SIM';
  const selectedCandidate = resolution.candidates.find((candidate) => candidate.id === resolution.selectedId);
  return (
    <Card size="small" className="ai-resource-choice" title={selected ? 'Phạm vi đã chọn' : `Chọn ${resource} thực tế`}>
      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
        <Typography.Text>Đã yêu cầu: <strong>{resolution.requested}</strong></Typography.Text>
        {selectedCandidate ? <Tag color="success">Đã chọn: {selectedCandidate.label} · {selectedCandidate.simCount.toLocaleString('vi-VN')} SIM</Tag> : null}
        {resolution.notices.map((notice, index) => <Alert key={index} type="warning" showIcon title={notice} />)}
        {!selected ? <Typography.Text>Chỉ tiếp tục sau khi bạn chọn rõ {resource}; lựa chọn này chưa xác nhận thay đổi dữ liệu.</Typography.Text> : null}
        {resolution.candidates.map((candidate) => {
          const ambiguous = resolution.candidates.filter((other) => other.label === candidate.label).length > 1;
          return (
            <div className="ai-resource-candidate" key={candidate.id}>
              <div>
                <Typography.Text strong>{candidate.label}</Typography.Text>
                <Typography.Text> · {candidate.simCount.toLocaleString('vi-VN')} SIM</Typography.Text>
                {ambiguous ? <Typography.Text type="secondary" className="ai-resource-id">UUID: {candidate.id}</Typography.Text> : null}
              </div>
              <Button disabled={locked} aria-label={`Chọn ${resource} ${candidate.label}${ambiguous ? ` (${candidate.id})` : ''}`}
                onClick={() => { if (!locked) onChoose({ sourceMessageId: messageId, resolutionId: resolution.id, candidateId: candidate.id }); }}>
                Chọn
              </Button>
            </div>
          );
        })}
        <Button disabled={locked} onClick={() => { if (!locked) onReenter(); }}>Giữ tên yêu cầu và nhập lại</Button>
      </Space>
    </Card>
  );
}
