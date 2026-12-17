import { Suspense } from "react";
import { NikahHub } from "@/components/connections/NikahHub";

export default function NikahWaliPage() {
  return (
    <Suspense fallback={null}>
      <NikahHub initial="wali" />
    </Suspense>
  );
}
