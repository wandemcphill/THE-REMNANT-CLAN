import { redirect } from "next/navigation";

/** Legacy informal listings replaced by ledger-backed marketplace. */
export default function CoinsRedirectPage() {
  redirect("/marketplace/buy");
}
