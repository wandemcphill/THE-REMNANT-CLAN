import React, { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import type { QuizQuestion } from '../types';
import { CATEGORY_LABEL_MAP, DIFFICULTY_META } from '../data/categories';

interface QuizQuestionDisplayProps {
  question: QuizQuestion;
  questionNumber: number;
  totalQuestions: number;
  timeRemainingMs: number;
  totalTimeMs: number;
  isLocked: boolean;
}

type SpeechRecognitionResultLike = { 0?: { transcript?: string }; length: number };
type SpeechRecognitionEventLike = { results: ArrayLike<SpeechRecognitionResultLike> };
type SpeechRecognitionErrorLike = { error?: string };
type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

export const QuizQuestionDisplay: React.FC<QuizQuestionDisplayProps> = ({
  question,
  questionNumber,
  totalQuestions,
  timeRemainingMs,
  totalTimeMs,
  isLocked,
}) => {
  const secondsLeft = Math.ceil(timeRemainingMs / 1000);
  const ratio = Math.max(0, Math.min(1, timeRemainingMs / Math.max(1, totalTimeMs)));
  const isUrgent = !isLocked && secondsLeft <= 5 && secondsLeft > 0;
  const catMeta = CATEGORY_LABEL_MAP[question.category];
  const diffMeta = DIFFICULTY_META[question.difficulty];

  const [audioPlaying, setAudioPlaying] = useState(false);
  const [speechPracticeStatus, setSpeechPracticeStatus] = useState<
    'idle' | 'listening' | 'complete' | 'unsupported' | 'denied' | 'error'
  >('idle');
  const [spokenTranscript, setSpokenTranscript] = useState('');
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => {
    setAudioPlaying(false);
    setSpeechPracticeStatus('idle');
    setSpokenTranscript('');
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      recognitionRef.current?.stop();
      recognitionRef.current = null;
    };
  }, [question.id]);

  const playListeningStimulus = () => {
    if (!question.stimulusText || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(question.stimulusText);
    utterance.lang = 'en-GB';
    utterance.rate = 0.88;
    utterance.onstart = () => setAudioPlaying(true);
    utterance.onend = () => setAudioPlaying(false);
    utterance.onerror = () => setAudioPlaying(false);
    window.speechSynthesis.speak(utterance);
  };

  const toggleSpeechPractice = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
      setSpeechPracticeStatus(spokenTranscript ? 'complete' : 'idle');
      return;
    }
    const speechWindow = window as Window & {
      SpeechRecognition?: BrowserSpeechRecognitionConstructor;
      webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
    };
    const Recognition =
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setSpeechPracticeStatus('unsupported');
      return;
    }
    try {
      const recognition = new Recognition();
      recognition.lang = 'en-GB';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onresult = (event) => {
        const chunks: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const transcript = event.results[i]?.[0]?.transcript;
          if (transcript) chunks.push(transcript);
        }
        setSpokenTranscript(chunks.join(' ').trim());
      };
      recognition.onerror = (event) => {
        setSpeechPracticeStatus(
          event.error === 'not-allowed' || event.error === 'service-not-allowed'
            ? 'denied'
            : 'error'
        );
        recognitionRef.current = null;
      };
      recognition.onend = () => {
        recognitionRef.current = null;
        setSpeechPracticeStatus((current) =>
          current === 'denied' || current === 'error'
            ? current
            : spokenTranscript.trim()
              ? 'complete'
              : 'idle'
        );
      };
      recognitionRef.current = recognition;
      setSpokenTranscript('');
      setSpeechPracticeStatus('listening');
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setSpeechPracticeStatus('error');
    }
  };

  const stimulusLabel =
    question.stimulusMode === 'reading'
      ? 'Reading passage'
      : question.stimulusMode === 'listening'
        ? 'Listening practice'
        : question.stimulusMode === 'writing'
          ? 'Writing task'
          : question.stimulusMode === 'speaking'
            ? 'Speaking practice'
            : null;

  const barColor =
    secondsLeft <= 5
      ? '#F97360'
      : secondsLeft <= Math.ceil(totalTimeMs / 2000)
        ? '#F5B731'
        : '#38BDF8';

  return (
    <section
      aria-label={`Question ${questionNumber} of ${totalQuestions}`}
      className="trc-panel-strong trc-panel-enter rounded-2xl p-4 sm:p-6"
    >
      {/* Top Broadcast Metadata Strip (Zero-pill clean typography) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-medium text-slate-300">
          <span style={{ color: catMeta?.accentHex ?? '#38BDF8' }} className="font-semibold">
            {catMeta?.label ?? question.category}
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span
            className={`font-semibold ${
              question.difficulty === 'challenge'
                ? 'text-[#FCA5A5]'
                : question.difficulty === 'standard'
                  ? 'text-[#FDE68A]'
                  : 'text-emerald-300'
            }`}
          >
            {diffMeta.label}
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="trc-mono text-slate-400">
            Q{questionNumber}/{totalQuestions}
          </span>
        </div>

        {/* High-Visibility Countdown Clock */}
        <div
          data-testid="question-timer"
          role="timer"
          aria-live="off"
          aria-label={`${secondsLeft} seconds remaining`}
          className={`flex items-center gap-2 rounded-xl px-3 py-1.5 border ${
            isUrgent
              ? 'trc-urgent-pulse bg-[#3B1219] border-[#F97360] text-[#FCA5A5]'
              : 'bg-[#0C173C] border-slate-700/80 text-white'
          }`}
        >
          <Clock
            className={`w-4 h-4 ${isUrgent ? 'text-[#F97360]' : 'text-[#38BDF8]'}`}
            aria-hidden="true"
          />
          <span className="trc-mono text-lg sm:text-xl font-bold leading-none">
            {secondsLeft}s
          </span>
        </div>
      </div>

      {/* Animated Countdown Bar (GPU transform scaleX) */}
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
        <div
          className="h-full origin-left rounded-full transition-colors duration-200"
          style={{
            transform: `scaleX(${ratio})`,
            backgroundColor: barColor,
          }}
        />
      </div>

      {/* Dominant Question Headline */}
      <h2
        data-testid="question-prompt"
        className="trc-display mt-4 sm:mt-5 text-xl sm:text-2xl lg:text-[26px] font-bold leading-snug text-white"
      >
        {question.prompt}
      </h2>

      {question.stimulusMode && question.stimulusText && (
        <div
          data-testid={'question-stimulus-' + question.stimulusMode}
          className="mt-4 rounded-xl border border-violet-300/25 bg-[#10183A] p-3.5 sm:p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-violet-200">
              {stimulusLabel}
            </div>
            {question.stimulusMode === 'listening' && (
              <button
                type="button"
                data-testid="play-listening-stimulus"
                onClick={playListeningStimulus}
                className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-violet-300/40 bg-violet-400/10 px-3 text-xs font-bold text-violet-100 hover:bg-violet-400/20"
              >
                <span aria-hidden="true">{audioPlaying ? '◼' : '▶'}</span>
                {audioPlaying ? 'Playing audio…' : 'Play / replay audio'}
              </button>
            )}
          </div>

          {question.stimulusMode === 'listening' ? (
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              Listen carefully. You can replay the recording. The transcript is revealed after you answer.
            </p>
          ) : (
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-100">
              {question.stimulusText}
            </p>
          )}

          {question.stimulusMode === 'speaking' && (
            <div className="mt-3 rounded-lg border border-white/10 bg-[#080F27] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">
                  Say your response aloud before choosing the best answer.
                </span>
                <button
                  type="button"
                  data-testid="record-speaking-response"
                  onClick={toggleSpeechPractice}
                  className={'min-h-[38px] rounded-lg px-3 text-xs font-extrabold ' + (
                    speechPracticeStatus === 'listening'
                      ? 'border border-rose-300/50 bg-rose-500/15 text-rose-100'
                      : 'border border-emerald-300/40 bg-emerald-500/10 text-emerald-100'
                  )}
                >
                  {speechPracticeStatus === 'listening' ? 'Stop recording' : 'Practise with microphone'}
                </button>
              </div>
              {spokenTranscript && (
                <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-200">
                  <strong className="text-emerald-200">Your transcript:</strong> {spokenTranscript}
                </p>
              )}
              {speechPracticeStatus === 'unsupported' && (
                <p className="mt-2 text-xs text-amber-200">
                  Live speech transcription is not available in this browser. You can still practise aloud and choose your best response.
                </p>
              )}
              {speechPracticeStatus === 'denied' && (
                <p className="mt-2 text-xs text-amber-200">
                  Microphone permission was not granted. Allow microphone access in your browser to use speech practice.
                </p>
              )}
              {speechPracticeStatus === 'error' && (
                <p className="mt-2 text-xs text-amber-200">
                  Speech recognition could not start. Check your microphone and try again.
                </p>
              )}
            </div>
          )}

          {question.stimulusMode === 'listening' && isLocked && (
            <details className="mt-3 rounded-lg border border-white/10 bg-[#080F27] p-3">
              <summary className="cursor-pointer text-xs font-bold text-violet-200">
                Reveal listening transcript
              </summary>
              <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-200">
                {question.stimulusText}
              </p>
            </details>
          )}
        </div>
      )}

      {question.flagAssetPath && (
        <div data-testid="question-flag-card" className="mt-4 flex justify-center">
          <div className="rounded-xl border-2 border-white/20 bg-[#060B20] p-2 shadow-lg">
            <img
              src={question.flagAssetPath}
              alt="National flag visual clue"
              className="h-24 w-36 sm:h-28 sm:w-44 rounded-lg object-cover"
            />
          </div>
        </div>
      )}
    </section>
  );
};
