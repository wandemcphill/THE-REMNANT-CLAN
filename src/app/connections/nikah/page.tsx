import { Suspense } from "react";
import { NikahHub } from "@/components/connections/NikahHub";

export default function NikahPage() {
  return (
    <Suspense fallback={null}>
      <NikahHub />
    </Suspense>
  );
}
