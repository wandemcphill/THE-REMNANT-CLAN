import type { Metadata } from "next";
import { PrivateRoomRequestsClient } from "@/components/games/PrivateRoomRequestsClient";

export const metadata: Metadata = {
  title: "Private Room Requests | The Remnant Clan",
  description: "Request and manage access to private TRC game rooms.",
};

export default function PrivateRoomRequestsPage() {
  return <PrivateRoomRequestsClient />;
}
