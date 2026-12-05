import tseslint from "typescript-eslint";
export default tseslint.config({ignores:["dist/**","node_modules/**","playwright-report/**","test-results/**","src/domain/live/vendor/**"]}, ...tseslint.configs.recommended, {files:["**/*.{ts,tsx}"],rules:{"@typescript-eslint/no-empty-function":"off","no-empty":["error",{"allowEmptyCatch":true}]}});
