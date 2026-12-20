import type { Installment } from './supabase'
export function remind(items: Installment[], today: string) {
  const dates = [
    ...new Set(items.filter((i) => i.status === 'pending' && i.due_date >= today).map((i) => i.due_date)),
  ]
    .sort()
    .slice(0, 12)
  if (!dates.length) return alert('Nenhum vencimento futuro.')
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
  const file = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FaturaX//BR',
    ...dates.flatMap((date) => [
      'BEGIN:VEVENT',
      'UID:' + date + '@faturax.local',
      'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + date.replace(/-/g, ''),
      'SUMMARY:Conferir faturas e reembolsos',
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      'DESCRIPTION:Conferir faturas',
      'END:VALARM',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
    '',
  ].join('\r\n')
  const a = document.createElement('a')
  a.download = 'FaturaX.ics'
  a.href = URL.createObjectURL(new Blob([file], { type: 'text/calendar' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
