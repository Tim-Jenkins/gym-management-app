import { setupLabel } from "./model";
import { listStaffAccounts } from "./server/repository";
import { requireStaff } from "./server/signed-in-staff";
import { AddStaffForm } from "./ui/AddStaffForm";
import { RemoveStaffButton } from "./ui/RemoveStaffButton";

export async function StaffPage() {
  const signedIn = await requireStaff();
  const staff = await listStaffAccounts(new Date());
  return (
    <main>
      <h1>Staff</h1>
      <p>Staff accounts sign in to this staff portal. They are separate from member accounts: a coach who also takes classes signs up as a member with a different email.</p>
      <AddStaffForm />
      <table aria-label="Staff accounts">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Email</th>
            <th scope="col">Sign-in</th>
            <th scope="col">Remove</th>
          </tr>
        </thead>
        <tbody>
          {staff.map((account) => (
            <tr key={account.id}>
              <td>{account.name}</td>
              <td>{account.email}</td>
              <td>{setupLabel(account.setup)}</td>
              <td>{account.id === signedIn.id ? "You" : <RemoveStaffButton accountId={account.id} name={account.name} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
