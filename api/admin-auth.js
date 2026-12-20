import {
  clearAdminCookie,
  isAdminAuthenticated,
  issueAdminCookie,
  validAdminPassword
} from "../lib/admin-auth.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") {
    return res.status(200).json({ authenticated: isAdminAuthenticated(req) });
  }

  if (req.method === "DELETE") {
    clearAdminCookie(res);
    return res.status(200).json({ authenticated: false });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, DELETE");
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!validAdminPassword(req.body?.password)) {
    return res.status(401).json({ error: "Invalid admin password" });
  }

  issueAdminCookie(res);
  return res.status(200).json({ authenticated: true });
}
