import {defineConfig} from "@playwright/test";
export default defineConfig({testDir:".",testMatch:"update.browser.mjs",timeout:120000,workers:1,retries:0,use:{trace:"retain-on-failure",screenshot:"only-on-failure"},projects:["chromium","firefox","webkit"].map(browserName=>({name:browserName,use:{browserName}}))});
