import type { Profile } from "@/types/database";

/** Minimal profile fields needed by the shared navigation shell. */
export type ShellProfile = Pick<
  Profile,
  "id" | "username" | "display_name" | "role" | "avatar_url"
> | null;
