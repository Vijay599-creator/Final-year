import { test, expect } from "@playwright/test";
import { signIn } from "./fixtures/test-user";

/**
 * Critical journey: a beneficiary signs in, enrolls a household, submits
 * e-KYC (auto-approved when the member record is complete), receives a
 * card, generates its signed QR verification token, and anyone — signed
 * out — can confirm the card is a valid test record on the public
 * /verify page. A tampered token must be rejected as invalid.
 *
 * Data setup goes through the app's own RPCs (st_act / st_card_token)
 * using the signed-in test user's session, exactly as the UI calls them.
 */
test("beneficiary card verifies publicly and tampered tokens are rejected", async ({
  page,
}) => {
  // 1. Sign in as the isolated beneficiary test user.
  await signIn(page);

  // The workspace should greet the signed-in beneficiary.
  await expect(
    page.getByRole("heading", { name: "Welcome to your workspace" }),
  ).toBeVisible();
  await expect(page.getByText("beneficiary (mobile OTP)")).toBeVisible();

  // 2. Enroll a household, submit e-KYC, and mint the card's QR token —
  //    all through the app's own Supabase client and RPCs.
  const token = await page.evaluate(async () => {
    const mod = await import("/src/integrations/supabase/client.ts");
    const supabase = mod.supabase;

    // Enroll (same payload shape as the Enroll form submits).
    const { data: beneficiaryId, error: enrollError } = await supabase.rpc(
      "st_act",
      {
        action: "enroll",
        target: null,
        value: JSON.stringify({
          full_name: "Test Beneficiary",
          state: "Maharashtra",
          district: "Pune",
          locality_type: "Rural",
          locality: "Test Village",
          gender: "Female",
          birth_year: 1990,
          identity_ref: "DEMO-ID-TEST-001",
        }),
      },
    );
    if (enrollError) throw new Error(`enroll failed: ${enrollError.message}`);
    if (typeof beneficiaryId !== "string")
      throw new Error("enroll did not return a beneficiary id");

    // Find the primary member created by enrollment.
    const { data: members, error: membersError } = await supabase
      .from("st_members")
      .select("id")
      .eq("beneficiary_id", beneficiaryId)
      .limit(1);
    if (membersError)
      throw new Error(`member lookup failed: ${membersError.message}`);
    const memberId = members?.[0]?.id;
    if (!memberId) throw new Error("enrollment created no member");

    // Submit e-KYC. The member has name + gender + birth year, so the
    // score is 100 (> 80 threshold) and the request auto-approves,
    // which issues the card.
    const { error: ekycError } = await supabase.rpc("st_act", {
      action: "ekyc_submit",
      target: beneficiaryId,
      value: JSON.stringify({
        member_id: memberId,
        method: "otp",
        pin_code: "1234",
        consent: true,
        sample_portrait: true,
      }),
    });
    if (ekycError) throw new Error(`ekyc_submit failed: ${ekycError.message}`);

    // The card should now exist for this beneficiary.
    const { data: cards, error: cardsError } = await supabase
      .from("st_cards")
      .select("id")
      .eq("beneficiary_id", beneficiaryId)
      .limit(1);
    if (cardsError) throw new Error(`card lookup failed: ${cardsError.message}`);
    const cardId = cards?.[0]?.id;
    if (!cardId) throw new Error("e-KYC did not issue a card");

    // Mint the signed verification token (same RPC the QR generator uses).
    const { data: qrToken, error: tokenError } = await supabase.rpc(
      "st_card_token",
      { card: cardId },
    );
    if (tokenError) throw new Error(`st_card_token failed: ${tokenError.message}`);
    if (typeof qrToken !== "string" || !qrToken.startsWith("st1."))
      throw new Error("st_card_token did not return an st1. token");

    return qrToken;
  });

  // 3. Sign out, then open the public verification link — the journey a
  //    hospital desk or family member takes when scanning the QR code.
  await page.evaluate(async () => {
    const mod = await import("/src/integrations/supabase/client.ts");
    await mod.supabase.auth.signOut({ scope: "local" });
  });

  await page.goto(`/verify#${token}`);
  await expect(
    page.getByRole("heading", { name: "Verify a card QR code" }),
  ).toBeVisible();
  await expect(page.getByText("Valid test record")).toBeVisible();
  await expect(
    page.getByText("This test card is active. It does not establish coverage or identity."),
  ).toBeVisible();

  // 4. A tampered signature must be rejected — flip the last hex digit.
  //    Navigate away and back so the page mounts fresh (each QR scan is a
  //    fresh page load; the app only auto-checks the hash on mount).
  const tampered =
    token.slice(0, -1) + (token.endsWith("0") ? "1" : "0");
  await page.goto("/");
  await page.goto(`/verify#${tampered}`);
  await expect(page.getByText("Invalid QR")).toBeVisible();
  await expect(
    page.getByText("This code is malformed or its signature could not be verified."),
  ).toBeVisible();
});
