import { readImportFile } from "./simImport";
const scope = self as unknown as {
  onmessage: (
    event: MessageEvent<{
      buffer: ArrayBuffer;
      filename: string;
      sheet?: string;
    }>,
  ) => void;
  postMessage: (data: unknown) => void;
};
scope.onmessage = ({ data }) => {
  try {
    scope.postMessage({
      preview: readImportFile(data.buffer, data.filename, data.sheet),
    });
  } catch (error) {
    scope.postMessage({
      error: error instanceof Error ? error.message : "Không thể đọc file.",
    });
  }
};
