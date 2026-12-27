// Keys must match FacebookConnectErrorCodes in publish.api.
const CONNECTION_ERROR_MESSAGES: Record<string, string> = {
  facebook_missing_permissions:
    "Cliposts needs permission to publish to your Facebook page. Connect Facebook again and allow all the permissions it asks for.",
  facebook_no_pages:
    "Cliposts can only post to a Facebook business page, not to a personal profile. We couldn't find a Facebook business page on this account. Create one in Facebook (it's free), then connect Facebook again. If you already have a page, connect again and select it in the Facebook window.",
  facebook_page_not_publishable:
    "We found your Facebook page but can't post to it yet. Make sure you are an admin of the page, then connect Facebook again and select the page.",
};

export function describeConnectionError(lastError: string | undefined): string | undefined {
  if (!lastError) return lastError;
  return CONNECTION_ERROR_MESSAGES[lastError] ?? lastError;
}
