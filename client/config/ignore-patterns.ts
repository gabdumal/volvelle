const ignorePatterns = [
  ".pnpm-store/**",
  "coverage/**",
  "node_modules/**",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "src-tauri/target/**",
  "build/**",
  "dist/**",
  "public/**",
  "src-tauri/**",
  "target/**",
  "src/features/**/domain/names-of-*.ts",
  "src/features/**/domain/rules-of-*.ts",
  "src/shared/api/tauri.ts",
  ".vscode/**",
];

export { ignorePatterns };
