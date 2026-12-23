import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/dist-mock/**", "**/node_modules/**", "**/drizzle/**", "**/dev-dist/**", "**/playwright-report/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // Native dialogs and pickers look out of place on iOS: use dialog.tsx and sheet.tsx (#79, #98).
    files: ["apps/web/src/**/*.{ts,tsx}"],
    rules: {
      "no-alert": "error",
      "no-restricted-syntax": ["error", { selector: "JSXOpeningElement[name.name='select']", message: "Use SheetSelect from sheet.tsx instead of a native <select>." }],
    },
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
);
