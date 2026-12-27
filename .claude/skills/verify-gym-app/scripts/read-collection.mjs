import pg from "pg";
import { appTables, withClient } from "../../../../scripts/database.mjs";

pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

const [url, collection] = process.argv.slice(2);
const table = collection.replaceAll("-", "_");

function camel(name) {
  return name.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
}

function asStored(row) {
  return Object.fromEntries(
    Object.entries(row)
      .filter(([key]) => key !== "seq")
      .map(([key, value]) => [camel(key), value instanceof Date ? value.toISOString() : value]),
  );
}

const shapes = {
  members: ({ membershipPlan, membershipStartsOn, membershipLastDay, ...member }) => ({
    ...member,
    membership: membershipPlan === null ? null : { plan: membershipPlan, startsOn: membershipStartsOn, lastDay: membershipLastDay },
  }),
  bookings: ({ entitlement, classPackId, ...booking }) => ({
    ...booking,
    entitlement: classPackId === null ? { kind: entitlement } : { kind: entitlement, packId: classPackId },
  }),
};

const items = await withClient(url, async (client) => {
  if (!(await appTables(client)).includes(table)) throw new Error(`no collection '${collection}' (looked for table ${table})`);
  const { rows } = await client.query(`select * from "${table}" order by seq`);
  return rows.map(asStored).map(shapes[table] ?? ((item) => item));
});
process.stdout.write(JSON.stringify(items));
