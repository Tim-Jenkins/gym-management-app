import type { ClassType } from "../model";

export function ClassTypeList({ classTypes }: { readonly classTypes: readonly ClassType[] }) {
  if (classTypes.length === 0) {
    return <p data-testid="class-types-empty">No class types yet. Add the first one above.</p>;
  }
  return (
    <table aria-label="Class types">
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Default duration</th>
          <th scope="col">Default capacity</th>
        </tr>
      </thead>
      <tbody>
        {classTypes.map((classType) => (
          <tr key={classType.id} data-testid="class-type-row">
            <td>{classType.name}</td>
            <td>{`${String(classType.defaultDurationMinutes)} min`}</td>
            <td>{classType.defaultCapacity}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
