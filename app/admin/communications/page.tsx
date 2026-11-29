import { NewsletterCaptureAdmin } from "@/components/newsletter/NewsletterCaptureAdmin";
import { RegistrationNewsletterAdmin } from "@/components/newsletter/RegistrationNewsletterAdmin";
import { getCommunicationAudienceOptions } from "@/lib/email-audiences";
import { listCampaignHistory } from "@/lib/services/campaign-history";

import { CommunicationsClient } from "./CommunicationsClient";

export default async function AdminCommunicationsPage() {
  const [options, campaigns] = await Promise.all([
    getCommunicationAudienceOptions(),
    listCampaignHistory(),
  ]);

  return (
    <>
      <RegistrationNewsletterAdmin />
      <NewsletterCaptureAdmin />
      <CommunicationsClient options={options} initialCampaigns={campaigns} />
    </>
  );
}
