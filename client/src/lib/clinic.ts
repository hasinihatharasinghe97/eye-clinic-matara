/** The clinic's name, logo and contact details, used on screens and in every PDF. */
export const CLINIC = {
  name: 'Nethraloka Ayurvedic Eye Clinic',
  /** Served from client/public. */
  logo: '/logo.png',
  logoMark: '/logo-mark.png',
  /** Logo green, sampled from the logo artwork. */
  logoGreen: '#546c04',
  whatsapp: {
    display: '+94 77 513 4428',
    url: 'https://wa.me/94775134428',
  },
  email: 'nethraloka19@gmail.com',
  facebook: {
    display: 'facebook.com/Nethraloka',
    url: 'https://www.facebook.com/share/1E9zLZWGqC/?mibextid=wwXIfr',
  },
} as const;

/** The contacts as clickable links (labels are plain ASCII: PDF fonts are Latin-1 only). */
export const CLINIC_CONTACT_LINKS: ReadonlyArray<{ label: string; url: string }> = [
  { label: `WhatsApp ${CLINIC.whatsapp.display}`, url: CLINIC.whatsapp.url },
  { label: CLINIC.email, url: `mailto:${CLINIC.email}` },
  { label: CLINIC.facebook.display, url: CLINIC.facebook.url },
];

/** One line for PDF footers and printouts (plain ASCII: PDF fonts are Latin-1 only). */
export const CLINIC_CONTACT_LINE = `WhatsApp ${CLINIC.whatsapp.display}  |  ${CLINIC.email}  |  ${CLINIC.facebook.display}`;
