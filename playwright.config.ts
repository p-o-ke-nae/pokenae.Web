import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  retries: process.env.CI ? 2 : 0,
  use: { baseURL: "http://127.0.0.1:5000", trace: "retain-on-failure" },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1",
    url: "http://127.0.0.1:5000",
    reuseExistingServer: !process.env.CI,
    env: {
      ...process.env,
      CONTENT_SOURCE: "fixture",
      NEXT_PUBLIC_ENVIRONMENT: "production",
      CONTACT_ENABLED: "true",
      CONTACT_SITE_ORIGIN: "https://contact-e2e.example.invalid",
      CONTACT_REDMINE_URL: "https://redmine-e2e.example.invalid",
      CONTACT_REDMINE_API_KEY: "e2e-not-a-secret",
      CONTACT_REDMINE_TRACKER_ID: "3",
      CONTACT_REDMINE_SOURCE_FIELD_ID: "1",
      CONTACT_REDMINE_NUMBER_FIELD_ID: "2",
      NEXTAUTH_SECRET: "e2e-secret",
      ADMIN_EMAILS: "e2e-editor@example.invalid",
      GOOGLE_CLIENT_ID: "e2e-client",
      GOOGLE_CLIENT_SECRET: "e2e-secret",
    },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["iPhone 12 Pro"] } },
    { name: "contact-narrow", testMatch: "**/contact.spec.ts", use: { ...devices["iPhone SE"], viewport: { width: 320, height: 640 } } },
  ],
});
