import { describe, expect, it } from "vitest";
import {
  getLagosCalendarDateParts,
  lagosMidnightIsoForDate,
  sanitizeBirthdayMediaItems,
  splitTodayAndUpcomingBirthdays,
} from "../birthdays";
import type { Profile } from "@/types/database";

describe("TRC Birthday Celebrations Lane — Africa/Lagos & media sanitization", () => {
  it("computes Africa/Lagos calendar dates across UTC midnight crossover", () => {
    // 2027-05-09 23:30 UTC is 2027-05-10 00:30 Africa/Lagos (UTC+1)
    const lagos = getLagosCalendarDateParts(new Date("2027-05-09T23:30:00.000Z"));
    expect(lagos).toEqual({
      year: 2027,
      month: 5,
      day: 10,
      isoDate: "2027-05-10",
    });

    expect(lagosMidnightIsoForDate("2027-05-10")).toBe("2027-05-09T23:00:00.000Z");
  });

  it("matches today's celebrants using Africa/Lagos calendar date", () => {
    const profiles = [
      { id: "u1", username: "lagos_today", birth_month: 5, birth_day: 10 },
      { id: "u2", username: "utc_yesterday", birth_month: 5, birth_day: 9 },
    ] as unknown as Profile[];

    const { todaysCelebrants, upcomingCelebrants } = splitTodayAndUpcomingBirthdays(
      profiles,
      new Date("2027-05-09T23:30:00.000Z")
    );

    expect(todaysCelebrants.map((p) => p.id)).toEqual(["u1"]);
    expect(upcomingCelebrants.map((p) => p.id)).toEqual(["u2"]);
  });

  it("sanitizes photo and video media items and strips non-http URLs", () => {
    const items = sanitizeBirthdayMediaItems([
      {
        url: "https://res.cloudinary.com/trc/image/upload/v1/birthday/photo.webp",
        mediaType: "image",
        caption: "Cake!",
      },
      { url: "/api/media/r2/user/birthday_spotlight-123-abc.mp4", mediaType: "video" },
      { url: "/api/media/supabase/user/birthday_spotlight-123-abc.webp", mediaType: "image" },
      { url: "https://cdn.trc.test/unverified.jpg", mediaType: "image" },
      { url: "javascript:alert(1)", mediaType: "image" },
      { url: "https://res.cloudinary.com.evil.test/image/upload/x.jpg", mediaType: "image" },
      {
        url: "https://res.cloudinary.com/trc/video/upload/v1/birthday/clip.mp4",
        mediaType: "image",
      },
    ]);
    expect(items).toEqual([
      {
        url: "https://res.cloudinary.com/trc/image/upload/v1/birthday/photo.webp",
        mediaType: "image",
        caption: "Cake!",
      },
      { url: "/api/media/r2/user/birthday_spotlight-123-abc.mp4", mediaType: "video" },
      { url: "/api/media/supabase/user/birthday_spotlight-123-abc.webp", mediaType: "image" },
    ]);
  });

  it("binds attached birthday media to the authenticated staff uploader", () => {
    const uploaderId = "12345678-1234-4234-8234-123456789012";
    const items = sanitizeBirthdayMediaItems(
      [
        {
          url: "https://res.cloudinary.com/trc/image/upload/v1/trc/birthday_spotlight/12345678-birthday_spotlight-123-a.webp",
          mediaType: "image",
        },
        {
          url: "/api/media/r2/12345678-1234-4234-8234-123456789012/birthday_spotlight-123-a.mp4",
          mediaType: "video",
        },
        {
          url: "/api/media/r2/87654321-1234-4234-8234-123456789012/birthday_spotlight-123-b.webp",
          mediaType: "image",
        },
      ],
      uploaderId
    );
    expect(items).toHaveLength(2);
  });
});
