import { findUsableSetupLink } from "./server/repository";
import { SetupPasswordForm } from "./ui/SetupPasswordForm";

export async function SetupPasswordPage({ token }: { readonly token: string }) {
  const account = await findUsableSetupLink(token, new Date());
  return (
    <main>
      <h1>Set your staff password</h1>
      <SetupPasswordForm token={token} account={account ?? null} />
    </main>
  );
}
