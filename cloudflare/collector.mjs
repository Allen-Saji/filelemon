const allowed = new Set(["visit", "page_view", "image_selected", "compressed", "already_fits",
  "download_clicked", "cancelled", "file_error", "target_error", "timeout", "multiple_files"]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const event = url.pathname.slice(1);
    if (request.method !== "POST" || !allowed.has(event) || url.search) return new Response(null, {status: 404});
    const origin = request.headers.get("Origin");
    if (!origin || (origin !== env.SITE_ORIGIN && origin !== env.PREVIOUS_SITE_ORIGIN)) return new Response(null, {status: 403});
    if (Number(request.headers.get("Content-Length")) > 0) return new Response(null, {status: 413});
    // Some clients expose an empty POST as a zero-byte stream.
    if (request.body) {
      const reader = request.body.getReader();
      const { done } = await reader.read();
      if (!done) {
        await reader.cancel();
        return new Response(null, {status: 413});
      }
    }
    await env.DB.prepare("INSERT INTO daily_counts(day,event,total) VALUES(date('now'),?,1) ON CONFLICT(day,event) DO UPDATE SET total=total+1")
      .bind(event).run();
    return new Response(null, {status: 204, headers: {"Cache-Control":"no-store", "Access-Control-Allow-Origin": origin, "Vary":"Origin"}});
  }
};
