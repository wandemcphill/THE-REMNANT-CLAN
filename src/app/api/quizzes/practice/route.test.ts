import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/quizzes/practice/route";
import { getPackQuestionById } from "@/lib/quiz-packs/service";

function makeReq(payload: Record<string, unknown>) {
  return new Request("http://localhost/api/quizzes/practice", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

describe("POST /api/quizzes/practice", () => {
  it("starts a round without leaking correctIndex and grades via signed HMAC token", async () => {
    const startRes = await POST(
      makeReq({
        action: "start",
        packId: "mathematics",
        difficulty: "medium",
        count: 5,
      }),
    );
    expect(startRes.status).toBe(200);
    const startJson = await startRes.json();
    expect(startJson.ok).toBe(true);
    expect(typeof startJson.practiceToken).toBe("string");
    expect(startJson.questions).toHaveLength(5);

    const first = startJson.questions[0];
    expect(first).not.toHaveProperty("correctIndex");
    expect(first).not.toHaveProperty("explanation");
    expect(first.options).toHaveLength(4);

    // Look up canonical answer on server to verify grading accuracy
    const canonical = getPackQuestionById(first.id);
    expect(canonical).not.toBeNull();

    const answerRes = await POST(
      makeReq({
        action: "answer",
        practiceToken: startJson.practiceToken,
        questionId: first.id,
        selectedIndex: canonical!.correctIndex,
      }),
    );
    expect(answerRes.status).toBe(200);
    const answerJson = await answerRes.json();
    expect(answerJson.ok).toBe(true);
    expect(answerJson.isCorrect).toBe(true);
    expect(answerJson.correctIndex).toBe(canonical!.correctIndex);
    expect(answerJson.pointsAwarded).toBeGreaterThan(0);
    expect(typeof answerJson.explanation).toBe("string");
  });

  it("rejects tampered practice tokens and unknown pack IDs", async () => {
    const badPack = await POST(makeReq({ action: "start", packId: "nonexistent_pack" }));
    expect(badPack.status).toBe(400);

    const badToken = await POST(
      makeReq({
        action: "answer",
        practiceToken: "tampered.token",
        questionId: "mathematics:0",
        selectedIndex: 0,
      }),
    );
    expect(badToken.status).toBe(400);
  });
});
