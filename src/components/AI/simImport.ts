import * as XLSX from "xlsx";

export type ImportField = "phone" | "imsi" | "internalImsi";
export type ImportMapping = Partial<Record<ImportField, number>>;
export interface ImportRow {
  row: number;
  phone?: string;
  imsi?: string;
  internalImsi?: string;
}
export interface ImportGridRow {
  row: number;
  cells: string[];
  errors: Record<number, string>;
}
export interface ImportPreview {
  sheets: string[];
  sheet: string;
  rows: ImportGridRow[];
  columns: number;
  overflow: boolean;
}

const ROW_WINDOW = 10000;
function rowWindowError(): never {
  throw new Error(
    "File có dữ liệu ngoài giới hạn đọc 10.000 dòng vật lý; hãy bỏ các dòng trống/thừa hoặc tách file.",
  );
}
function checkCsvBudget(text: string) {
  // Physical newlines are an upper bound on parsed records, independent of dialect/quote rules.
  let row = 1;
  for (const match of text.matchAll(/\r\n|\r|\n/g)) {
    if (++row > ROW_WINDOW && match.index! + match[0].length < text.length)
      rowWindowError();
  }
}

/** Check real row/cell records before SheetJS creates objects. Never trust worksheet dimensions. */
function checkWorkbookRows(buffer: ArrayBuffer) {
  const archive = XLSX.CFB.read(new Uint8Array(buffer), { type: "array" }) as {
    FullPaths: string[];
    FileIndex: { name: string; content: Uint8Array }[];
  };
  let cells = 0;
  const rowRecords = new Set([
    0x0208, 0x00fd, 0x0203, 0x027e, 0x00bd, 0x00be, 0x0201, 0x0006, 0x0205,
    0x0204, 0x00d6, 0x0004, 0x0003, 0x0002,
  ]);
  archive.FileIndex.forEach((file, index) => {
    const path = archive.FullPaths[index] ?? file.name;
    if (/worksheets\/[^/]+\.xml$/i.test(path)) {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        file.content,
      );
      let implicitRow = 0;
      for (const match of text.matchAll(/<(?:[\w.-]+:)?(row|c)\b[^>]*>/g)) {
        const coordinate = match[0].match(/\br\s*=\s*["']([^"']*)["']/)?.[1];
        if (match[1] === "row") {
          if (coordinate && !/^\d+$/.test(coordinate))
            throw new Error("Số dòng Excel không hợp lệ.");
          implicitRow = coordinate ? Number(coordinate) : implicitRow + 1;
          if (implicitRow > ROW_WINDOW) rowWindowError();
        } else {
          if (++cells > 150000)
            throw new Error(
              "File có quá nhiều ô; hãy chỉ giữ dữ liệu cần nhập.",
            );
          if (coordinate) {
            if (!/^[A-Z]{1,3}[1-9]\d*$/.test(coordinate))
              throw new Error("Địa chỉ ô Excel không hợp lệ.");
            const cell = XLSX.utils.decode_cell(coordinate);
            if (cell.r >= ROW_WINDOW) rowWindowError();
            if (cell.c >= 256)
              throw new Error(
                "File có dữ liệu ngoài 256 cột; hãy chỉ giữ các cột cần nhập.",
              );
          }
        }
      }
    } else if (/\/(Workbook|Book)$/i.test(path)) {
      // Legacy XLS BIFF records are length-prefixed; row-bearing records start with a zero-based row.
      const data = Uint8Array.from(file.content),
        view = new DataView(data.buffer);
      for (let offset = 0; offset + 4 <= data.length; ) {
        const type = view.getUint16(offset, true),
          size = view.getUint16(offset + 2, true);
        if (offset + 4 + size > data.length)
          throw new Error("File XLS bị lỗi.");
        if (rowRecords.has(type) && size >= 2) {
          if (view.getUint16(offset + 4, true) >= ROW_WINDOW) rowWindowError();
          if (++cells > 150000) throw new Error("File có quá nhiều ô.");
        }
        offset += 4 + size;
      }
    }
  });
}

function checkZipBudget(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 4 || view.getUint32(0, true) !== 0x04034b50) return;
  let end = -1;
  for (
    let offset = buffer.byteLength - 22;
    offset >= Math.max(0, buffer.byteLength - 65557);
    offset--
  ) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      end = offset;
      break;
    }
  }
  if (end < 0) throw new Error("File ZIP/Excel bị lỗi hoặc không được hỗ trợ.");
  let offset = view.getUint32(end + 16, true),
    expanded = 0;
  const entries = view.getUint16(end + 10, true);
  if (entries === 65535) throw new Error("File Excel quá phức tạp.");
  for (let index = 0; index < entries; index++) {
    if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50)
      throw new Error("Cấu trúc ZIP/Excel không hợp lệ.");
    expanded += view.getUint32(offset + 24, true);
    if (expanded > 20 * 1024 * 1024)
      throw new Error(
        "Dữ liệu giải nén vượt 20 MiB; hãy dùng file đơn giản hơn.",
      );
    offset +=
      46 +
      view.getUint16(offset + 28, true) +
      view.getUint16(offset + 30, true) +
      view.getUint16(offset + 32, true);
  }
}

export function readImportFile(
  buffer: ArrayBuffer,
  filename: string,
  selectedSheet?: string,
): ImportPreview {
  if (!/\.(xlsx|xls|csv)$/i.test(filename))
    throw new Error("Chỉ hỗ trợ Excel (.xlsx, .xls) hoặc CSV.");
  if (!buffer.byteLength || buffer.byteLength > 2 * 1024 * 1024)
    throw new Error("File phải có dữ liệu và không quá 2 MiB.");
  checkZipBudget(buffer);
  const csv = /\.csv$/i.test(filename);
  if (!csv) checkWorkbookRows(buffer);
  const source = csv
    ? new TextDecoder("utf-8", { fatal: true }).decode(buffer)
    : buffer;
  if (csv) checkCsvBudget(source as string);
  const options: XLSX.ParsingOptions = {
    type: csv ? "string" : "array",
    raw: true,
    cellFormula: true,
    cellNF: true,
    cellHTML: false,
    cellStyles: false,
    bookVBA: false,
    sheetRows: ROW_WINDOW,
  };
  const names = csv
    ? ["Sheet1"]
    : XLSX.read(source, { ...options, bookSheets: true }).SheetNames;
  if (!names.length) throw new Error("File không có sheet.");
  const name = selectedSheet ?? names[0];
  if (!names.includes(name)) throw new Error("Sheet không tồn tại.");
  const sheet = XLSX.read(source, { ...options, sheets: name }).Sheets[name];
  const rows = new Map<number, ImportGridRow>();
  let columns = 0;
  for (const [address, raw] of Object.entries(sheet)) {
    if (!/^[A-Z]+[1-9]\d*$/.test(address)) continue;
    const cell = raw as XLSX.CellObject;
    if (cell.v == null && !cell.f) continue;
    const position = XLSX.utils.decode_cell(address);
    if (position.c >= 256)
      throw new Error(
        "File có dữ liệu ngoài 256 cột; hãy chỉ giữ các cột cần nhập.",
      );
    const row = rows.get(position.r + 1) ?? {
      row: position.r + 1,
      cells: [],
      errors: {},
    };
    let text = "";
    if (cell.f)
      row.errors[position.c] = "Ô công thức không được dùng làm định danh";
    else if (cell.t === "n") {
      if (!Number.isSafeInteger(cell.v) || Number(cell.v) < 0)
        row.errors[position.c] = "Ô số không phải số nguyên an toàn";
      else
        text =
          typeof cell.z === "string" && /^0+$/.test(cell.z)
            ? String(cell.v).padStart(cell.z.length, "0")
            : String(cell.v);
    } else if (cell.t === "s") text = String(cell.v).trim();
    else row.errors[position.c] = "Kiểu ô không hỗ trợ cho định danh";
    row.cells[position.c] = text;
    rows.set(row.row, row);
    columns = Math.max(columns, position.c + 1);
  }
  const populated = [...rows.values()]
    .filter(
      (row) =>
        row.cells.some((cell) => cell !== "") || Object.keys(row.errors).length,
    )
    .sort((a, b) => a.row - b.row);
  if (!populated.length) throw new Error("Sheet trống.");
  // Retain enough nonempty rows for up to 20 header rows and the 501st data row.
  return {
    sheets: names,
    sheet: name,
    rows: populated.slice(0, 522),
    columns,
    overflow: populated.length > 522,
  };
}

export function extractImportRows(
  preview: ImportPreview,
  mapping: ImportMapping,
  headerRow: number,
): ImportRow[] {
  const fields = Object.entries(mapping) as [ImportField, number][];
  if (
    !fields.length ||
    fields.some(
      ([, column]) =>
        !Number.isInteger(column) || column < 0 || column >= preview.columns,
    ) ||
    new Set(fields.map(([, column]) => column)).size !== fields.length
  )
    throw new Error(
      "Chọn ít nhất một cột định danh; mỗi cột chỉ dùng một lần.",
    );
  if (
    !Number.isInteger(headerRow) ||
    headerRow < 0 ||
    headerRow > (preview.rows[19]?.row ?? preview.rows.at(-1)!.row)
  )
    throw new Error("Chọn dòng tiêu đề trong 20 dòng đầu.");
  const data = preview.rows.filter((row) => row.row > headerRow);
  if (preview.overflow || data.length > 500)
    throw new Error("Tối đa 500 dòng dữ liệu; hãy thu hẹp file.");
  if (!data.length) throw new Error("Không có dòng dữ liệu sau tiêu đề.");
  return data.map((row) => {
    const result: ImportRow = { row: row.row };
    for (const [field, column] of fields) {
      if (row.errors[column])
        throw new Error(`Dòng ${row.row}: ${row.errors[column]}.`);
      const value = (row.cells[column] ?? "").trim().replace(/[\s().-]/g, "");
      if (!value) continue;
      const pattern =
        field === "phone"
          ? /^\+?\d{9,15}$/
          : field === "imsi"
            ? /^\d{15}$/
            : /^\d{10}$/;
      if (!pattern.test(value))
        throw new Error(
          `Dòng ${row.row}: ${field} không hợp lệ; dùng định danh đầy đủ dạng text.`,
        );
      result[field] = value;
    }
    if (Object.keys(result).length === 1)
      throw new Error(`Dòng ${row.row}: thiếu định danh ở các cột đã chọn.`);
    return result;
  });
}
