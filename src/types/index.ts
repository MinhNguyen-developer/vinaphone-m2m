// ===== DASHBOARD =====
export interface DashboardOverview {
  totalSims: number;
  newSims: number;
  needConfirmationSims: number;
  confirmedSims: number;
  simsWithAlert: number;
}

export const SimStatusAction = {
  CONFIRM: 'confirm',
  RESET: 'reset',
  CANCEL: 'cancel',
  LOCK: 'lock',
  PENDING_CANCEL: 'pending_cancel',
  PENDING_LOCK: 'pending_lock',
  PENDING_REVOKE: 'pending_revoke',
} as const;
export type SimStatusAction = (typeof SimStatusAction)[keyof typeof SimStatusAction];

export interface SimGroupByRatingPlan {
  ratingPlanId: number | null;
  ratingPlanName: string | null;
  _count: { _all: number };
  _sum: { usedMB: number | null };
}

// ===== STATUS =====
export const SimStatus = {
  NEW: 1,
  ACTIVE: 2,
  CONFIRMED: 3,
  CANCELLED: 4,
  LOCKED: 5,
  PENDING_CANCEL: 6,
  REVOKED: 7,
  PENDING_LOCK: 8,
} as const;
export type SimStatus = (typeof SimStatus)[keyof typeof SimStatus];

export const VinaphoneSimStatus = {
  ACTIVE: 2,
  ONE_WAY_LOCKED: 3,
  TWO_WAY_LOCKED: 4,
  CANCELLED: 5,
} as const;
export type VinaphoneSimStatus =
  (typeof VinaphoneSimStatus)[keyof typeof VinaphoneSimStatus];

// ===== CORE INTERFACES =====

export interface ProductGroup {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
}

export interface UsageHistory {
  month: string; // format: 'YYYY-MM'
  usedMB: number;
}

export interface AlertConfig {
  id: string;
  simId?: string; // if set on a single SIM
  groupId?: string; // if set on a group
  productCode?: string; // if set on a product code
  ratingPlanId?: number; // if set on a rating plan
  simCodeLabel?: string | null; // if set on a sim code
  thresholdMB: number;
  label: string;
  /** 1 = Mới (active), 2 = Đã kiểm tra */
  status: number;
}

export interface QueryAlertParams {
  label?: string;
  /** 1 = Mới, 2 = Đã kiểm tra */
  status?: number;
  page?: number;
  pageSize?: number;
}

export interface QueryTriggeredParams {
  groupId?: string;
  simCodeLabel?: string;
  alertLabel?: string;
  sort?: string;
}

export interface BulkCheckResult {
  phoneNumber: string;
  usedMB: number;
  alertLabel: string;
  thresholdMB: number;
  groupNames: string[];
}

export interface BulkCheckResponse {
  checked: number;
  notFound: number;
  notFoundPhones: string[];
  results: BulkCheckResult[];
}

export interface BulkCheckStatusResponse {
  checked: number;
  requested: number;
}

export interface MonthlyDataUsage {
  id: string;
  month: string;
  msisdn: string;
  smsNoiMangUsed: number | null;
  smsNgoaiMangUsed: number | null;
  dataUsedMB: number | null;
  smsQuocTeUsed: number | null;
  totalData: number | null;
  totalSmsNoiMang: number | null;
  totalSmsNgoaiMang: number | null;
  totalSmsQuocTe: number | null;
}

export interface SimGroup {
  simId: string;
  groupId: string;
  group?: Group;
  sim?: SimCard;
}
export interface Group {
  // Nhóm thiết bị
  id: string;
  name: string;
  description: string | null;
  createdAt: Date;
}
export interface SimBasic {
  id: string;
  phoneNumber: string;
  ratingPlanName: string | null;
  productCode: string;
  status: SimStatus;
  usedMB: number;
  firstUsedAt: string | null;
}

export interface SimCard {
  id: string;
  phoneNumber: string;
  imsi?: string;
  internalImsi?: string | null;
  iccid?: string | null;
  contractCode?: string;
  contractDate?: string | null;
  activatedDate?: string | null;
  contractInfo?: string | null;
  systemStatus?: string;
  connectionStatus?: string | null;
  masterSimCode?: string;
  productCode: string;
  /** ratingPlanName from Vinaphone */
  ratingPlanName?: string;
  ratingPlanId?: number | null;
  groupIds: string[] | undefined;
  /** groupName from Vinaphone */
  groupName?: string | null;
  status: SimStatus;
  /** Numeric status from Vinaphone. */
  vinaphoneStatus?: VinaphoneSimStatus | null;
  usedMB: number;
  customerName?: string;
  customerCode?: string;
  apnName?: string | null;
  apnId?: number | null;
  ip?: string | null;
  provinceCode?: string | null;
  imei?: string | null;
  simType?: number;
  serviceType?: number | null;
  firstUsedAt?: string;
  vinaphoneActivatedAt?: string;
  confirmedAt?: string;
  createdAt: string;
  note?: string;
  // ── SOG (nhóm gói cước Vinaphone) ─────────────────────────────────
  /** ID nhóm từ trường sog */
  sogGroupId?: string | null;
  /** Tên gói cước của nhóm */
  sogGroupName?: string | null;
  /** Mã gói (ma_goi) */
  sogMaGoi?: string | null;
  /** true = chủ nhóm, false = thành viên, null/undefined = không có sog */
  sogIsOwner?: boolean | null;
  usageHistory?: UsageHistory[];
  alerts?: AlertConfig[];
  monthlyDataUsages?: MonthlyDataUsage[];
  simGroups?: Partial<SimGroup>[];
  simCode?: { id: string; code: string } | null;
  simCodeLabel?: string | null;
}

export interface SimGroupMember {
  id: string;
  groupId: string;
  msisdn: string;
  ratingPlanName?: string | null;
  status?: number | null;
  syncedAt?: string | null;
}

export interface MasterSim {
  id: string;
  groupId: string;
  msisdn: string;
  ratingPlanName?: string | null;
  status?: number | null;
  syncedAt?: string | null;
}

// ===== API REQUEST / RESPONSE TYPES =====

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SimListParams {
  page?: number;
  pageSize?: number;
  // quickSearch fields (synced with URL)
  msisdn?: string;
  imsi?: string;
  internalImsi?: string;
  ratingPlanId?: number;
  ratingPlanType?: string;
  contractCode?: string;
  contractor?: string;
  status?: number;
  vinaphoneStatus?: number;
  simGroupId?: number;
  customer?: string;
  dateFrom?: string;
  dateTo?: string;
  apnId?: number;
  simType?: number;
  provinceCode?: string;
  sort?: string;
  // legacy / local-only
  productCode?: string;
  masterSimCode?: string;
  search?: string;
  systemStatus?: string;
  groupId?: string | string[];
  simCode?: string | string[];
}

export interface QueryPaginatedparams {
  page?: number;
  pageSize?: number;
}

export interface QueryGroupMembersParams extends QueryPaginatedparams {
  msisdn?: string;
  internalImsi?: string;
  sort?: string;
}

export interface QueryGroupDevicesParams extends QueryPaginatedparams {
  search?: string;
  sort?: string;
}

export interface QueryMasterSimParams extends QueryPaginatedparams {
  month?: string;
  search?: string;
  msisdn?: string;
  imsi?: string;
  contractCode?: string;
  ratingPlanId?: number;
  groupName?: string;
  sort?: string;
  groupId?: string;
}

export interface UsageHistoryParams {
  fromMonth?: string;
  toMonth?: string;
}

export interface SimUsageHistoryResponse {
  phoneNumber: string;
  imsi?: string;
  history: MonthlyDataUsage[];
}

export type MasterSimWithRemaining = MasterSim;

export interface GroupWithCount extends ProductGroup {
  simCount: number;
  totalUsedMB: number;
}

export interface TriggeredAlert {
  sim: SimCard;
  alert: AlertConfig;
  checked: boolean;
  triggeredAt?: string | null;
}

export interface TriggeredAlertsResponse {
  data: TriggeredAlert[];
  total: number;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  expires_in: number;
  expires_at: string;
}

/** @deprecated - kept for internal store types only */
export interface SimStore {
  sims: SimCard[];
  groups: ProductGroup[];
  masterSims: MasterSim[];
  alerts: AlertConfig[];
}

export interface RatingPlanListParams {
  page?: number;
  pageSize?: number;
  search?: string;
}

export interface RatingPlan {
  id: string;
  ratingPlanId: number;
  code: string;
  name: string;
}

export interface GroupSimListParams {
  page?: number;
  pageSize?: number;
  search?: string;
}

export interface GroupSim {
  id: string;
  groupId: number;
  name: string;
  groupKey: string;
}
