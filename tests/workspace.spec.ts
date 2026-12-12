import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
test("owner creates, checks, pauses and removes an endpoint", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await page
    .getByLabel("Owner access key")
    .fill(readFileSync(".pulse/e2e-key", "utf8"));
  await page.getByRole("button", { name: "Open workspace" }).click();
  await expect(
    page.getByRole("heading", { name: "Service overview" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", {name:"Service health"})).toBeVisible();
  await page.getByLabel("Date range").selectOption("7");
  await expect(page.getByLabel("Date range")).toHaveValue("7");
  await page.getByRole("link", {name:"Manage monitors"}).click();
  await expect(page.getByRole("heading",{level:1})).toHaveText("Monitors");
  await page.getByRole("button", { name: "New monitor" }).click();
  await page.getByLabel("Service name").fill("Browser fixture");
  await page
    .getByLabel("Public endpoint")
    .fill("https://browser-fixture.pages.dev/");
  await page.getByRole("button", { name: "Save monitor" }).click();
  await page.getByRole("button", { name: /Browser fixture/ }).click();
  await page.getByRole("button", { name: "Run check" }).click();
  await expect(page.getByText("Check passed")).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Confirm deletion" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByTitle("Activity", { exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Activity", exact: true }),
  ).toBeVisible();
});
test("mobile project organization and maintenance navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  await page
    .getByLabel("Owner access key")
    .fill(readFileSync(".pulse/e2e-key", "utf8"));
  await page.getByRole("button", { name: "Open workspace" }).click();
  await page.getByTitle("Groups", { exact: true }).click();
  await page.getByLabel("Group name").fill("Checkout");
  await page.getByRole("button", { name: "Create group" }).click();
  await page.getByRole("button", { name: /Checkout.*monitors/ }).waitFor();
  await page.getByTitle("Monitors", { exact: true }).click();
  await page.getByRole("button", { name: "New monitor" }).click();
  await page.getByLabel("Service name").fill("Cart API");
  await page
    .getByLabel("Public endpoint")
    .fill("https://cart-fixture.pages.dev/health");
  await page.getByLabel("Project group").selectOption({ label: "Checkout" });
  await page.getByLabel("Tags", { exact: true }).fill("payments");
  await page.getByRole("button", { name: "Save monitor" }).click();
  await page.getByLabel("Search monitors").fill("payments");
  await page.getByLabel("Select Cart API").check();
  await page.getByRole("button", { name: "Pause selected" }).click();
  await expect(
    page.getByRole("button", { name: /Cart API.*paused/ }),
  ).toBeVisible();
  await page.getByTitle("Maintenance", { exact: true }).click();
  await page.getByRole("button", { name: "Schedule window" }).click();
  await expect(page.getByLabel("Start (local)")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("notification inbox and alert preferences",async({page})=>{
 await page.goto("/dashboard");
 await page.getByLabel("Owner access key").fill(readFileSync(".pulse/e2e-key","utf8"));
 await page.getByRole("button",{name:"Open workspace"}).click();
 await page.getByRole("button",{name:"Open notification inbox"}).click();
 await expect(page.getByRole("region",{name:"Recent notifications"})).toBeVisible();
 await page.getByRole("link",{name:"View all notifications"}).click();
 await expect(page.getByRole("heading",{name:"Alert history"})).toBeVisible();
 await page.getByTitle("Alert Settings",{exact:true}).click();
 const toggle=page.getByRole("switch",{name:"Incident alerts"});
 await expect(toggle).toBeChecked();
 await toggle.uncheck();
 await page.getByRole("button",{name:"Save preferences"}).click();
 await expect(page.getByRole("button",{name:"Save preferences"})).toBeDisabled();
 await page.reload();
 await expect(toggle).not.toBeChecked();
 await toggle.check();
 await page.getByRole("button",{name:"Save preferences"}).click();
 await expect(page.getByRole("button",{name:"Save preferences"})).toBeDisabled();
 await page.setViewportSize({width:390,height:844});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

for(const width of [1440,390])test("channel settings at "+width+"px",async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/dashboard");
 await page.getByLabel("Owner access key").fill(readFileSync(".pulse/e2e-key","utf8"));
 await page.getByRole("button",{name:"Open workspace"}).click();
 await page.getByTitle("Alert Settings",{exact:true}).click();
 await expect(page.getByRole("heading",{name:"Delivery channels"})).toBeVisible();
 const form=page.locator("form").filter({has:page.getByRole("heading",{name:"Resend email"})});
 await form.getByLabel("Enabled").check();
 await form.getByLabel("New API key").fill("re_browser_fixture_123456");
 await form.getByLabel("Verified sender email").fill("sender@example.com");
 await form.getByLabel("Recipient email").fill("owner@example.com");
 await form.getByRole("button",{name:"Save channel"}).click();
 await expect(form.getByText("Credentials stored securely.",{exact:false})).toBeVisible();
 await expect(form.getByLabel("New API key")).toHaveValue("");
 await page.reload();
 await expect(form.getByLabel("Enabled")).toBeChecked();
 await expect(form.getByLabel("New API key")).toHaveValue("");
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);

 await form.getByRole("button",{name:"Clear credentials"}).click();
 const confirmation=page.getByRole("dialog",{name:"Clear channel credentials"});
 await expect(confirmation).toBeVisible();
 await expect(page.locator("body")).toHaveCSS("overflow","hidden");
 await confirmation.getByRole("button",{name:"Remove credentials"}).click();
 await expect(form.getByText("Not configured")).toBeVisible();
});

test("workspace navigation, theme and focus across supported viewports", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("/dashboard");
  await page.getByLabel("Show key").click();
  await expect(page.getByLabel("Owner access key")).toHaveAttribute("type", "text");
  await page.getByLabel("Hide key").click();
  await page.getByLabel("Owner access key").fill(readFileSync(".pulse/e2e-key", "utf8"));
  await page.getByRole("button", {name:"Open workspace"}).click();
  for (const width of [1920, 1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({width, height:850});
    for (const theme of ["Light theme", "Dark theme"]) {
      await page.getByRole("button", {name:theme, exact:true}).click();
      for (const name of ["Overview","Monitors","Incidents","Maintenance","Groups","Activity","Notifications","Alert Settings"]) {
        await page.getByTitle(name, {exact:true}).click();
        await expect(page.getByRole("heading", {level:1})).toHaveText(name==="Overview"?"Service overview":name);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth ? [] :
          [...document.querySelectorAll("body *")].filter(el => el.getBoundingClientRect().right > innerWidth + 0.5)
            .map(el => el.tagName + "." + el.className).slice(0, 8).concat(String(document.documentElement.scrollWidth)));
        expect(overflow, name+" at "+width).toEqual([]);
      }
    }
  }
  await page.reload();
  await expect(page.getByRole("heading", {name:"Delivery channels"})).toBeVisible();
  await page.getByTitle("Monitors",{exact:true}).click();
  const trigger = page.getByRole("button",{name:"New monitor"});
  await trigger.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  expect(errors).toEqual([]);
});

test("public product tour stays isolated and leads to the secure workspace", async ({page})=>{
  const apiCalls:string[]=[];
  page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/"))apiCalls.push(r.url())});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/");
  await expect(page.getByRole("heading",{level:1})).toContainText("Know before");
  await expect(page.getByText("Demo data").first()).toBeVisible();
  for(const width of [1920,1440,1024,768,390,320]){
    await page.setViewportSize({width,height:850});
    for(const next of ["light","dark"]){
      await page.getByRole("button",{name:"Use "+next+" theme"}).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme",next);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }
  }
  await page.getByRole("button",{name:"Navigation menu"}).click();
  await page.getByRole("navigation").getByText("Product").click();
  await page.getByRole("button",{name:/Storefront/}).click();
  await expect(page.getByText("No incidents in sample")).toBeVisible();
  await page.getByRole("button",{name:/Payments API/}).click();
  await expect(page.getByText("HTTP 503 detected")).toBeVisible();
  await page.getByRole("link",{name:"Explore Features"}).click();
  await page.getByRole("button",{name:"Assertions"}).click();
  await page.getByRole("button",{name:"Simulate failure"}).click();
  await expect(page.getByText(/Unexpected response content/)).toBeVisible();
  await page.getByRole("button",{name:"Simulate recovery"}).click();
  await expect(page.getByText(/Assertion passed/)).toBeVisible();
  expect(apiCalls).toEqual([new URL("/api/visit",page.url()).href]);
  await page.getByRole("link",{name:"Open Dashboard"}).first().click();
  await expect(page.getByLabel("Owner access key")).toBeVisible();
  await page.getByLabel("Owner access key").fill(readFileSync(".pulse/e2e-key","utf8"));
  await page.getByRole("button",{name:"Open workspace"}).click();
  await page.getByRole("button",{name:"Toggle navigation"}).click();
  await page.getByRole("dialog").getByText("Notifications",{exact:true}).click();
  await expect(page.getByRole("heading",{name:"Alert history"})).toBeVisible();
  await page.goto("/#Alert%20Settings");
  await expect(page.getByRole("heading",{name:"Delivery channels"})).toBeVisible();
});

test("owner invites a mobile member who registers and signs back in",async({page,browser})=>{
 await page.goto("/dashboard");
 await page.getByLabel("Owner access key").fill(readFileSync(".pulse/e2e-key","utf8"));
 await page.getByRole("button",{name:"Open workspace"}).click();
 await page.getByTitle("Users",{exact:true}).click();
 const email="member@example.com",password=crypto.randomUUID();
 await page.getByLabel("Invitation email").fill(email);
 await page.getByRole("button",{name:"Create invitation"}).click();
 const link=await page.getByLabel("Private invitation").inputValue();
 const user=await browser.newPage({viewport:{width:320,height:720}});
 try{
 await user.goto(link);
 await user.getByLabel("Email address").fill(email);
 expect(user.url()).not.toContain("#join=");
 await user.getByLabel("Password",{exact:true}).fill(password);
 await user.getByLabel("Confirm password").fill(password);
 expect(await user.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await user.getByRole("button",{name:"Create account"}).click();
 await expect(user.getByRole("heading",{name:"Service overview"})).toBeVisible();
 await expect(user.getByTitle("Users",{exact:true})).toHaveCount(0);
 await user.getByTitle("Alert Settings",{exact:true}).click();
 await expect(user.getByRole("heading",{name:"Notification preferences"})).toBeVisible();
 await expect(user.getByText("Delivery channels")).toHaveCount(0);
 await user.getByTitle("Sign out",{exact:true}).click();
 await expect(user.getByText("Welcome back")).toBeVisible();
 await user.waitForURL("**/dashboard");
 await user.getByLabel("Email address").fill(email);
 await user.getByLabel("Password",{exact:true}).fill(password);
 await user.getByRole("button",{name:"Sign in",exact:true}).click();
 await expect(user.getByRole("heading",{name:"Service overview"})).toBeVisible();
 }finally{await user.close()}
});

test("owner traffic dashboard and LinkedIn attribution",async({browser})=>{
 const page=await browser.newPage({extraHTTPHeaders:{"CF-Connecting-IP":"192.0.2.41"},userAgent:"Mozilla/5.0 Chrome/133.0 Safari/537.36"});
 const response=page.waitForResponse(r=>r.url().endsWith("/api/visit"),{timeout:6000});
 await page.goto("/?utm_source=linkedin&token=private");
 const hit=await response;
 expect(hit.status()).toBe(204);
 expect(hit.request().postData()).not.toContain("private");
 await page.goto("/dashboard");
 await page.getByLabel("Owner access key").fill(readFileSync(".pulse/e2e-key","utf8"));
 await page.getByRole("button",{name:"Open workspace"}).click();
 await page.getByTitle("Analytics",{exact:true}).click();
 await expect(page.locator(".tlog")).toContainText("LinkedIn");
 await page.getByLabel("Traffic range").selectOption("7");
 await page.getByLabel("Search visits").fill("guest");
 await expect(page.locator(".tlog")).toContainText("Guest");
 await expect(page.locator(".tlog")).toContainText("Morocco");
 await expect.poll(()=>page.locator(".tlog img").first().evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
 for(const width of [1440,390,320]){
 await page.setViewportSize({width,height:900});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 if(process.env.PULSE_SCREEN)await page.screenshot({path:"/tmp/traffic"+width+".png",fullPage:true});
 }
 await page.close();
});
