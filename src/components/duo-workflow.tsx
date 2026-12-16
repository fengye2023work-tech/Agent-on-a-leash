"use client";

import { useState } from "react";

type AccountResult = {
  user: { handle: string; name: string };
  postId: number;
  reviewId: number;
  created: boolean;
};

type ReviewResult = {
  draft: string;
  review: { id: number; text: string; author: string; postId: number };
  model: string;
  provider: string;
};

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result as T;
}

export function DuoWorkflow() {
  const [name, setName] = useState("Murmur Demo Studio");
  const [account, setAccount] = useState<AccountResult | null>(null);
  const [review, setReview] = useState<ReviewResult | null>(null);
  const [draft, setDraft] = useState("");
  const [accountBusy, setAccountBusy] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [published, setPublished] = useState(false);

  async function createAccount() {
    setAccountBusy(true);
    setAccountError("");
    setAccount(null);
    try {
      const result = await postJson<AccountResult>("/api/agents/account", { name });
      setAccount(result);
    } catch (cause) {
      setAccountError(cause instanceof Error ? cause.message : "Could not set up the account.");
    } finally {
      setAccountBusy(false);
    }
  }

  async function draftReply() {
    setReviewBusy(true);
    setReviewError("");
    try {
      const result = await postJson<ReviewResult>("/api/agents/review", {});
      setReview(result);
      setDraft(result.draft);
      setPublished(false);
    } catch (cause) {
      setReviewError(cause instanceof Error ? cause.message : "Could not draft a reply.");
    } finally {
      setReviewBusy(false);
    }
  }

  async function publishReply() {
    if (!review || !draft.trim() || published) return;
    setPublishBusy(true);
    setReviewError("");
    try {
      await postJson<{ message: string }>("/api/agent/actions", {
        action: { tool: "reply", item_id: `c${review.review.id}`, text: draft.trim() },
      });
      setPublished(true);
    } catch (cause) {
      setReviewError(cause instanceof Error ? cause.message : "Could not publish the reply.");
    } finally {
      setPublishBusy(false);
    }
  }

  const button = "rounded-xl bg-moss px-4 py-2.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <section className="rounded-2xl border border-line bg-card p-4 sm:p-5">
      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-moss">Two-agent demo</p>
      <h2 className="mt-1 font-display text-2xl">Two agents, two independent jobs</h2>
      <p className="mt-1 text-xs leading-5 text-muted">The account agent creates a new business persona. At the same time, the review agent drafts a reply for the current persona’s incoming feedback. Both use Verda.</p>
      <button type="button" onClick={() => { void createAccount(); void draftReply(); }} disabled={accountBusy || reviewBusy || !name.trim()} className={"mt-3 " + button}>Run both agents in parallel</button>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-paper p-3">
          <p className="text-xs font-bold">Account agent</p>
          <label className="mt-3 block text-[10px] font-bold uppercase tracking-wider text-muted" htmlFor="demo-business-name">Business name</label>
          <input id="demo-business-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={60} disabled={accountBusy} className="mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-moss" />
          <button type="button" onClick={() => void createAccount()} disabled={accountBusy || !name.trim()} className={"mt-3 " + button}>{accountBusy ? "Setting up…" : "Set up demo account"}</button>
          {account && <p className="mt-3 text-xs text-ink-soft">Ready: <a className="font-semibold text-moss underline" href={`/u/${account.user.handle}`}>@{account.user.handle}</a> · sample review #{account.reviewId}</p>}
          {accountError && <p role="alert" className="mt-3 text-xs text-red-800">{accountError}</p>}
        </div>

        <div className="rounded-xl bg-paper p-3">
          <p className="text-xs font-bold">Review agent</p>
          <p className="mt-2 text-xs text-muted">Verda drafts a reply to an eligible comment on the current persona’s post.</p>
          <button type="button" onClick={() => void draftReply()} disabled={reviewBusy} className={"mt-3 " + button}>{reviewBusy ? "Drafting with Verda…" : "Draft reply"}</button>
          {review && <p className="mt-3 text-xs text-muted">{review.provider} · {review.model}</p>}
          {reviewError && <p role="alert" className="mt-3 text-xs text-red-800">{reviewError}</p>}
        </div>
      </div>

      {review && <div className="mt-4 rounded-xl border border-line p-3">
        <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Customer review · {review.review.author}</p>
        <p className="mt-1 text-sm leading-6">{review.review.text}</p>
        <label className="mt-3 block text-[10px] font-bold uppercase tracking-wider text-muted" htmlFor="demo-reply">Suggested reply · editable</label>
        <textarea id="demo-reply" value={draft} onChange={(event) => setDraft(event.target.value)} rows={3} maxLength={280} disabled={published || publishBusy} className="mt-1 w-full resize-y rounded-xl border border-line bg-shell px-3 py-2 text-sm outline-none focus:border-moss" />
        <button type="button" onClick={() => void publishReply()} disabled={publishBusy || !draft.trim() || published} className={"mt-2 " + button}>{published ? "Reply published" : publishBusy ? "Publishing…" : "Approve & publish reply"}</button>
      </div>}
    </section>
  );
}
