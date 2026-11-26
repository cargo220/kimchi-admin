import { getRoutes } from "@/lib/queries";
import { PageHeader } from "@/components/status";
import { Calculator } from "./calculator";

export const dynamic = "force-dynamic";

export default function CalculatorPage() {
  const routes = getRoutes();
  return (
    <div className="space-y-6">
      <PageHeader
        title="출하 역산기"
      />
      <Calculator routes={routes} />
    </div>
  );
}
