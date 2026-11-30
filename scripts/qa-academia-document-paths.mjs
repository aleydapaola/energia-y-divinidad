/* Run only via sanity exec --with-user-token after local:check. Synthetic Preview fixtures only. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { getCliClient } from "sanity/cli";
(async () => {
  const client = getCliClient({ apiVersion: "2025-02-19" }).withConfig({
    projectId: "81jpalr2",
    dataset: "preview",
    useCdn: false,
    perspective: "raw",
  });
  assert.equal(client.config().projectId, "81jpalr2");
  assert.equal(client.config().dataset, "preview");
  const suffix = randomUUID();
  const publicId = `qa-privacy-${suffix}`;
  const privateId = `academy.qa-${suffix}`;
  const draftId = `drafts.${privateId}`;
  let attempted = false;
  try {
    attempted = true;
    await client
      .transaction()
      .create({
        _id: draftId,
        _type: "academyPrivacyProbe",
        marker: "fictitious-private",
        published: true,
      })
      .create({
        _id: publicId,
        _type: "academyPrivacyProbe",
        marker: "fictitious-public",
        linked: { _type: "reference", _ref: privateId, _weak: true },
      })
      .commit({ visibility: "sync" });
    await client.action({
      actionType: "sanity.action.document.publish",
      publishedId: privateId,
      draftId,
    });
    assert.ok(!(await client.getDocument(draftId)));
    console.log("Native draft publication retained protected ID.");
    assert.equal(await client.fetch("count(*[_id == $id])", { id: privateId }), 1);
    for (const useCdn of [false, true]) {
      const anonymous = client.withConfig({ token: undefined, useCdn, perspective: "raw" });
      assert.ok(!anonymous.config().token);
      const result = await anonymous.fetch(
        '{"privateCount":count(*[_id==$privateId]),"publicCount":count(*[_id==$publicId]),"linked":*[_id==$publicId][0].linked->marker}',
        { privateId, publicId }
      );
      assert.equal(result.privateCount, 0);
      assert.equal(result.publicCount, 1);
      assert.equal(result.linked, null);
      const document = await anonymous.getDocument(privateId);
      assert.ok(!document);
      console.log(
        JSON.stringify({
          channel: useCdn ? "CDN" : "API",
          authenticatedPrivateRead: true,
          anonymousPrivateRead: false,
          publicControlVisible: true,
          referenceDereferenceBlocked: true,
          directDocumentBlocked: true,
        })
      );
    }
  } finally {
    if (attempted) {
      await client
        .transaction()
        .delete(publicId)
        .delete(privateId)
        .delete(draftId)
        .commit({ visibility: "sync" });
      assert.equal(
        await client.fetch("count(*[_id in $ids])", { ids: [publicId, privateId, draftId] }),
        0
      );
      console.log("Only generated synthetic fixtures removed; no other documents changed.");
    }
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
