import { Suspense } from "react";
import { PayForm } from "@/components/pay-form";

export default function PayTargetsPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted">…</p>}>
      <PayForm />
    </Suspense>
  );
}
