function channel() {
  const tagged = new URLSearchParams(location.search)
    .get("utm_source")
    ?.toLowerCase();
  const host = document.referrer ? new URL(document.referrer).hostname : "";
  if (tagged === "linkedin" || /(^|\.)(linkedin\.com|lnkd\.in)$/.test(host))
    return "LinkedIn";
  if (!host) return "Direct / unknown";
  if (host === location.hostname || host === "pulse.youssefhrd.com")
    return "PULSE";
  if (/(^|\.)google\.[a-z.]+$/.test(host)) return "Google";
  for (const [domain, label] of Object.entries({
    "github.com": "GitHub",
    "youssefhrd.com": "Portfolio",
    "facebook.com": "Facebook",
    "instagram.com": "Instagram",
    "t.co": "X",
    "x.com": "X",
    "bing.com": "Bing",
  })) {
    if (host === domain || host.endsWith("." + domain)) return label;
  }
  return "Other";
}
let previous = "";
export function track(page: string) {
  if (
    !page ||
    page === previous ||
    navigator.doNotTrack === "1" ||
    ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl)
  )
    return;
  try {
    const guest = page === "Home" || page === "Sign in";
    const cross = location.hostname === "pulse.youssefhrd.com";
    if (cross && !guest) return;
    const tab = (sessionStorage.pulseTab ||= crypto.randomUUID());
    const source = (sessionStorage.pulseSource ||= channel());
    const url =
      (cross ? "https://pulse-8nd.pages.dev" : "") +
      (guest ? "/api/visit" : "/api/view");
    previous = page;
    void fetch(url, {
      method: "POST",
      keepalive: true,
      mode: cross ? "no-cors" : "same-origin",
      referrerPolicy: "strict-origin",
      credentials: guest ? "omit" : "same-origin",
      headers: { "Content-Type": guest ? "text/plain" : "application/json" },
      body: JSON.stringify({ page, tab, source }),
    }).catch(() => {});
  } catch {
    /* Analytics is optional, including when storage is blocked. */
  }
}
