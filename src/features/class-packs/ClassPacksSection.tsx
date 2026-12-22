import { formatStudioDate } from "@/features/members";
import { creditsLabel, remainingCredits, totalRemainingCredits } from "./model";
import { listClassPacks } from "./server/repository";
import { SellClassPackForm } from "./ui/SellClassPackForm";

export async function ClassPacksSection({ memberId }: { readonly memberId: string }) {
  const packs = await listClassPacks(memberId);
  return (
    <section aria-labelledby="class-packs-heading">
      <h2 id="class-packs-heading">Class packs</h2>
      <p>
        Credit balance: <strong data-testid="credit-balance">{creditsLabel(totalRemainingCredits(packs))}</strong>
      </p>
      <SellClassPackForm memberId={memberId} />
      {packs.length === 0 ? (
        <p data-testid="class-packs-empty">No class packs yet.</p>
      ) : (
        <table aria-label="Class packs">
          <thead>
            <tr>
              <th scope="col">Sold</th>
              <th scope="col">Credits left</th>
            </tr>
          </thead>
          <tbody>
            {packs.map((pack) => (
              <tr key={pack.id} data-testid="class-pack-row">
                <td>{formatStudioDate(new Date(pack.soldAt))}</td>
                <td data-testid="class-pack-remaining">{`${String(remainingCredits(pack))} of ${String(pack.credits)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
