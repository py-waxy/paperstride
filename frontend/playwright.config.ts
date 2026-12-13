import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  use: {
    baseURL: process.env.INVOICE_TEST_URL ?? "http://127.0.0.1:3000",
    channel: process.env.INVOICE_TEST_CHANNEL,
    trace: "retain-on-failure",
  },
});
