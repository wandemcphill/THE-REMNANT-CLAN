import { redirect } from "next/navigation";

/** Alias route for the TRC Quiz destination — forwards cleanly to /quizzes. */
export default function QuizRedirectPage() {
  redirect("/quizzes");
}
