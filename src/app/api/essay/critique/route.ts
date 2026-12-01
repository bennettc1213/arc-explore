import { NextResponse } from "next/server";

import { getSessionUser } from "@/lib/auth";
import { getUserTier } from "@/lib/pricing/entitlements";
import { sessionGate } from "@/lib/pricing/grants";
import { critiqueEssay, EssayCritiqueError, MAX_CRITIQUE_ESSAY_CHARS, MAX_RUBRIC_CHARS } from "@/lib/essay/critique";
import { extractResumeText } from "@/lib/resume/extract";
import { checkUpload } from "@/lib/resume/types";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

async function contentFrom(form: FormData, field: "rubric" | "essay", limit: number): Promise<string> {
  const pasted = String(form.get(field) ?? "").trim();
  const file = form.get(`${field}File`);
  if (!(file instanceof File) || file.size === 0) return pasted.slice(0, limit);
  const checked = checkUpload(file);
  if (!checked.ok || !checked.kind) throw new Error(checked.error ?? "That upload cannot be read.");
  const text = await extractResumeText(new Uint8Array(await file.arrayBuffer()), checked.kind);
  return text.trim().slice(0, limit);
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in to get a rubric-based critique." }, { status: 401 });
  const gate = await sessionGate(user.id, await getUserTier(user.id), "essay_reviewer");
  if (gate.mode !== "open") {
    return NextResponse.json({ error: "Start or reopen your essay-review session to request a critique." }, { status: 403 });
  }
  try {
    const form = await request.formData();
    const [rubric, essay] = await Promise.all([
      contentFrom(form, "rubric", MAX_RUBRIC_CHARS), contentFrom(form, "essay", MAX_CRITIQUE_ESSAY_CHARS),
    ]);
    if (!rubric) return NextResponse.json({ error: "Add a rubric before requesting a critique." }, { status: 400 });
    if (!essay) return NextResponse.json({ error: "Add an essay before requesting a critique." }, { status: 400 });
    const critique = await critiqueEssay(rubric, essay);
    return NextResponse.json(critique, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof EssayCritiqueError || error instanceof Error ? error.message : "Could not read those files.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
