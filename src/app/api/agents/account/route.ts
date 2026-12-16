import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeed } from "@/db/seed";
import { posts, replies, users } from "@/db/schema";

export const dynamic = "force-dynamic";

const INTRO = "Welcome to our Murmur page. Tell us how your visit went — we read every comment.";
const SAMPLE_REVIEW = "Demo review: Friendly service, but I waited longer than expected. Can you help?";

async function draftBio(name: string, context: string): Promise<string> {
  const key = process.env.VERDA_INFERENCE_API_KEY;
  const configuredBase = process.env.VERDA_INFERENCE_BASE_URL || "https://inference.verda.com/v1";
  if (!key) throw new Error("VERDA_INFERENCE_API_KEY is not configured.");
  const base = configuredBase.replace(/\/+$/, "");
  const endpoint = base + (base.endsWith("/v1") ? "" : "/v1") + "/chat/completions";
  const model = process.env.VERDA_INFERENCE_MODEL || "deepseek-4-1-flash-1017";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_tokens: 100,
      messages: [
        { role: "system", content: "Write one warm, factual social media bio, under 180 characters. Use only the business name and supplied context. No links, prices, discounts, guarantees, or invented details. Return plain text only." },
        { role: "user", content: JSON.stringify({ name, context }) },
      ],
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Verda inference failed (${response.status}).`);
  const result = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const candidate = result.choices?.[0]?.message?.content?.trim().replace(/^['"“”]+|['"“”]+$/g, "") || "";
  if (candidate.length < 10 || candidate.length > 180 || /https?:\/\/|www\.|\b[\w-]+\.(com|net|io|fi)\b|refund|discount|guarantee|free/i.test(candidate)) {
    return `${name} on Murmur. We read every comment and welcome your feedback.`;
  }
  return candidate;
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { name?: unknown; handle?: unknown; bio?: unknown };
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const handle = typeof body.handle === "string" && body.handle.trim()
      ? body.handle.trim().toLowerCase()
      : "verda_demo";
    const context = typeof body.bio === "string" ? body.bio.trim() : "";
    if (name.length < 2 || name.length > 80 || !/^[a-z][a-z0-9_]{2,24}$/.test(handle) || context.length > 240) {
      return Response.json({ error: "Enter a name (2–80 characters), handle (3–25 letters, numbers or underscores), and bio (up to 240 characters)." }, { status: 400 });
    }

    await ensureSeed();
    const [existing] = await db.select().from(users).where(eq(users.handle, handle)).limit(1);
    let user = existing;
    let created = false;
    if (existing) {
      const [ownedIntro] = await db.select({ id: posts.id }).from(posts)
        .where(and(eq(posts.authorId, existing.id), eq(posts.body, INTRO))).limit(1);
      if (!ownedIntro) return Response.json({ error: "That handle is already in use." }, { status: 409 });
    } else {
      const bio = await draftBio(name, context);
      [user] = await db.insert(users).values({ handle, name, bio, accent: "moss" }).returning();
      created = true;
    }
    if (!user) throw new Error("Could not create the demo account.");

    let [post] = await db.select().from(posts).where(and(eq(posts.authorId, user.id), eq(posts.body, INTRO))).limit(1);
    if (!post) [post] = await db.insert(posts).values({ authorId: user.id, body: INTRO, topic: "community" }).returning();
    const [reviewer] = await db.select().from(users).where(eq(users.handle, "anonymous")).limit(1);
    if (!reviewer) throw new Error("Demo reviewer is missing.");
    let [review] = await db.select().from(replies).where(and(eq(replies.postId, post.id), eq(replies.authorId, reviewer.id), eq(replies.body, SAMPLE_REVIEW))).limit(1);
    if (!review) [review] = await db.insert(replies).values({ postId: post.id, authorId: reviewer.id, body: SAMPLE_REVIEW }).returning();

    return Response.json({
      user: { id: user.id, handle: user.handle, name: user.name, bio: user.bio },
      postId: post.id,
      reviewId: review.id,
      reviewText: review.body,
      created,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "VERDA_INFERENCE_API_KEY is not configured.") {
      return Response.json({ error: error.message }, { status: 503 });
    }
    return Response.json({ error: error instanceof Error ? error.message : "Could not create account." }, { status: 500 });
  }
}
