/** Same gate for the dialog picker and direct chat drops, before reading any bytes. */
export function getChatDropFile(files: readonly File[], busy: boolean): File {
  if (busy)
    throw new Error(
      "Trợ lý đang xử lý yêu cầu. Hãy chờ hoàn tất rồi thả file.",
    );
  if (files.length !== 1)
    throw new Error("Mỗi lần chỉ thả một file Excel/CSV.");
  const file = files[0];
  if (file.size > 2 * 1024 * 1024 || !/\.(csv|xlsx|xls)$/i.test(file.name))
    throw new Error("Chọn Excel/CSV không quá 2 MiB.");
  return file;
}
