// A stand-in for Firebase's sign-in service, for the journeys on an emulator. It speaks the part that signing in with an
// email and a password uses, so the app runs Firebase's own code. No real account or server is involved.
import { randomUUID } from "node:crypto";

const DAY = 86_400_000;
const ACCOUNTS = ["ada@example.com", "ben@example.com", "cam@example.com"];
const SERVICE = /^\/(?:identitytoolkit|securetoken)\.googleapis\.com\/v1\/([\w:]+)$/;
export const PASSWORD = "Journey-password-1";

/** Three made-up people. A token is only valid in the process that made it, and a deleted person stays deleted in it. */
export function create_sign_in_service() {
  const sessions = new Map();
  const accounts = new Set(ACCOUNTS);
  const uid_of = (email) => `journey-${email.split("@")[0]}`;
  const session = (email) => {
    const now = Math.floor(Date.now() / 1000);
    const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const claims = { sub: uid_of(email), user_id: uid_of(email), email, auth_time: now, iat: now, exp: now + 3600, jti: randomUUID() };
    const token = `${part({ alg: "none", typ: "JWT" })}.${part(claims)}.stand-in`;
    sessions.set(token, { uid: uid_of(email), email, auth_time: now });
    return token;
  };
  const refresh_token = (email) => `refresh:${email}`;
  const answers = {
    "accounts:signInWithPassword": ({ email, password }) => {
      const known = String(email).toLowerCase();
      if (!accounts.has(known) || password !== PASSWORD) return null;
      return { localId: uid_of(known), email: known, displayName: "", registered: true, idToken: session(known), refreshToken: refresh_token(known), expiresIn: "3600" };
    },
    "accounts:lookup": ({ idToken }) => {
      const found = sessions.get(idToken);
      if (!found) return null;
      const { uid, email } = found;
      const created = String(Date.now() - 30 * DAY);
      return { users: [{ localId: uid, email, emailVerified: true, createdAt: created, lastLoginAt: String(Date.now()), providerUserInfo: [{ providerId: "password", email, federatedId: email, rawId: email }] }] };
    },
    "accounts:delete": ({ idToken }) => (accounts.delete(sessions.get(idToken)?.email) ? {} : null),
    token: ({ refresh_token: given }) => {
      const email = [...accounts].find((item) => refresh_token(item) === given);
      if (!email) return null;
      const token = session(email);
      return { access_token: token, id_token: token, refresh_token: given, expires_in: "3600", token_type: "Bearer", user_id: uid_of(email) };
    },
  };
  return {
    /** Who a request comes from, as the server would learn it from a verified Firebase token. */
    authorize: async (request, path) => {
      if (!path.startsWith("/api/")) return true;
      const found = sessions.get(String(request.headers.authorization || "").replace(/^Bearer /, ""));
      return found ? { uid: found.uid, auth_time: found.auth_time } : false;
    },
    email_of: (uid) => ACCOUNTS.find((email) => uid_of(email) === uid),
    answers: (path) => SERVICE.test(path),
    async handle(request, response, path) {
      const name = SERVICE.exec(path)[1];
      let body = "";
      for await (const chunk of request) body += chunk;
      const given = request.headers["content-type"]?.includes("json") ? JSON.parse(body || "{}") : Object.fromEntries(new URLSearchParams(body));
      const answer = Object.hasOwn(answers, name) ? answers[name](given) : null;
      response.writeHead(answer ? 200 : 400, { "Content-Type": "application/json" });
      response.end(JSON.stringify(answer ?? { error: { code: 400, message: "INVALID_LOGIN_CREDENTIALS" } }));
    },
  };
}
