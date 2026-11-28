// Sends an SMS through Twilio. In development, with no Twilio keys set,
// the message is printed to the terminal so you can test the OTP flow for free.
export async function sendSms(to: string, body: string): Promise<void> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;

  if (!sid || !token || !from) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SMS provider is not configured (TWILIO_* env vars).");
    }
    console.log(`\n[DEV SMS] to ${to}: ${body}\n`);
    return;
  }

  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: from, Body: body }),
    },
  );
  if (!res.ok) throw new Error(`SMS failed (${res.status}): ${await res.text()}`);
}
