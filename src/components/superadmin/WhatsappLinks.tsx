import { formatWhatsappDisplay, whatsappWaMeUrl } from '@/lib/whatsapp'

export type WhatsappContact = {
  userId: string
  role: string
  name: string | null
  whatsapp: string
}

export function WhatsappLink({ whatsapp }: { whatsapp: string }) {
  return (
    <a
      href={whatsappWaMeUrl(whatsapp)}
      target="_blank"
      rel="noreferrer"
      className="font-medium text-[#0B2447] underline-offset-2 hover:underline"
    >
      {formatWhatsappDisplay(whatsapp)}
    </a>
  )
}

function roleLabel(role: string) {
  if (role === 'owner') return 'Dueño'
  if (role === 'admin') return 'Admin'
  return role
}

export function WhatsappContactList({ contacts }: { contacts: WhatsappContact[] }) {
  if (contacts.length === 0) {
    return <span className="text-sm text-muted-foreground">—</span>
  }

  return (
    <ul className="space-y-1">
      {contacts.map((contact) => (
        <li key={contact.userId} className="text-sm leading-tight">
          <WhatsappLink whatsapp={contact.whatsapp} />
          <span className="text-xs text-muted-foreground"> · {roleLabel(contact.role)}</span>
        </li>
      ))}
    </ul>
  )
}
