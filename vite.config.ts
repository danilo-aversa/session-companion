import {defineConfig} from "vitest/config";
export default defineConfig({base:"/session-companion/",build:{manifest:true},test:{include:["tests/development/**/*.test.ts","src/ui/**/*.test.{ts,tsx}","src/views/**/*.test.{ts,tsx}"]}});
