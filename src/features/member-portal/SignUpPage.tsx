import { redirect } from "next/navigation";
import { PORTAL_HOME_PATH, PORTAL_PATH } from "./model";
import { currentMember } from "./server/signed-in-member";
import { SignUpForm } from "./ui/SignUpForm";

export async function SignUpPage() {
  if ((await currentMember()) !== undefined) redirect(PORTAL_HOME_PATH);
  return (
    <main>
      <h1>Sign up</h1>
      <SignUpForm />
      <p>
        Already a member? <a href={PORTAL_PATH}>Sign in</a>
      </p>
    </main>
  );
}
