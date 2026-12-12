import type { Page } from "@playwright/test";

/**
 * Signs the isolated Dyad test user into the app.
 *
 * The app keeps its Supabase session in an in-memory storage adapter
 * (see securetrust/src/integrations/supabase/client.ts), so a session
 * written to localStorage from Node would never be seen by the app.
 * Instead we sign in with the app's own Supabase client inside the page,
 * which stores the session exactly where the app reads it from.
 *
 * Credentials come from DYAD_TEST_USER_* env vars provisioned per test
 * case by Dyad. Read them inside the function, never at module scope.
 */
export async function signIn(page: Page): Promise<string> {
  const email = process.env.DYAD_TEST_USER_EMAIL;
  const password = process.env.DYAD_TEST_USER_PASSWORD;
  if (!email || !password) {
    throw new Error(
      "DYAD_TEST_USER_EMAIL / DYAD_TEST_USER_PASSWORD are not set. " +
        "This test needs the isolated test user provisioned by Dyad.",
    );
  }

  await page.goto("/");

  const userId = await page.evaluate(
    async ({ email, password }) => {
      // The app's Supabase client is not exposed globally, so create a
      // client with the same in-memory storage adapter the app uses and
      // sign in through it. The app's own client shares the same adapter
      // semantics via its module-level Map — but a fresh client here has
      // its own Map. To land the session where the app reads it, we use
      // the app's client by importing its module through Vite's dev URL.
      const mod = await import("/src/integrations/supabase/client.ts");
      const supabase = mod.supabase;
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw new Error(`signInWithPassword failed: ${error.message}`);
      if (!data.user) throw new Error("signInWithPassword returned no user");
      return data.user.id;
    },
    { email, password },
  );

  return userId;
}
