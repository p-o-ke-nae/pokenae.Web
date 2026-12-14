import CustomHeader from "@/components/atoms/CustomHeader";

const steps = ["作成・登録", "プレビュー", "公開申請", "公開確認"] as const;

export default function PublishingHeader({ title, lead, stage, children }: {
  title: string;
  lead: string;
  stage?: 0 | 1 | 2 | 3;
  children?: React.ReactNode;
}) {
  return <header className="page-header">
    <CustomHeader>{title}</CustomHeader>
    <p className="page-lead">{lead}</p>
    <ol className="admin-publish-steps" aria-label="公開手順">
      {steps.map((step, i) => <li key={step} aria-current={stage === i ? "step" : undefined}><span>{i + 1}.</span> {step}</li>)}
    </ol>
    <p>公開申請はGitHubのPull Requestを作成します。マージ後、公開ページを確認してください。</p>
    {children}
  </header>;
}
