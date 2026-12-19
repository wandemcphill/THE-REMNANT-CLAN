import { redirect } from "next/navigation";

/** Alias route for the TRC Shop — forwards cleanly to the live Stickers & Gifts storefront. */
export default function ShopRedirectPage() {
  redirect("/stickers");
}
