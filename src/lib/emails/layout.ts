export type SimpleEmailContent = {
  subject: string
  html: string
  text: string
}

export function isHttpUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  if (!trimmed) return null
  try {
    const url = new URL(trimmed)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return trimmed
  } catch {
    return null
  }
}

export function cleanLine(value: string | null | undefined, max = 200): string {
  return (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

export function renderSimpleEmail(input: {
  subject: string
  preheader: string
  heading: string
  paragraphs: string[]
  /** Defaults to "Hola,". Pass null when the body already greets the reader. */
  salutation?: string | null
  noteLabel?: string
  note?: string | null
  actionHref?: string | null
  actionLabel?: string
  footerHref?: string | null
  footerLabel?: string | null
}): SimpleEmailContent {
  const subject = cleanLine(input.subject, 120) || 'Rifalo'
  const paragraphs = input.paragraphs.map((paragraph) => cleanLine(paragraph, 500)).filter(Boolean)
  const salutation =
    input.salutation === undefined ? 'Hola,' : cleanLine(input.salutation, 80) || null
  const note = cleanLine(input.note, 500)
  const noteLabel = cleanLine(input.noteLabel, 40)
  const actionLabel = cleanLine(input.actionLabel, 40)
  const actionHref = isHttpUrl(input.actionHref)
  const footerLabel = cleanLine(input.footerLabel, 40)
  const footerHref = isHttpUrl(input.footerHref)

  return {
    subject,
    html: renderHtml({
      subject,
      preheader: cleanLine(input.preheader, 140),
      heading: cleanLine(input.heading, 120) || subject,
      salutation,
      paragraphs,
      noteLabel: note && noteLabel ? noteLabel : null,
      note,
      actionHref,
      actionLabel: actionHref && actionLabel ? actionLabel : null,
      footerHref: footerHref && footerLabel ? footerHref : null,
      footerLabel: footerHref && footerLabel ? footerLabel : null,
    }),
    text: renderText({
      subject,
      salutation,
      paragraphs,
      noteLabel: note && noteLabel ? noteLabel : null,
      note,
      actionHref,
      actionLabel: actionHref && actionLabel ? actionLabel : null,
      footerHref: footerHref && footerLabel ? footerHref : null,
      footerLabel: footerHref && footerLabel ? footerLabel : null,
    }),
  }
}

function renderText(input: {
  subject: string
  salutation: string | null
  paragraphs: string[]
  noteLabel: string | null
  note: string | null
  actionHref: string | null
  actionLabel: string | null
  footerHref: string | null
  footerLabel: string | null
}): string {
  const lines = [input.subject, '']
  if (input.salutation) lines.push(input.salutation)
  else lines.pop()
  for (const paragraph of input.paragraphs) lines.push('', paragraph)
  if (input.note && input.noteLabel) lines.push('', `${input.noteLabel}: ${input.note}`)
  if (input.actionHref && input.actionLabel) lines.push('', `${input.actionLabel}: ${input.actionHref}`)
  if (input.footerHref && input.footerLabel) lines.push('', `${input.footerLabel}: ${input.footerHref}`)
  lines.push('', 'Rifalo')
  return lines.join('\n')
}

function renderHtml(input: {
  subject: string
  preheader: string
  heading: string
  salutation: string | null
  paragraphs: string[]
  noteLabel: string | null
  note: string | null
  actionHref: string | null
  actionLabel: string | null
  footerHref: string | null
  footerLabel: string | null
}): string {
  const body = input.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:12px 0 0; font-size:16px; line-height:1.55; color:#0B2447;">${escapeHtml(paragraph)}</p>`,
    )
    .join('')
  const note =
    input.note && input.noteLabel
      ? `<tr>
              <td style="padding:8px 24px 0;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8fafc; border-radius:8px; border-left:4px solid #FFD000;">
                  <tr>
                    <td style="padding:14px 16px;">
                      <p style="margin:0 0 6px; font-size:13px; font-weight:700; letter-spacing:0.02em; color:#64748b;">${escapeHtml(input.noteLabel)}</p>
                      <p style="margin:0; font-size:15px; line-height:1.5; color:#0B2447;">${escapeHtml(input.note)}</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>`
      : ''
  const action =
    input.actionHref && input.actionLabel
      ? `<tr>
              <td style="padding:20px 24px 8px;">
                <a href="${escapeHtml(input.actionHref)}" style="display:block; margin:0; padding:14px 16px; background-color:#FFD000; color:#111111; text-align:center; text-decoration:none; font-size:16px; font-weight:700; border-radius:8px;">${escapeHtml(input.actionLabel)}</a>
              </td>
            </tr>`
      : ''
  const hello = input.salutation
    ? `<p style="margin:0; font-size:16px; line-height:1.55; color:#0B2447;">${escapeHtml(input.salutation)}</p>`
    : ''
  const footer =
    input.footerHref && input.footerLabel
      ? `<p style="margin:16px 0 0; font-size:13px; line-height:1.5; color:#64748b;"><a href="${escapeHtml(input.footerHref)}" style="color:#64748b;">${escapeHtml(input.footerLabel)}</a></p>`
      : ''

  return `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(input.subject)}</title>
  </head>
  <body style="margin:0; padding:0; background-color:#f4f6f8; color:#0B2447; font-family:'Segoe UI',Tahoma,Geneva,Verdana,sans-serif;">
    <div style="display:none; max-height:0; overflow:hidden; mso-hide:all;">${escapeHtml(input.preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f6f8; padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px; background-color:#ffffff; border-radius:12px; overflow:hidden;">
            <tr>
              <td style="background-color:#0B2447; padding:22px 24px;">
                <p style="margin:0; font-size:20px; font-weight:700; letter-spacing:0.02em; color:#FFD000;">Rifalo</p>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 24px 8px;">
                <h1 style="margin:0 0 12px; font-size:24px; line-height:1.3; color:#0B2447;">${escapeHtml(input.heading)}</h1>
                ${hello}
                ${body}
              </td>
            </tr>
            ${note}
            ${action}
            <tr>
              <td style="padding:8px 24px 28px;">
                ${footer}
                <p style="margin:16px 0 0; font-size:13px; line-height:1.5; color:#64748b;">Rifalo</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
