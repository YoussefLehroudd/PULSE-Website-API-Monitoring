import "@fontsource-variable/geist";
const workspacePages = [
  "Overview",
  "Monitors",
  "Activity",
  "Incidents",
  "Groups",
  "Maintenance",
  "Notifications",
  "Alert Settings",
];
const legacy = workspacePages.some(
  (name) => location.hash === "#" + encodeURIComponent(name),
);
if (legacy && location.pathname === "/")
  location.replace("/dashboard" + location.hash);
else if (/^\/dashboard\/?$/.test(location.pathname)) void import("./main");
else void import("./landing");
