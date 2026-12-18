import {
  getOptionalAjoActor,
  requireAuthenticatedAjoActor,
} from "@/lib/ajo/adapters/trc-auth";
import { assertAjoFeatureEnabled } from "@/lib/ajo/config";
import { AjoDomainError } from "@/lib/ajo/errors";
import { getAjoService } from "@/lib/ajo/runtime";
import { ContributionFrequency } from "@/lib/ajo/types";
import { jsonOk, readJsonBody, toAjoErrorResponse } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    assertAjoFeatureEnabled();
    await getOptionalAjoActor();
    const rooms = await getAjoService().listPublicRoomPreviews();
    return jsonOk({ rooms });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    assertAjoFeatureEnabled();
    const actor = await requireAuthenticatedAjoActor();
    const body = await readJsonBody(request);

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description =
      typeof body.description === "string" ? body.description.trim() : "";
    const category =
      typeof body.category === "string" ? body.category : "starter_newbies";
    const contributionAmountCoins = Number(body.contributionAmountCoins);
    const maxParticipants = Number(body.maxParticipants);
    const frequency = (
      typeof body.frequency === "string"
        ? body.frequency.toUpperCase()
        : ContributionFrequency.WEEKLY
    ) as ContributionFrequency;

    if (!name || name.length < 3) {
      throw new AjoDomainError("INVALID_NAME", "Room name must be at least 3 characters.", 400);
    }
    if (!Number.isFinite(contributionAmountCoins) || contributionAmountCoins < 100) {
      throw new AjoDomainError("INVALID_AMOUNT", "Contribution amount must be >= 100 TRC Coin.", 400);
    }

    const result = await getAjoService().createRoom({
      creatorUserId: actor.userId,
      name,
      description,
      category,
      contributionAmountCoins,
      frequency,
      customIntervalDays:
        body.customIntervalDays != null ? Number(body.customIntervalDays) : undefined,
      maxParticipants,
      gracePeriodHours:
        body.gracePeriodHours != null ? Number(body.gracePeriodHours) : 48,
      contributionDueDayLabel:
        typeof body.contributionDueDayLabel === "string"
          ? body.contributionDueDayLabel
          : undefined,
      visualAccent:
        typeof body.visualAccent === "string" ? body.visualAccent : undefined,
      parentRoomId:
        typeof body.parentRoomId === "string" ? body.parentRoomId : undefined,
      isPublic: body.isPublic !== false,
    });

    return jsonOk(result, 201);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
