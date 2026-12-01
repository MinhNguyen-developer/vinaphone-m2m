import * as XLSX from "xlsx";
import type { SimCard } from "../types";
import { VIN_STATUS_OPTIONS, VINAPHONE_SIM_STATUS_OPTIONS } from "./constants";

export interface SimExportColumn { key: string; label: string }
export type SimExportRow = Record<string, string | number | null>;

export const SIM_EXPORT_COLUMNS: SimExportColumn[] = [
  { key: "phone", label: "Số điện thoại" },
  { key: "imsi", label: "IMSI" },
  { key: "internalImsi", label: "IMSI nội bộ" },
  { key: "groupName", label: "Nhóm thuê bao" },
  { key: "contract", label: "Mã hợp đồng" },
  { key: "ratingPlan", label: "Gói cước" },
  { key: "sogMembership", label: "Loại gói cước" },
  { key: "sogMembers", label: "Thuê bao thành viên" },
  { key: "usedMB", label: "Dung lượng" },
  { key: "activated", label: "Ngày kích hoạt nội bộ" },
  { key: "vinaphoneStatus", label: "Trạng thái VNPT" },
  { key: "note", label: "Ghi chú" },
  { key: "simCode", label: "Mã SIM" },
  { key: "status", label: "Trạng thái nội bộ" },
  { key: "simGroups", label: "Nhóm thiết bị" },
  { key: "vinaphoneActivatedAt", label: "Ngày kích hoạt VNPT" },
];
const allowedKeys = new Set(SIM_EXPORT_COLUMNS.map(({ key }) => key));

function simValue(sim: SimCard, key: string): string | number {
  switch (key) {
    case "phone": return sim.phoneNumber;
    case "imsi": return sim.imsi ?? "";
    case "internalImsi": return sim.internalImsi ?? "";
    case "groupName": return sim.groupName ?? "";
    case "contract": return sim.contractCode ?? "";
    case "ratingPlan": return sim.ratingPlanName ?? sim.productCode;
    case "sogMembership": return sim.sogIsOwner == null ? "" : sim.sogIsOwner ? "Chủ nhóm" : "Thành viên";
    case "sogMembers": return sim.sogGroupId && sim.sogIsOwner ? (sim.sogGroupName ?? sim.sogGroupId) : "";
    case "usedMB": return sim.usedMB;
    case "activated": return sim.activatedDate ?? sim.firstUsedAt ?? "";
    case "vinaphoneActivatedAt": return sim.vinaphoneActivatedAt ?? sim.activatedDate ?? "";
    case "vinaphoneStatus": return VINAPHONE_SIM_STATUS_OPTIONS.find(({ value }) => value === sim.vinaphoneStatus)?.label ?? sim.systemStatus ?? sim.vinaphoneStatus ?? "";
    case "note": return sim.note ?? "";
    case "status": return VIN_STATUS_OPTIONS.find(({ value }) => value === sim.status)?.label ?? sim.status;
    case "simGroups": return (sim.simGroups ?? []).map(({ group }) => group?.name).filter(Boolean).join(", ");
    case "simCode": return sim.simCodeLabel ?? "";
    default: throw new Error("Cột xuất không hợp lệ.");
  }
}

export function projectSimExportRows(sims: SimCard[], keys: readonly string[]): SimExportRow[] {
  return sims.map((sim) => Object.fromEntries(keys.map((key) => [key, simValue(sim, key)])));
}

export function createSimExportWorkbook(columns: SimExportColumn[], rows: SimExportRow[], total: number): XLSX.WorkBook {
  if (!columns.length || columns.some(({ key }) => !allowedKeys.has(key)) || new Set(columns.map(({ key }) => key)).size !== columns.length) {
    throw new Error("Vui lòng chọn các cột xuất hợp lệ.");
  }
  if (!Number.isSafeInteger(total) || total !== rows.length) throw new Error("Dữ liệu xuất bị thiếu; vui lòng tải lại đầy đủ.");
  if (rows.length > 1_048_575) throw new Error("Dữ liệu vượt giới hạn dòng của Excel.");
  const values = [columns.map(({ label }) => label), ...rows.map((row) => columns.map(({ key }) => {
    if (!Object.hasOwn(row, key)) throw new Error("Dữ liệu xuất bị thiếu cột; vui lòng tải lại.");
    const value = row[key] ?? "";
    return ["phone", "imsi", "internalImsi"].includes(key) ? String(value) : value;
  }))];
  // aoa_to_sheet emits strings as text, including leading zeroes and formula-like notes.
  const sheet = XLSX.utils.aoa_to_sheet(values);
  sheet["!cols"] = columns.map(({ label }) => ({ wch: Math.max(18, label.length + 2) }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "SIM");
  return workbook;
}

export function downloadSimExport(columns: SimExportColumn[], rows: SimExportRow[], total: number): string {
  const workbook = createSimExportWorkbook(columns, rows, total);
  const filename = `sim-m2m-${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(workbook, filename);
  return filename;
}
