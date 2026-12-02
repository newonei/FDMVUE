export function invitationAddress(
  apiURL: string,
  link: { tenantId: number; token: string },
) {
  const url = new URL(apiURL || '/admin-api', window.location.origin);
  url.pathname = `${url.pathname.replace(/\/$/, '')}/fdmhrm/recruitment/invitation`;
  url.search = '';
  url.hash = new URLSearchParams({
    tenant: String(link.tenantId),
    token: link.token,
  }).toString();
  return url.toString();
}
