import { Suspense } from "react";
import BookingFlow from "./BookingFlow";

export default function Page() {
  return (
    <Suspense fallback={<div className="card">Loading…</div>}>
      <BookingFlow />
    </Suspense>
  );
}
