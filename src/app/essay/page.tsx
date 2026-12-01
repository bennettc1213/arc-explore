import Link from "next/link";
import { recordEvent } from "@/lib/analytics/record";
import { BackLink } from "@/components/BackLink";
import { UpgradeWall } from "@/components/pricing/UpgradeGate";
import { getSessionUser } from "@/lib/auth";
import { getUserTier } from "@/lib/pricing/entitlements";
import { sessionGate } from "@/lib/pricing/grants";
import { StartSession } from "@/components/pricing/StartSession";
import { FEED_PATH } from "@/lib/routes";
import { EssayReviewer } from "./EssayReviewer";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Essay rubric critique - Instela",
  description: "Upload an essay and rubric for a structured, rubric-based critique and provisional grade.",
};

export default async function EssayPage() {
  const user = await getSessionUser();
  const tier = await getUserTier(user?.id);
  const gate = user ? await sessionGate(user.id, tier, "essay_reviewer") : null;
  if (gate?.mode === "blocked") void recordEvent("upgrade_prompt_viewed", { feature: "essay_reviewer" });

  return (
    <main className="wrap tool-page" style={{ paddingBlock: "48px 96px", maxWidth: 1000 }}>
      <BackLink href={FEED_PATH} label="back to the feed" />
      <header style={{ marginBottom: 28 }}>
        <div className="eyebrow chrome">08 - essay</div>
        <h1 className="section-title chrome" style={{ marginTop: 12 }}>
          feedback that follows <span style={{ color: "var(--accent)" }}>your actual rubric</span>
        </h1>
        <p className="t-base" style={{ color: "var(--muted)", maxWidth: "66ch", marginTop: 14 }}>
          Upload your assignment rubric and essay for a criterion-by-criterion critique and a
          provisional grade. The instant checks below still catch prompt coverage, specificity,
          clarity, and length while you revise.
        </p>
      </header>

      <div className="border" style={{ borderColor: "var(--line-strong)", padding: "14px 18px", marginBottom: 28 }}>
        <div className="mono chrome">how your essay is handled</div>
        <p className="t-sm" style={{ color: "var(--muted)", marginTop: 6, maxWidth: "66ch" }}>
          The instant checks run in your browser. When you request a rubric-based critique, the
          rubric and essay text are sent securely to our AI reviewer for that request only; uploads
          and essay text are not stored. A provisional score is feedback to guide revision, not an
          official instructor grade.
        </p>
      </div>

      {gate?.mode === "open" && <EssayReviewer />}
      {gate?.mode === "start" && <StartSession feature="essay_reviewer" label="start my free essay review" explanation="Free includes one essay review session every 30 days. It stays open for 72 hours, across reloads, so you can revise and re-check. Starting it tells us only that you started; your essay is used only when you request an AI critique." />}
      {gate?.mode === "blocked" && <UpgradeWall feature="essay_reviewer" access={gate.access} renewsAt={gate.renewsAt} reasonNote="this period's free essay session is used" />}
      {!user && <div className="slot" style={{ padding: "14px 16px", marginBottom: 28 }}><span><Link href="/login?next=/essay" style={{ color: "var(--accent)" }}>sign in</Link> to use the essay reviewer - Free includes one 72-hour session every 30 days</span></div>}

      <section style={{ border: "1px solid var(--line)", padding: 22, marginBottom: 28 }}>
        <div className="eyebrow chrome" style={{ marginBottom: 6 }}>what this cannot tell you</div>
        <p className="t-sm" style={{ color: "var(--muted)", maxWidth: "66ch" }}>
          A rubric-based AI critique cannot replace your instructor or a trusted human reader.
          Check the feedback against the assignment, keep your own voice, and ask a person who
          knows the class to review major revisions before you submit.
        </p>
      </section>

      <footer className="mono" style={{ marginTop: 40, color: "var(--faint-readable)" }}>
        Treat every score as a draft signal, not the final word. <Link href={FEED_PATH} style={{ color: "var(--accent)" }}>back to the feed -&gt;</Link>
      </footer>
    </main>
  );
}
