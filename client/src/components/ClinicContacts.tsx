import { CLINIC } from '@/lib/clinic';
import { cx } from '@/lib/cx';

/** The clinic's WhatsApp, email and Facebook as tappable links. */
export function ClinicContacts({ className }: { className?: string }) {
  return (
    <ul className={cx('clinic-contacts', className)} aria-label="Clinic contacts">
      <li>
        <a href={CLINIC.whatsapp.url} target="_blank" rel="noreferrer">
          <span className="clinic-contacts-label">WhatsApp</span> {CLINIC.whatsapp.display}
        </a>
      </li>
      <li>
        <a href={`mailto:${CLINIC.email}`}>
          <span className="clinic-contacts-label">Email</span> {CLINIC.email}
        </a>
      </li>
      <li>
        <a href={CLINIC.facebook.url} target="_blank" rel="noreferrer">
          <span className="clinic-contacts-label">Facebook</span> Nethraloka
        </a>
      </li>
    </ul>
  );
}

/** Small footer at the bottom of every signed-in page. */
export function AppFooter() {
  return (
    <footer className="app-footer">
      <span className="app-footer-name">{CLINIC.name}</span>
      <ClinicContacts />
    </footer>
  );
}
