import React from "react";
import { Tag } from "antd";
import { SimStatus } from "../../types";
import { SIM_OPERATIONAL, SIM_PENDING_CONFIRMATION } from "../../utils/constants";

interface Props {
  status: SimStatus;
}

const statusConfig: Record<SimStatus, { color: string; label: string; icon?: React.ReactNode }> = {
  [SimStatus.NEW]: { color: "default", label: "🆕 Mới" },
  [SimStatus.ACTIVE]: SIM_PENDING_CONFIRMATION,
  [SimStatus.CONFIRMED]: SIM_OPERATIONAL,
  [SimStatus.CANCELLED]: { color: "error", label: "❌ Đã hủy" },
  [SimStatus.LOCKED]: { color: "warning", label: "⛔ Đã khoá" },
  [SimStatus.PENDING_CANCEL]: { color: "orange", label: "⏳ Chờ huỷ" },
  [SimStatus.REVOKED]: { color: "red", label: "🛑 Đã thu hồi" },
  [SimStatus.PENDING_LOCK]: { color: "yellow", label: "⏳ Chờ khoá" },
};

const SimStatusBadge: React.FC<Props> = ({ status }) => {
  const cfg = statusConfig[status];
  return <Tag color={cfg?.color ?? "default"} icon={cfg?.icon}>{cfg?.label ?? status}</Tag>;
};

export default SimStatusBadge;
