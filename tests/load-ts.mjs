import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, dirname } from "node:path";
import ts from "typescript";
import { pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
export function load(relative, replacements = {}) {
  const filename = resolve(import.meta.dirname, relative);
  const source = readFileSync(filename, "utf8").replaceAll(
    "import.meta.url",
    JSON.stringify(pathToFileURL(filename).href),
  );
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2023,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const exports = {};
  new Function("require", "exports", outputText)((name) => {
    if (name in replacements) return replacements[name];
    if (name.startsWith(".")) {
      const base = resolve(dirname(filename), name);
      const target = [base, `${base}.ts`, `${base}.tsx`].find(existsSync);
      return load(target, replacements);
    }
    return require(name);
  }, exports);
  return exports;
}
