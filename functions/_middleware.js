const cookie = "__Host-studio";
const lifetime = 8 * 60 * 60;
const encoder = new TextEncoder();
const noStore = { "Cache-Control": "private, no-store" };

function login(message = "", status = 401) {
  return new Response(`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Unlock Diagram Press</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:grid;align-content:center;justify-items:center;padding:24px;background:#fff;color:#37352f;font:16px/1.5 Inter,-apple-system,system-ui,"Segoe UI",Helvetica,sans-serif}
main{width:min(340px,100%);margin-bottom:12vh}
svg{display:block;width:40px;height:40px;margin:0 0 16px -4px}
h1{font-size:24px;font-weight:600;line-height:1.3;margin:0;color:#1a1a1a}
h1+p{margin:2px 0 28px;color:#5d5b54}
label{display:block;font-size:14px;font-weight:500}
input,button{display:block;width:100%;height:44px;border-radius:8px;font:inherit}
input{margin-top:6px;padding:0 12px;border:1px solid #c8c4be;color:#1a1a1a;caret-color:#1a1a1a}
input:focus{outline:2px solid #1a1a1a;outline-offset:-1px}
button{margin-top:12px;border:0;background:#1a1a1a;color:#fff;font-size:15px;font-weight:500;cursor:pointer}
button:hover{background:#37352f}button:focus-visible{outline:2px solid #1a1a1a;outline-offset:2px}
[role=alert]{margin:16px 0 0;padding:10px 12px;border-radius:8px;background:#fde0ec;color:#8f1d1d;font-size:14px}
</style></head><body><main>
<svg viewBox="0 0 24 24" fill="none" stroke="#37352f" stroke-width="1.75" stroke-linejoin="round" aria-hidden="true"><path d="M8 10v4.5A2.5 2.5 0 0 0 10.5 17H13"/><rect x="3" y="3" width="10" height="7" rx="1.5" fill="#f9e79f"/><circle cx="17" cy="17" r="4" fill="#fff"/></svg>
<h1>Diagram Press</h1><p>${status === 503 ? "Not open yet" : "Enter the shared password to continue"}</p>
${status === 503 ? "" : `<form action="/login" method="post">
<label>Access password<input type="password" name="password" required minlength="8" autocomplete="current-password"></label>
<button>Continue</button></form>`}
${message ? `<p role="alert">${message}</p>` : ""}</main></body></html>`, {
    status, headers: { ...noStore, "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" }
  });
}

function redirect(value, seconds) {
  return new Response(null, { status: 303, headers: {
    ...noStore, Location: "/",
    "Set-Cookie": `${cookie}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${seconds}`
  } });
}

export async function onRequest({ request, env, next, data }) {
  const { origin, pathname } = new URL(request.url);
  const password = env.STUDIO_CODE;
  if (!password || password.trim().length < 8) {
    return login("The owner needs to set an access password before the studio can open.", 503);
  }
  if (request.method === "POST" && request.headers.get("Origin") !== origin) {
    return new Response("Invalid origin", { status: 403, headers: noStore });
  }
  if (pathname === "/logout" && request.method === "POST") return redirect("", 0);
  const key = await crypto.subtle.importKey("raw", encoder.encode(password),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  const payload = expires => encoder.encode(`${origin}:${expires}`);
  if (pathname === "/login" && request.method === "POST") {
    const form = new URLSearchParams(await request.text());
    if (form.get("password") !== password) return login("Incorrect password. Please try again.");
    const expires = Date.now() + lifetime * 1000;
    const signature = await crypto.subtle.sign("HMAC", key, payload(expires));
    return redirect(`${expires}.${btoa(String.fromCharCode(...new Uint8Array(signature)))}`, lifetime);
  }
  const token = request.headers.get("Cookie")?.split(/;\s*/).find(item => item.startsWith(`${cookie}=`));
  const match = token?.slice(cookie.length + 1).match(/^(\d{13})\.([A-Za-z0-9+/]{43}=)$/);
  if (!match || Number(match[1]) <= Date.now() || !await crypto.subtle.verify("HMAC", key,
    Uint8Array.from(atob(match[2]), c => c.charCodeAt(0)), payload(match[1]))) {
    if (pathname.startsWith("/api/")) {
      return Response.json({ error: "Access expired. Reload to sign in again." }, { status: 401, headers: noStore });
    }
    return login();
  }
  data.authorized = true;
  const result = await next();
  const response = new Response(result.body, result);
  response.headers.set("Cache-Control", noStore["Cache-Control"]);
  response.headers.set("X-Frame-Options", "DENY");
  return response;
}
