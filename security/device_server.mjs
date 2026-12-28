// The real recipe server for the journeys in security/android_journeys.py, with stand-ins for the services it calls.
// The sign-in, the subscription check and the AI provider are pretend, so a journey never reaches a live service. The
// routes, limits, Premium checks and saved copies are the server's own.
//
//   node security/device_server.mjs STATE_FILE
//
// STATE_FILE holds {"account": "name", "plan": "free" | "premium" | "unavailable"} and is read again on every request.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { create_app } from "../server/app.js";
import { PremiumVerificationError } from "../server/premium_access.js";
import { create_usage_store } from "../server/usage_store.js";
import { create_sign_in_service } from "./sign_in_service.mjs";

const state = () => JSON.parse(readFileSync(process.argv[2], "utf8"));
// Not in Relish's own library, because a dish from it opens at once and leaves nothing to choose.
const GUESSES = {
  kind: "meal",
  guesses: [
    { name: "Smoked Eel Gratin", confidence: "high" },
    { name: "Nettle Pie", confidence: "low" },
  ],
};

const sign_in = create_sign_in_service();

/** The app's test user, or one that signed in. Each journey names its own account, so none sees another's records. */
async function authorize(request, path) {
  if (request.headers.authorization !== "Bearer test-mode") return sign_in.authorize(request, path);
  return { uid: state().account, auth_time: Math.floor(Date.now() / 1000) };
}

async function premium() {
  const { plan } = state();
  if (!["free", "premium"].includes(plan)) throw new PremiumVerificationError();
  return plan === "premium";
}

/** Names two dishes for any photo. Every other AI request fails, as it does while the provider is down. */
async function provider(_url, options) {
  const photo = options.body.includes("input_image");
  const output = [{ type: "message", role: "assistant", content: [{ type: "output_text", text: JSON.stringify(GUESSES) }] }];
  return {
    ok: photo,
    status: photo ? 200 : 503,
    headers: { get: () => "stand-in" },
    json: async () =>
      photo
        ? { status: "completed", usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 }, output }
        : { error: { code: "server_error" } },
  };
}

const app = create_app({ env: { OPENAI_API_KEY: "stand-in" }, store: create_usage_store({}), authorize, premium, fetch_impl: provider });
createServer((request, response) => {
  response.on("close", () => console.log(request.method, String(request.url).split("?")[0], response.statusCode));
  const path = String(request.url).split("?")[0];
  return sign_in.answers(path) ? sign_in.handle(request, response, path) : app(request, response);
}).listen(8787, "127.0.0.1", () => console.log("ready"));
