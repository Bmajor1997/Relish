import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { deleteApp, initializeApp } from "@firebase/app";
import { connectAuthEmulator, inMemoryPersistence, initializeAuth, signInWithEmailAndPassword } from "@firebase/auth";
import { expect, it, onTestFinished } from "vitest";
import { create_sign_in_service, PASSWORD } from "../../../security/sign_in_service.mjs";

it("signs in through Firebase's own client and keeps two people apart", async () => {
  const service = create_sign_in_service();
  const server = createServer((request, response) => service.handle(request, response, request.url!.split("?")[0]));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  onTestFinished(() => void server.close());
  const app = initializeApp({ apiKey: "stand-in", projectId: "relish-journeys", appId: "1:1:web:1" });
  onTestFinished(() => deleteApp(app));
  const client = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(client, `http://127.0.0.1:${(server.address() as AddressInfo).port}`, { disableWarnings: true });

  await expect(signInWithEmailAndPassword(client, "ada@example.com", "wrong")).rejects.toMatchObject({ code: "auth/invalid-credential" });
  const known = async (name: string) => {
    const { user } = await signInWithEmailAndPassword(client, `${name}@example.com`, PASSWORD);
    const person = await service.authorize({ headers: { authorization: `Bearer ${await user.getIdToken()}` } }, "/api/account");
    return typeof person === "object" ? person.uid : undefined;
  };
  const ada = await known("ada");
  const ben = await known("ben");
  expect(ada).toBeTruthy();
  expect(ben).toBeTruthy();
  expect(ada).not.toBe(ben);
  expect(await known("ada")).toBe(ada);
  expect(await service.authorize({ headers: { authorization: "Bearer test-mode" } }, "/api/account")).toBe(false);
});
