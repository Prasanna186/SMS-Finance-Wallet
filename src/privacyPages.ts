import { getPrivacyContact } from './lib/privacyContact.ts';
import './privacyPages.css';

const contact = getPrivacyContact();
if (contact) {
  document.querySelectorAll<HTMLAnchorElement>('[data-contact]').forEach(link => {
    link.href = 'mailto:' + contact + (link.hasAttribute('data-deletion') ? '?subject=' + encodeURIComponent('SMS Finance Wallet account deletion request') : '');
    link.hidden = false;
  });
  document.querySelectorAll<HTMLElement>('[data-contact-unavailable]').forEach(el => { el.hidden = true; });
}
