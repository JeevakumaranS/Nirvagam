import { test, expect } from "@playwright/test";

test("test", async ({ page }) => {
  await page.goto("http://localhost:3000/");
  await page.goto("http://localhost:3000/login");
  await page
    .getByRole("textbox", { name: "Email Address" })
    .fill("pothys@gmail.com");
  await page.getByRole("textbox", { name: "Password" }).click();
  await page
    .getByRole("textbox", { name: "Password" })
    .fill("pothys@gmail.com");
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.getByRole("link", { name: "Sales & Billing" }).click();
  await page.getByRole("button", { name: "New Sales Document" }).click();
  await page.getByRole("button", { name: "Select Customer" }).click();
  await page
    .getByRole("option", { name: "Ajith · leetcode 6558866558" })
    .click();
  await page
    .getByRole("textbox", { name: "Search products by name, SKU" })
    .click();
  await page
    .getByRole("button", {
      name: "Cold Pressed Coconut Oil — 200 ml General · VP-COC-210-200ML · HSN 1513 · GST 5",
    })
    .click();
  await page
    .getByRole("textbox", { name: "Quantity for Cold Pressed" })
    .click();
  await page
    .getByRole("textbox", { name: "Quantity for Cold Pressed" })
    .fill("5");
  await page.getByRole("button", { name: "4 Add discount or extra" }).click();
  await page.getByRole("textbox", { name: "Discount value" }).click();
  await page.getByRole("textbox", { name: "Discount value" }).fill("2");
  await page.getByRole("button", { name: "Add charge" }).click();
  await page.getByRole("textbox", { name: "Charge amount" }).click();
  await page.getByRole("textbox", { name: "Charge amount" }).fill("100");
  await page.getByText("TypeDelivery ChargesAmount₹").click();
  await page.getByLabel("GST rate for charge").selectOption("5");
  await page.getByRole("button", { name: "Add charge" }).click();
  await page.getByRole("button", { name: "Charge type 2" }).click();
  await page.getByRole("option", { name: "Transportation Charges" }).click();
  await page.getByRole("textbox", { name: "Charge amount 2" }).click();
  await page.getByRole("textbox", { name: "Charge amount 2" }).fill("100");
  await page.getByLabel("GST rate for charge 2").selectOption("12");
  await page.getByRole("button", { name: "Create Tax Invoice" }).click();
});
