import { redirect } from "next/navigation";

/** Root marketplace alias — forwards cleanly to the live Buy TRC Coin order book. */
export default function MarketplaceIndexPage() {
  redirect("/marketplace/buy");
}
