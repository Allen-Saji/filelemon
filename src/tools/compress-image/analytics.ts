// Only fixed event names can leave this module. No file or user data is accepted.
type Action = "page_view" | "image_selected" | "compressed" | "already_fits" | "download_clicked"
  | "cancelled" | "file_error" | "target_error" | "timeout" | "multiple_files";

const collector = "https://metrics.filelemon.com";
const sessionKey = "filelemon-last-action";
let lastAction = 0;

function count(event: Action | "visit") {
  void fetch(collector + "/" + event, {
    method: "POST", credentials: "omit", keepalive: true, referrerPolicy: "no-referrer"
  }).catch(() => {});
}

const productionOrigins = new Set(["https://filelemon.com", "https://filelemon.metropolis-frontend.workers.dev"]);

export function track(event: Action) {
  if (!productionOrigins.has(location.origin) || !navigator.onLine) return;
  const now = Date.now();
  try {
    lastAction = Number(sessionStorage.getItem(sessionKey)) || lastAction;
    sessionStorage.setItem(sessionKey, String(now));
  } catch { /* Counting still works per page if session storage is disabled. */ }
  if (now - lastAction >= 30 * 60_000) count("visit");
  lastAction = now;
  count(event);
}
