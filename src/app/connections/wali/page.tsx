import { Suspense } from "react";
import { NikahHub } from "@/components/connections/NikahHub";

export default function WaliPage() {
  return (
    <Suspense fallback={null}>
      <NikahHub initial="wali" />
    </Suspense>
  );
}
