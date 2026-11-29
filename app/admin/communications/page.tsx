import { NewsletterCaptureAdmin } from "@/components/newsletter/NewsletterCaptureAdmin";
import { RegistrationNewsletterAdmin } from "@/components/newsletter/RegistrationNewsletterAdmin";
import { getCommunicationAudienceOptions } from "@/lib/email-audiences";
import { prisma } from "@/lib/prisma";
import { listCampaignHistory } from "@/lib/services/campaign-history";
import { readCampaignResendUsage } from "@/lib/services/campaign-quota";

import { CampaignQuotaPanel } from "./CampaignQuotaPanel";
import { CommunicationsClient } from "./CommunicationsClient";

export default async function AdminCommunicationsPage() {
  const [options, campaigns, usage] = await Promise.all([
    getCommunicationAudienceOptions(),
    listCampaignHistory(),
    readCampaignResendUsage(prisma, new Date()),
  ]);

  return (
    <>
      <RegistrationNewsletterAdmin />
      <NewsletterCaptureAdmin />
      <CampaignQuotaPanel
        initialUsage={usage && { ...usage, monthlyResetsAt: usage.monthlyResetsAt.toISOString() }}
      />
      <CommunicationsClient options={options} initialCampaigns={campaigns} />
    </>
  );
}
