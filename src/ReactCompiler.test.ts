import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// The app is built with the React Compiler (app.json, experiments.reactCompiler). When it
// can't compile a component, it leaves it as is, silently: the app still works, only
// slower. That made the Progressor screen lag by seconds. This test runs the compiler on
// every source file and fails on any component or hook it skips.

const require = createRequire(import.meta.url);
const babel = require("@babel/core");

const SRC = new URL(".", import.meta.url).pathname;

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });

type Failure = { file: string; fn: string; line: number | null; reason: string };

const compilerFailures = (file: string): Failure[] => {
  const failures: Failure[] = [];
  babel.transformSync(readFileSync(file, "utf8"), {
    filename: file,
    babelrc: false,
    configFile: false,
    presets: [[require.resolve("@babel/preset-typescript"), { isTSX: true, allExtensions: true }]],
    plugins: [
      [
        require.resolve("babel-plugin-react-compiler"),
        {
          logger: {
            logEvent: (_: string, event: any) => {
              if (event.kind !== "CompileError" && event.kind !== "PipelineError") return;
              const detail = event.detail?.options ?? event.detail ?? {};
              const loc = detail.loc ?? detail.details?.find((d: any) => d.loc)?.loc;
              failures.push({
                file: relative(SRC, file),
                fn: event.fnName ?? "?",
                line: loc?.start?.line ?? null,
                reason: detail.reason ?? String(event.data ?? event.detail),
              });
            },
          },
        },
      ],
    ],
  });
  return failures;
};

test("the React Compiler compiles every component and hook", () => {
  const failures = sourceFiles(SRC).flatMap(compilerFailures);
  assert.deepEqual(
    failures.map((f) => `${f.file}:${f.line ?? "?"} ${f.fn}: ${f.reason}`),
    [],
    "The React Compiler skipped these (they would run unoptimized)",
  );
});
