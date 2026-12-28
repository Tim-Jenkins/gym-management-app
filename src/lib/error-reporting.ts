import { z } from "zod";

export type DeploymentSettings = {
  readonly dsn: string | undefined;
  readonly vercelEnv: string | undefined;
  readonly commitSha: string | undefined;
  readonly deploymentUrl: string | undefined;
};

export type ErrorReportingOptions =
  | { readonly enabled: false }
  | {
      readonly enabled: true;
      readonly dsn: string;
      readonly environment: "preview" | "production";
      readonly release?: string;
      readonly initialScope: { readonly tags: { readonly deployment: string } };
      readonly sendDefaultPii: false;
    };

const Setting = z.string().trim().min(1);

const ReportingDeployment = z.object({
  dsn: Setting,
  vercelEnv: z.enum(["preview", "production"]),
  commitSha: Setting.optional().catch(undefined),
  deploymentUrl: Setting.optional().catch(undefined),
});

export function errorReportingOptions(settings: DeploymentSettings): ErrorReportingOptions {
  const deployment = ReportingDeployment.safeParse(settings);
  if (!deployment.success) return { enabled: false };
  const { dsn, vercelEnv, commitSha, deploymentUrl } = deployment.data;
  return {
    enabled: true,
    dsn,
    environment: vercelEnv,
    ...(commitSha === undefined ? {} : { release: commitSha }),
    initialScope: { tags: { deployment: deploymentUrl ?? "unknown" } },
    sendDefaultPii: false,
  };
}
