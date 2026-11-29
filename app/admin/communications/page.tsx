import { NewsletterCaptureAdmin } from "@/components/newsletter/NewsletterCaptureAdmin";
import { RegistrationNewsletterAdmin } from "@/components/newsletter/RegistrationNewsletterAdmin";
import { getCommunicationAudienceOptions } from "@/lib/email-audiences";
import { prisma } from "@/lib/prisma";
import { listCampaignHistory } from "@/lib/services/campaign-history";
import { countAutomaticDailyUsage, readCampaignResendUsage } from "@/lib/services/campaign-quota";

import { CampaignQuotaPanel } from "./CampaignQuotaPanel";
import { CommunicationsClient } from "./CommunicationsClient";

export default async function AdminCommunicationsPage() {
  const now = new Date();
  const [options, campaigns, usage, autoQuota] = await Promise.all([
    getCommunicationAudienceOptions(),
    listCampaignHistory(),
    readCampaignResendUsage(prisma, now),
    countAutomaticDailyUsage(prisma, now),
  ]);

  return (
    <>
      <RegistrationNewsletterAdmin />
      <NewsletterCaptureAdmin />
      <CampaignQuotaPanel
        initialUsage={usage && { ...usage, monthlyResetsAt: usage.monthlyResetsAt.toISOString() }}
        autoDailyUsed={autoQuota.totalDailyUsed}
      />
      <CommunicationsClient options={options} initialCampaigns={campaigns} />
    </>
  );
}
