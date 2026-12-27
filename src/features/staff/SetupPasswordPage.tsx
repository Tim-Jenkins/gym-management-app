import { SETUP_LINK_UNUSABLE_MESSAGE } from "./model";
import { findUsableSetupLink } from "./server/repository";
import { SetupPasswordForm } from "./ui/SetupPasswordForm";

export async function SetupPasswordPage({ token }: { readonly token: string }) {
  const account = await findUsableSetupLink(token, new Date());
  return (
    <main>
      <h1>Set your staff password</h1>
      {account === undefined ? (
        <p role="alert">{SETUP_LINK_UNUSABLE_MESSAGE}</p>
      ) : (
        <>
          <p>
            Welcome, {account.name}. Choose a password for {account.email}.
          </p>
          <SetupPasswordForm token={token} email={account.email} />
        </>
      )}
    </main>
  );
}
