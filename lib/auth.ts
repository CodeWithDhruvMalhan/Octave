import { betterAuth } from "better-auth";
import { pool } from "./db";

const googleReady = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export const auth = betterAuth({
  database: pool,
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,

  // Email + password
  emailAndPassword: { enabled: true, minPasswordLength: 8, autoSignIn: true },

  // Google (only switched on once the keys exist)
  socialProviders: googleReady
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID as string,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
        },
      }
    : {},

  // Same email via Google and via email/password = the same account.
  account: { accountLinking: { enabled: true, trustedProviders: ["google"] } },

  // Stay logged in for 30 days; the session is refreshed once a day while in use.
  session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
});
