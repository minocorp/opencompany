const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

function layout(paragraphs: string[], action: { label: string; url: string }, footer: string) {
  const body = paragraphs.map((text) => `<p style="margin:0 0 16px">${escapeHtml(text)}</p>`);
  return `<!doctype html><html><body style="margin:0;padding:32px 16px;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#171717">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;font-size:15px;line-height:1.5">
${body.join('\n')}
<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#171717;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">${escapeHtml(action.label)}</a></p>
<p style="margin:0;color:#737373;font-size:13px">${escapeHtml(footer)}</p>
</div></body></html>`;
}

export function passwordResetMail({ name, url }: { name: string; url: string }) {
  const lines = [
    `Hi ${name},`,
    'Someone asked to reset the password of your opencompany account. If it was you, choose a new password with the link below. It works once, for one hour.',
  ];
  const footer = 'If you didn’t ask for this, ignore this email. Your password stays the same.';
  return {
    subject: 'Reset your opencompany password',
    text: [...lines, url, footer].join('\n\n'),
    html: layout(lines, { label: 'Choose a new password', url }, footer),
  };
}
