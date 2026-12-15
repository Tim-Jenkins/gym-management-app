import { listClassTypes } from "./server/repository";
import { AddClassTypeForm } from "./ui/AddClassTypeForm";
import { ClassTypeList } from "./ui/ClassTypeList";

export async function ClassTypesPage() {
  const classTypes = await listClassTypes();
  return (
    <main>
      <h1>Class types</h1>
      <AddClassTypeForm />
      <ClassTypeList classTypes={classTypes} />
    </main>
  );
}
