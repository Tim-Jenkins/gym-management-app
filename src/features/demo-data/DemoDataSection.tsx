import { isEmptyGym } from "./model";
import { gymContents } from "./server/contents";
import { LoadDemoDataForm } from "./ui/LoadDemoDataForm";

export async function DemoDataSection() {
  return <LoadDemoDataForm offered={isEmptyGym(await gymContents())} />;
}
