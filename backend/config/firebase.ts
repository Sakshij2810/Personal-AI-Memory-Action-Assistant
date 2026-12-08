import { cert, initializeApp } from "firebase-admin/app";
import fs from "node:fs";
import path from "node:path";

const projectId = process.env.FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

let credential;

if (projectId && clientEmail && privateKey) {
  credential = cert({ projectId, clientEmail, privateKey });
} else if (process.env.NODE_ENV !== "production") {
  const serviceAccountPath = path.resolve("serviceAccountKey.json");

  if (!fs.existsSync(serviceAccountPath)) {
    throw new Error("Firebase service account credentials are missing.");
  }

  const serviceAccount = JSON.parse(
    fs.readFileSync(serviceAccountPath, "utf8"),
  );

  credential = cert({
    projectId: serviceAccount.project_id,
    clientEmail: serviceAccount.client_email,
    privateKey: serviceAccount.private_key,
  });
} else {
  throw new Error("Firebase environment credentials are required in production.");
}

export const app = initializeApp({ credential });
