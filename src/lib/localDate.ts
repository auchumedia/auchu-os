// Dates « locales » de l'utilisateur côté serveur. Vercel tourne en UTC :
// sans ça, à 20 h à Montréal on serait déjà « demain » sur le serveur.
export const APP_TIME_ZONE = 'America/Toronto'

// AAAA-MM-JJ dans le fuseau de l'app.
export function localISODate(d: Date = new Date(), timeZone = APP_TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

export function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return dt.toISOString().slice(0, 10)
}
