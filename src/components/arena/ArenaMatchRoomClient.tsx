                          : "Answer before the timer runs out"}
                    </span>
                  </div>
                  <h2 id="drop-zone-question-title" className="mt-3 text-lg font-black leading-snug text-white sm:text-xl">
                    {snapshot.activeQuestion.prompt}
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    Answer correctly to earn one coin push. A wrong answer passes this same question to your opponent.
                  </p>
                  {snapshot.activeQuestion.answerRevealed ? (
                    <div className="mt-4 rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3">
                      <p className="text-sm font-bold text-emerald-200">
                        Correct answer: {snapshot.activeQuestion.options[snapshot.activeQuestion.correctIndex ?? -1] ?? "Revealed"}
                      </p>
                      {snapshot.activeQuestion.explanation ? (
                        <p className="mt-1 text-xs leading-relaxed text-emerald-100/85">{snapshot.activeQuestion.explanation}</p>
                      ) : null}
                      <p className="mt-2 text-xs font-semibold text-white">
                        {snapshot.dropZoneState?.phase === "awaiting_drop"
                          ? (snapshot.dropZoneState.activeQuizPlayerId === viewerUserId
                            ? "You earned the push. Release your coin on the pusher."
                            : "The answering player earned the coin push.")
                          : snapshot.dropZoneState?.phase === "computer_aiming"
                            ? "The computer answered correctly and is preparing its coin push."
                            : "The question has been resolved."}
                      </p>
                    </div>
                  ) : (
                    <>
                      {snapshot.dropZoneState.lastIncorrectAnswererId === viewerUserId ? (
                        <p className="mt-3 rounded-lg bg-rose-400/10 px-3 py-2 text-xs font-bold text-rose-100">
                          Your answer was incorrect. The same question has passed to your opponent.
                        </p>
                      ) : snapshot.dropZoneState?.phase === "awaiting_opponent_answer" &&
                      snapshot.dropZoneState.activeQuizPlayerId === viewerUserId ? (
                        <p className="mt-3 rounded-lg bg-amber-400/10 px-3 py-2 text-xs font-bold text-amber-100">
                          Your opponent missed it. The same question is now yours to answer.
                        </p>
                      ) : snapshot.dropZoneState?.phase === "computer_answering" ? (
                        <p className="mt-3 rounded-lg bg-sky-400/10 px-3 py-2 text-xs font-bold text-sky-100">
                          Your opponent is considering the question…
                        </p>
                      ) : null}
                      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {snapshot.activeQuestion.options.map((option, index) => {
                          const canAnswer =
                            Boolean(viewerUserId) &&
                            isParticipant &&
                            role === "contestant" &&
                            snapshot.dropZoneState?.activeQuizPlayerId === viewerUserId &&
                            (snapshot.dropZoneState?.phase === "awaiting_answer" ||
                              snapshot.dropZoneState?.phase === "awaiting_opponent_answer");
                          return (
                            <button
                              key={`${snapshot.activeQuestion?.questionId}-${index}`}
                              type="button"
                              disabled={!canAnswer || actionBusy}
                              onClick={() => {
                                if (!viewerUserId || !snapshot.activeQuestion) return;
                                void handleDispatchAction({
                                  gameType: "drop_zone",
                                  type: "submit_answer",
                                  playerId: viewerUserId,
                                  questionId: snapshot.activeQuestion.questionId,
                                  selectedIndex: index,
                                });
                              }}
                              className="min-h-12 rounded-xl border border-white/15 bg-[#101D3C] px-4 py-3 text-left text-sm font-semibold text-white transition hover:border-[#D4AF37] hover:bg-[#1B2B52] disabled:cursor-not-allowed disabled:opacity-55"
                            >
                              <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-md bg-white/10 text-[11px] font-black text-[#F5D77B]">
                                {String.fromCharCode(65 + index)}
                              </span>
                              {option}
                            </button>
                          );
                        })}