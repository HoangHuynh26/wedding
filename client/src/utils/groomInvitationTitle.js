export function groomInvitationTitle(title) {
  return String(title).replace(/lễ thành hôn/giu, (ceremony) =>
    ceremony === ceremony.toUpperCase() ? 'LỄ TÂN HÔN' : 'Lễ Tân Hôn'
  );
}
