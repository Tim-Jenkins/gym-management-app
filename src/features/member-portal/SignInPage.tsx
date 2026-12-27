import { redirect } from "next/navigation";
import { PORTAL_HOME_PATH, PORTAL_SIGN_UP_PATH } from "./model";
import { currentMember } from "./server/signed-in-member";
import { SignInForm } from "./ui/SignInForm";

export async function SignInPage() {
  if ((await currentMember()) !== undefined) redirect(PORTAL_HOME_PATH);
  return (
    <main>
      <h1>Sign in</h1>
      <SignInForm />
      <p>
        New here? <a href={PORTAL_SIGN_UP_PATH}>Sign up</a>
      </p>
    </main>
  );
}
