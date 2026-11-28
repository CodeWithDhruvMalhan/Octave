"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { type StudyClass, type StudyExam } from "@/lib/student-profile";

const classOptions: { value: StudyClass; label: string; detail: string }[] = [
  { value: "11th", label: "Class 11", detail: "Building your foundation" },
  { value: "12th", label: "Class 12", detail: "Preparing for your next step" },
  { value: "dropper", label: "Dropper", detail: "Focused on another attempt" },
];

const examOptions: { value: StudyExam; label: string; detail: string }[] = [
  { value: "jee", label: "JEE", detail: "Engineering entrance" },
  { value: "neet", label: "NEET", detail: "Medical entrance" },
  { value: "boards", label: "Boards", detail: "School board exams" },
];

function getErrorMessage(value: unknown) {
  if (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
  ) {
    return value.error;
  }
  return "Could not save your profile. Please try again.";
}

export default function OnboardingForm({ initialName }: { initialName: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(initialName);
  const [studyClass, setStudyClass] = useState<StudyClass | null>(null);
  const [exam, setExam] = useState<StudyExam | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const stepTitles = ["What should we call you?", "Which class are you in?", "Which exam are you preparing for?"];

  function continueToNextStep() {
    setError("");
    if (step === 0 && !name.trim()) {
      setError("Enter your name to continue.");
      return;
    }
    if (step === 1 && !studyClass) {
      setError("Choose your class to continue.");
      return;
    }
    setStep((current) => Math.min(current + 1, 2));
  }

  async function saveProfile() {
    if (!studyClass || !exam) {
      setError("Choose your class and exam to continue.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), studyClass, exam }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        throw new Error(getErrorMessage(result));
      }
      router.replace("/account");
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save your profile. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="onboarding" aria-labelledby="onboarding-title">
      <div
        className="onboarding-progress"
        role="progressbar"
        aria-label="Profile setup progress"
        aria-valuemin={1}
        aria-valuemax={3}
        aria-valuenow={step + 1}
        aria-valuetext={`Step ${step + 1} of 3`}
      >
        <span style={{ width: `${((step + 1) / 3) * 100}%` }} />
      </div>
      <p className="onboarding-step">STEP {step + 1} OF 3</p>
      <h1 id="onboarding-title">{stepTitles[step]}</h1>
      <p className="au-sub">
        {step === 0 && "Let’s set up your StudyForge profile."}
        {step === 1 && "We’ll tailor your study space to your current stage."}
        {step === 2 && "Choose the exam you’re focused on right now."}
      </p>

      {step === 0 && (
        <div className="onboarding-name">
          <label htmlFor="student-name">Your name</label>
          <input
            id="student-name"
            autoComplete="name"
            autoFocus
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Enter your name"
          />
        </div>
      )}

      {step === 1 && (
        <div className="onboarding-options" role="group" aria-label="Choose your class">
          {classOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`onboarding-option${studyClass === option.value ? " selected" : ""}`}
              aria-pressed={studyClass === option.value}
              onClick={() => {
                setStudyClass(option.value);
                setError("");
              }}
            >
              <span>{option.label}</span>
              <small>{option.detail}</small>
            </button>
          ))}
        </div>
      )}

      {step === 2 && (
        <div className="onboarding-options" role="group" aria-label="Choose your exam">
          {examOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`onboarding-option${exam === option.value ? " selected" : ""}`}
              aria-pressed={exam === option.value}
              onClick={() => {
                setExam(option.value);
                setError("");
              }}
            >
              <span>{option.label}</span>
              <small>{option.detail}</small>
            </button>
          ))}
        </div>
      )}

      {error && <p className="au-msg err" role="alert">{error}</p>}

      <div className="onboarding-actions">
        {step > 0 && (
          <button className="btn" type="button" disabled={busy} onClick={() => { setError(""); setStep((current) => current - 1); }}>
            Back
          </button>
        )}
        {step < 2 ? (
          <button className="btn pri" type="button" onClick={continueToNextStep}>
            Continue
          </button>
        ) : (
          <button className="btn pri" type="button" disabled={busy} onClick={saveProfile}>
            {busy ? "Saving…" : "Finish setup"}
          </button>
        )}
      </div>
    </section>
  );
}
