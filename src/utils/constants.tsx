import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  LockOutlined,
  RollbackOutlined,
  StopOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import { SimStatus, type VinaphoneSimStatus } from "../types/index";

type StatusOption = {
  value: SimStatus;
  label: string;
  color: string;
  icon: React.ReactNode;
};

export const SIM_PENDING_CONFIRMATION = {
  value: SimStatus.ACTIVE,
  label: "Chờ xác nhận",
  color: "#faad14",
  icon: <ClockCircleOutlined />,
} satisfies StatusOption;

export const SIM_OPERATIONAL = {
  value: SimStatus.CONFIRMED,
  label: "Đang hoạt động",
  color: "#52c41a",
  icon: <CheckCircleOutlined />,
} satisfies StatusOption;

export const VIN_STATUS_OPTIONS: StatusOption[] = [
  {
    value: 1,
    label: "Mới",
    color: "#1890ff",
    icon: <ExclamationCircleOutlined />,
  },
  SIM_PENDING_CONFIRMATION,
  SIM_OPERATIONAL,
  {
    value: 8,
    label: "Chờ khoá",
    color: "#d9d9d9",
    icon: <ClockCircleOutlined />,
  },
  {
    value: 5,
    label: "Đã khoá",
    color: "#fa8c16",
    icon: <LockOutlined />,
  },
  {
    value: 6,
    label: "Chờ huỷ",
    color: "#ff7a45",
    icon: <ClockCircleOutlined />,
  },
  {
    value: 4,
    label: "Đã hủy",
    color: "#ff4d4f",
    icon: <StopOutlined />,
  },
  {
    value: 7,
    label: "Chờ thu hồi",
    color: "#d9d9d9",
    icon: <RollbackOutlined />,
  },
];

type VinaphoneStatusOption = {
  value: VinaphoneSimStatus;
  label: string;
  color: string;
  icon: React.ReactNode;
};

export const VINAPHONE_SIM_STATUS_OPTIONS: VinaphoneStatusOption[] = [
  {
    value: 2,
    label: "Đang hoạt động",
    color: "#52c41a",
    icon: <SyncOutlined />,
  },
  {
    value: 3,
    label: "Khoá 1 chiều",
    color: "#faad14",
    icon: <LockOutlined />,
  },
  {
    value: 4,
    label: "Khoá 2 chiều",
    color: "#fa8c16",
    icon: <LockOutlined />,
  },
  {
    value: 5,
    label: "Đã hủy",
    color: "#ff4d4f",
    icon: <StopOutlined />,
  },
];
