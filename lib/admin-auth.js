import { createHmac, timingSafeEqual } from "crypto";

const COOKIE_NAME = "nict_admin_session";
const SESSION_SECONDS = 8 * 60 * 60;

function secret() {
  return process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD || "";
}

function sign(value) {
  return createHmac("sha256", secret()).update(value).digest("hex");
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function validAdminPassword(password) {
  const configured = process.env.ADMIN_PASSWORD;
  return Boolean(configured && safeEqual(password, configured));
}

export function issueAdminCookie(res) {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const value = `${expires}.${sign(String(expires))}`;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_SECONDS}${secure}`
  );
}

export function clearAdminCookie(res) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`
  );
}

export function isAdminAuthenticated(req) {
  if (!secret()) return false;
  const cookies = String(req.headers.cookie || "").split(";");
  const cookie = cookies
    .map(value => value.trim())
    .find(value => value.startsWith(`${COOKIE_NAME}=`));
  if (!cookie) return false;

  const token = cookie.slice(COOKIE_NAME.length + 1);
  const [expires, signature, extra] = token.split(".");
  if (!expires || !signature || extra || !/^\d+$/.test(expires)) return false;
  if (Number(expires) <= Math.floor(Date.now() / 1000)) return false;
  return safeEqual(signature, sign(expires));
}

export function requireAdmin(req, res) {
  if (isAdminAuthenticated(req)) return true;
  res.status(401).json({ error: "Admin authentication required" });
  return false;
}
