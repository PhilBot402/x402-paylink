import { Suspense } from "react";
import { PayForm } from "@/components/pay-form";

export default function PayPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted">Loading paylink…</p>}>
      <PayForm />
    </Suspense>
  );
}
