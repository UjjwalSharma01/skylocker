const DEFAULT_BACKEND_ORIGIN = "https://65-0-105-58.sslip.io";

interface Env {
  BACKEND_ORIGIN?: string;
}

const HOP_BY_HOP_REQUEST = new Set([
  "host",
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

const HOP_BY_HOP_RESPONSE = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

/**
 * Cloudflare Pages Function proxy:
 * Forwards every /api/* request from https://skylocker.pages.dev/api/*
 * directly to the SkyLocker Cloud Express backend on AWS EC2.
 * Preserves HttpOnly cookies, Set-Cookie, HTTP Range headers, and streaming bodies.
 */
export async function onRequest(context: {
  request: Request;
  env: Env;
}): Promise<Response> {
  const { request, env } = context;
  const origin = (env.BACKEND_ORIGIN || DEFAULT_BACKEND_ORIGIN).replace(/\/+$/, "");
  const incomingUrl = new URL(request.url);
  const targetUrl = `${origin}${incomingUrl.pathname}${incomingUrl.search}`;

  const outHeaders = new Headers();
  request.headers.forEach((value, key) => {
    if (!HOP_BY_HOP_REQUEST.has(key.toLowerCase())) {
      outHeaders.set(key, value);
    }
  });

  const clientIp = request.headers.get("cf-connecting-ip");
  if (clientIp) {
    outHeaders.set("x-forwarded-for", clientIp);
    outHeaders.set("x-real-ip", clientIp);
  }
  outHeaders.set("x-forwarded-proto", incomingUrl.protocol.replace(":", ""));

  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";

  const upstream = await fetch(targetUrl, {
    method,
    headers: outHeaders,
    body: hasBody ? request.body : undefined,
    redirect: "manual",
  });

  const respHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!HOP_BY_HOP_RESPONSE.has(lower) && lower !== "set-cookie") {
      respHeaders.set(key, value);
    }
  });

  // Preserve multiple Set-Cookie headers cleanly.
  const anyHeaders = upstream.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof anyHeaders.getSetCookie === "function") {
    for (const cookie of anyHeaders.getSetCookie()) {
      respHeaders.append("set-cookie", cookie);
    }
  } else {
    const sc = upstream.headers.get("set-cookie");
    if (sc) respHeaders.append("set-cookie", sc);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: respHeaders,
  });
}
