import { redirect } from "next/navigation";
import { STAFF_HOME_PATH } from "./model";
import { currentStaff } from "./server/signed-in-staff";
import { StaffSignInForm } from "./ui/StaffSignInForm";

export async function StaffSignInPage() {
  if ((await currentStaff()) !== undefined) redirect(STAFF_HOME_PATH);
  return (
    <main>
      <h1>Staff sign in</h1>
      <StaffSignInForm />
      <p>
        Here to book a class? Go to the <a href="/portal">member portal</a>.
      </p>
    </main>
  );
}
